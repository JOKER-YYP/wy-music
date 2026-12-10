import { Router } from 'express'
import multer from 'multer'
import path from 'node:path'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { prisma } from '../db.js'
import { fail, ok } from '../utils/response.js'
import { toTrackDto } from '../utils/mapper.js'
import { audioAbsolutePath, toPublicUrl } from '../utils/storage.js'
import { config } from '../config.js'
import { requireAuth, type AuthedRequest } from '../middleware/auth.js'

const router = Router()

function paramId(req: { params: Record<string, string | string[] | undefined> }, key = 'id') {
  const raw = req.params[key]
  return Array.isArray(raw) ? String(raw[0] || '') : String(raw || '')
}

const coverUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      const dir = path.join(config.storageRoot, 'playlist-covers')
      fs.mkdirSync(dir, { recursive: true })
      cb(null, dir)
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg'
      cb(null, `${Date.now()}-${randomUUID().slice(0, 8)}${ext}`)
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) {
      cb(new Error('仅支持图片文件'))
      return
    }
    cb(null, true)
  },
})

function toPlaylistDto(
  p: {
    id: string
    name: string
    coverUrl: string | null
    description: string | null
    tags?: string | null
    isSystem: boolean
    isPublic: boolean
    featured?: boolean
    recommendSort?: number
    ownerId: string
    createdAt: Date
    _count?: { tracks?: number; favorites?: number }
    tracks?: { track: { coverUrl: string | null } }[]
    owner?: { nickname?: string | null; avatarUrl?: string | null }
  },
  extras?: { collected?: boolean },
) {
  const coverFromTrack = p.tracks?.[0]?.track?.coverUrl
  return {
    id: p.id,
    name: p.name,
    // 自定义封面优先，否则用歌单内第一首歌封面
    coverUrl: toPublicUrl(p.coverUrl || coverFromTrack),
    description: p.description,
    tags: p.tags ?? null,
    isSystem: p.isSystem,
    isPublic: p.isPublic,
    featured: Boolean(p.featured),
    recommendSort: p.recommendSort ?? 0,
    ownerId: p.ownerId,
    trackCount: p._count?.tracks ?? 0,
    collectCount: p._count?.favorites ?? 0,
    collected: extras?.collected,
    ownerNickname: p.owner?.nickname ?? undefined,
    ownerAvatar: p.owner?.avatarUrl ? toPublicUrl(p.owner.avatarUrl) : p.owner?.avatarUrl,
    createdAt: p.createdAt.toISOString(),
  }
}

async function assertCanViewPlaylist(
  playlist: { ownerId: string; isPublic: boolean },
  user: { id: string; role: string },
) {
  if (playlist.ownerId === user.id || playlist.isPublic || user.role === 'admin') return true
  return false
}

router.get('/', requireAuth, async (req: AuthedRequest, res) => {
  const list = await prisma.playlist.findMany({
    where: { ownerId: req.user!.id },
    include: {
      _count: { select: { tracks: true, favorites: true } },
      tracks: {
        orderBy: { position: 'asc' },
        take: 1,
        include: { track: { select: { coverUrl: true } } },
      },
    },
    orderBy: [{ isSystem: 'desc' }, { createdAt: 'desc' }],
  })
  return ok(res, list.map((p) => toPlaylistDto(p)))
})

/** 我收藏的公开歌单 */
router.get('/collected', requireAuth, async (req: AuthedRequest, res) => {
  const rows = await prisma.playlistFavorite.findMany({
    where: { userId: req.user!.id },
    orderBy: { createdAt: 'desc' },
    include: {
      playlist: {
        include: {
          owner: { select: { nickname: true, avatarUrl: true } },
          _count: { select: { tracks: true, favorites: true } },
          tracks: {
            orderBy: { position: 'asc' },
            take: 1,
            include: { track: { select: { coverUrl: true } } },
          },
        },
      },
    },
  })

  const list = rows
    .map((r) => r.playlist)
    .filter((p) => p.isPublic || p.ownerId === req.user!.id)
    .map((p) => toPlaylistDto(p, { collected: true }))

  return ok(res, list)
})

