/**
 * 纯直链源：leedodo / htqyy / yinyueku / xiaobai
 */
import type { MusicDetail, MusicSearchHit } from './types.js'
import {
  absUrl,
  decodeHtml,
  scrapeFormPost,
  scrapeGet,
} from './scrapeHttp.js'

/* ---------- Leedodo ---------- */
export async function searchLeedodo(keyword: string, num = 20): Promise<MusicSearchHit[]> {
  const kw = keyword.trim()
  if (!kw) return []
  const { status, body } = await scrapeGet(
    `https://music.leedodo.com/?s=${encodeURIComponent(kw)}&post_type=post`,
    { headers: { Referer: 'https://music.leedodo.com/' } },
  )
  if (status >= 400) throw new Error(`Leedodo 搜索失败 HTTP ${status}`)
  const hits: MusicSearchHit[] = []
  const seen = new Set<string>()
  const re = /href="(https?:\/\/music\.leedodo\.com\/song\/(\d+)[^"]*|\/song\/(\d+)[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(body))) {
    const id = m[2] || m[3]
    if (!id || seen.has(id)) continue
    seen.add(id)
    const name = decodeHtml(m[4].replace(/<[^>]+>/g, ''))
      .replace(/\s+/g, ' ')
      .trim()
    hits.push({
      source: 'leedodo',
      externalId: id,
      name: name || id,
      artists: ['未知歌手'],
    })
    if (hits.length >= Math.max(1, Math.min(50, num))) break
  }
  return hits
}

export async function detailLeedodo(externalId: string): Promise<MusicDetail> {
  const id = String(externalId || '').trim()
  if (!id) throw new Error('缺少 Leedodo 曲目 id')
  const musicUrl = `https://music.leedodo.com/req/mp3/${id}/`
  const { status, body } = await scrapeGet(`https://music.leedodo.com/song/${id}/`, {
    headers: { Referer: 'https://music.leedodo.com/' },
  })
  let name: string | undefined
  let artists: string[] | undefined
  if (status < 400) {
    const t = body.match(/<h1[^>]*class="[^"]*post_title[^"]*"[^>]*>([\s\S]*?)<\/h1>/i)
    if (t) name = decodeHtml(t[1].replace(/<[^>]+>/g, '')).trim()
  }
  return {
    source: 'leedodo',
    externalId: id,
    name,
    artists,
    musicUrl,
    link: `https://music.leedodo.com/song/${id}/`,
  }
}

