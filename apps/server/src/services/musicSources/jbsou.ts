/** 句柄搜 jbsou.cn：需 mk_visit cookie 的聚合直链 */
import http from 'node:http'
import https from 'node:https'
import type { IncomingMessage } from 'node:http'
import type { MusicDetail, MusicSearchHit } from './types.js'
import { absUrl, SCRAPE_UA } from './scrapeHttp.js'

const BASE = 'https://www.jbsou.cn'
const TYPES = ['netease', 'qq', 'kugou', 'kuwo'] as const

function requestOnce(
  url: string,
  opts: {
    method?: 'GET' | 'POST'
    body?: string
    headers?: Record<string, string>
    cookie?: string
  } = {},
): Promise<{ status: number; body: string; setCookie: string[] }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url)
    const lib = parsed.protocol === 'https:' ? https : http
    const req = lib.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || undefined,
        path: parsed.pathname + parsed.search,
        method: opts.method || 'GET',
        family: 4,
        headers: {
          'User-Agent': SCRAPE_UA,
          Accept: 'text/html,application/json,*/*;q=0.8',
          ...(opts.cookie ? { Cookie: opts.cookie } : {}),
          ...(opts.headers || {}),
        },
      },
      (res: IncomingMessage) => {
        const chunks: Buffer[] = []
        const raw = res.headers['set-cookie']
        const setCookie = Array.isArray(raw) ? raw : raw ? [raw] : []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () =>
          resolve({
            status: res.statusCode || 0,
            body: Buffer.concat(chunks).toString('utf8'),
            setCookie,
          }),
        )
      },
    )
    req.on('error', reject)
    req.setTimeout(20_000, () => req.destroy(new Error('句柄搜请求超时')))
    if (opts.body) req.write(opts.body)
    req.end()
  })
}

function pickCookie(setCookie: string[], name: string): string | null {
  for (const line of setCookie) {
    const m = line.match(new RegExp(`(?:^|,\\s*)${name}=([^;]+)`))
    if (m) return m[1]
  }
  return null
}

async function ensureMkVisit(): Promise<string> {
  const r1 = await requestOnce(`${BASE}/`, {
    headers: {
      Accept:
        'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    },
  })
  let mk =
    pickCookie(r1.setCookie, 'mk_visit') ||
    r1.body.match(/document\.cookie\s*=\s*["']mk_visit=([^;"']+)/)?.[1] ||
    null
  if (!mk) throw new Error('句柄搜未拿到 mk_visit')
  const r2 = await requestOnce(`${BASE}/`, {
    cookie: `mk_visit=${mk}`,
    headers: {
      Accept:
        'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    },
  })
  mk = pickCookie(r2.setCookie, 'mk_visit') || mk
  return `mk_visit=${mk}`
}

export async function searchJbsou(keyword: string, num = 20): Promise<MusicSearchHit[]> {
  const kw = keyword.trim()
  if (!kw) return []
  const cookie = await ensureMkVisit()
  const hits: MusicSearchHit[] = []
  const seen = new Set<string>()

  await Promise.all(
    TYPES.map(async (type) => {
      try {
        const body = new URLSearchParams({
          input: kw,
          filter: 'name',
          type,
          page: '1',
        }).toString()
        const { status, body: text } = await requestOnce(`${BASE}/`, {
          method: 'POST',
          body,
          cookie,
          headers: {
            Origin: BASE,
            Referer: `${BASE}/`,
            'X-Requested-With': 'XMLHttpRequest',
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            Accept: 'application/json, text/javascript, */*; q=0.01',
            'Content-Length': String(Buffer.byteLength(body)),
          },
        })
        if (status >= 400) return
        const j = JSON.parse(text) as { data?: Array<Record<string, unknown>> }
        for (const row of j.data || []) {
          const songid = String(row.songid || '').trim()
          const url = String(row.url || '').trim()
          if (!songid || !url) continue
          const key = `${type}:${songid}`
          if (seen.has(key)) continue
          seen.add(key)
          hits.push({
            source: 'jbsou',
            externalId: `${type}|${songid}|${encodeURIComponent(url)}`,
            name: String(row.name || songid).trim() || songid,
            artists: [
              String(row.artist || '未知歌手').replace(/\//g, ', ').trim() || '未知歌手',
            ],
            album: row.album != null ? String(row.album) : null,
            coverUrl: absUrl(BASE, String(row.cover || '')),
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

export async function detailJbsou(externalId: string): Promise<MusicDetail> {
  const parts = String(externalId || '').split('|')
  if (parts.length < 3) throw new Error('句柄搜 id 格式错误')
  const [type, , encUrl] = parts
  const musicUrl = absUrl(BASE, decodeURIComponent(encUrl))
  if (!musicUrl || !/^https?:\/\//i.test(musicUrl)) {
    throw new Error('句柄搜未返回播放地址')
  }
  return {
    source: 'jbsou',
    externalId,
    musicUrl,
    link: BASE,
    quality: type,
  }
}
