import type { TrackDto } from '@wy-music/shared'
import { isExternalTrackId, isPanImportSource, parseExternalTrackId } from '@wy-music/shared'
import { ElMessage, ElMessageBox } from 'element-plus'
import { importExternalToLibrary, resolveExternalDetail } from './externalMusic'
import { http, streamUrl } from './http'
import { isElectronApp } from './localUpload'

/** 批量下载策略：全量 / 只补缺文件 / 只补缺词 */
export type BatchDownloadStrategy = 'all' | 'missing_file' | 'missing_lyric'

export type BatchDownloadPlan = {
  dest: 'library' | 'folder'
  strategy: BatchDownloadStrategy
}

async function reportDownloadStat(trackId: string) {
  if (!trackId || trackId.startsWith('local:') || trackId.startsWith('ext:')) return
  try {
    await http.post(`/api/tracks/${trackId}/download-stat`)
  } catch {
    /* 统计失败不阻断下载 */
  }
}

function sanitizeFileName(name: string) {
  return (
    String(name || '未命名')
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120) || '未命名'
  )
}

function guessExtFromUrl(url: string) {
  const clean = url.split('?')[0].toLowerCase()
  const m = clean.match(/\.(mp3|flac|wav|m4a|aac)(?:$|\/)/)
  return m ? `.${m[1]}` : '.mp3'
}

export function suggestedDownloadName(track: TrackDto, ext = '.mp3') {
  const artist = (track.artists || []).filter(Boolean).join('、') || ''
  const base = artist ? `${track.name} - ${artist}` : track.name
  const safe = sanitizeFileName(base)
  return safe.toLowerCase().endsWith(ext.toLowerCase()) ? safe : `${safe}${ext}`
}

export function isExternalTrack(track: TrackDto) {
  return isExternalTrackId(track.id) || Boolean(track.source && track.source !== 'local')
}

/** 外部曲：选曲库 / 自定义；曲库曲：仅自定义 */
export async function pickDownloadMode(
  track: TrackDto,
): Promise<'library' | 'file' | null> {
  if (!isExternalTrack(track)) return 'file'
  try {
    await ElMessageBox.confirm(
      `「${track.name}」\n\n下载到曲库：写入服务器曲库，可在线播放\n自定义路径：保存到本机，可改文件名与位置`,
      '选择下载方式',
      {
        distinguishCancelAndClose: true,
        confirmButtonText: '下载到曲库',
        cancelButtonText: '自定义路径…',
        type: 'info',
        closeOnClickModal: false,
      },
    )
    return 'library'
  } catch (action) {
    if (action === 'cancel') return 'file'
    return null
  }
}

/** 弹出另存为对话框（自定义文件名 + 位置） */
export async function chooseLocalSavePath(track: TrackDto): Promise<string | null> {
  if (!isElectronApp() || !window.wyAPI?.saveAudioFile) {
    throw new Error('请在桌面端使用自定义下载')
  }
  return window.wyAPI.saveAudioFile({
    defaultName: suggestedDownloadName(track, '.mp3'),
    title: '下载到本地',
  })
}

async function resolveDownloadSource(track: TrackDto): Promise<{
  url: string
  lyricText?: string | null
  viaQuark?: boolean
  viaBaidu?: boolean
  fileName?: string | null
}> {
  if (isExternalTrack(track)) {
    const parsed =
      parseExternalTrackId(track.id) ||
      (track.source && track.source !== 'local' && track.externalId
        ? { source: track.source, externalId: track.externalId }
        : null)
    if (!parsed) throw new Error('无法识别外部曲目')
    const detail = await resolveExternalDetail(parsed.source, parsed.externalId)
    if (!detail.musicUrl) throw new Error('未获取到可下载的音频地址')
    return {
      url: detail.musicUrl,
      lyricText: detail.lyricText,
      viaQuark: detail.viaQuark,
      viaBaidu: detail.viaBaidu,
      fileName: detail.fileName,
    }
  }
  if (!localStorage.getItem('accessToken')) {
    throw new Error('请先登录')
  }
  return {
    url: streamUrl(track.id),
    lyricText: track.lyricText,
  }
}