/* ---------- HTQYY ---------- */
export async function searchHtqyy(keyword: string, num = 20): Promise<MusicSearchHit[]> {
  const kw = keyword.trim()
  if (!kw) return []
  const { status, body } = await scrapeGet(
    `http://www.htqyy.com/home/search?wd=${encodeURIComponent(kw)}`,
    { headers: { Referer: 'http://www.htqyy.com/', Host: 'www.htqyy.com' } },
  )
  if (status >= 400) throw new Error(`好听轻音乐搜索失败 HTTP ${status}`)
  const hits: MusicSearchHit[] = []
  const seen = new Set<string>()
  // checkbox value + title link
  const items = body.matchAll(
    /<li[^>]*class="[^"]*musicItem[^"]*"[\s\S]*?<\/li>/gi,
  )
  for (const block of items) {
    const html = block[0]
    const idM = html.match(/name="checked"[^>]*value="(\d+)"/i)
    const titleM = html.match(/<span[^>]*class="[^"]*title[^"]*"[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i)
    const artistM = html.match(/<span[^>]*class="[^"]*artistName[^"]*"[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i)
    const id = idM?.[1]
    if (!id || seen.has(id)) continue
    seen.add(id)
    hits.push({
      source: 'htqyy',
      externalId: id,
      name: decodeHtml((titleM?.[2] || '').replace(/<[^>]+>/g, '')).trim() || id,
      artists: [
        decodeHtml((artistM?.[1] || '').replace(/<[^>]+>/g, '')).trim() || '未知歌手',
      ],
    })
    if (hits.length >= Math.max(1, Math.min(50, num))) break
  }
  return hits
}

export async function detailHtqyy(externalId: string): Promise<MusicDetail> {
  const id = String(externalId || '').trim()
  if (!id) throw new Error('缺少好听轻音乐曲目 id')
  const playPage = `http://www.htqyy.com/play/${id}`
  const { status, body } = await scrapeGet(playPage, {
    headers: { Referer: 'http://www.htqyy.com/' },
  })
  if (status >= 400) throw new Error(`好听轻音乐详情失败 HTTP ${status}`)

  const fileHost = body.match(/var\s+fileHost\s*=\s*["']([^"']+)["']/)?.[1]
  const mp3Path = body.match(/var\s+mp3\s*=\s*["']([^"']+)["']/)?.[1]
  let musicUrl = fileHost && mp3Path ? fileHost + mp3Path : ''
  if (!musicUrl) {
    const m = body.match(/fileHost\s*\+\s*mp3/)
    void m
  }
  if (!/^https?:\/\//i.test(musicUrl)) {
    throw new Error('好听轻音乐未解析到播放地址')
  }
  const name = body.match(/PageData\.title\s*=\s*["']([^"']+)["']/)?.[1]
  const artist = body.match(/PageData\.singer\s*=\s*["']([^"']+)["']/)?.[1]
  const cover = body.match(/var\s+imgUrl\s*=\s*["']([^"']+)["']/)?.[1]
  return {
    source: 'htqyy',
    externalId: id,
    name: name ? decodeHtml(name) : undefined,
    artists: artist ? [decodeHtml(artist)] : undefined,
    musicUrl,
    coverUrl: cover || null,
    link: playPage,
  }
}

/* ---------- 音乐酷 ---------- */
/** externalId = id|source|sign */
export async function searchYinyueku(keyword: string, num = 20): Promise<MusicSearchHit[]> {
  const kw = keyword.trim()
  if (!kw) return []
  const { status, body } = await scrapeFormPost(
    'http://yinyueku.cn/api.php?',
    { types: 'search', count: String(Math.min(50, num)), pages: '1', name: kw },
    {
      headers: {
        Origin: 'http://yinyueku.cn',
        Referer: 'http://yinyueku.cn/',
      },
    },
  )
  if (status >= 400) throw new Error(`音乐酷搜索失败 HTTP ${status}`)
  const list = JSON.parse(body) as Array<Record<string, unknown>>
  if (!Array.isArray(list)) return []
  const hits: MusicSearchHit[] = []
  for (const row of list) {
    const id = String(row.id || '').trim()
    const src = String(row.source || '').trim()
    const sign = String(row.sign || '').trim()
    if (!id || !src || !sign) continue
    const artists = Array.isArray(row.artist)
      ? (row.artist as string[]).map(String)
      : [String(row.artist || '未知歌手')]
    hits.push({
      source: 'yinyueku',
      externalId: `${id}|${src}|${sign}`,
      name: String(row.name || id).trim() || id,
      artists: artists.length ? artists : ['未知歌手'],
      album: row.album != null ? String(row.album) : null,
    })
    if (hits.length >= Math.max(1, Math.min(50, num))) break
  }
  return hits
}

export async function detailYinyueku(externalId: string): Promise<MusicDetail> {
  const parts = String(externalId || '').split('|')
  if (parts.length < 3) throw new Error('音乐酷 id 格式错误')
  const [id, src, sign] = parts
  const { status, body } = await scrapeFormPost(
    'http://yinyueku.cn/api.php?',
    { types: 'url', id, source: src, sign },
    { headers: { Origin: 'http://yinyueku.cn', Referer: 'http://yinyueku.cn/' } },
  )
  if (status >= 400) throw new Error(`音乐酷取链失败 HTTP ${status}`)
  const j = JSON.parse(body) as { url?: string }
  const musicUrl = String(j.url || '').trim()
  if (!/^https?:\/\//i.test(musicUrl)) throw new Error('音乐酷未返回播放地址')

  let coverUrl: string | null = null
  let lyricText: string | null = null
  try {
    const pic = await scrapeFormPost(
      'http://yinyueku.cn/api.php?',
      { types: 'pic', id, source: src, song: id, sign },
      { headers: { Origin: 'http://yinyueku.cn', Referer: 'http://yinyueku.cn/' }, timeoutMs: 8_000 },
    )
    if (pic.status < 400) {
      const u = String((JSON.parse(pic.body) as { url?: string }).url || '')
      if (/^https?:\/\//i.test(u)) coverUrl = u
    }
  } catch {
    /* ignore */
  }
  try {
    const lyr = await scrapeFormPost(
      'http://yinyueku.cn/api.php?',
      { types: 'lyric', id, source: src, song: id, sign },
      { headers: { Origin: 'http://yinyueku.cn', Referer: 'http://yinyueku.cn/' }, timeoutMs: 8_000 },
    )
    if (lyr.status < 400) {
      const t = String((JSON.parse(lyr.body) as { lyric?: string }).lyric || '').trim()
      if (t && /\[\d{1,2}:\d{2}/.test(t)) lyricText = t
    }
  } catch {
    /* ignore */
  }

  return {
    source: 'yinyueku',
    externalId,
    musicUrl,
    coverUrl,
    lyricText,
    link: 'http://yinyueku.cn/',
  }
}

/* ---------- 小白音乐 ---------- */
/** externalId = type|songid|urlPath */
export async function searchXiaobai(keyword: string, num = 20): Promise<MusicSearchHit[]> {
  const kw = keyword.trim()
  if (!kw) return []
  const types = ['netease', 'qq', 'kugou', 'kuwo']
  const per = Math.max(3, Math.ceil(Math.min(50, num) / types.length))
  const hits: MusicSearchHit[] = []
  const seen = new Set<string>()

  await Promise.all(
    types.map(async (type) => {
      try {
        const { status, body } = await scrapeFormPost(
          'https://music.90svip.cn/',
          { input: kw, filter: 'name', type, page: 1 },
          {
            headers: {
              Origin: 'https://music.90svip.cn',
              Referer: 'https://music.90svip.cn/',
            },
          },
        )
        if (status >= 400) return
        const j = JSON.parse(body) as { data?: Array<Record<string, unknown>> }
        for (const row of j.data || []) {
          const songid = String(row.songid || '').trim()
          const url = String(row.url || '').trim()
          if (!songid || !url) continue
          const key = `${type}:${songid}`
          if (seen.has(key)) continue
          seen.add(key)
          hits.push({
            source: 'xiaobai',
            externalId: `${type}|${songid}|${encodeURIComponent(url)}`,
            name: String(row.name || songid).trim() || songid,
            artists: [String(row.artist || '未知歌手').replace(/\//g, ', ').trim() || '未知歌手'],
            album: row.album != null ? String(row.album) : null,
            coverUrl: absUrl('https://music.90svip.cn', String(row.cover || '')),
            payTag: type,
          })
        }
      } catch {
        /* ignore single type */
      }
    }),
  )

  return hits.slice(0, Math.max(1, Math.min(50, num || per * types.length)))
}

export async function detailXiaobai(externalId: string): Promise<MusicDetail> {
  const parts = String(externalId || '').split('|')
  if (parts.length < 3) throw new Error('小白音乐 id 格式错误')
  const [type, songid, encUrl] = parts
  const rel = decodeURIComponent(encUrl)
  const musicUrl = absUrl('https://music.90svip.cn', rel)
  if (!musicUrl || !/^https?:\/\//i.test(musicUrl)) {
    throw new Error('小白音乐未返回播放地址')
  }
  return {
    source: 'xiaobai',
    externalId,
    musicUrl,
    link: 'https://music.90svip.cn/',
    quality: type,
  }
  void songid
}
