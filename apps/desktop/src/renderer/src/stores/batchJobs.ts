import { defineStore } from 'pinia'
import { ElMessage } from 'element-plus'
import type { MusicSource, TrackDto } from '@wy-music/shared'
import {
  parseBatchSearchFile,
  runBatchExternalSearch,
  type BatchQueryProgress,
  type BatchQueryRow,
  type BatchSearchHit,
  type MatchConfidence,
} from '../services/batchSearchImport'
import {
  createRunningBatchJob,
  deleteBatchJob,
  finishBatchJob,
  listBatchJobMeta,
  loadBatchJobSnapshot,
  type BatchJobMeta,
} from '../services/batchJobHistory'
import {
  fillMissingLyricsForHits,
  filterHitsMissingFile,
} from '../services/libraryMeta'
import {
  downloadTrackToPath,
  importTrackToLibraryQuiet,
  isExternalTrack,
  pickBatchDownloadPlan,
  selectDownloadFolder,
  uniqueDownloadPath,
  type BatchDownloadFailItem,
  type BatchDownloadStrategy,
} from '../services/trackDownload'
import { notifyBatchJobDone } from '../services/jobNotify'
import { loadSearchSources } from '../services/searchSources'
import { trackHasLyric, type BatchSearchHit } from '../services/batchSearchImport'
import { useUserStore } from './user'
import { useUiStore } from './ui'

const AUTO_FALLBACK_KEY = 'wy-batch-auto-fallback'

function loadAutoFallbackSources(): boolean {
  const raw = localStorage.getItem(AUTO_FALLBACK_KEY)
  if (raw == null) return true
  return raw === '1' || raw === 'true'
}

function saveAutoFallbackSources(on: boolean) {
  localStorage.setItem(AUTO_FALLBACK_KEY, on ? '1' : '0')
}

function errMsg(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  return String((error as { message?: string })?.message || error || '未知错误')
}

function toFailItem(
  track: TrackDto,
  error: unknown,
  extra?: { queryIndex?: number; source?: string },
): BatchDownloadFailItem {
  return {
    trackId: track.id,
    name: track.name || '未命名',
    artists: (track.artists || []).filter(Boolean).join(' / ') || '—',
    error: errMsg(error).slice(0, 200),
    queryIndex: extra?.queryIndex,
    source:
      extra?.source ||
      (track.source && track.source !== 'local' ? String(track.source) : undefined),
  }
}

function isBetterAlt(
  a: BatchSearchHit,
  b: BatchSearchHit,
  priority: string[],
): boolean {
  const aLyric = trackHasLyric(a.track)
  const bLyric = trackHasLyric(b.track)
  if (aLyric !== bLyric) return aLyric
  const aSrc = String(a.track.source || '')
  const bSrc = String(b.track.source || '')
  const ap = priority.indexOf(aSrc)
  const bp = priority.indexOf(bSrc)
  const aRank = ap < 0 ? 999 : ap
  const bRank = bp < 0 ? 999 : bp
  if (aRank !== bRank) return aRank < bRank
  return a.score > b.score
}

function pickBestAltHit(
  allHits: BatchSearchHit[],
  queryIndex: number,
  priority: string[],
  opts?: { excludeTrackIds?: Set<string>; excludeSources?: Set<string> },
): BatchSearchHit | null {
  let candidates = allHits.filter((h) => h.queryIndex === queryIndex)
  if (opts?.excludeTrackIds?.size) {
    candidates = candidates.filter((h) => !opts.excludeTrackIds!.has(h.track.id))
  }
  if (opts?.excludeSources?.size) {
    candidates = candidates.filter(
      (h) => !opts.excludeSources!.has(String(h.track.source || '')),
    )
  }
  if (!candidates.length) return null
  const exact = candidates.filter((h) => h.exactMatch)
  const pool = exact.length ? exact : candidates
  let best: BatchSearchHit | null = null
  for (const h of pool) {
    if (!best || isBetterAlt(h, best, priority)) best = h
  }
  return best
}

function enrichFailures(
  failures: BatchDownloadFailItem[],
  selectedHits: BatchSearchHit[],
): BatchDownloadFailItem[] {
  const byId = new Map(selectedHits.map((h) => [h.track.id, h]))
  return failures.map((f) => {
    const hit = byId.get(f.trackId)
    return {
      ...f,
      queryIndex: hit?.queryIndex ?? f.queryIndex,
      source: hit ? String(hit.track.source || '') : f.source,
    }
  })
}

export type ConfidenceFilter = 'all' | 'high' | 'high_medium'