function extFromFileName(name?: string | null) {
  const m = String(name || '')
    .toLowerCase()
    .match(/\.(mp3|flac|wav|m4a|aac)$/)
  return m ? `.${m[1]}` : null
}

/** 若目标扩展名与网盘文件不一致，按实际扩展名改写路径 */
function alignDestExt(destPath: string, preferredExt: string | null) {
  if (!preferredExt) return destPath
  const cur = destPath.match(/\.[^.\\/]+$/)?.[0]?.toLowerCase()
  if (cur === preferredExt) return destPath
  if (/\.(mp3|flac|wav|m4a|aac)$/i.test(destPath)) {
    return destPath.replace(/\.[^.\\/]+$/, preferredExt)
  }
  return `${destPath}${preferredExt}`
}

/** 下载到已选定的本机路径 */
export async function downloadTrackToPath(
  track: TrackDto,
  destPath: string,
): Promise<string> {
  if (!window.wyAPI?.downloadFile) {
    throw new Error('请在桌面端使用自定义下载')
  }
  const source = await resolveDownloadSource(track)
  const preferredExt =
    extFromFileName(source.fileName) || guessExtFromUrl(source.url)
  const finalPath = alignDestExt(destPath, preferredExt)

  if (source.viaQuark) {
    if (!window.wyAPI.quarkDownloadFile) {
      throw new Error('请在桌面端下载下歌吧资源')
    }
    await window.wyAPI.quarkDownloadFile({ url: source.url, destPath: finalPath })
  } else if (source.viaBaidu) {
    if (!window.wyAPI.baiduDownloadFile) {
      throw new Error('请在桌面端下载下歌吧百度资源')
    }
    await window.wyAPI.baiduDownloadFile({ url: source.url, destPath: finalPath })
  } else {
    await window.wyAPI.downloadFile({ url: source.url, destPath: finalPath })
  }

  const lyric = String(source.lyricText || '').trim()
  if (lyric && window.wyAPI.writeTextFile) {
    const lrcPath = finalPath.replace(/\.[^.]+$/, '') + '.lrc'
    try {
      await window.wyAPI.writeTextFile({ path: lrcPath, text: lyric })
    } catch {
      /* 歌词失败不阻断 */
    }
  }
  if (!isExternalTrack(track)) {
    await reportDownloadStat(track.id)
  }
  return finalPath
}

/** 自定义路径：先选位置，再下载（供调用方控制 loading） */
export async function downloadTrackToLocalFile(track: TrackDto): Promise<string | null> {
  const destPath = await chooseLocalSavePath(track)
  if (!destPath) return null
  return downloadTrackToPath(track, destPath)
}

/**
 * 网盘源（下歌吧 / 歌曲宝）：本机用夸克/百度下到临时文件，再上传公共曲库
 */
async function importPanSourceToLibrary(track: TrackDto): Promise<TrackDto> {
  if (
    !window.wyAPI?.getTempDownloadPath ||
    !window.wyAPI?.uploadTrack ||
    !window.wyAPI?.quarkDownloadFile ||
    !window.wyAPI?.baiduDownloadFile
  ) {
    throw new Error('请在桌面端将网盘资源下载到曲库')
  }
  const accessToken = localStorage.getItem('accessToken') || ''
  if (!accessToken) throw new Error('请先登录')

  const source = await resolveDownloadSource(track)
  if (!source.viaQuark && !source.viaBaidu) {
    // 偶发直链，走服务端导入
    return importExternalToLibrary(track)
  }

  const preferredExt =
    extFromFileName(source.fileName) || guessExtFromUrl(source.url) || '.mp3'
  const destPath = await window.wyAPI.getTempDownloadPath(
    suggestedDownloadName(track, preferredExt),
  )

  try {
    if (source.viaQuark) {
      await window.wyAPI.quarkDownloadFile({ url: source.url, destPath })
    } else {
      await window.wyAPI.baiduDownloadFile({ url: source.url, destPath })
    }

    const result = await window.wyAPI.uploadTrack({
      filePath: destPath,
      accessToken,
      apiBase: import.meta.env.VITE_API_BASE || 'http://127.0.0.1:3001',
      fields: {
        name: track.name,
        artists: (track.artists || []).filter(Boolean).join(',') || '未知歌手',
        album: track.album || '',
        lyricText: source.lyricText || track.lyricText || '',
      },
    })
    if (!result.ok || !result.data) {
      throw new Error(result.message || '上传到曲库失败')
    }
    return result.data as TrackDto
  } finally {
    try {
      await window.wyAPI.deleteFile?.(destPath)
    } catch {
      /* ignore */
    }
  }
}