router.post('/import/preview', requireAuth, async (req: AuthedRequest, res) => {
  const { fetchExternalPlaylist } = await import('../services/externalPlaylist.js')
  const { matchExternalSongs } = await import('../services/trackMatch.js')

  const rawUrls = Array.isArray(req.body?.urls) ? (req.body.urls as unknown[]) : []
  const urls = Array.from(
    new Set(
      rawUrls
        .filter((u): u is string => typeof u === 'string')
        .map((u) => u.trim())
        .filter(Boolean),
    ),
  ).slice(0, 10)

  if (!urls.length) return fail(res, 40001, '请至少粘贴一个歌单链接')

  const library = await prisma.track.findMany({
    where: { status: 'published' },
    select: { id: true, name: true, artists: true },
  })

  const sources: Array<Record<string, unknown>> = []
  for (const url of urls) {
    try {
      const remote = await fetchExternalPlaylist(url)
      const matchedRows = matchExternalSongs(remote.songs, library)
      const matched = matchedRows.flatMap((r) =>
        r.status === 'matched'
          ? [
              {
                name: r.remote.name,
                artists: r.remote.artists,
                trackId: r.trackId,
                trackName: r.trackName,
                trackArtists: r.trackArtists,
              },
            ]
          : [],
      )
      const missing = matchedRows.flatMap((r) =>
        r.status === 'missing'
          ? [
              {
                name: r.remote.name,
                artists: r.remote.artists,
              },
            ]
          : [],
      )

      const existing = await prisma.playlist.findMany({
        where: {
          ownerId: req.user!.id,
          importPlatform: remote.platform,
          importExternalId: remote.externalId,
          isSystem: false,
        },
        orderBy: { createdAt: 'desc' },
        include: { _count: { select: { tracks: true } } },
      })

      sources.push({
        ok: true,
        url,
        platform: remote.platform,
        externalId: remote.externalId,
        name: remote.name,
        description: remote.description,
        coverUrl: remote.coverUrl,
        total: remote.songs.length,
        matchedCount: matched.length,
        missingCount: missing.length,
        matched,
        missing,
        existing: existing.map((p) => ({
          id: p.id,
          name: p.name,
          trackCount: p._count.tracks,
        })),
      })
    } catch (e) {
      sources.push({
        ok: false,
        url,
        platform: null,
        name: null,
        error: e instanceof Error ? e.message : '解析失败',
        total: 0,
        matchedCount: 0,
        missingCount: 0,
        matched: [],
        missing: [],
      })
    }
  }

  return ok(res, { sources })
})

router.post('/import/confirm', requireAuth, async (req: AuthedRequest, res) => {
  const items = Array.isArray(req.body?.items) ? (req.body.items as unknown[]) : []
  if (!items.length) return fail(res, 40001, '没有可导入的歌单')

  const created: Array<ReturnType<typeof toPlaylistDto> & { added: number }> = []
  for (const rawItem of items.slice(0, 10)) {
    const raw = (rawItem && typeof rawItem === 'object' ? rawItem : {}) as Record<
      string,
      unknown
    >
    const name = String(raw.name || '').trim().slice(0, 40)
    if (!name) continue
    const description = String(raw.description || '').trim().slice(0, 1000) || null
    const isPublic = raw.isPublic === true
    const rawIds = Array.isArray(raw.trackIds) ? (raw.trackIds as unknown[]) : []
    const trackIds = Array.from(
      new Set(
        rawIds
          .filter((id): id is string => typeof id === 'string')
          .map((id) => id.trim())
          .filter(Boolean),
      ),
    )

    const importPlatform =
      raw.importPlatform === 'netease' ||
      raw.importPlatform === 'qq' ||
      raw.importPlatform === 'qishui'
        ? raw.importPlatform
        : null
    const importExternalId = String(raw.importExternalId || '').trim().slice(0, 64) || null
    const overwriteId = String(raw.overwritePlaylistId || '').trim()

    let playlist: { id: string }
    if (overwriteId) {
      const owned = await prisma.playlist.findFirst({
        where: {
          id: overwriteId,
          ownerId: req.user!.id,
          isSystem: false,
          ...(importPlatform && importExternalId
            ? { importPlatform, importExternalId }
            : {}),
        },
      })
      if (!owned) continue
      await prisma.playlistTrack.deleteMany({ where: { playlistId: owned.id } })
      playlist = await prisma.playlist.update({
        where: { id: owned.id },
        data: {
          name,
          description,
          isPublic,
          importPlatform,
          importExternalId,
        },
      })
    } else {
      playlist = await prisma.playlist.create({
        data: {
          name,
          description,
          isPublic,
          isSystem: false,
          ownerId: req.user!.id,
          importPlatform,
          importExternalId,
        },
      })
    }

    let added = 0
    if (trackIds.length) {
      const tracks = await prisma.track.findMany({
        where: { id: { in: trackIds }, status: 'published' },
        select: { id: true, coverUrl: true },
      })
      const order = new Map(trackIds.map((id, i) => [id, i]))
      tracks.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))

      if (tracks.length) {
        await prisma.playlistTrack.createMany({
          data: tracks.map((t, i) => ({
            playlistId: playlist.id,
            trackId: t.id,
            position: i,
          })),
        })
        added = tracks.length
        const cover = tracks.find((t) => t.coverUrl)?.coverUrl
        if (cover) {
          await prisma.playlist.update({
            where: { id: playlist.id },
            data: { coverUrl: cover },
          })
        }
      }
    }

    const full = await prisma.playlist.findUnique({
      where: { id: playlist.id },
      include: {
        _count: { select: { tracks: true } },
        tracks: {
          orderBy: { position: 'asc' },
          take: 1,
          include: { track: { select: { coverUrl: true } } },
        },
      },
    })
    created.push({
      ...toPlaylistDto(full!),
      added,
    })
  }

  if (!created.length) return fail(res, 40001, '没有成功创建的歌单')
  return ok(res, { playlists: created }, `已导入 ${created.length} 个歌单`)
})

