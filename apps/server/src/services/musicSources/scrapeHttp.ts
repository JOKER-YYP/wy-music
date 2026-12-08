/** 第三方站抓取用的轻量 HTTP（IPv4、跟跳、超时） */
import type { IncomingMessage } from 'node:http'
import http from 'node:http'
import https from 'node:https'

export const SCRAPE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'

export type ScrapeRes = { status: number; body: string; url: string; headers: IncomingMessage['headers'] }

export function scrapeGet(
  url: string,
  opts: {
    headers?: Record<string, string>
    timeoutMs?: number
    maxRedirects?: number
    /** 不跟随跳转，用于拿 Location */
    manualRedirect?: boolean
    /** 部分站证书异常（对齐 musicdl verify=False） */
    insecureTLS?: boolean
  } = {},
): Promise<ScrapeRes> {
  const timeoutMs = opts.timeoutMs ?? 20_000
  const maxRedirects = opts.maxRedirects ?? 5
  return new Promise((resolve, reject) => {
    const go = (current: string, left: number) => {
      let parsed: URL
      try {
        parsed = new URL(current)
      } catch (e) {
        reject(e)
        return
      }
      const lib = parsed.protocol === 'https:' ? https : http
      const reqOpts: https.RequestOptions = {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || undefined,
        path: parsed.pathname + parsed.search,
        family: 4,
        headers: {
          'User-Agent': SCRAPE_UA,
          Accept: 'text/html,application/json,application/xhtml+xml,*/*;q=0.8',
          'Accept-Language': 'zh-CN,zh;q=0.9',
          ...(opts.headers || {}),
        },
      }
      if (opts.insecureTLS && parsed.protocol === 'https:') {
        reqOpts.rejectUnauthorized = false
      }
      const req = lib.get(reqOpts, (res: IncomingMessage) => {
        const status = res.statusCode || 0
        const loc = res.headers.location
        if (status >= 300 && status < 400 && loc) {
          if (opts.manualRedirect) {
            res.resume()
            resolve({ status, body: '', url: current, headers: res.headers })
            return
          }
          if (left > 0) {
            res.resume()
            go(new URL(loc, current).toString(), left - 1)
            return
          }
        }
        const chunks: Buffer[] = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => {
          resolve({
            status,
            body: Buffer.concat(chunks).toString('utf8'),
            url: current,
            headers: res.headers,
          })
        })
      })
      req.on('error', reject)
      req.setTimeout(timeoutMs, () => req.destroy(new Error('请求超时')))
    }
    go(url, maxRedirects)
  })
}

export function scrapeFormPost(
  url: string,
  form: Record<string, string | number>,
  opts: { headers?: Record<string, string>; timeoutMs?: number } = {},
): Promise<ScrapeRes> {
  const timeoutMs = opts.timeoutMs ?? 20_000
  const body = new URLSearchParams(
    Object.fromEntries(Object.entries(form).map(([k, v]) => [k, String(v)])),
  ).toString()
  return new Promise((resolve, reject) => {
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch (e) {
      reject(e)
      return
    }
    const lib = parsed.protocol === 'https:' ? https : http
    const req = lib.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || undefined,
        path: parsed.pathname + parsed.search,
        method: 'POST',
        family: 4,
        headers: {
          'User-Agent': SCRAPE_UA,
          Accept: 'application/json,text/plain,*/*',
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(body),
          'X-Requested-With': 'XMLHttpRequest',
          ...(opts.headers || {}),
        },
      },
      (res: IncomingMessage) => {
        const chunks: Buffer[] = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => {
          resolve({
            status: res.statusCode || 0,
            body: Buffer.concat(chunks).toString('utf8'),
            url,
            headers: res.headers,
          })
        })
      },
    )
    req.on('error', reject)
    req.setTimeout(timeoutMs, () => req.destroy(new Error('请求超时')))
    req.write(body)
    req.end()
  })
}

export async function scrapeJson<T = unknown>(
  url: string,
  opts?: Parameters<typeof scrapeGet>[1],
): Promise<T> {
  const { status, body } = await scrapeGet(url, opts)
  if (status >= 400) throw new Error(`外部接口返回 ${status}`)
  const trimmed = body.trim()
  if (!trimmed) throw new Error('外部接口返回为空')
  try {
    return JSON.parse(trimmed) as T
  } catch {
    throw new Error(`外部接口非 JSON：${trimmed.slice(0, 80)}`)
  }
}

export function decodeHtml(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
}

export function absUrl(base: string, u: string | null | undefined): string | null {
  const s = String(u || '')
    .trim()
    .replace(/\\\//g, '/')
  if (!s) return null
  if (s.startsWith('https://')) return s
  if (s.startsWith('http://')) return `https://${s.slice('http://'.length)}`
  if (s.startsWith('//')) return `https:${s}`
  if (s.startsWith('/')) return `${base.replace(/\/$/, '')}${s}`
  try {
    return new URL(s, base).toString()
  } catch {
    return s
  }
}

export function decodeShareLink(raw: string, pwd?: string | null): string | null {
  const s = String(raw || '').trim()
  if (!s) return null
  let url = ''
  if (/^https?:\/\//i.test(s)) url = s
  else {
    try {
      const pad = '='.repeat((4 - (s.length % 4)) % 4)
      url = Buffer.from(s + pad, 'base64').toString('utf8').trim()
    } catch {
      return null
    }
  }
  if (!/^https?:\/\//i.test(url)) return null
  const code = String(pwd || '').trim()
  if (code && /pan\.baidu\.com/i.test(url) && !/[?&#]pwd=/i.test(url)) {
    url += (url.includes('?') ? '&' : '?') + `pwd=${encodeURIComponent(code)}`
  }
  if (code && /pan\.quark\.cn/i.test(url) && !/[?&#]pwd=/i.test(url)) {
    url += (url.includes('?') ? '&' : '?') + `pwd=${encodeURIComponent(code)}`
  }
  return url
}

/** gequbao 系 JSON.parse('\u0022...') 内层还原 */
export function unescapeAppDataPayload(raw: string): string {
  let out = ''
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== '\\' || i + 1 >= raw.length) {
      out += raw[i]
      continue
    }
    const n = raw[i + 1]
    if (n === 'u' && /^[0-9a-fA-F]{4}/.test(raw.slice(i + 2, i + 6))) {
      out += String.fromCharCode(parseInt(raw.slice(i + 2, i + 6), 16))
      i += 5
      continue
    }
    if (n === '\\' || n === '/' || n === "'" || n === '"' || n === 'n' || n === 't' || n === 'r') {
      if (n === 'n') out += '\n'
      else if (n === 't') out += '\t'
      else if (n === 'r') out += '\r'
      else out += n
      i += 1
      continue
    }
    out += raw[i]
  }
  return out
}

export type PanDownloadItem = { url: string; quality: string }

export type SitePanDetail = {
  source: string
  externalId: string
  name?: string
  artists?: string[]
  coverUrl?: string | null
  lyricText?: string | null
  durationMs?: number
  link?: string
  playUrl?: string | null
  downloads: PanDownloadItem[]
}
