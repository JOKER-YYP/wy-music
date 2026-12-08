/**
 * HTML 网盘站：yinyuedao / sgogo / xmfwav / kkws / heishan / fivesong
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

function collectQuark(text: string): string[] {
  const urls = new Set<string>()
  for (const m of String(text || '').matchAll(/https?:\/\/pan\.quark\.cn\/s\/[A-Za-z0-9_-]+(?:\?[^"'<\s]*)?/gi)) {
    urls.add(m[0].replace(/&amp;/g, '&'))
  }
  return [...urls]
}

/* ---------- 音乐岛 ---------- */
export async function searchYinyuedao(keyword: string, num = 20): Promise<MusicSearchHit[]> {
  const kw = keyword.trim()
  if (!kw) return []
  const { status, body } = await scrapeGet(
    `https://1mp3.top/search.html?keyword=${encodeURIComponent(kw)}`,
    { headers: { Referer: 'https://1mp3.top/' } },
  )
  if (status >= 400) throw new Error(`音乐岛搜索失败 HTTP ${status}`)
  const hits: MusicSearchHit[] = []
  const seen = new Set<string>()
  const re = /href="(\/mdetail\/([^"]+))"/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(body))) {
    const token = m[2]
    if (seen.has(token)) continue
    seen.add(token)
    let name = token
    // 尝试从附近取标题
    const around = body.slice(Math.max(0, m.index - 20), m.index + 400)
    const cols = around.match(/<div[^>]*class="[^"]*row[^"]*"[^>]*>([\s\S]*?)<\/div>/i)
    void cols
    hits.push({
      source: 'yinyuedao',
      externalId: token,
      name: decodeHtml(name).slice(0, 80) || token,
      artists: ['未知歌手'],
      payTag: '网盘',
    })
    if (hits.length >= Math.max(1, Math.min(50, num))) break
  }
  // 改进标题：匹配 a>/mdetail/ 块内两列
  if (hits.length) {
    const blockRe =
      /<a[^>]*href="\/mdetail\/([^"]+)"[^>]*>[\s\S]*?<div[^>]*class="[^"]*row[^"]*"[^>]*>\s*<div[^>]*>([\s\S]*?)<\/div>\s*<div[^>]*>([\s\S]*?)<\/div>/gi
    const map = new Map<string, { name: string; artist: string }>()
    while ((m = blockRe.exec(body))) {
      map.set(m[1], {
        name: decodeHtml(m[2].replace(/<[^>]+>/g, '')).trim(),
        artist: decodeHtml(m[3].replace(/<[^>]+>/g, '')).trim(),
      })
    }
    for (const h of hits) {
      const meta = map.get(h.externalId)
      if (meta?.name) h.name = meta.name
      if (meta?.artist) h.artists = [meta.artist]
    }
  }
  return hits
}