router.post('/', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      name: z.string().min(1).max(40),
      description: z.string().max(1000).optional(),
      isPublic: z.boolean().optional(),
    })
    .safeParse(req.body)
  if (!parsed.success) {
    return fail(res, 40001, '歌单名称不能为空')
  }
  const playlist = await prisma.playlist.create({
    data: {
      name: parsed.data.name.trim(),
      description: parsed.data.description || null,
      isPublic: parsed.data.isPublic ?? false,
      isSystem: false,
      ownerId: req.user!.id,
    },
    include: {
      _count: { select: { tracks: true } },
    },
  })
  return ok(res, toPlaylistDto(playlist), '创建成功')
})

router.get('/:id', requireAuth, async (req: AuthedRequest, res) => {
  const id = paramId(req)
  if (!id) return fail(res, 40001, '缺少歌单 id')
  const playlist = await prisma.playlist.findUnique({
    where: { id },
    include: {
      _count: { select: { tracks: true, favorites: true } },
      tracks: {
        orderBy: { position: 'asc' },
        include: {
          track: { include: { uploader: { select: { nickname: true } } } },
        },
      },
      owner: { select: { id: true, nickname: true, avatarUrl: true } },
    },
  })
  if (!playlist) {
    return fail(res, 40401, '歌单不存在', 404)
  }
  if (!(await assertCanViewPlaylist(playlist, req.user!))) {
    return fail(res, 40301, '无权查看该歌单', 403)
  }

  let likedSet = new Set<string>()
  const trackIds = playlist.tracks.map((t) => t.trackId)
  if (trackIds.length) {
    const likes = await prisma.like.findMany({
      where: { userId: req.user!.id, trackId: { in: trackIds } },
      select: { trackId: true },
    })
    likedSet = new Set(likes.map((l) => l.trackId))
  }

  const fav = await prisma.playlistFavorite.findUnique({
    where: {
      userId_playlistId: { userId: req.user!.id, playlistId: playlist.id },
    },
    select: { userId: true },
  })

  return ok(res, {
    ...toPlaylistDto(playlist, { collected: Boolean(fav) }),
    tracks: playlist.tracks
      .filter((t) => t.track.status === 'published' || playlist.ownerId === req.user!.id)
      .map((t) => toTrackDto(t.track, likedSet.has(t.trackId))),
  })
})

