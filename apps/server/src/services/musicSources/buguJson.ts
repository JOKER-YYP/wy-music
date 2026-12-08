/**
 * buguyy.top / mgmp3.top：JSON 搜索 + getdown 夸克 + geturl 试听
 */
import type { MusicSource } from '@wy-music/shared'
import type { MusicDetail, MusicSearchHit } from './types.js'
import { scrapeGet, type SitePanDetail } from './scrapeHttp.js'

function extractQuarkUrls(raw: string): string[] {
  const text = String(raw || '')
  const urls = new Set<string>()
  for (const m of text.matchAll(/https?:\/\/pan\.quark\.cn\/s\/[A-Za-z0-9_-]+/gi)) {
    urls.add(m[0])
  }
  // RAR#url / MP3#url
  for (const m of text.matchAll(/(?:RAR|WAV|FLAC|MP3)#(https?:\/\/[^\s#]+)/gi)) {
    if (/pan\.quark\.cn/i.test(m[1])) urls.add(m[1])
  }
  return [...urls]
}

export function createBuguJson(opts: {
  source: MusicSource
  base: string
  label: string
}) {
  const { source, base, label } = opts
  const BASE = base.replace(/\/$/, '')

  async function search(keyword: string, num = 20): Promise<MusicSearchHit[]> {
    const kw = keyword.trim()
    if (!kw) return []
    const { status, body } = await scrapeGet(
      `${BASE}/api/search?keyword=${encodeURIComponent(kw)}`,
      { headers: { Referer: `${BASE}/` }, insecureTLS: true },
    )
    if (status >= 400) throw new Error(`${label}搜索失败 HTTP ${status}`)
    let json: { data?: Array<Record<string, unknown>> }
    try {
      json = JSON.parse(body)
    } catch {
      throw new Error(`${label}搜索返回非 JSON`)
    }
    const list = Array.isArray(json.data) ? json.data : []
    const hits: MusicSearchHit[] = []
    for (const row of list) {
      const id = String(row.id || '').trim()
      if (!id) continue
      hits.push({
        source,
        externalId: id,
        name: String(row.title || row.name || id).trim() || id,
        artists: [String(row.singer || row.artist || '未知歌手').trim() || '未知歌手'],
        album: row.album != null ? String(row.album) : null,
        coverUrl: row.picurl != null ? String(row.picurl) : null,
        payTag: '网盘',
      })
      if (hits.length >= Math.max(1, Math.min(50, num))) break
    }
    return hits
  }

  async function getPanDetail(externalId: string): Promise<SitePanDetail> {
    const id = String(externalId || '').trim()
    if (!id) throw new Error(`缺少${label}曲目 id`)

    const downloads: { url: string; quality: string }[] = []
    let playUrl: string | null = null
    let lyricText: string | null = null
    let name: string | undefined
    let artists: string[] | undefined
    let coverUrl: string | null = null

    try {
      const { status, body } = await scrapeGet(`${BASE}/api/getdown?id=${encodeURIComponent(id)}`, {
        headers: { Referer: `${BASE}/` },
        insecureTLS: true,
      })
      if (status < 400) {
        const j = JSON.parse(body) as { kuakedownurl?: string }
        for (const u of extractQuarkUrls(String(j.kuakedownurl || ''))) {
          downloads.push({ url: u, quality: '夸克' })
        }
      }
    } catch {
      /* ignore */
    }

    try {
      const { status, body } = await scrapeGet(`${BASE}/api/geturl?id=${encodeURIComponent(id)}`, {
        headers: { Referer: `${BASE}/` },
        insecureTLS: true,
      })
      if (status < 400) {
        const j = JSON.parse(body) as {
          url?: string
          lrc?: string
          title?: string
          singer?: string
          picurl?: string
        }
        const u = String(j.url || '').trim()
        if (/^https?:\/\//i.test(u)) playUrl = u
        const lrc = String(j.lrc || '')
          .replace(/<br\s*\/?>/gi, '\n')
          .trim()
        if (lrc && /\[\d{1,2}:\d{2}/.test(lrc)) lyricText = lrc
        if (j.title) name = String(j.title)
        if (j.singer) artists = [String(j.singer)]
        if (j.picurl) coverUrl = String(j.picurl)
      }
    } catch {
      /* ignore */
    }

    if (!downloads.length && !playUrl) {
      throw new Error(`${label}未返回夸克链接或试听地址`)
    }

    return {
      source,
      externalId: id,
      name,
      artists,
      coverUrl,
      lyricText,
      link: `${BASE}/`,
      playUrl,
      downloads,
    }
  }

  async function detail(_id: string): Promise<MusicDetail> {
    throw new Error(`${label}音频需在桌面端下载（依赖夸克网盘登录），服务端无法拉取直链`)
  }

  return { search, getPanDetail, detail }
}

const buguyy = createBuguJson({
  source: 'buguyy',
  base: 'https://buguyy.top',
  label: '布谷音乐',
})

const mgmp3 = createBuguJson({
  source: 'mgmp3',
  base: 'https://www.mgmp3.top',
  label: 'MGMP3',
})

export const searchBuguyy = buguyy.search
export const getBuguyyPanDetail = buguyy.getPanDetail
export const detailBuguyy = buguyy.detail

export const searchMgmp3 = mgmp3.search
export const getMgmp3PanDetail = mgmp3.getPanDetail
export const detailMgmp3 = mgmp3.detail
