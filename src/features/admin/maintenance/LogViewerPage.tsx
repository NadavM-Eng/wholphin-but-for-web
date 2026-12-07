// Maintenance › one log file (board M-LogViewer): its size, lines and age, Copy and Download; level chips with counts (warnings and errors first), a search with "3 of 12" and ↑/↓, the newest 500 matching lines with the search lit and "Load 500 earlier lines", "Jump to the end"; a file above 20 MB is offered as a download instead.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { nav } from '../../../app/nav'
import { useApi } from '../../../api/session'
import { useLogFiles, useLogText } from '../api/maintenance'
import { rawRequest } from '../api/raw'
import { BlockEmpty, BlockError, BlockLoading } from '../overview/BlockStates'
import { relativeTime } from '../overview/overviewModel'
import { useNow } from '../overview/useNow'
import { AdminButton } from '../ui/AdminButton'
import { adminBytes } from '../ui/bytes'
import { Chip } from '../ui/Chip'
import { LineIcon } from '../ui/LineIcon'
import { notice } from '../ui/notices'
import { DashPage, PageBar } from '../ui/PageBar'
import { Panel } from '../ui/Panel'
import { TextInput } from '../ui/TextInput'
import devices from '../devices/Devices.module.css'
import { filterLog, levelCounts, levelGroup, parseLog, type LevelGroup, type LogEntry } from './logModel'
import styles from './LogViewer.module.css'

/** Files above this are offered as a download only (the server sends the whole file, and the browser would hold it all). */
const VIEW_LIMIT_BYTES = 20 * 1024 * 1024
const STEP = 500