export const useBatchJobsStore = defineStore('batchJobs', {
  state: () => ({
    queries: [] as BatchQueryRow[],
    hits: [] as BatchSearchHit[],
    selectedKeys: [] as string[],
    searching: false,
    downloading: false,
    downloadTip: '',
    failList: [] as BatchDownloadFailItem[],
    progress: { total: 0, done: 0 } as BatchQueryProgress,
    enabledSources: loadSearchSources() as MusicSource[],
    /** 下载失败时自动换其它源重试，默认开启 */
    autoFallbackSources: loadAutoFallbackSources(),
    selectMode: 'first' as 'all' | 'first',
    exactOnly: true,
    /** 置信度筛选：全部 / 仅高 / 高+中 */
    confidenceFilter: 'all' as ConfidenceFilter,
    filterSource: null as string | null,
    pickedSources: [] as string[],
    hideUnmatched: false,
    page: 1,
    pageSize: 100,
    /** 当前搜索任务 id（任务中心） */
    currentJobId: null as string | null,
    jobHistory: listBatchJobMeta() as BatchJobMeta[],
    /** 内部取消标记（非响应式对象，避免被代理） */
    _searchCancel: { cancelled: false } as { cancelled: boolean },
    _downloadCancel: { cancelled: false } as { cancelled: boolean },
    _pendingHits: [] as BatchSearchHit[],
    _flushTimer: null as ReturnType<typeof setTimeout> | null,
    _searchToken: 0,
    _downloadToken: 0,
  }),
  getters: {
    selectedKeySet(state): Set<string> {
      return new Set(state.selectedKeys)
    },
    selectedCount(state): number {
      return state.selectedKeys.length
    },
    progressPct(state): number {
      if (!state.progress.total) return 0
      return Math.min(100, Math.round((state.progress.done / state.progress.total) * 100))
    },
    isBusy(state): boolean {
      return state.searching || state.downloading
    },
    busyLabel(state): string {
      if (state.searching) {
        const p = state.progress
        return `批量搜索中 ${p.done}/${p.total}${p.current ? ` · ${p.current}` : ''}`
      }
      if (state.downloading) {
        return state.downloadTip || '批量下载中…'
      }
      return ''
    },
    confidenceCounts(state): Record<MatchConfidence | 'all', number> {
      let high = 0
      let medium = 0
      let low = 0
      for (const h of state.hits) {
        if (h.confidence === 'high') high += 1
        else if (h.confidence === 'medium') medium += 1
        else low += 1
      }
      return { all: state.hits.length, high, medium, low }
    },
  },
  actions: {
    refreshJobHistory() {
      this.jobHistory = listBatchJobMeta()
    },

    setEnabledSources(list: MusicSource[]) {
      this.enabledSources = list
    },
    setAutoFallbackSources(on: boolean) {
      this.autoFallbackSources = on
      saveAutoFallbackSources(on)
    },
    sourcePriorityList(): string[] {
      if (this.pickedSources.length) return [...this.pickedSources]
      const seen = new Set<string>()
      const list: string[] = []
      for (const s of this.enabledSources) {
        if (!seen.has(s)) {
          seen.add(s)
          list.push(s)
        }
      }
      for (const h of this.hits) {
        const src = String(h.track.source || '')
        if (src && !seen.has(src)) {
          seen.add(src)
          list.push(src)
        }
      }
      return list
    },
    async downloadHitsWithFallback(opts: {
      hits: BatchSearchHit[]
      dest: 'library' | 'folder'
      autoFallback: boolean
      onProgress?: (done: number, total: number, tip: string) => void
      signal?: { cancelled: boolean }
    }): Promise<{ ok: number; fail: number; failures: BatchDownloadFailItem[]; folder: string | null }> {
      const { hits, dest, autoFallback, onProgress, signal } = opts
      let folder: string | null = null
      if (dest === 'folder') {
        folder = await selectDownloadFolder()
        if (!folder) return { ok: 0, fail: 0, failures: [], folder: null }
      }

      const priority = this.sourcePriorityList()
      const usedNames = new Set<string>()
      let ok = 0
      const failures: BatchDownloadFailItem[] = []
      const total = hits.length

      for (let i = 0; i < hits.length; i++) {
        if (signal?.cancelled) break
        const primary = hits[i]
        const triedIds = new Set<string>()
        const triedSources = new Set<string>()
        let current: BatchSearchHit | null = primary
        let lastError: unknown
        let lastTrack = primary.track
        let attempt = 0

        while (current) {
          if (signal?.cancelled) break
          attempt += 1
          const track = current.track
          lastTrack = track
          const src = String(track.source || '')
          triedIds.add(track.id)
          if (src) triedSources.add(src)

          const tipName =
            attempt > 1
              ? `${track.name || ''}（换源重试 ${src || '未知源'}）`
              : track.name || ''
          onProgress?.(i, total, tipName)

          try {
            if (dest === 'library') {
              if (!isExternalTrack(track)) throw new Error('非外部曲目')
              await importTrackToLibraryQuiet(track)
            } else {
              await downloadTrackToPath(
                track,
                uniqueDownloadPath(folder!, track, usedNames),
              )
            }
            ok += 1
            lastError = null
            break
          } catch (e) {
            lastError = e
            if (!autoFallback) break
            current = pickBestAltHit(this.hits, primary.queryIndex, priority, {
              excludeTrackIds: triedIds,
              excludeSources: triedSources,
            })
          }
        }

        if (lastError && !signal?.cancelled) {
          failures.push(
            toFailItem(lastTrack, lastError, {
              queryIndex: primary.queryIndex,
              source:
                lastTrack.source && lastTrack.source !== 'local'
                  ? String(lastTrack.source)
                  : undefined,
            }),
          )
        }
      }

      onProgress?.(total, total, '')
      return { ok, fail: failures.length, failures, folder }
    },

    setSelectedKeys(keys: Iterable<string>) {
      this.selectedKeys = [...new Set(keys)]
    },

    patchSelectedKeys(mutator: (set: Set<string>) => void) {
      const next = new Set(this.selectedKeys)
      mutator(next)
      this.selectedKeys = [...next]
    },

    cancelSearch() {
      this._searchCancel.cancelled = true
    },

    cancelDownload() {
      this._downloadCancel.cancelled = true
    },

    clearResults() {
      if (this.searching || this.downloading) {
        ElMessage.warning('任务进行中，请先取消或等待完成')
        return
      }
      this.flushPendingHits()
      this.hits = []
      this.queries = []
      this.selectedKeys = []
      this.downloadTip = ''
      this.failList = []
      this.page = 1
      this.filterSource = null
      this.pickedSources = []
      this.selectMode = 'first'
      this.exactOnly = true
      this.confidenceFilter = 'all'
      this.hideUnmatched = false
      this.progress = { total: 0, done: 0 }
      this.currentJobId = null
    },

    flushPendingHits() {
      if (this._flushTimer) {
        clearTimeout(this._flushTimer)
        this._flushTimer = null
      }
      if (!this._pendingHits.length) return
      const chunk = this._pendingHits
      this._pendingHits = []
      this.hits = this.hits.concat(chunk)
    },

    queueHits(chunk: BatchSearchHit[]) {
      if (!chunk.length) return
      this._pendingHits.push(...chunk)
      if (this._flushTimer) return
      this._flushTimer = setTimeout(() => {
        this._flushTimer = null
        this.flushPendingHits()
      }, 400)
    },

    /** 从任务中心恢复历史结果 */
    restoreJob(id: string): boolean {
      if (this.searching || this.downloading) {
        ElMessage.warning('当前有任务进行中，请先完成或取消')
        return false
      }
      const snap = loadBatchJobSnapshot(id)
      if (!snap) {
        ElMessage.warning('该任务没有可恢复的结果快照')
        return false
      }
      this.flushPendingHits()
      this.queries = snap.queries
      this.hits = snap.hits
      this.selectedKeys = []
      this.failList = []
      this.page = 1
      this.filterSource = null
      this.pickedSources = []
      this.hideUnmatched = false
      this.confidenceFilter = 'all'
      this.exactOnly = true
      this.selectMode = 'first'
      this.progress = { total: snap.queries.length, done: snap.queries.length }
      this.currentJobId = id
      this.refreshJobHistory()
      ElMessage.success(`已恢复任务结果：${snap.hits.length} 首`)
      return true
    },

    removeJob(id: string) {
      deleteBatchJob(id)
      if (this.currentJobId === id) this.currentJobId = null
      this.refreshJobHistory()
    },

    /** 从 Excel 文件启动批量搜索（可切页继续） */
    async startSearchFromFile(file: File) {
      if (this.searching) {
        ElMessage.warning('已有搜索任务在进行中')
        return
      }
      if (this.downloading) {
        ElMessage.warning('下载进行中，请稍后再搜')
        return
      }

      const rows = await parseBatchSearchFile(file)
      this.queries = rows
      this.hits = []
      this._pendingHits = []
      if (this._flushTimer) {
        clearTimeout(this._flushTimer)
        this._flushTimer = null
      }
      this.selectedKeys = []
      this.failList = []
      this.page = 1
      this.filterSource = null
      this.pickedSources = []
      this.hideUnmatched = false
      this.confidenceFilter = 'all'
      this._searchCancel = { cancelled: false }
      this.searching = true
      this.progress = { total: rows.length, done: 0 }
      const token = ++this._searchToken

      const job = createRunningBatchJob({
        name: file.name || `批量搜歌 ${new Date().toLocaleString()}`,
        queryCount: rows.length,
      })
      this.currentJobId = job.id
      this.refreshJobHistory()

      if (rows.length > 50) {
        ElMessage.info(`共 ${rows.length} 条，可切换其它页面，完成后来「通知」或「任务中心」查看`)
      } else {
        ElMessage.info('搜索已开始，可切换页面，完成后会通知你')
      }

      try {
        const list = await runBatchExternalSearch(rows, {
          perSource: 3,
          pageSize: 20,
          sources: [...this.enabledSources],
          onProgress: (p) => {
            if (token !== this._searchToken) return
            this.progress = { ...p }
          },
          onHits: (chunk) => {
            if (token !== this._searchToken) return
            this.queueHits(chunk)
          },
          signal: this._searchCancel,
        })
        if (token !== this._searchToken) return
        this.flushPendingHits()
        this.hits = list

        const cancelled = this._searchCancel.cancelled
        const exactCount = list.filter((h) => h.exactMatch).length
        finishBatchJob({
          id: job.id,
          status: cancelled ? 'cancelled' : 'done',
          queries: rows,
          hits: list,
        })
        this.refreshJobHistory()

        if (cancelled) {
          ElMessage.info(`已取消，当前得到 ${list.length} 首`)
        } else if (!list.length) {
          ElMessage.warning('未搜索到匹配结果')
          void notifyBatchJobDone({
            kind: 'batch_search_done',
            title: '批量搜歌完成',
            body: `清单 ${rows.length} 条，未搜索到匹配结果。点击返回。`,
          })
        } else {
          void notifyBatchJobDone({
            kind: 'batch_search_done',
            title: '批量搜歌完成',
            body: `清单 ${rows.length} 条 · 候选 ${list.length} 首 · 完全匹配约 ${exactCount} 首。点击查看结果。`,
          })
        }
      } catch (e: any) {
        if (token !== this._searchToken) return
        finishBatchJob({
          id: job.id,
          status: 'failed',
          queries: rows,
          hits: this.hits,
          errorMessage: e?.message || '导入搜索失败',
        })
        this.refreshJobHistory()
        ElMessage.error(e?.message || '导入搜索失败')
      } finally {
        if (token === this._searchToken) this.searching = false
      }
    },

    /**
     * 批量下载已选结果。
     * strategy / mode 可由外部传入；不传则弹窗选择。
     * @returns false 表示用户取消或未开始
     */
    async startDownload(opts?: {
      mode?: 'library' | 'folder'
      strategy?: BatchDownloadStrategy
      /** 自定义选中 hits；默认用 selectedKeys */
      hits?: BatchSearchHit[]
    }): Promise<boolean> {
      if (this.downloading) {
        ElMessage.warning('已有下载任务在进行中')
        return false
      }
      if (this.searching) {
        ElMessage.warning('搜索进行中，请稍后再下载')
        return false
      }

      let selected =
        opts?.hits ||
        this.hits.filter((h) => this.selectedKeys.includes(h.rowKey))
      if (!selected.length) {
        ElMessage.warning('请先勾选要下载的歌曲')
        return false
      }

      const plan =
        opts?.mode && opts?.strategy
          ? { dest: opts.mode, strategy: opts.strategy }
          : opts?.strategy
            ? await pickBatchDownloadPlan(opts.strategy)
            : await pickBatchDownloadPlan()
      if (!plan) return false

      const user = useUserStore()
      const ui = useUiStore()
      if ((plan.dest === 'library' || plan.strategy === 'missing_lyric') && !user.accessToken) {
        ui.openLogin('login')
        return false
      }

      // —— 只补缺词：写回曲库歌词 ——
      if (plan.strategy === 'missing_lyric') {
        this._downloadCancel = { cancelled: false }
        this.downloading = true
        this.downloadTip = '核对曲库缺词…'
        this.failList = []
        const token = ++this._downloadToken
        ElMessage.info('补词已开始，可切换页面，完成后会通知你')
        try {
          const { ok, fail, skip, failures } = await fillMissingLyricsForHits(
            selected,
            (done, total, name) => {
              if (token !== this._downloadToken) return
              this.downloadTip =
                done >= total ? '' : `补词中 ${done + 1}/${total}${name ? ` · ${name}` : ''}`
            },
            this._downloadCancel,
          )
          if (token !== this._downloadToken) return true
          this.failList = enrichFailures(
            failures.map((f) => ({
              ...f,
              queryIndex: selected.find((h) => h.track.id === f.trackId)?.queryIndex,
              source: selected.find((h) => h.track.id === f.trackId)
                ? String(selected.find((h) => h.track.id === f.trackId)!.track.source || '')
                : undefined,
            })),
            selected,
          )
          const cancelled = this._downloadCancel.cancelled
          const title = cancelled ? '批量补词已取消' : '批量补词完成'
          const body = cancelled
            ? `已取消。成功 ${ok}，失败 ${fail}，跳过 ${skip}。`
            : `补词：成功 ${ok}，失败 ${fail}，跳过 ${skip}（已有词或未入库）。`
          void notifyBatchJobDone({ kind: 'batch_download_done', title, body })
          if (!cancelled) {
            if (!ok && !fail) ElMessage.info(`没有需要补词的条目（跳过 ${skip}）`)
            else if (fail) ElMessage.warning(`补词完成：成功 ${ok}，失败 ${fail}，跳过 ${skip}`)
            else ElMessage.success(`补词完成：成功 ${ok}${skip ? `，跳过 ${skip}` : ''}`)
          }
          return true
        } catch (e: any) {
          if (token !== this._downloadToken) return true
          ElMessage.error(e?.message || '批量补词失败')
          return false
        } finally {
          if (token === this._downloadToken) {
            this.downloading = false
            this.downloadTip = ''
          }
        }
      }

      // —— 只补缺文件：过滤已入库 ——
      if (plan.strategy === 'missing_file') {
        this.downloadTip = '核对曲库已有…'
        try {
          const { keep, skipped } = await filterHitsMissingFile(selected)
          if (!keep.length) {
            ElMessage.info(`所选歌曲均已在曲库中（跳过 ${skipped}）`)
            this.downloadTip = ''
            return false
          }
          if (skipped) {
            ElMessage.info(`已跳过曲库已有 ${skipped} 首，将下载 ${keep.length} 首`)
          }
          selected = keep
        } catch (e: any) {
          this.downloadTip = ''
          ElMessage.error(e?.message || '核对曲库失败')
          return false
        }
      }

      const seen = new Set<string>()
      const uniqueHits: BatchSearchHit[] = []
      for (const h of selected) {
        const t = h.track
        if (!t?.id || seen.has(t.id)) continue
        seen.add(t.id)
        uniqueHits.push(h)
      }

      this._downloadCancel = { cancelled: false }
      this.downloading = true
      this.downloadTip = ''
      this.failList = []
      const token = ++this._downloadToken
      const fallbackOn = this.autoFallbackSources
      ElMessage.info(
        fallbackOn
          ? '下载已开始（失败将自动换源），可切换页面，完成后会通知你'
          : '下载已开始，可切换页面，完成后会通知你',
      )

      try {
        const { ok, fail, failures, folder } = await this.downloadHitsWithFallback({
          hits: uniqueHits,
          dest: plan.dest,
          autoFallback: fallbackOn,
          onProgress: (done, total, name) => {
            if (token !== this._downloadToken) return
            const prefix = plan.dest === 'library' ? '曲库下载中' : '本地下载中'
            this.downloadTip =
              done >= total ? '' : `${prefix} ${done + 1}/${total}${name ? ` · ${name}` : ''}`
          },
          signal: this._downloadCancel,
        })
        if (token !== this._downloadToken) return true
        if (plan.dest === 'folder' && !folder) return false

        this.failList = enrichFailures(failures, uniqueHits)
        const cancelled = this._downloadCancel.cancelled
        const title = cancelled ? '批量下载已取消' : '批量下载完成'
        const where = plan.dest === 'library' ? '曲库下载' : '已保存到文件夹'
        const body = cancelled
          ? `已取消。成功 ${ok}，失败 ${fail}。点击查看详情。`
          : `${where}：成功 ${ok}，失败 ${fail}。点击查看详情。`
        void notifyBatchJobDone({ kind: 'batch_download_done', title, body })
        if (!cancelled) {
          if (fail) ElMessage.warning(`${where}完成：成功 ${ok}，失败 ${fail}`)
          else ElMessage.success(`${where}完成：成功 ${ok}`)
        }
        return true
      } catch (e: any) {
        if (token !== this._downloadToken) return true
        ElMessage.error(e?.message || '批量下载失败')
        return false
      } finally {
        if (token === this._downloadToken) {
          this.downloading = false
          this.downloadTip = ''
        }
      }
    },
  },
})
