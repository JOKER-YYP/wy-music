export type Role = 'user' | 'admin'

export type TrackStatus = 'pending' | 'published' | 'rejected' | 'offline'

export interface ApiResponse<T = unknown> {
  code: number
  message: string
  data: T
}

export interface UserPublic {
  id: string
  account: string
  nickname: string
  avatarUrl?: string | null
  bio?: string | null
  /** unknown | male | female */
  gender?: string | null
  /** YYYY-MM-DD */
  birthday?: string | null
  province?: string | null
  city?: string | null
  role: Role
  createdAt: string
}

/**
 * 外部音乐源（并行搜索）
 * - migu/vkeys/tang/kw：皮卡丘等独立接口
 * - aac_cx / leedodo / htqyy / yinyueku / xiaobai / gdstudio / jbsou：服务端代理直链
 * - gequbao / fangpi / gequhai / gequke / buguyy / mgmp3 / mitu / yinyuedao 等：网盘双通道
 * - kkws / heishan / fivesong / sgogo / xmfwav：夸克网盘
 * - 其余：xm95522 / maicong 聚合（http://www.xm95522.com/mp3/）
 * - xm_migu：聚合站咪咕（与源1 migu 区分，避免 type 冲突）
 */
export type MusicSource =
  | 'migu'
  | 'vkeys'
  | 'tang'
  | 'kw'
  | 'netease'
  | 'qq'
  | 'kugou'
  | 'kuwo'
  | 'baidu'
  | '1ting'
  | 'xm_migu'
  | 'lizhi'
  | 'qingting'
  | 'ximalaya'
  | '5singyc'
  | '5singfc'
  | 'kg'
  /** @deprecated 旧下歌吧统一源，仅兼容历史 track id */
  | 'liumingye'
  /** 下歌吧 · 夸克网盘 */
  | 'liumingye_quark'
  /** 下歌吧 · 百度网盘 */
  | 'liumingye_baidu'
  /** aac.cx（酷我 CDN 直链） */
  | 'aac_cx'
  /** 歌曲宝 gequbao.com（网盘下载） */
  | 'gequbao'
  /** 放屁音乐 fangpiw.com（同歌曲宝结构） */
  | 'fangpi'
  /** 歌曲海 gequhai.com */
  | 'gequhai'
  /** 歌曲客 gequke.com */
  | 'gequke'
  /** buguyy.top（夸克 + 试听） */
  | 'buguyy'
  /** mgmp3.top（夸克 + 试听） */
  | 'mgmp3'
  /** 米兔 qqmp3.vip（夸克 + 酷我试听） */
  | 'mitu'
  /** 音乐岛 1mp3.top */
  | 'yinyuedao'
  /** leedodo 直链 */
  | 'leedodo'
  /** 好听轻音乐 htqyy.com 直链 */
  | 'htqyy'
  /** 音乐酷 yinyueku.cn 直链 */
  | 'yinyueku'
  /** 小白音乐 music.90svip.cn 聚合直链 */
  | 'xiaobai'
  /** sgogo 网盘 */
  | 'sgogo'
  /** xmfwav 网盘/试听 */
  | 'xmfwav'
  /** kkws.cc 夸克网盘 */
  | 'kkws'
  /** 黑山音乐 163cn.cc 夸克 */
  | 'heishan'
  /** 5song.xyz 夸克 */
  | 'fivesong'
  /** GDStudio 聚合直链（限国内平台） */
  | 'gdstudio'
  /** 句柄搜 jbsou.cn 聚合直链 */
  | 'jbsou'

/** 可勾选搜索的音源（不含已废弃的统一「下歌吧」） */
export const MUSIC_SOURCES: MusicSource[] = [
  'migu',
  'vkeys',
  'tang',
  'kw',
  'liumingye_quark',
  'liumingye_baidu',
  'aac_cx',
  'gequbao',
  'fangpi',
  'gequhai',
  'gequke',
  'buguyy',
  'mgmp3',
  'mitu',
  'yinyuedao',
  'leedodo',
  'htqyy',
  'yinyueku',
  'xiaobai',
  'sgogo',
  'xmfwav',
  'kkws',
  'heishan',
  'fivesong',
  'gdstudio',
  'jbsou',
  'netease',
  'qq',
  'kugou',
  'kuwo',
  'baidu',
  '1ting',
  'xm_migu',
  'lizhi',
  'qingting',
  'ximalaya',
  '5singyc',
  '5singfc',
  'kg',
]