export default function LogViewerPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const api = useApi()
  const { name = '' } = useParams()
  const files = useLogFiles()
  const file = files.data?.find((f) => f.Name === name)
  const size = file?.Size ?? 0
  const tooBig = size > VIEW_LIMIT_BYTES
  const text = useLogText(name, !!files.data && !tooBig)
  const now = useNow()
  const entries = useMemo(() => (text.data != null ? parseLog(text.data) : []), [text.data])
  const counts = useMemo(() => levelCounts(entries), [entries])
  const [groups, setGroups] = useState<Set<LevelGroup> | null>(null)
  // warnings and errors first when there are any (the board), else everything
  const chosen = useMemo(() => groups ?? (counts.warn + counts.error > 0 ? new Set<LevelGroup>(['warn', 'error']) : new Set<LevelGroup>(['info', 'warn', 'error'])), [groups, counts])
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(STEP)
  const [hit, setHit] = useState(0)
  const box = useRef<HTMLDivElement>(null)

  const matching = useMemo(() => filterLog(entries, chosen, ''), [entries, chosen])
  const q = query.trim().toLowerCase()
  const hits = useMemo(() => (q ? matching.filter((e) => e.text.toLowerCase().includes(q)) : []), [matching, q])
  const visible = matching.slice(Math.max(0, matching.length - shown))
  /** Moves to a hit (0 = the newest); an older hit than what is shown shows more first. */
  const goHit = (n: number) => {
    setHit(n)
    const target = hits[hits.length - 1 - n]
    const pos = target ? matching.indexOf(target) : -1
    if (pos >= 0 && pos < matching.length - shown) setShown(matching.length - pos + 10)
  }
  // the current hit in view
  useEffect(() => {
    const target = hits[hits.length - 1 - hit]
    if (target) box.current?.querySelector(`[data-log-entry="${target.index}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [hit, hits, shown])

  const download = async () => {
    try {
      const blob = (await rawRequest<Blob>(api, { method: 'GET', url: '/System/Logs/Log', params: { name }, responseType: 'blob' })).data
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      notice(t('web_admin_maint_download_failed'), { kind: 'error' })
    }
  }
  const copy = () =>
    void navigator.clipboard.writeText(visible.map((e) => `${e.time} ${e.level ?? ''} ${e.text}`).join('\n')).then(
      () => notice(t('web_admin_maint_lines_copied', { count: visible.length })),
      () => notice(t('web_admin_server_copy_failed'), { kind: 'error' }),
    )
  const toggle = (g: LevelGroup | 'all') => {
    if (g === 'all') return setGroups(new Set(['info', 'warn', 'error']))
    const next = new Set(chosen)
    if (next.has(g)) next.delete(g)
    else next.add(g)
    setGroups(next.size ? next : new Set([g]))
    setShown(STEP)
  }
  const mark = (s: string) => {
    if (!q) return s
    const parts: (string | { m: string })[] = []
    let i = 0
    const low = s.toLowerCase()
    for (let at = low.indexOf(q); at >= 0; at = low.indexOf(q, at + q.length)) {
      parts.push(s.slice(i, at), { m: s.slice(at, at + q.length) })
      i = at + q.length
    }
    parts.push(s.slice(i))
    return parts.map((p, k) => (typeof p === 'string' ? <Fragment key={k}>{p}</Fragment> : <mark key={k}>{p.m}</mark>))
  }

  const all = chosen.size === 3
  const title = all ? t('web_admin_maint_log_all') : [...chosen].map((g) => t(`web_admin_maint_log_${g}`)).join(t('web_admin_maint_log_and'))
  const sub = file
    ? [adminBytes(size, lang), ...(text.data != null ? [t('web_admin_maint_log_lines', { count: text.data.split('\n').length })] : []), ...(file.DateModified ? [t('web_admin_maint_log_updated', { p1: relativeTime(file.DateModified, now, lang) ?? '' })] : [])].join(' · ')
    : null

  return (
    <DashPage name="log-viewer">
      <PageBar
        title={<bdi dir="ltr">{name}</bdi>}
        parent={{ label: t('web_admin_maint_tab_logs'), to: nav.admin.logs() }}
        sub={sub}
        end={
          <>
            {!tooBig && (
              <AdminButton kind="text" onClick={copy} disabled={!text.data} data-admin-action="copy-log">
                <LineIcon name="copy" />
                {t('web_admin_server_copy')}
              </AdminButton>
            )}
            <AdminButton kind="text" onClick={() => void download()} disabled={!file} data-admin-action="download-log">
              <LineIcon name="download" />
              {t('web_admin_maint_download')}
            </AdminButton>
          </>
        }
      />
      {files.isError ? (
        <BlockError onRetry={() => void files.refetch()} />
      ) : !files.data ? (
        <BlockLoading />
      ) : !file ? (
        <BlockEmpty text={t('web_admin_maint_log_gone')} icon="search" />
      ) : tooBig ? (
        <Panel name="log-too-big" title={t('web_admin_maint_too_big_title', { p1: name })}>
          <div className={styles.tooBig}>
            <LineIcon name="info" size={20} />
            <span>{t('web_admin_maint_too_big', { p1: adminBytes(size, lang), p2: adminBytes(VIEW_LIMIT_BYTES, lang) })}</span>
            <AdminButton kind="primary" onClick={() => void download()} data-admin-action="download-big">
              {t('web_admin_maint_download_size', { p1: adminBytes(size, lang) })}
            </AdminButton>
          </div>
        </Panel>
      ) : (
        <Panel name="log" title={t('web_admin_maint_log_title', { p1: title, count: matching.length })}>
          <div className={styles.tools}>
            <div className={styles.chips} role="group" aria-label={t('web_admin_maint_levels')}>
              <Chip on={all} onClick={() => toggle('all')}>
                {t('web_admin_maint_log_all')} <span className={styles.count}>{entries.length.toLocaleString(lang)}</span>
              </Chip>
              {(['info', 'warn', 'error'] as const).map((g) => (
                <Chip key={g} on={!all && chosen.has(g)} onClick={() => toggle(g)}>
                  <span className={styles.dot} data-level={g} aria-hidden="true" />
                  {t(`web_admin_maint_level_${g}`)} <span className={styles.count}>{counts[g].toLocaleString(lang)}</span>
                </Chip>
              ))}
            </div>
            <div className={styles.search}>
              <span className={devices.search}>
                <LineIcon name="search" className={devices.searchIcon} />
                <TextInput value={query} onChange={(v) => (setQuery(v), setHit(0))} label={t('web_admin_maint_search_log')} placeholder={t('web_admin_maint_search_log')} width={240} className={devices.searchInput} name="search" />
              </span>
              {q && (
                <>
                  <span className={styles.hits} role="status">
                    {hits.length ? t('web_admin_maint_hit_of', { p1: hit + 1, p2: hits.length }) : t('web_admin_maint_no_hits')}
                  </span>
                  <button type="button" className={styles.step} aria-label={t('web_admin_maint_hit_earlier')} data-tip={t('web_admin_maint_hit_earlier')} disabled={hits.length === 0} onClick={() => goHit((hit + 1) % hits.length)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M6 15l6-6 6 6" />
                    </svg>
                  </button>
                  <button type="button" className={styles.step} aria-label={t('web_admin_maint_hit_later')} data-tip={t('web_admin_maint_hit_later')} disabled={hits.length === 0} onClick={() => goHit((hit - 1 + hits.length) % hits.length)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                  </button>
                </>
              )}
            </div>
          </div>
          {text.isError ? (
            <BlockError onRetry={() => void text.refetch()} />
          ) : text.data == null ? (
            <BlockLoading rows={6} />
          ) : matching.length === 0 ? (
            <BlockEmpty text={t('web_admin_maint_no_lines')} icon="search" />
          ) : (
            <>
              {matching.length > visible.length && (
                <button type="button" className={styles.more} onClick={() => setShown((s) => s + STEP)} data-admin-log-earlier>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 15l6-6 6 6" />
                  </svg>
                  {t('web_admin_maint_load_earlier', { count: Math.min(STEP, matching.length - visible.length) })}
                </button>
              )}
              <div ref={box} className={styles.lines} dir="ltr" data-admin-log-lines>
                {visible.map((e: LogEntry) => (
                  <div key={e.index} className={styles.line} data-level={levelGroup(e.level)} data-hit={(hits[hits.length - 1 - hit] === e) || undefined} data-log-entry={e.index}>
                    <span className={styles.time}>{e.time}</span>
                    <span className={styles.level}>{e.level ?? ''}</span>
                    <span className={styles.text}>{mark(e.text)}</span>
                  </div>
                ))}
              </div>
              <div className={styles.foot}>
                <span className={styles.footText}>{t('web_admin_maint_showing_newest', { p1: visible.length.toLocaleString(lang), p2: matching.length.toLocaleString(lang) })}</span>
                <AdminButton kind="text" onClick={() => box.current?.scrollTo({ top: box.current.scrollHeight })} data-admin-log-end>
                  <svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                  {t('web_admin_maint_jump_end')}
                </AdminButton>
              </div>
            </>
          )}
        </Panel>
      )}
    </DashPage>
  )
}
