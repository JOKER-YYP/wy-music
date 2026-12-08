import axios from 'axios'
import type { ApiResponse } from '@wy-music/shared'
import { ElMessage } from 'element-plus'

const API_BASE = import.meta.env.VITE_API_BASE || ''

export const http = axios.create({
  baseURL: API_BASE,
  timeout: 60000,
})

/** 并发 401 只处理一次，避免连弹登录框 */
let handlingUnauthorized = false

function isAuthCredentialRequest(url?: string) {
  const u = String(url || '')
  return /\/api\/auth\/(login|register)(?:\?|$)/.test(u)
}

/** 登录失效：清空用户态并弹出登录窗（跳过账号密码错误的 login/register） */
function handleUnauthorized(requestUrl?: string) {
  if (isAuthCredentialRequest(requestUrl)) return
  if (handlingUnauthorized) return
  handlingUnauthorized = true

  // 动态 import，避免与 stores/user ↔ http 循环依赖
  void Promise.all([import('../stores/user'), import('../stores/ui')])
    .then(([{ useUserStore }, { useUiStore }]) => {
      const user = useUserStore()
      const hadSession = Boolean(user.accessToken || user.user)
      user.logout()
      if (hadSession) {
        useUiStore().openLogin('login')
      }
    })
    .finally(() => {
      window.setTimeout(() => {
        handlingUnauthorized = false
      }, 1200)
    })
}

http.interceptors.request.use((config) => {
  const token = localStorage.getItem('accessToken')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

http.interceptors.response.use(
  (res) => {
    const body = res.data as ApiResponse
    if (body && typeof body.code === 'number' && body.code !== 0) {
      // 业务码也表示未登录/失效时同样重置
      if (body.code === 40101 || body.code === 40102 || body.code === 40103) {
        handleUnauthorized(res.config?.url)
      }
      if (!(res.config as { silent?: boolean }).silent) {
        ElMessage.error(body.message || '请求失败')
      }
      return Promise.reject(body)
    }
    return res
  },
  (err) => {
    if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') {
      return Promise.reject(err)
    }
    const silent = Boolean(err?.config?.silent)
    const msg = err.response?.data?.message || err.message || '网络错误'
    if (err.response?.status === 401) {
      handleUnauthorized(err?.config?.url)
    }
    if (!silent) ElMessage.error(msg)
    return Promise.reject(err)
  },
)

export function mediaUrl(path?: string | null) {
  if (!path) return ''
  if (path.startsWith('http') || path.startsWith('blob:') || path.startsWith('data:')) return path
  // 已是公开路径
  if (path.startsWith('/media/')) return `${API_BASE}${path}`
  // 其它绝对路径（如 /api/...）
  if (path.startsWith('/')) return `${API_BASE}${path}`
  // 相对存储路径：covers/xxx.jpg → /media/covers/xxx.jpg
  return `${API_BASE}/media/${path.replace(/^\/+/, '')}`
}

export function streamUrl(trackId: string) {
  const token = localStorage.getItem('accessToken') || ''
  return `${API_BASE}/api/tracks/${trackId}/stream?token=${encodeURIComponent(token)}`
}