export const MUSIC_SOURCE_LABEL: Record<MusicSource, string> = {
  migu: '源1',
  vkeys: '源2',
  tang: '源3',
  kw: '源4',
  liumingye: '下歌吧',
  liumingye_quark: '下歌吧·夸克',
  liumingye_baidu: '下歌吧·百度',
  aac_cx: 'aac.cx',
  gequbao: '歌曲宝',
  fangpi: '放屁音乐',
  gequhai: '歌曲海',
  gequke: '歌曲客',
  buguyy: '布谷音乐',
  mgmp3: 'MGMP3',
  mitu: '米兔',
  yinyuedao: '音乐岛',
  leedodo: 'Leedodo',
  htqyy: '好听轻音乐',
  yinyueku: '音乐酷',
  xiaobai: '小白音乐',
  sgogo: 'Sgogo',
  xmfwav: '寻觅无损',
  kkws: 'KK无损',
  heishan: '黑山音乐',
  fivesong: '5Song',
  gdstudio: 'GDStudio',
  jbsou: '句柄搜',
  netease: '网易',
  qq: 'QQ',
  kugou: '酷狗',
  kuwo: '酷我',
  baidu: '千千',
  '1ting': '一听',
  xm_migu: '咪咕',
  lizhi: '荔枝',
  qingting: '蜻蜓',
  ximalaya: '喜马拉雅',
  '5singyc': '5sing原创',
  '5singfc': '5sing翻唱',
  kg: '全民K歌',
}

export function isLiumingyeSource(source: string): boolean {
  return (
    source === 'liumingye' ||
    source === 'liumingye_quark' ||
    source === 'liumingye_baidu'
  )
}

/** 需本机网盘会话下载后再入库的源（下歌吧 / 歌曲宝系 / 夸克站） */
export const PAN_IMPORT_SOURCES = [
  'liumingye',
  'liumingye_quark',
  'liumingye_baidu',
  'gequbao',
  'fangpi',
  'gequhai',
  'gequke',
  'buguyy',
  'mgmp3',
  'mitu',
  'yinyuedao',
  'sgogo',
  'xmfwav',
  'kkws',
  'heishan',
  'fivesong',
] as const

export function isPanImportSource(source: string): boolean {
  return (PAN_IMPORT_SOURCES as readonly string[]).includes(source)
}

/** 需服务端代理 HTML/JSON 搜索的第三方源（桌面端走 /music-source-search） */
export const SERVER_PROXY_MUSIC_SOURCES = [
  'aac_cx',
  'gequbao',
  'fangpi',
  'gequhai',
  'gequke',
  'buguyy',
  'mgmp3',
  'mitu',
  'yinyuedao',
  'leedodo',
  'htqyy',
  'yinyueku',
  'xiaobai',
  'sgogo',
  'xmfwav',
  'kkws',
  'heishan',
  'fivesong',
  'gdstudio',
  'jbsou',
] as const

export function isServerProxyMusicSource(source: string): boolean {
  return (SERVER_PROXY_MUSIC_SOURCES as readonly string[]).includes(source)
}

/** xm95522 聚合接口承载的源 */
export type XmMusicSource =
  | 'netease'
  | 'qq'
  | 'kugou'
  | 'kuwo'
  | 'baidu'
  | '1ting'
  | 'xm_migu'
  | 'lizhi'
  | 'qingting'
  | 'ximalaya'
  | '5singyc'
  | '5singfc'
  | 'kg'

export const XM_MUSIC_SOURCES: XmMusicSource[] = [
  'netease',
  'qq',
  'kugou',
  'kuwo',
  'baidu',
  '1ting',
  'xm_migu',
  'lizhi',
  'qingting',
  'ximalaya',
  '5singyc',
  '5singfc',
  'kg',
]