/** 收藏公开歌单 */
router.post('/:id/collect', requireAuth, async (req: AuthedRequest, res) => {
  const id = paramId(req)
  if (!id) return fail(res, 40001, '缺少歌单 id')
  const playlist = await prisma.playlist.findUnique({ where: { id } })
  if (!playlist) return fail(res, 40401, '歌单不存在', 404)
  if (playlist.isSystem) return fail(res, 40002, '系统歌单不可收藏', 400)
  if (playlist.ownerId === req.user!.id) return fail(res, 40003, '不能收藏自己的歌单', 400)
  if (!playlist.isPublic && req.user!.role !== 'admin') {
    return fail(res, 40301, '仅可收藏公开歌单', 403)
  }

  await prisma.playlistFavorite.upsert({
    where: {
      userId_playlistId: { userId: req.user!.id, playlistId: playlist.id },
    },
    create: { userId: req.user!.id, playlistId: playlist.id },
    update: {},
  })

  const collectCount = await prisma.playlistFavorite.count({ where: { playlistId: playlist.id } })
  return ok(res, { collected: true, collectCount }, '已收藏')
})

/** 取消收藏 */
router.delete('/:id/collect', requireAuth, async (req: AuthedRequest, res) => {
  const playlistId = paramId(req)
  if (!playlistId) return fail(res, 40001, '缺少歌单 id')
  await prisma.playlistFavorite.deleteMany({
    where: { userId: req.user!.id, playlistId },
  })
  const collectCount = await prisma.playlistFavorite.count({ where: { playlistId } })
  return ok(res, { collected: false, collectCount }, '已取消收藏')
})

/** 收藏者列表 */
router.get('/:id/collectors', requireAuth, async (req: AuthedRequest, res) => {
  const id = paramId(req)
  if (!id) return fail(res, 40001, '缺少歌单 id')
  const playlist = await prisma.playlist.findUnique({ where: { id } })
  if (!playlist) return fail(res, 40401, '歌单不存在', 404)
  if (!(await assertCanViewPlaylist(playlist, req.user!))) {
    return fail(res, 40301, '无权查看', 403)
  }

  const page = Math.max(1, Number(req.query.page) || 1)
  const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 30))
  const where = { playlistId: playlist.id }
  const [total, rows] = await Promise.all([
    prisma.playlistFavorite.count({ where }),
    prisma.playlistFavorite.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        user: { select: { id: true, nickname: true, avatarUrl: true } },
      },
    }),
  ])

  return ok(res, {
    total,
    page,
    pageSize,
    list: rows.map((r) => ({
      userId: r.user.id,
      nickname: r.user.nickname,
      avatarUrl: toPublicUrl(r.user.avatarUrl),
      collectedAt: r.createdAt.toISOString(),
    })),
  })
})

/** 另存为自己的歌单（可复制他人公开歌单 / 自己的歌单） */
router.post('/:id/save-as', requireAuth, async (req: AuthedRequest, res) => {
  const source = await prisma.playlist.findUnique({
    where: { id: req.params.id },
    include: {
      tracks: {
        orderBy: { position: 'asc' },
        include: { track: { select: { id: true, status: true, coverUrl: true } } },
      },
    },
  })
  if (!source) return fail(res, 40401, '歌单不存在', 404)

  const isOwner = source.ownerId === req.user!.id
  const isAdmin = req.user!.role === 'admin'
  if (!isOwner && !source.isPublic && !isAdmin) {
    return fail(res, 40301, '无权另存该歌单', 403)
  }
  if (source.isSystem && !isOwner) {
    return fail(res, 40002, '系统歌单不可另存', 400)
  }

  const parsed = z
    .object({
      name: z.string().min(1).max(40).optional(),
      isPublic: z.boolean().optional(),
    })
    .safeParse(req.body || {})
  if (!parsed.success) return fail(res, 40001, '参数无效')

  const baseName = (parsed.data.name || source.name || '另存歌单').trim().slice(0, 40)
  const name = isOwner && !parsed.data.name ? `${baseName} 副本`.slice(0, 40) : baseName

  const publishedTracks = source.tracks.filter((t) => t.track.status === 'published')
  const playlist = await prisma.playlist.create({
    data: {
      name,
      description: source.description,
      tags: source.tags,
      coverUrl: source.coverUrl,
      isPublic: parsed.data.isPublic ?? false,
      isSystem: false,
      ownerId: req.user!.id,
    },
  })

  if (publishedTracks.length) {
    await prisma.playlistTrack.createMany({
      data: publishedTracks.map((t, i) => ({
        playlistId: playlist.id,
        trackId: t.trackId,
        position: i,
      })),
    })
    if (!playlist.coverUrl) {
      const cover = publishedTracks.find((t) => t.track.coverUrl)?.track.coverUrl
      if (cover) {
        await prisma.playlist.update({
          where: { id: playlist.id },
          data: { coverUrl: cover },
        })
      }
    }
  }

  const full = await prisma.playlist.findUnique({
    where: { id: playlist.id },
    include: {
      _count: { select: { tracks: true } },
      tracks: {
        orderBy: { position: 'asc' },
        take: 1,
        include: { track: { select: { coverUrl: true } } },
      },
    },
  })

  return ok(res, toPlaylistDto(full!), '已另存为自己的歌单')
})

