/**
 * GDStudio music.gdstudio.xyz — 自定义 MD5 签名聚合（仅国内平台）
 */
import { createHash } from 'node:crypto'
import type { MusicDetail, MusicSearchHit } from './types.js'
import { scrapeGet } from './scrapeHttp.js'

const HOST = 'music.gdstudio.xyz'
const BASE = `https://${HOST}`
const API = `${BASE}/api.php`
const VERSION = '2026.09.25'
const ALLOWED = ['netease', 'kuwo', 'tencent', 'joox'] as const

function jsEncodeURIComponent(value: string): string {
  return encodeURIComponent(value)
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29')
    .replace(/\*/g, '%2A')
    .replace(/'/g, '%27')
    .replace(/!/g, '%21')
}

function normalizeVersion(version: string): string {
  return version
    .split('.')
    .map((p) => (p.length === 1 ? p.padStart(2, '0') : p))
    .join('.')
}

/** musicdl gdstudiomd5：标准 MD5 十六进制即可用于签名尾 8 位 */
function makeSign(payload: string, serverTime: string): string {
  const timePrefix = String(serverTime).slice(0, 9)
  const versionText = normalizeVersion(VERSION)
  const msg = `${timePrefix}|${HOST}|${versionText}|${payload}`
  return createHash('md5').update(msg, 'utf8').digest('hex').slice(-8).toUpperCase()
}

async function getServerTime(): Promise<string> {
  try {
    const { status, body } = await scrapeGet(`${BASE}/time`, { timeoutMs: 8_000 })
    if (status < 400 && body.trim()) return body.trim()
  } catch {
    /* ignore */
  }
  return String(Math.floor(Date.now() / 1000))
}

async function signedGet(params: Record<string, string>): Promise<unknown> {
  const idPayload = params.id || params.name || ''
  const s = makeSign(jsEncodeURIComponent(idPayload), await getServerTime())
  const q = new URLSearchParams({ ...params, s }).toString()
  const { status, body } = await scrapeGet(`${API}?${q}`, {
    headers: {
      Referer: `${BASE}/`,
      Origin: BASE,
      'X-Requested-With': 'XMLHttpRequest',
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    },
  })
  if (status >= 400) throw new Error(`GDStudio HTTP ${status}`)
  return JSON.parse(body)
}

export async function searchGdstudio(keyword: string, num = 20): Promise<MusicSearchHit[]> {
  const kw = keyword.trim()
  if (!kw) return []
  const hits: MusicSearchHit[] = []
  const per = Math.max(3, Math.ceil(Math.min(40, num) / ALLOWED.length))

  await Promise.all(
    ALLOWED.map(async (type) => {
      try {
        const data = (await signedGet({
          types: 'search',
          count: String(per),
          source: type,
          name: kw,
          pages: '1',
        })) as Array<Record<string, unknown>> | { data?: Array<Record<string, unknown>> }
        const list = Array.isArray(data) ? data : Array.isArray(data.data) ? data.data : []
        for (const row of list) {
          const songId = String(row.id || '').trim()
          const urlId = String(row.url_id || row.id || '').trim()
          if (!urlId) continue
          const artists = Array.isArray(row.artist)
            ? (row.artist as string[]).map(String)
            : [String(row.artist || '未知歌手')]
          const picId = String(row.pic_id || '')
          const lyricId = String(row.lyric_id || '')
          hits.push({
            source: 'gdstudio',
            externalId: `${type}|${urlId}|${picId}|${lyricId}|${songId}`,
            name: String(row.name || urlId).trim() || urlId,
            artists: artists.length ? artists : ['未知歌手'],
            album: row.album != null ? String(row.album) : null,
            payTag: type,
          })
        }
      } catch {
        /* ignore */
      }
    }),
  )

  return hits.slice(0, Math.max(1, Math.min(50, num)))
}

export async function detailGdstudio(externalId: string): Promise<MusicDetail> {
  const [type, urlId, picId, lyricId] = String(externalId || '').split('|')
  if (!type || !urlId) throw new Error('GDStudio id 格式错误')
  const brs = [320, 192, 128]
  let musicUrl = ''
  for (const br of brs) {
    try {
      const data = (await signedGet({
        types: 'url',
        id: urlId,
        source: type,
        br: String(br),
      })) as { url?: string }
      let u = String(data?.url || '').trim()
      if (u && !/^https?:\/\//i.test(u)) u = new URL(u, BASE).toString()
      if (/^https?:\/\//i.test(u)) {
        musicUrl = u
        break
      }
    } catch {
      /* try next */
    }
  }
  if (!musicUrl) throw new Error('GDStudio 未返回播放地址')

  let coverUrl: string | null = null
  let lyricText: string | null = null
  if (picId) {
    try {
      const pic = (await signedGet({ types: 'pic', id: picId, source: type, size: '300' })) as {
        url?: string
      }
      const u = String(pic?.url || '').trim()
      if (/^https?:\/\//i.test(u)) coverUrl = u
    } catch {
      /* ignore */
    }
  }
  if (lyricId) {
    try {
      const lyr = (await signedGet({ types: 'lyric', id: lyricId, source: type })) as {
        lyric?: string
      }
      const t = String(lyr?.lyric || '').trim()
      if (t && /\[\d/.test(t)) lyricText = t
    } catch {
      /* ignore */
    }
  }

  return {
    source: 'gdstudio',
    externalId,
    musicUrl,
    coverUrl,
    lyricText,
    link: BASE,
    quality: type,
  }
}