/** 内部 MusicSource → xm95522 POST type 字段 */
export const XM_API_TYPE: Record<XmMusicSource, string> = {
  netease: 'netease',
  qq: 'qq',
  kugou: 'kugou',
  kuwo: 'kuwo',
  baidu: 'baidu',
  '1ting': '1ting',
  xm_migu: 'migu',
  lizhi: 'lizhi',
  qingting: 'qingting',
  ximalaya: 'ximalaya',
  '5singyc': '5singyc',
  '5singfc': '5singfc',
  kg: 'kg',
}

export function isXmMusicSource(source: string): source is XmMusicSource {
  return (XM_MUSIC_SOURCES as readonly string[]).includes(source)
}

export function isExternalTrackId(id: string): boolean {
  return id.startsWith('ext:')
}

export function makeExternalTrackId(source: MusicSource, externalId: string): string {
  return `ext:${source}:${encodeURIComponent(String(externalId))}`
}

export function parseExternalTrackId(
  id: string,
): { source: MusicSource; externalId: string } | null {
  if (!isExternalTrackId(id)) return null
  const parts = id.split(':')
  if (parts.length < 3) return null
  const source = parts[1] as MusicSource
  // 含历史 liumingye 统一源，以及当前可勾选源
  if (!(source in MUSIC_SOURCE_LABEL)) return null
  try {
    return { source, externalId: decodeURIComponent(parts.slice(2).join(':')) }
  } catch {
    return { source, externalId: parts.slice(2).join(':') }
  }
}

export interface TrackDto {
  id: string
  name: string
  artists: string[]
  album?: string | null
  durationMs: number
  coverUrl?: string | null
  lyricText?: string | null
  status: TrackStatus
  rejectReason?: string | null
  uploaderId: string
  uploaderNickname?: string
  playCount: number
  /** 下载累计（入库/本地下载上报） */
  downloadCount?: number
  liked?: boolean
  fileSize: number
  mimeType: string
  createdAt: string
  updatedAt: string
  /** 本地曲库为 local / 缺省；外部搜索结果为对应源 */
  source?: 'local' | MusicSource
  /** 外部源内的原始 id（如 song_mid / rid / n） */
  externalId?: string
  /** 付费等提示（仅展示） */
  payTag?: string | null
}

/** 听歌周报 */
export interface WeeklyListeningReport {
  weekStart: string
  weekEnd: string
  rangeLabel: string
  playCount: number
  uniqueTracks: number
  listenMinutes: number
  newLikes: number
  topArtists: Array<{ name: string; playCount: number; trackCount: number }>
  topTracks: Array<{ track: TrackDto; playCount: number }>
  daily: Array<{ date: string; playCount: number }>
  summary: string
}

/** 「因为你听了…」分块 */
export interface BecauseYouListenedSection {
  id: string
  reasonTrackId: string
  reasonTitle: string
  reasonArtists: string[]
  reasonCoverUrl?: string | null
  headline: string
  tracks: TrackDto[]
}

export interface PersonalRadarDto {
  weekly: WeeklyListeningReport
  sections: BecauseYouListenedSection[]
  generatedAt: string
}

export type NotificationChannel = 'dm' | 'comment' | 'mention' | 'notice'

export interface UserNotificationDto {
  id: string
  channel: NotificationChannel | string
  type: string
  title: string
  body: string
  trackId?: string | null
  trackName?: string | null
  actorId?: string | null
  actorNickname?: string | null
  actorAvatarUrl?: string | null
  refId?: string | null
  read: boolean
  createdAt: string
}

export interface PlaylistDto {
  id: string
  name: string
  coverUrl?: string | null
  description?: string | null
  tags?: string | null
  isSystem: boolean
  isPublic: boolean
  /** 运营推荐位 */
  featured?: boolean
  /** 推荐排序（越小越靠前） */
  recommendSort?: number
  ownerId: string
  trackCount?: number
  /** 被收藏次数 */
  collectCount?: number
  /** 当前用户是否已收藏（仅登录态详情/列表可能返回） */
  collected?: boolean
  ownerNickname?: string | null
  ownerAvatar?: string | null
  createdAt: string
}

export interface PlaylistCollectorDto {
  userId: string
  nickname: string
  avatarUrl?: string | null
  collectedAt: string
}

export interface CommentDto {
  id: string
  trackId: string
  content: string
  parentId?: string | null
  likeCount: number
  liked?: boolean
  replyCount?: number
  createdAt: string
  user: {
    id: string
    nickname: string
    avatarUrl?: string | null
  }
}