export async function getYinyuedaoPanDetail(externalId: string): Promise<SitePanDetail> {
  const token = String(externalId || '').trim()
  if (!token) throw new Error('缺少音乐岛曲目 id')
  const page = `https://1mp3.top/mdetail/${token}`
  const { status, body } = await scrapeGet(page, { headers: { Referer: 'https://1mp3.top/' } })
  if (status >= 400) throw new Error(`音乐岛详情失败 HTTP ${status}`)

  const downloads = collectQuark(body).map((url) => ({ url, quality: '夸克' }))
  let playUrl: string | null = null
  try {
    const { status: st, body: bj } = await scrapeGet(
      `https://1mp3.top/geturl?id=${encodeURIComponent(token)}&quality=exhigh&type=json`,
      { headers: { Referer: page }, timeoutMs: 12_000 },
    )
    if (st < 400) {
      const j = JSON.parse(bj) as { data?: { url?: string } }
      const u = String(j.data?.url || '').trim()
      if (/^https?:\/\//i.test(u)) playUrl = u
    }
  } catch {
    /* ignore */
  }

  if (!downloads.length && !playUrl) throw new Error('音乐岛未返回夸克或试听地址')

  const lyricM = body.match(/id="lrc[^"]*"[^>]*>([\s\S]*?)<\/div>/i)
  const lyricText = lyricM
    ? decodeHtml(lyricM[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).trim()
    : null

  return {
    source: 'yinyuedao',
    externalId: token,
    lyricText: lyricText && /\[\d/.test(lyricText) ? lyricText : null,
    link: page,
    playUrl,
    downloads,
  }
}

/* ---------- Sgogo ---------- */
export async function searchSgogo(keyword: string, num = 20): Promise<MusicSearchHit[]> {
  const kw = keyword.trim()
  if (!kw) return []
  const { status, body } = await scrapeGet(`https://www.sgogo.com/src/${encodeURIComponent(kw)}`, {
    headers: { Referer: 'https://www.sgogo.com/' },
  })
  if (status >= 400) throw new Error(`Sgogo 搜索失败 HTTP ${status}`)
  const hits: MusicSearchHit[] = []
  const seen = new Set<string>()
  const re = /href="(\/song\/(\d+)[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(body))) {
    const id = m[2]
    if (seen.has(id)) continue
    seen.add(id)
    hits.push({
      source: 'sgogo',
      externalId: id,
      name: decodeHtml(m[3].replace(/<[^>]+>/g, '')).trim() || id,
      artists: ['未知歌手'],
      payTag: '网盘',
    })
    if (hits.length >= Math.max(1, Math.min(50, num))) break
  }
  return hits
}

export async function getSgogoPanDetail(externalId: string): Promise<SitePanDetail> {
  const id = String(externalId || '').trim()
  if (!id) throw new Error('缺少 Sgogo 曲目 id')
  const page = `https://www.sgogo.com/song/${id}`
  const { status, body } = await scrapeGet(page, { headers: { Referer: 'https://www.sgogo.com/' } })
  if (status >= 400) throw new Error(`Sgogo 详情失败 HTTP ${status}`)

  const downloads: { url: string; quality: string }[] = []
  const seen = new Set<string>()
  // 下载页跳转
  for (const hm of body.matchAll(/href="([^"]*msdl[^"]*|[^"]*download[^"]*)"/gi)) {
    const href = absUrl('https://www.sgogo.com', hm[1])
    if (!href) continue
    try {
      const r = await scrapeGet(href, {
        headers: { Referer: page },
        timeoutMs: 10_000,
      })
      for (const u of collectQuark(r.body)) {
        if (!seen.has(u)) {
          seen.add(u)
          downloads.push({ url: u, quality: '夸克' })
        }
      }
    } catch {
      /* ignore */
    }
  }
  for (const u of collectQuark(body)) {
    if (!seen.has(u)) {
      seen.add(u)
      downloads.push({ url: u, quality: '夸克' })
    }
  }

  // 试听：页面内 audio src
  const playM = body.match(/<(?:audio|source)[^>]+src=["'](https?:[^"']+)["']/i)
  const playUrl = playM?.[1] || null

  if (!downloads.length && !playUrl) throw new Error('Sgogo 未返回夸克或试听地址')

  const title = body.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]
  return {
    source: 'sgogo',
    externalId: id,
    name: title ? decodeHtml(title.replace(/<[^>]+>/g, '')).trim() : undefined,
    link: page,
    playUrl,
    downloads,
  }
}

/* ---------- xmfwav ---------- */
export async function searchXmfwav(keyword: string, num = 20): Promise<MusicSearchHit[]> {
  const kw = keyword.trim()
  if (!kw) return []
  const { status, body } = await scrapeGet(
    `https://www.xmfwav.com/allsrc/${encodeURIComponent(kw)}?kwd=${encodeURIComponent(kw)}&page=1`,
    { headers: { Referer: 'https://www.xmfwav.com/' } },
  )
  if (status >= 400) throw new Error(`寻觅无损搜索失败 HTTP ${status}`)
  const hits: MusicSearchHit[] = []
  const seen = new Set<string>()
  const re = /href="(\/song\/(\d+)[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(body))) {
    const id = m[2]
    if (seen.has(id)) continue
    seen.add(id)
    hits.push({
      source: 'xmfwav',
      externalId: id,
      name: decodeHtml(m[3].replace(/<[^>]+>/g, '')).trim() || id,
      artists: ['未知歌手'],
      payTag: '网盘',
    })
    if (hits.length >= Math.max(1, Math.min(50, num))) break
  }
  return hits
}