/** 下载到曲库（含下歌吧：先网盘下到临时目录再上传） */
export async function downloadTrackToLibrary(track: TrackDto) {
  if (!isExternalTrack(track)) {
    throw new Error('曲库歌曲请使用自定义路径下载到本地')
  }
  if (!localStorage.getItem('accessToken')) {
    throw new Error('请先登录')
  }
  const imported =
    track.source && isPanImportSource(track.source)
      ? await importPanSourceToLibrary(track)
      : await importExternalToLibrary(track)
  await reportDownloadStat(imported.id)
  ElMessage.success(
    imported.status === 'pending'
      ? `「${imported.name}」已提交审核`
      : `「${imported.name}」已下载到曲库`,
  )
  return imported
}

/** 入库但不弹成功 toast（批量用） */
export async function importTrackToLibraryQuiet(track: TrackDto): Promise<TrackDto> {
  if (!isExternalTrack(track)) {
    throw new Error('非外部曲目')
  }
  if (!localStorage.getItem('accessToken')) {
    throw new Error('请先登录')
  }
  const imported =
    track.source && isPanImportSource(track.source)
      ? await importPanSourceToLibrary(track)
      : await importExternalToLibrary(track)
  await reportDownloadStat(imported.id)
  return imported
}

function joinDirFile(dir: string, fileName: string) {
  const sep = /\\/.test(dir) || /^[a-zA-Z]:/.test(dir) ? '\\' : '/'
  return `${dir.replace(/[\\/]+$/, '')}${sep}${fileName}`
}

/** 批量下载选本机目录 */
export async function selectDownloadFolder(): Promise<string | null> {
  if (!isElectronApp() || !window.wyAPI?.selectFolder || !window.wyAPI?.downloadFile) {
    throw new Error('请在桌面端使用文件夹下载')
  }
  const folder = await window.wyAPI.selectFolder()
  return folder || null
}

/** 在目录内生成不冲突的文件路径（默认「歌名 - 歌手.mp3」） */
export function uniqueDownloadPath(
  folder: string,
  track: TrackDto,
  usedNames: Set<string>,
): string {
  let fileName = suggestedDownloadName(track, '.mp3')
  const lower = fileName.toLowerCase()
  if (usedNames.has(lower)) {
    const dot = fileName.lastIndexOf('.')
    const base = dot > 0 ? fileName.slice(0, dot) : fileName
    const ext = dot > 0 ? fileName.slice(dot) : '.mp3'
    let n = 2
    while (usedNames.has(`${base} (${n})${ext}`.toLowerCase())) n += 1
    fileName = `${base} (${n})${ext}`
  }
  usedNames.add(fileName.toLowerCase())
  return joinDirFile(folder, fileName)
}

/** 批量下载：选曲库或文件夹（文件夹内使用默认文件名，不弹另存为） */
export async function pickBatchDownloadMode(): Promise<'library' | 'folder' | null> {
  try {
    await ElMessageBox.confirm(
      '下载到曲库：写入服务器曲库，可在线播放\n下载到文件夹：保存到本机目录，文件名按默认规则',
      '批量下载方式',
      {
        distinguishCancelAndClose: true,
        confirmButtonText: '下载到曲库',
        cancelButtonText: '下载到文件夹…',
        type: 'info',
        closeOnClickModal: false,
      },
    )
    return 'library'
  } catch (action) {
    if (action === 'cancel') return 'folder'
    return null
  }
}

/**
 * 批量下载计划：先选策略（全量 / 缺文件 / 缺词），再选保存位置。
 * 「只补缺词」固定写入曲库歌词，不再选文件夹。
 */