router.put('/:id', requireAuth, async (req: AuthedRequest, res) => {
  const playlist = await prisma.playlist.findUnique({ where: { id: req.params.id } })
  if (!playlist) return fail(res, 40401, '歌单不存在', 404)
  if (playlist.ownerId !== req.user!.id) return fail(res, 40301, '无权修改', 403)
  if (playlist.isSystem) return fail(res, 40002, '系统歌单不可编辑')

  const parsed = z
    .object({
      name: z.string().min(1).max(40),
      description: z.string().max(1000).optional().nullable(),
      tags: z.string().max(200).optional().nullable(),
      isPublic: z.boolean().optional(),
    })
    .safeParse(req.body)
  if (!parsed.success) {
    return fail(res, 40001, '名称不能为空或参数无效')
  }

  const updated = await prisma.playlist.update({
    where: { id: playlist.id },
    data: {
      name: parsed.data.name.trim(),
      description:
        parsed.data.description !== undefined
          ? String(parsed.data.description || '').trim() || null
          : undefined,
      tags:
        parsed.data.tags !== undefined
          ? String(parsed.data.tags || '').trim() || null
          : undefined,
      isPublic: parsed.data.isPublic,
    },
    include: {
      _count: { select: { tracks: true } },
      tracks: {
        orderBy: { position: 'asc' },
        take: 1,
        include: { track: { select: { coverUrl: true } } },
      },
    },
  })
  return ok(res, toPlaylistDto(updated), '已保存')
})

router.post('/:id/cover', requireAuth, (req: AuthedRequest, res) => {
  coverUpload.single('cover')(req, res, async (err) => {
    if (err) {
      return fail(res, 40001, err instanceof Error ? err.message : '上传失败')
    }
    if (!req.file) {
      return fail(res, 40001, '请选择封面图片')
    }
    const relative = path.relative(config.storageRoot, req.file.path).replace(/\\/g, '/')
    try {
      const playlist = await prisma.playlist.findUnique({ where: { id: req.params.id } })
      if (!playlist) {
        try {
          if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path)
        } catch {
          /* ignore */
        }
        return fail(res, 40401, '歌单不存在', 404)
      }
      if (playlist.ownerId !== req.user!.id) {
        try {
          if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path)
        } catch {
          /* ignore */
        }
        return fail(res, 40301, '无权修改', 403)
      }
      if (playlist.isSystem) {
        try {
          if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path)
        } catch {
          /* ignore */
        }
        return fail(res, 40002, '系统歌单不可编辑', 400)
      }

      const updated = await prisma.playlist.update({
        where: { id: playlist.id },
        data: { coverUrl: relative },
        include: {
          _count: { select: { tracks: true } },
          tracks: {
            orderBy: { position: 'asc' },
            take: 1,
            include: { track: { select: { coverUrl: true } } },
          },
        },
      })

      if (playlist.coverUrl && playlist.coverUrl !== relative && playlist.coverUrl.startsWith('playlist-covers/')) {
        try {
          const oldAbs = audioAbsolutePath(playlist.coverUrl)
          if (fs.existsSync(oldAbs)) fs.unlinkSync(oldAbs)
        } catch {
          /* ignore */
        }
      }

      return ok(res, toPlaylistDto(updated), '封面已更新')
    } catch (e) {
      try {
        if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path)
      } catch {
        /* ignore */
      }
      return fail(res, 50001, e instanceof Error ? e.message : '保存失败', 500)
    }
  })
})