export async function getXmfwavPanDetail(externalId: string): Promise<SitePanDetail> {
  const id = String(externalId || '').trim()
  if (!id) throw new Error('缺少寻觅无损曲目 id')
  const page = `https://www.xmfwav.com/song/${id}`
  const { status, body } = await scrapeGet(page, { headers: { Referer: 'https://www.xmfwav.com/' } })
  if (status >= 400) throw new Error(`寻觅无损详情失败 HTTP ${status}`)

  const downloads: { url: string; quality: string }[] = []
  const seen = new Set<string>()
  for (const hm of body.matchAll(/href=['"]([^'"]*\/msdl\/[^'"]+)['"]/gi)) {
    const href = absUrl('https://www.xmfwav.com', hm[1])
    if (!href) continue
    try {
      const r = await scrapeGet(href, { headers: { Referer: page }, timeoutMs: 10_000 })
      for (const u of collectQuark(r.body.replace(/\\\//g, '/'))) {
        if (!seen.has(u)) {
          seen.add(u)
          downloads.push({ url: u, quality: '夸克' })
        }
      }
    } catch {
      /* ignore */
    }
  }

  const playM = body.match(/<(?:audio|source)[^>]+src=["'](https?:[^"']+)["']/i)
  const playUrl = playM?.[1] || null
  if (!downloads.length && !playUrl) throw new Error('寻觅无损未返回夸克或试听地址')

  return {
    source: 'xmfwav',
    externalId: id,
    link: page,
    playUrl,
    downloads,
  }
}

/* ---------- KKWS ---------- */
export async function searchKkws(keyword: string, num = 20): Promise<MusicSearchHit[]> {
  const kw = keyword.trim()
  if (!kw) return []
  const { status, body } = await scrapeGet(
    `https://www.kkws.cc/search.html?key=${encodeURIComponent(kw)}&page=1`,
    { headers: { Referer: 'https://www.kkws.cc/' } },
  )
  if (status >= 400) throw new Error(`KK无损搜索失败 HTTP ${status}`)
  const hits: MusicSearchHit[] = []
  const seen = new Set<string>()
  for (const li of body.matchAll(/<li[\s\S]*?<\/li>/gi)) {
    const block = li[0]
    const a = block.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*(?:title="([^"]*)")?[^>]*>([\s\S]*?)<\/a>/i)
    if (!a) continue
    const href = absUrl('https://www.kkws.cc', a[1]) || a[1]
    const id = href.split('/').filter(Boolean).pop() || ''
    if (!id || seen.has(id)) continue
    seen.add(id)
    const rawName = decodeHtml((a[2] || a[3] || '').replace(/<[^>]+>/g, '')).replace(/免费下载/g, '').trim()
    const name = rawName.replace(/\s*\[[^\]]+\]\s*/g, ' ').replace(/\s*-\s*\d+(\.\d+)?[KMG]?\s*$/i, '').trim()
    const singer = block.match(/演唱：([^<]+)/)?.[1]?.trim()
    hits.push({
      source: 'kkws',
      externalId: id,
      name: name || id,
      artists: [singer || '未知歌手'],
      payTag: '网盘',
    })
    if (hits.length >= Math.max(1, Math.min(50, num))) break
  }
  return hits
}

export async function getKkwsPanDetail(externalId: string): Promise<SitePanDetail> {
  const id = String(externalId || '').trim()
  if (!id) throw new Error('缺少 KK无损曲目 id')
  const page = id.startsWith('http') ? id : `https://www.kkws.cc/${id}`
  const { status, body } = await scrapeGet(page, { headers: { Referer: 'https://www.kkws.cc/' } })
  if (status >= 400) throw new Error(`KK无损详情失败 HTTP ${status}`)

  const downloads: { url: string; quality: string }[] = []
  const seen = new Set<string>()
  for (const a of body.matchAll(/openModel\(([^)]+)\)/gi)) {
    const args = [...a[1].matchAll(/'([^']*)'/g)].map((x) => x[1])
    if (args.length < 4) continue
    const [downloadId, nameFmt, encUrl, fmt] = args
    try {
      const { status: st, body: bj } = await scrapeGet(
        `https://www.kkws.cc/getdown?url=${encodeURIComponent(encUrl)}&j=1&id=${encodeURIComponent(downloadId)}&title=${encodeURIComponent(nameFmt)}`,
        { headers: { Referer: page }, timeoutMs: 12_000 },
      )
      if (st >= 400) continue
      const j = JSON.parse(bj) as { data?: { decrypted_url?: string } }
      const url = String(j.data?.decrypted_url || '').trim()
      if (/pan\.quark\.cn/i.test(url) && !seen.has(url)) {
        seen.add(url)
        downloads.push({ url, quality: fmt || '夸克' })
      }
    } catch {
      /* ignore */
    }
  }
  for (const u of collectQuark(body)) {
    if (!seen.has(u)) {
      seen.add(u)
      downloads.push({ url: u, quality: '夸克' })
    }
  }
  if (!downloads.length) throw new Error('KK无损未返回夸克链接')

  return {
    source: 'kkws',
    externalId: id,
    link: page,
    downloads,
  }
}