export interface AuthTokens {
  accessToken: string
  refreshToken: string
  user: UserPublic
}

export interface PageResult<T> {
  list: T[]
  total: number
  page: number
  pageSize: number
}

export interface DashboardRankItem {
  id: string
  name: string
  artists: string[]
  value: number
  coverUrl?: string | null
}

export interface DashboardStats {
  userCount: number
  trackCount: number
  publishedCount: number
  pendingCount: number
  todayUploadCount: number
  todayPlayCount: number
  /** 评论总数（可选，管理端增强） */
  commentCount?: number
  /** 公开歌单数 */
  publicPlaylistCount?: number
  /** 喜欢总数 */
  likeCount?: number
  /** 播放总量（曲库 playCount 汇总） */
  totalPlayCount?: number
  /** 下载总量 */
  totalDownloadCount?: number
  /** 歌单收录关系数 */
  playlistCollectCount?: number
  /** 存储占用字节（按曲库 fileSize 汇总） */
  storageBytes?: number
  /** 近 7 日趋势 */
  trends?: Array<{
    date: string
    uploadCount: number
    playCount: number
  }>
  /** 歌曲状态分布 */
  statusDistribution?: Array<{ status: string; count: number }>
  /** 播放量 TOP */
  topPlays?: DashboardRankItem[]
  /** 喜欢/收藏 TOP */
  topLikes?: DashboardRankItem[]
  /** 下载量 TOP */
  topDownloads?: DashboardRankItem[]
  /** 歌单收录 TOP */
  topCollected?: DashboardRankItem[]
}

export interface BannerDto {
  id: string
  title: string
  imageUrl: string
  linkUrl?: string | null
  sort: number
  enabled: boolean
}

export interface AppSettingsDto {
  uploadNeedReview: boolean
  uploadMaxSizeMb: number
  registerEnabled: boolean
  siteName: string
  siteAnnouncement: string
  storageRoot: string
}

export const AUDIO_MIME_WHITELIST = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/flac',
  'audio/x-flac',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
] as const

export const AUDIO_EXT_WHITELIST = ['.mp3', '.wav', '.flac', '.m4a', '.aac'] as const

/** 单文件上传大小上限（MB），服务端可用环境变量 UPLOAD_MAX_SIZE_MB 覆盖 */
export const UPLOAD_MAX_SIZE_MB = 500


export const DEFAULT_PAGE_SIZE = 20

function cjkCount(s: string): number {
  return (s.match(/[\u4e00-\u9fff]/g) || []).length
}

/** 括号内剧名/推广说明，不是真实歌名：如 (电影《左耳》推广曲) */
function isParenDescription(s: string): boolean {
  const t = (s || '').trim()
  if (!t) return false

  const wrapped = /^[(\uFF08（].+[)\uFF09）]$/u.test(t)
  const inner = wrapped ? t.slice(1, -1).trim() : t
  const descRe =
    /电影|电视剧|网络剧|综艺|动画|推广曲|宣传曲|主题曲|片头曲|片尾曲|插曲|原声|配乐|片头|片尾|同名曲|推广/
  if (wrapped && (descRe.test(inner) || /[《》]/.test(inner))) return true
  if (!wrapped && /^(电影|电视剧|网络剧).{0,24}(主题曲|片头曲|片尾曲|插曲|推广曲|宣传曲)$/u.test(t)) {
    return true
  }
  // 无外层括号但整段像「电影《左耳》推广曲」
  if (!wrapped && descRe.test(t) && /[《》]/.test(t) && cjkCount(t) <= 16 && !/-/.test(t)) {
    return true
  }
  return false
}

/** 去掉末尾剧名说明：美好的昨天-(电影《左耳》推广曲) → 美好的昨天 */
function stripTrailingDescriptions(s: string): string {
  let out = s.trim()
  for (let i = 0; i < 3; i++) {
    const next = out
      .replace(/(?:[-–—－_\s]*)[(\uFF08（][^)\uFF09）]*[)\uFF09）]\s*$/u, '')
      .trim()
    if (next === out) break
    out = next
  }
  return out || s.trim()
}

/** 去掉网易云尾部歌曲数字 ID：-466821 */
function stripTrailingSongId(s: string): string {
  return s.replace(/[-_]\d{5,}\s*$/u, '').replace(/_+$/u, '').trim()
}