router.delete('/:id', requireAuth, async (req: AuthedRequest, res) => {
  const playlist = await prisma.playlist.findUnique({ where: { id: req.params.id } })
  if (!playlist) return fail(res, 40401, '歌单不存在', 404)
  if (playlist.ownerId !== req.user!.id) return fail(res, 40301, '无权删除', 403)
  if (playlist.isSystem) return fail(res, 40002, '系统歌单不可删除')
  await prisma.playlist.delete({ where: { id: playlist.id } })
  return ok(res, true, '已删除')
})

router.post('/:id/tracks', requireAuth, async (req: AuthedRequest, res) => {
  const playlist = await prisma.playlist.findUnique({ where: { id: req.params.id } })
  if (!playlist) return fail(res, 40401, '歌单不存在', 404)
  if (playlist.ownerId !== req.user!.id) return fail(res, 40301, '无权操作', 403)

  const trackId = String(req.body.trackId || '')
  if (!trackId) return fail(res, 40001, '缺少 trackId')

  const track = await prisma.track.findUnique({ where: { id: trackId } })
  if (!track || track.status !== 'published') return fail(res, 40402, '歌曲不存在', 404)

  const exists = await prisma.playlistTrack.findUnique({
    where: { playlistId_trackId: { playlistId: playlist.id, trackId } },
  })
  if (exists) return ok(res, true, '已在歌单中')

  const maxPos = await prisma.playlistTrack.aggregate({
    where: { playlistId: playlist.id },
    _max: { position: true },
  })
  await prisma.playlistTrack.create({
    data: {
      playlistId: playlist.id,
      trackId,
      position: (maxPos._max.position ?? -1) + 1,
    },
  })

  // 若歌单尚无封面，用这首歌封面写入
  if (!playlist.coverUrl && track.coverUrl) {
    await prisma.playlist.update({
      where: { id: playlist.id },
      data: { coverUrl: track.coverUrl },
    })
  }

  return ok(res, true, '已添加')
})

/** 按完整 trackIds 重排歌单曲目 position（须与现有曲目集合一致） */
router.put('/:id/tracks/reorder', requireAuth, async (req: AuthedRequest, res) => {
  const playlist = await prisma.playlist.findUnique({ where: { id: req.params.id } })
  if (!playlist) return fail(res, 40401, '歌单不存在', 404)
  if (playlist.ownerId !== req.user!.id) return fail(res, 40301, '无权操作', 403)

  const rawIds = Array.isArray(req.body?.trackIds) ? (req.body.trackIds as unknown[]) : []
  const trackIds = Array.from(
    new Set(rawIds.filter((id): id is string => typeof id === 'string').map((id) => id.trim()).filter(Boolean)),
  )
  if (!trackIds.length) return fail(res, 40001, '缺少 trackIds')

  const existing = await prisma.playlistTrack.findMany({
    where: { playlistId: playlist.id },
    select: { trackId: true },
  })
  if (trackIds.length !== existing.length) {
    return fail(res, 40002, '排序列表与歌单曲目数量不一致')
  }
  const existingSet = new Set(existing.map((e) => e.trackId))
  if (trackIds.some((id) => !existingSet.has(id))) {
    return fail(res, 40002, '排序列表包含非本歌单曲目')
  }

  await prisma.$transaction(
    trackIds.map((trackId, position) =>
      prisma.playlistTrack.update({
        where: { playlistId_trackId: { playlistId: playlist.id, trackId } },
        data: { position },
      }),
    ),
  )

  return ok(res, true, '已更新排序')
})

router.delete('/:id/tracks/:trackId', requireAuth, async (req: AuthedRequest, res) => {
  const playlist = await prisma.playlist.findUnique({ where: { id: req.params.id } })
  if (!playlist) return fail(res, 40401, '歌单不存在', 404)
  if (playlist.ownerId !== req.user!.id) return fail(res, 40301, '无权操作', 403)

  await prisma.playlistTrack.deleteMany({
    where: { playlistId: playlist.id, trackId: req.params.trackId },
  })
  return ok(res, true, '已移除')
})

export default router