/* ---------- 黑山 ---------- */
export async function searchHeishan(keyword: string, num = 20): Promise<MusicSearchHit[]> {
  const kw = keyword.trim()
  if (!kw) return []
  const { status, body } = await scrapeGet(
    `https://www.163cn.cc/search.html?keyword=${encodeURIComponent(kw)}`,
    { headers: { Referer: 'https://www.163cn.cc/' } },
  )
  if (status >= 400) throw new Error(`黑山音乐搜索失败 HTTP ${status}`)
  const hits: MusicSearchHit[] = []
  const seen = new Set<string>()
  const re = /href="(\/download\/(\d+)\.html[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(body))) {
    const id = m[2]
    if (seen.has(id)) continue
    seen.add(id)
    hits.push({
      source: 'heishan',
      externalId: id,
      name: decodeHtml(m[3].replace(/<[^>]+>/g, '')).trim() || id,
      artists: ['未知歌手'],
      payTag: '网盘',
    })
    if (hits.length >= Math.max(1, Math.min(50, num))) break
  }
  return hits
}

export async function getHeishanPanDetail(externalId: string): Promise<SitePanDetail> {
  const id = String(externalId || '').trim()
  if (!id) throw new Error('缺少黑山曲目 id')
  const downloads: { url: string; quality: string }[] = []
  const seen = new Set<string>()
  for (const t of [0, 1]) {
    try {
      const { status, body } = await scrapeGet(
        `https://www.163cn.cc/download/${id}.html?t=${t}`,
        { headers: { Referer: 'https://www.163cn.cc/' } },
      )
      if (status >= 400) continue
      for (const u of collectQuark(body)) {
        if (!seen.has(u)) {
          seen.add(u)
          downloads.push({ url: u, quality: t === 0 ? '夸克' : '夸克备' })
        }
      }
    } catch {
      /* ignore */
    }
  }
  if (!downloads.length) throw new Error('黑山音乐未返回夸克链接')
  return {
    source: 'heishan',
    externalId: id,
    link: `https://www.163cn.cc/download/${id}.html`,
    downloads,
  }
}

