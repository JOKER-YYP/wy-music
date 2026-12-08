/** 米兔 qqmp3.vip：搜索含 downurl 夸克；试听 api/kw.php */
import type { MusicDetail, MusicSearchHit } from './types.js'
import { scrapeGet, type SitePanDetail } from './scrapeHttp.js'

const API = 'https://api.qqmp3.vip'
const SITE = 'https://www.qqmp3.vip'

function extractQuarkFromDownurl(items: unknown): { url: string; quality: string }[] {
  const out: { url: string; quality: string }[] = []
  const seen = new Set<string>()
  const list = Array.isArray(items) ? items : []
  for (const raw of list) {
    const s = String(raw || '')
    const idx = s.indexOf('http')
    if (idx < 0) continue
    const url = s.slice(idx).trim()
    if (!/^https?:\/\/pan\.quark\.cn/i.test(url) || seen.has(url)) continue
    seen.add(url)
    const quality = s.slice(0, idx).replace(/\$+/g, ' ').trim() || '夸克'
    out.push({ url, quality })
  }
  return out
}

export async function searchMitu(keyword: string, num = 20): Promise<MusicSearchHit[]> {
  const kw = keyword.trim()
  if (!kw) return []
  const { status, body } = await scrapeGet(
    `${API}/api/songs.php?name=${encodeURIComponent(kw)}`,
    { headers: { Referer: `${SITE}/`, Origin: SITE } },
  )
  if (status >= 400) throw new Error(`米兔搜索失败 HTTP ${status}`)
  const json = JSON.parse(body) as { data?: Array<Record<string, unknown>> }
  const list = Array.isArray(json.data) ? json.data : []
  const hits: MusicSearchHit[] = []
  for (const row of list) {
    const id = String(row.rid || row.id || '').trim()
    if (!id) continue
    hits.push({
      source: 'mitu',
      externalId: id,
      name: String(row.name || id).trim() || id,
      artists: [String(row.artist || '未知歌手').trim() || '未知歌手'],
      coverUrl: row.pic != null ? String(row.pic) : null,
      payTag: '网盘',
    })
    if (hits.length >= Math.max(1, Math.min(50, num))) break
  }
  return hits
}

export async function getMituPanDetail(externalId: string): Promise<SitePanDetail> {
  const id = String(externalId || '').trim()
  if (!id) throw new Error('缺少米兔曲目 id')

  // 再搜一次拿 downurl 成本高；直接走试听 + 尝试把 id 当 rid
  let playUrl: string | null = null
  let lyricText: string | null = null
  let name: string | undefined
  let artists: string[] | undefined
  let coverUrl: string | null = null
  const downloads: { url: string; quality: string }[] = []

  try {
    const { status, body } = await scrapeGet(
      `${API}/api/kw.php?rid=${encodeURIComponent(id)}&type=json&level=exhigh&lrc=true`,
      { headers: { Referer: `${SITE}/` } },
    )
    if (status < 400) {
      const j = JSON.parse(body) as {
        data?: { url?: string; lrc?: string; name?: string; artist?: string; pic?: string }
      }
      const u = String(j.data?.url || '').trim()
      if (/^https?:\/\//i.test(u)) playUrl = u
      const lrc = String(j.data?.lrc || '').trim()
      if (lrc && /\[\d{1,2}:\d{2}/.test(lrc)) lyricText = lrc
      if (j.data?.name) name = String(j.data.name)
      if (j.data?.artist) artists = [String(j.data.artist)]
      if (j.data?.pic) coverUrl = String(j.data.pic)
    }
  } catch {
    /* ignore */
  }

  // 用歌名再搜一次以取 downurl（可选增强）
  if (name) {
    try {
      const { status, body } = await scrapeGet(
        `${API}/api/songs.php?name=${encodeURIComponent(name)}`,
        { headers: { Referer: `${SITE}/` } },
      )
      if (status < 400) {
        const json = JSON.parse(body) as { data?: Array<Record<string, unknown>> }
        const row = (json.data || []).find((r) => String(r.rid || '') === id)
        if (row) {
          downloads.push(...extractQuarkFromDownurl(row.downurl))
          if (!coverUrl && row.pic) coverUrl = String(row.pic)
          if (!artists?.length && row.artist) artists = [String(row.artist)]
        }
      }
    } catch {
      /* ignore */
    }
  }

  if (!downloads.length && !playUrl) {
    throw new Error('米兔未返回夸克链接或试听地址')
  }

  return {
    source: 'mitu',
    externalId: id,
    name,
    artists,
    coverUrl,
    lyricText,
    link: SITE,
    playUrl,
    downloads,
  }
}

export async function detailMitu(_id: string): Promise<MusicDetail> {
  throw new Error('米兔高码率需桌面端网盘下载；请走 music-pan-detail')
}
