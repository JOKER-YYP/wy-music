/**
 * 歌曲海 / 歌曲客：HTML 搜索 + play 页 window 变量（夸克 Base64）+ /api/music 试听
 */
import type { MusicSource } from '@wy-music/shared'
import type { MusicDetail, MusicSearchHit } from './types.js'
import {
  absUrl,
  decodeHtml,
  scrapeFormPost,
  scrapeGet,
  type SitePanDetail,
} from './scrapeHttp.js'

function decodeQuarkPayload(raw: string): string | null {
  const s = String(raw || '').trim()
  if (!s) return null
  if (/^https?:\/\/pan\.quark\.cn/i.test(s)) return s
  try {
    const normalized = s.replace(/#/g, 'H').replace(/%/g, 'S')
    const decoded = Buffer.from(normalized, 'base64').toString('utf8').trim()
    if (/^https?:\/\/pan\.quark\.cn/i.test(decoded)) return decoded
  } catch {
    /* ignore */
  }
  return null
}

function parseSearchTable(html: string, source: MusicSource): MusicSearchHit[] {
  const hits: MusicSearchHit[] = []
  const seen = new Set<string>()
  // /play/123
  const re = /href="(\/play\/(\d+)[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    const id = m[2]
    if (seen.has(id)) continue
    seen.add(id)
    const name = decodeHtml(m[3].replace(/<[^>]+>/g, ''))
      .replace(/\s+/g, ' ')
      .trim()
    hits.push({
      source,
      externalId: id,
      name: name || id,
      artists: ['未知歌手'],
      payTag: '网盘',
    })
  }
  return hits
}

function extractWindowVars(js: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of js.matchAll(/window\.(\w+)\s*=\s*'([^']*)'\s*;/g)) out[m[1]] = m[2]
  for (const m of js.matchAll(/window\.(\w+)\s*=\s*"([^"]*)"\s*;/g)) out[m[1]] = m[2]
  const app = js.match(/window\.appData\s*=\s*(\{[\s\S]*?\})\s*;/)
  if (app) {
    try {
      const obj = JSON.parse(app[1].replace(/'/g, '"')) as Record<string, unknown>
      for (const [k, v] of Object.entries(obj)) {
        if (typeof v === 'string' || typeof v === 'number') out[k] = String(v)
      }
    } catch {
      /* ignore */
    }
  }
  return out
}

function parseLyric(html: string): string | null {
  const m = html.match(/id="content-lrc2"[^>]*>([\s\S]*?)<\/div>/i)
  if (!m) return null
  const text = decodeHtml(
    m[1]
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/\r\n/g, '\n')
    .trim()
  return text && /\[\d{1,2}:\d{2}/.test(text) ? text : null
}

export function createGequHaiKe(opts: {
  source: MusicSource
  base: string
  label: string
  searchPath: (kw: string) => string
}) {
  const { source, base, label, searchPath } = opts
  const BASE = base.replace(/\/$/, '')

  async function search(keyword: string, num = 20): Promise<MusicSearchHit[]> {
    const kw = keyword.trim()
    if (!kw) return []
    const { status, body } = await scrapeGet(searchPath(kw), {
      headers: { Referer: `${BASE}/` },
    })
    if (status >= 400) throw new Error(`${label}搜索失败 HTTP ${status}`)
    return parseSearchTable(body, source).slice(0, Math.max(1, Math.min(50, num)))
  }

  async function getPanDetail(externalId: string): Promise<SitePanDetail> {
    const id = String(externalId || '').trim()
    if (!id) throw new Error(`缺少${label}曲目 id`)
    const { status, body } = await scrapeGet(`${BASE}/play/${encodeURIComponent(id)}`, {
      headers: { Referer: `${BASE}/` },
    })
    if (status >= 400) throw new Error(`${label}详情失败 HTTP ${status}`)

    const vars = extractWindowVars(body)
    const downloads: { url: string; quality: string }[] = []
    const seen = new Set<string>()
    for (const key of ['mp3_extra_url2', 'mp3_extra_url', 'mp3_extra_url_decoded', 'mp3_extra_url2_decoded']) {
      const url = decodeQuarkPayload(vars[key] || '')
      if (url && !seen.has(url)) {
        seen.add(url)
        downloads.push({ url, quality: '夸克' })
      }
    }
    for (const u of body.matchAll(/https?:\/\/pan\.quark\.cn\/s\/[A-Za-z0-9_-]+/gi)) {
      if (!seen.has(u[0])) {
        seen.add(u[0])
        downloads.push({ url: u[0], quality: '夸克' })
      }
    }

    let playUrl: string | null = null
    const playId = String(vars.play_id || id).trim()
    const mp3Type = String(vars.mp3_type || '0')
    if (playId) {
      try {
        const { status: st, body: bj } = await scrapeFormPost(
          `${BASE}/api/music`,
          { id: playId, type: mp3Type },
          {
            headers: {
              Origin: BASE,
              Referer: `${BASE}/play/${id}`,
              'X-Requested-With': 'Http',
              'X-Custom-Header': 'Key',
            },
            timeoutMs: 12_000,
          },
        )
        if (st < 400) {
          const json = JSON.parse(bj) as { data?: { url?: string } }
          const u = String(json?.data?.url || '').trim()
          if (/^https?:\/\//i.test(u)) playUrl = u
        }
      } catch {
        /* ignore */
      }
    }

    if (!downloads.length && !playUrl) {
      throw new Error(`${label}未返回夸克链接或试听地址`)
    }

    const name = String(vars.mp3_title || '').trim() || undefined
    const author = String(vars.mp3_author || '').trim()
    return {
      source,
      externalId: id,
      name,
      artists: author ? [author] : undefined,
      coverUrl: absUrl(BASE, vars.mp3_cover),
      lyricText: parseLyric(body),
      link: `${BASE}/play/${id}`,
      playUrl,
      downloads,
    }
  }

  async function detail(_id: string): Promise<MusicDetail> {
    throw new Error(`${label}音频需在桌面端下载（依赖夸克网盘登录），服务端无法拉取直链`)
  }

  return { search, getPanDetail, detail }
}

const gequhai = createGequHaiKe({
  source: 'gequhai',
  base: 'https://www.gequhai.com',
  label: '歌曲海',
  searchPath: (kw) => `https://www.gequhai.com/s/${encodeURIComponent(kw)}`,
})

const gequke = createGequHaiKe({
  source: 'gequke',
  base: 'https://www.gequke.com',
  label: '歌曲客',
  searchPath: (kw) => `https://www.gequke.com/search?s=${encodeURIComponent(kw)}`,
})

export const searchGequhai = gequhai.search
export const getGequhaiPanDetail = gequhai.getPanDetail
export const detailGequhai = gequhai.detail

export const searchGequke = gequke.search
export const getGequkePanDetail = gequke.getPanDetail
export const detailGequke = gequke.detail