/* ---------- 5song ---------- */
export async function searchFivesong(keyword: string, num = 20): Promise<MusicSearchHit[]> {
  const kw = keyword.trim()
  if (!kw) return []
  const { status, body } = await scrapeGet(
    `https://www.5song.xyz/search.html?keyword=${encodeURIComponent(kw)}`,
    { headers: { Referer: 'https://www.5song.xyz/' } },
  )
  if (status >= 400) throw new Error(`5Song 搜索失败 HTTP ${status}`)
  const hits: MusicSearchHit[] = []
  const seen = new Set<string>()
  const re = /href="(\/play\/(\d+)\.html[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(body))) {
    const id = m[2]
    if (seen.has(id)) continue
    seen.add(id)
    hits.push({
      source: 'fivesong',
      externalId: id,
      name: decodeHtml(m[3].replace(/<[^>]+>/g, '')).trim() || id,
      artists: ['未知歌手'],
      payTag: '网盘',
    })
    if (hits.length >= Math.max(1, Math.min(50, num))) break
  }
  return hits
}

export async function getFivesongPanDetail(externalId: string): Promise<SitePanDetail> {
  const id = String(externalId || '').trim()
  if (!id) throw new Error('缺少 5Song 曲目 id')
  const page = `https://www.5song.xyz/play/${id}.html`
  const { status, body } = await scrapeGet(page, { headers: { Referer: 'https://www.5song.xyz/' } })
  if (status >= 400) throw new Error(`5Song 详情失败 HTTP ${status}`)

  const downloads: { url: string; quality: string }[] = []
  const seen = new Set<string>()
  for (const li of body.matchAll(/<li[^>]*data-t="([^"]*)"[^>]*data-id="([^"]*)"[^>]*>/gi)) {
    const t = li[1]
    const songId = li[2] || id
    try {
      // JSON POST
      const payload = JSON.stringify({ id: songId, terminal: 'pc', t, visitor: '' })
      const { status: st, body: bj } = await new Promise<{ status: number; body: string }>(
        (resolve, reject) => {
          import('node:https').then((https) => {
            const req = https.request(
              {
                hostname: 'www.5song.xyz',
                path: '/play/songdown.php',
                method: 'POST',
                family: 4,
                headers: {
                  'Content-Type': 'application/json',
                  'Content-Length': Buffer.byteLength(payload),
                  'User-Agent':
                    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
                  Referer: page,
                },
              },
              (res) => {
                const chunks: Buffer[] = []
                res.on('data', (c) => chunks.push(c))
                res.on('end', () =>
                  resolve({
                    status: res.statusCode || 0,
                    body: Buffer.concat(chunks).toString('utf8'),
                  }),
                )
              },
            )
            req.on('error', reject)
            req.setTimeout(12_000, () => req.destroy(new Error('超时')))
            req.write(payload)
            req.end()
          })
        },
      )
      if (st >= 400) continue
      const j = JSON.parse(bj) as { code?: number; url?: string }
      const url = String(j.url || '').trim()
      if (Number(j.code) === 200 && /pan\.quark\.cn/i.test(url) && !seen.has(url)) {
        seen.add(url)
        downloads.push({ url, quality: '夸克' })
      }
    } catch {
      /* ignore */
    }
  }
  for (const u of collectQuark(body)) {
    if (!seen.has(u)) {
      seen.add(u)
      downloads.push({ url: u, quality: '夸克' })
    }
  }

  let lyricText: string | null = null
  try {
    const lrc = await scrapeGet(`https://www.5song.xyz/play/lrc.php?id=${encodeURIComponent(id)}`, {
      headers: { Referer: page },
      timeoutMs: 8_000,
    })
    const t = lrc.body.replace(/^\uFEFF/, '').trim()
    if (t && /\[\d/.test(t)) lyricText = t
  } catch {
    /* ignore */
  }

  if (!downloads.length) throw new Error('5Song 未返回夸克链接')
  return {
    source: 'fivesong',
    externalId: id,
    lyricText,
    link: page,
    downloads,
  }
}

export async function detailPanOnly(source: MusicSource, label: string): Promise<MusicDetail> {
  throw new Error(`${label}音频需在桌面端下载（依赖夸克网盘登录），服务端无法拉取直链`)
  void source
}