export async function pickBatchDownloadPlan(
  presetStrategy?: BatchDownloadStrategy,
): Promise<BatchDownloadPlan | null> {
  let strategy: BatchDownloadStrategy = presetStrategy || 'all'

  if (!presetStrategy) {
    try {
      await ElMessageBox.confirm(
        '全部已选：下载勾选的全部结果\n\n也可点「补缺策略」选择只补缺文件 / 只补缺词',
        '批量下载',
        {
          distinguishCancelAndClose: true,
          confirmButtonText: '全部已选',
          cancelButtonText: '补缺策略…',
          type: 'info',
          closeOnClickModal: false,
        },
      )
      strategy = 'all'
    } catch (action) {
      if (action !== 'cancel') return null
      try {
        await ElMessageBox.confirm(
          '只补缺文件：跳过曲库已有，只下缺失音频\n只补缺词：对已入库且缺 LRC 的曲写回歌词',
          '选择补缺策略',
          {
            distinguishCancelAndClose: true,
            confirmButtonText: '只补缺文件',
            cancelButtonText: '只补缺词',
            type: 'info',
            closeOnClickModal: false,
          },
        )
        strategy = 'missing_file'
      } catch (action2) {
        if (action2 === 'cancel') strategy = 'missing_lyric'
        else return null
      }
    }
  }

  if (strategy === 'missing_lyric') {
    return { dest: 'library', strategy }
  }

  const dest = await pickBatchDownloadMode()
  if (!dest) return null
  return { dest, strategy }
}

export type BatchDownloadFailItem = {
  trackId: string
  name: string
  artists: string
  error: string
  /** 批量搜歌清单行（换源用） */
  queryIndex?: number
  /** 失败时所用源 */
  source?: string
}

export type BatchDownloadResult = {
  ok: number
  fail: number
  failures: BatchDownloadFailItem[]
}

function failItem(track: TrackDto, error: unknown): BatchDownloadFailItem {
  const msg =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : String((error as { message?: string })?.message || error || '未知错误')
  return {
    trackId: track.id,
    name: track.name || '未命名',
    artists: (track.artists || []).filter(Boolean).join(' / ') || '—',
    error: msg.slice(0, 200),
    source: track.source && track.source !== 'local' ? String(track.source) : undefined,
  }
}

export type BatchDownloadSignal = { cancelled: boolean }

export async function downloadTracksToLibrary(
  tracks: TrackDto[],
  onProgress?: (done: number, total: number, name: string) => void,
  signal?: BatchDownloadSignal,
): Promise<BatchDownloadResult> {
  let ok = 0
  const failures: BatchDownloadFailItem[] = []
  const total = tracks.length
  for (let i = 0; i < tracks.length; i++) {
    if (signal?.cancelled) break
    const track = tracks[i]
    onProgress?.(i, total, track.name)
    try {
      if (!isExternalTrack(track)) throw new Error('非外部曲目')
      await importTrackToLibraryQuiet(track)
      ok += 1
    } catch (e) {
      failures.push(failItem(track, e))
    }
  }
  onProgress?.(total, total, '')
  return { ok, fail: failures.length, failures }
}

/** 批量下载到文件夹：一次选目录，默认「歌名 - 歌手.mp3」 */
export async function downloadTracksToFolder(
  tracks: TrackDto[],
  onProgress?: (done: number, total: number, name: string) => void,
  signal?: BatchDownloadSignal,
): Promise<BatchDownloadResult & { folder: string | null }> {
  const folder = await selectDownloadFolder()
  if (!folder) return { ok: 0, fail: 0, failures: [], folder: null }

  let ok = 0
  const failures: BatchDownloadFailItem[] = []
  const usedNames = new Set<string>()
  const total = tracks.length

  for (let i = 0; i < tracks.length; i++) {
    if (signal?.cancelled) break
    const track = tracks[i]
    onProgress?.(i, total, track.name)
    try {
      await downloadTrackToPath(track, uniqueDownloadPath(folder, track, usedNames))
      ok += 1
    } catch (e) {
      failures.push(failItem(track, e))
    }
  }
  onProgress?.(total, total, '')
  return { ok, fail: failures.length, failures, folder }
}

// 保留导出，避免未使用告警（扩展名推断可供后续）
export { guessExtFromUrl }
