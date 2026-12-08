/**
 * 歌曲宝同构站：fangpiw.com（window.appData + common-play-url + 网盘）
 */
import type { MusicSource } from '@wy-music/shared'
import type { MusicDetail, MusicSearchHit } from './types.js'
import {
  absUrl,
  decodeHtml,
  decodeShareLink,
  scrapeFormPost,
  scrapeGet,
  unescapeAppDataPayload,
  type SitePanDetail,
} from './scrapeHttp.js'

type AppData = {
  mp3_id?: number | string
  play_id?: string
  mp3_title?: string
  mp3_author?: string
  mp3_cover?: string
  mp3_duration?: string
  mp3_extra_urls?: { share_link?: string; pwd?: string | null; type?: string }[]
  extra_recommend_wap_url?: string
}

function parseDurationMs(text: string): number | undefined {
  const m = String(text || '')
    .trim()
    .match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return undefined
  return (Number(m[1]) * 60 + Number(m[2])) * 1000
}

function parseAppData(html: string): AppData | null {
  const m = html.match(/window\.appData\s*=\s*JSON\.parse\('((?:\\'|[^'])*)'\);/)
  if (!m) return null
  try {
    return JSON.parse(unescapeAppDataPayload(m[1])) as AppData
  } catch {
    return null
  }
}

function parseLyricFromHtml(html: string): string | null {
  const m = html.match(/id="content-lrc"[^>]*>([\s\S]*?)<\/div>/i)
  if (!m) return null
  let text = m[1]
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
  text = decodeHtml(text).replace(/\r\n/g, '\n').trim()
  if (!text || !/\[\d{1,2}:\d{2}/.test(text)) return null
  return text
}

function parseSearchHtml(html: string, source: MusicSource): MusicSearchHit[] {
  const hits: MusicSearchHit[] = []
  const seen = new Set<string>()
  const re = /href="\/music\/(\d+)"[^>]*title="([^"]+)"/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    const id = m[1]
    if (seen.has(id)) continue
    seen.add(id)
    const title = decodeHtml(m[2] || '')
      .replace(/\s+/g, ' ')
      .trim()
    let name = title || id
    let artists = ['未知歌手']
    const sep = title.indexOf(' - ')
    if (sep > 0) {
      name = title.slice(0, sep).trim() || title
      artists = [title.slice(sep + 3).trim() || '未知歌手']
    }
    hits.push({ source, externalId: id, name, artists, payTag: '网盘' })
  }
  // fangpi 备用：无 title 属性时取文本
  if (!hits.length) {
    const re2 = /href="\/music\/(\d+)"[^>]*>([\s\S]*?)<\/a>/gi
    while ((m = re2.exec(html))) {
      const id = m[1]
      if (seen.has(id)) continue
      seen.add(id)
      const title = decodeHtml(m[2].replace(/<[^>]+>/g, ''))
        .replace(/\s+/g, ' ')
        .trim()
      hits.push({
        source,
        externalId: id,
        name: title || id,
        artists: ['未知歌手'],
        payTag: '网盘',
      })
    }
  }
  return hits
}

export function createFangpiLike(opts: {
  source: MusicSource
  base: string
  label: string
}) {
  const { source, base, label } = opts
  const BASE = base.replace(/\/$/, '')

  async function resolvePlayUrl(playId: string | undefined, musicId: string) {
    const id = String(playId || '').trim()
    if (!id) return null
    try {
      const { status, body } = await scrapeFormPost(
        `${BASE}/member/common-play-url`,
        { id, purpose: 'play' },
        {
          headers: {
            Origin: BASE,
            Referer: `${BASE}/music/${musicId}`,
          },
          timeoutMs: 12_000,
        },
      )
      if (status >= 400) return null
      const json = JSON.parse(body) as { code?: number; data?: { url?: string } }
      const url = String(json?.data?.url || '').trim()
      if (Number(json.code) === 1 && /^https?:\/\//i.test(url)) return url
    } catch {
      /* ignore */
    }
    return null
  }

  async function search(keyword: string, num = 20): Promise<MusicSearchHit[]> {
    const kw = keyword.trim()
    if (!kw) return []
    const { status, body } = await scrapeGet(`${BASE}/s/${encodeURIComponent(kw)}`, {
      headers: { Referer: `${BASE}/` },
    })
    if (status >= 400) throw new Error(`${label}搜索失败 HTTP ${status}`)
    return parseSearchHtml(body, source).slice(0, Math.max(1, Math.min(50, num)))
  }

  async function getPanDetail(externalId: string): Promise<SitePanDetail> {
    const id = String(externalId || '').trim()
    if (!id) throw new Error(`缺少${label}曲目 id`)
    const { status, body } = await scrapeGet(`${BASE}/music/${encodeURIComponent(id)}`, {
      headers: { Referer: `${BASE}/` },
    })
    if (status >= 400) throw new Error(`${label}详情失败 HTTP ${status}`)

    const app = parseAppData(body)
    const downloads: { url: string; quality: string }[] = []
    const seen = new Set<string>()
    const push = (raw: string | undefined, pwd: string | null | undefined, type: string) => {
      const url = decodeShareLink(raw || '', pwd)
      if (!url || seen.has(url)) return
      if (!/pan\.(quark\.cn|baidu\.com)/i.test(url)) return
      seen.add(url)
      downloads.push({ url, quality: type || (/quark/i.test(url) ? '夸克' : '百度') })
    }
    for (const item of app?.mp3_extra_urls || []) {
      push(item.share_link, item.pwd, String(item.type || ''))
    }
    if (app?.extra_recommend_wap_url) push(app.extra_recommend_wap_url, null, '夸克')
    for (const b64 of body.matchAll(/href="\/dp\/([^"]+)"/gi)) {
      push(b64[1], null, '网盘')
    }

    const playUrl = await resolvePlayUrl(app?.play_id, id)
    if (!downloads.length && !playUrl) {
      throw new Error(`${label}未返回夸克/百度分享链接或试听地址`)
    }
    const name = String(app?.mp3_title || '').trim() || undefined
    const author = String(app?.mp3_author || '').trim()
    return {
      source,
      externalId: id,
      name,
      artists: author ? [author] : undefined,
      coverUrl: absUrl(BASE, app?.mp3_cover),
      lyricText: parseLyricFromHtml(body),
      durationMs: parseDurationMs(String(app?.mp3_duration || '')),
      link: `${BASE}/music/${id}`,
      playUrl,
      downloads,
    }
  }

  async function detail(_id: string): Promise<MusicDetail> {
    throw new Error(`${label}音频需在桌面端下载（依赖夸克/百度网盘登录），服务端无法拉取直链`)
  }

  return { search, getPanDetail, detail }
}

const fangpi = createFangpiLike({
  source: 'fangpi',
  base: 'https://www.fangpiw.com',
  label: '放屁音乐',
})

export const searchFangpi = fangpi.search
export const getFangpiPanDetail = fangpi.getPanDetail
export const detailFangpi = fangpi.detail