/** 去掉下载站杂质：[mqms2] 等 */
function stripPlatformTags(s: string): string {
  return s
    .replace(/\s*\[(mqms\d*|ok|sq|hq|hires?|flac|320|128)\]\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function looksLikeArtistIdToken(s: string): boolean {
  return /^.+[-_]\d{5,}$/.test(s.trim())
}

function artistLikeness(s: string): number {
  let score = 0
  if (isParenDescription(s)) return -100
  if (looksLikeArtistIdToken(s)) score += 80
  if (/^[A-Za-z][A-Za-z0-9_\s.]*$/.test(s) && s.length <= 28) score += 30
  const cjk = cjkCount(s)
  if (cjk >= 1 && cjk <= 4 && s.length <= 8 && !/[《》]/.test(s)) score += 20
  if (/^[A-Za-z0-9]+([\u4e00-\u9fff]+)?$/u.test(s) && s.length <= 16) score += 15
  if (/\b(feat\.?|ft\.?)\b/i.test(s)) score -= 15
  if (/[《》]|主题曲|片尾曲|插曲|片头曲|推广曲/.test(s)) score -= 40
  return score
}

function titleLikeness(s: string): number {
  let score = 0
  // 整段都是「(电影《…》推广曲)」这类说明，绝不能当歌名
  if (isParenDescription(s)) return -80
  if (looksLikeArtistIdToken(s)) score -= 60
  const cjk = cjkCount(s)
  if (cjk >= 2) score += 8 + cjk
  if (cjk >= 4) score += 12
  // 歌名后带副标题加分；纯括号说明已在上方剔除
  if (/主题曲|片尾曲|插曲|片头曲|\(Live\)|\(合唱|\(正式|\(纯歌/i.test(s)) score += 25
  if (/[《》]/.test(s) && !/^[(\uFF08（]/.test(s.trim())) score += 15
  if (/\([^)]+\)|（[^）]+）/.test(s) && !isParenDescription(s)) score += 8
  return score
}

function splitArtistNames(raw: string): string[] {
  return raw
    .split(/[/、,&＆]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function decideOrder(
  left: string,
  right: string,
  spaced: boolean,
): 'artist-title' | 'title-artist' {
  // 无空格 + 两侧短中文：优先「歌名-歌手」（网易云，如 半生雪-是七叔呢）
  if (
    !spaced &&
    cjkCount(left) >= 2 &&
    cjkCount(right) >= 2 &&
    left.length <= 12 &&
    right.length <= 14 &&
    !/[《》]/.test(left) &&
    !/[《》]/.test(right) &&
    !looksLikeArtistIdToken(left) &&
    !looksLikeArtistIdToken(right)
  ) {
    return 'title-artist'
  }

  const scoreArtistLeft = artistLikeness(left) + titleLikeness(right)
  const scoreArtistRight = artistLikeness(right) + titleLikeness(left)

  if (scoreArtistRight > scoreArtistLeft + 2) return 'title-artist'
  if (scoreArtistLeft > scoreArtistRight + 2) return 'artist-title'

  if (spaced) return 'artist-title'
  if (cjkCount(left) > 0 && cjkCount(right) > 0) return 'title-artist'
  return 'artist-title'
}

/** 按无空格 - 拆段：歌名[-描述]-歌手 */
function parseDashParts(raw: string): { name: string; artists: string[] } {
  const parts = raw
    .split('-')
    .map((p) => p.trim())
    .filter(Boolean)
  if (!parts.length) return { name: '未命名', artists: [] }
  if (parts.length === 1) {
    return { name: stripTrailingDescriptions(parts[0]), artists: [] }
  }

  if (parts.length === 2) {
    const [left, right] = parts
    // 歌名-(电影《…》推广曲) ：右侧是说明，不是歌手
    if (isParenDescription(right) && !isParenDescription(left)) {
      return { name: stripTrailingDescriptions(left), artists: [] }
    }
    if (isParenDescription(left) && !isParenDescription(right)) {
      return { name: stripTrailingDescriptions(right), artists: [] }
    }
    if (decideOrder(left, right, false) === 'title-artist') {
      return { name: stripTrailingDescriptions(left), artists: splitArtistNames(right) }
    }
    return { name: stripTrailingDescriptions(right), artists: splitArtistNames(left) }
  }

  // ≥3：末段歌手，首个非说明段为歌名（中间多为剧名/说明）
  const artistPart = parts[parts.length - 1]
  if (isParenDescription(artistPart)) {
    const namePart = parts.find((p) => !isParenDescription(p)) || parts[0]
    return { name: stripTrailingDescriptions(namePart), artists: [] }
  }
  const namePart = parts.slice(0, -1).find((p) => !isParenDescription(p)) || parts[0]
  return {
    name: stripTrailingDescriptions(namePart),
    artists: splitArtistNames(artistPart),
  }
}

/**
 * 从文件名解析歌名/歌手。
 * 支持仅歌名、歌手 - 歌名、歌名-歌手、歌名-歌手-数字ID、歌名-描述-歌手-ID、[mqms2] 等。
 */
export function parseAudioFilename(fileName: string): {
  name: string
  artists: string[]
} {
  let base = fileName.replace(/\.[^.]+$/i, '').trim()
  if (!base) return { name: '未命名', artists: [] }

  base = base.replace(/^\s*[\(\[【]?\d{1,3}[\)\]】]?[\.\-_、\s]+/, '').trim()
  base = stripPlatformTags(base)
  base = stripTrailingSongId(base)

  const spacedMatch = base.match(/^(.+?)\s+[-–—－]\s+(.+)$/u)
  if (spacedMatch) {
    const left = spacedMatch[1].trim()
    let right = stripTrailingSongId(stripPlatformTags(spacedMatch[2].trim()))

    if (isParenDescription(right) && !isParenDescription(left)) {
      return { name: stripTrailingDescriptions(left), artists: [] }
    }
    if (isParenDescription(left) && !isParenDescription(right)) {
      return { name: stripTrailingDescriptions(right), artists: [] }
    }

    // 「被人 - 《…》主题曲-薛之谦」
    if (right.includes('-')) {
      const nested = parseDashParts(right)
      if (nested.artists.length) {
        return { name: stripTrailingDescriptions(left), artists: nested.artists }
      }
      if (nested.name && !isParenDescription(nested.name)) {
        return { name: stripTrailingDescriptions(left), artists: nested.artists }
      }
    }

    if (decideOrder(left, right, true) === 'title-artist') {
      return { name: stripTrailingDescriptions(left), artists: splitArtistNames(right) }
    }
    return { name: stripTrailingDescriptions(right), artists: splitArtistNames(left) }
  }

  if (!/[-–—]/.test(base)) {
    return { name: stripTrailingDescriptions(base), artists: [] }
  }

  return parseDashParts(base.replace(/[–—]/g, '-'))
}

/** 互换歌名与歌手 */
export function swapNameAndArtists(input: {
  name: string
  artists: string[]
}): { name: string; artists: string[] } {
  const artistJoined = (input.artists || []).map((s) => s.trim()).filter(Boolean).join(' / ')
  const name = (input.name || '').trim()
  if (!artistJoined && !name) {
    return { name: input.name || '', artists: [...(input.artists || [])] }
  }
  return {
    name: artistJoined || name,
    artists: name ? [name] : [],
  }
}

/**
 * 修复 ID3 标签「GBK/GB18030 被当成 Latin-1」乱码（如 »Æ»è）；
 * 全是 ? 的视为无效，返回空串以便回退到文件名。
 */
export function repairTagText(input?: string | null): string {
  const raw = (input || '').trim()
  if (!raw) return ''
  if (/^\?+$/.test(raw)) return ''

  const cjk = (raw.match(/[\u4e00-\u9fff]/g) || []).length
  const latin1 = (raw.match(/[\u00c0-\u00ff]/g) || []).length

  if (latin1 === 0) return raw
  if (cjk >= 2 && cjk >= latin1) return raw

  try {
    const bytes = Uint8Array.from(raw, (ch) => ch.charCodeAt(0) & 0xff)
    for (const enc of ['gb18030', 'gbk'] as const) {
      try {
        const decoded = new TextDecoder(enc).decode(bytes).trim()
        if (!decoded) continue
        const dcjk = (decoded.match(/[\u4e00-\u9fff]/g) || []).length
        const dlatin = (decoded.match(/[\u00c0-\u00ff]/g) || []).length
        if (dcjk >= 1 && dcjk > cjk && dlatin <= latin1) return decoded
        if (dcjk >= 2 && dlatin < latin1) return decoded
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }

  if (cjk === 0 && latin1 >= 2) return ''
  return raw
}

/** 合并元数据与文件名解析；优先用标签，缺失/乱码/剧名说明时用文件名补齐 */
export function resolveTrackMeta(input: {
  fileName: string
  title?: string | null
  artists?: string[] | null
  album?: string | null
}): { name: string; artists: string[]; album: string } {
  const fromFile = parseAudioFilename(input.fileName)
  const tagTitle = repairTagText(input.title)
  const tagArtists = (input.artists || []).map((s) => repairTagText(s)).filter(Boolean)
  const tagAlbum = repairTagText(input.album)

  const unknown = (a: string[]) =>
    !a.length || a.every((x) => !x || x === '未知歌手' || x.toLowerCase() === 'unknown')

  const fromTitle =
    tagTitle.includes('-') || tagTitle.includes('–') || tagTitle.includes('—')
      ? parseAudioFilename(`${tagTitle}.mp3`)
      : { name: tagTitle, artists: [] as string[] }

  let artists = !unknown(tagArtists) ? tagArtists : fromFile.artists
  if (unknown(artists) && fromTitle.artists.length) artists = fromTitle.artists

  let name = ''
  // 标签整段是「(电影《…》推广曲)」时不可用，回退文件名
  if (tagTitle && !isParenDescription(tagTitle)) {
    if (fromTitle.name && !isParenDescription(fromTitle.name)) {
      name = fromTitle.name
    } else {
      name = stripTrailingDescriptions(tagTitle) || tagTitle
    }
  } else {
    name = fromFile.name
  }

  if (isParenDescription(name) && fromFile.name && !isParenDescription(fromFile.name)) {
    name = fromFile.name
  }

  // 仍像说明时，尝试用专辑名（部分网易云导出把歌名写在 album）
  if (
    isParenDescription(name) &&
    tagAlbum &&
    !isParenDescription(tagAlbum) &&
    cjkCount(tagAlbum) >= 2
  ) {
    name = tagAlbum
  }

  name = stripTrailingDescriptions(name) || name

  // 文件名能拆出「歌名-说明-歌手」时，优先采用文件名歌名（比错误 ID3 更准）
  if (
    fromFile.name &&
    !isParenDescription(fromFile.name) &&
    fromFile.artists.length &&
    (isParenDescription(tagTitle) || isParenDescription(fromTitle.name) || !tagTitle)
  ) {
    name = fromFile.name
  }

  return {
    name: name || fromFile.name || '未命名',
    artists,
    album: tagAlbum,
  }
}

/** 歌词文本打分：中文多、替换字符少者为优（用于编码探测） */
function scoreLyricText(text: string): number {
  const replacement = (text.match(/\uFFFD/g) || []).length
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length
  const hasLrc = /\[\d{1,2}:\d{2}/.test(text) ? 80 : 0
  const hasMeta = /\[(ti|ar|al|offset):/i.test(text) ? 20 : 0
  const latin1Noise = (text.match(/[\u00c0-\u00ff]/g) || []).length
  return cjk * 3 + hasLrc + hasMeta - replacement * 40 - latin1Noise * 2
}

/**
 * 自动探测歌词编码（UTF-8 / UTF-16 / GBK / GB18030）。
 * 国内很多 .lrc 为 GBK，按 UTF-8 读会变成 � / ÿ 乱码。
 */
export function decodeLyricBytes(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : input

  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3))
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2))
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2))
  }

  const encodings = ['utf-8', 'gb18030', 'gbk'] as const
  let best = ''
  let bestScore = Number.NEGATIVE_INFINITY

  for (const enc of encodings) {
    try {
      const text = new TextDecoder(enc, { fatal: false }).decode(bytes)
      const score = scoreLyricText(text)
      if (score > bestScore) {
        bestScore = score
        best = text
      }
    } catch {
      // 部分运行时可能不支持 gbk 标签，跳过
    }
  }

  return best || new TextDecoder('utf-8').decode(bytes)
}
