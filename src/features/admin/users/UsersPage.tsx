// The admin Users page (design D, board P-Users): search, filter and sort in the top bar, four tiles, the list of accounts (30 at a time), and beside it the most active people and the sign-ins of the last 30 days.
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { nav } from '../../../app/nav'
import { useLastWatched, type Watched } from '../api/lastWatched'
import { useSessions } from '../api/queries'
import { useStatsEvents, useStatsLibraries } from '../api/statsQueries'
import { useUsersList } from '../api/users'
import { BlockEmpty, BlockError, BlockLoading } from '../overview/BlockStates'
import { SignInsChart } from '../overview/SignInsChart'
import { buildStats, normaliseId } from '../overview/statsModel'
import { useNow } from '../overview/useNow'
import { isForbiddenError } from '../shell/gate'
import { AdminButton } from '../ui/AdminButton'
import { AdminForbidden } from '../ui/AdminForbidden'
import { Avatar } from '../ui/Avatar'
import { LineIcon } from '../ui/LineIcon'
import { BarList } from '../ui/BarList'
import { DashPage, PageBar } from '../ui/PageBar'
import { Panel, PanelGrid } from '../ui/Panel'
import { Select } from '../ui/Select'
import { StatTile, StatTiles, TileIcon } from '../ui/StatTile'
import { TextInput } from '../ui/TextInput'
import { SignupsPanel } from '../signups/SignupsPanel'
import { DefaultSettingsLink } from '../settingsDefaults/DefaultSettingsLink'
import { AddUserDialog } from './AddUserDialog'
import { WatchedLine } from './WatchedLine'
import { personActivity } from '../devices/useActivityParams'
import { activityLink } from '../overview/overviewModel'
import { shortNumber } from '../overview/statsModel'
import { ALL_PEOPLE } from '../ui/peopleChoice'
import { PanelLink } from '../ui/PanelLink'
import { adminWhen } from '../ui/adminWhen'
import styles from './Users.module.css'
import { activeUserIds, countUsers, selectUsers, toUserRow, USER_FILTERS, USER_SORTS, USERS_PAGE, type UserFilter, type UserRow, type UserSort } from './usersModel'

/** How many people "Most active" names. */
const TOP_PEOPLE = 5

export default function UsersPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const users = useUsersList()
  const sessions = useSessions()
  const libraries = useStatsLibraries()
  const events = useStatsEvents(30)
  const watched = useLastWatched()
  const now = useNow()
  const [params, setParams] = useSearchParams()
  const filter = (USER_FILTERS as readonly string[]).includes(params.get('show') ?? '') ? (params.get('show') as UserFilter) : 'all'
  const sort = (USER_SORTS as readonly string[]).includes(params.get('sort') ?? '') ? (params.get('sort') as UserSort) : 'seen'
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(USERS_PAGE)
  const [adding, setAdding] = useState(params.get('add') === '1')

  const setParam = (key: string, value: string | null) =>
    setParams(
      (prev) => {
        const out = new URLSearchParams(prev)
        if (value) out.set(key, value)
        else out.delete(key)
        return out
      },
      { replace: true },
    )

  const active = useMemo(() => activeUserIds(sessions.data), [sessions.data])
  const rows = useMemo(() => (users.data ?? []).map((u) => toUserRow(u, active)), [users.data, active])
  const counts = countUsers(rows)
  const list = useMemo(() => selectUsers(rows, query, filter, sort), [rows, query, filter, sort])
  const libraryCount = libraries.data?.length ?? 0

  const stats = useMemo(() => {
    const e = events.data
    if (!e) return null
    return buildStats({
      source: e.source,
      plays: e.plays,
      signIns: e.signIns,
      days: 30,
      nowMs: now,
      userId: null,
      libraryId: null,
      libraryOf: () => null,
      libraries: [],
      coveredFromMs: e.coveredFromMs,
    })
  }, [events.data, now])

  const mostActive = useMemo(() => {
    const e = events.data
    if (!e) return []
    const from = now - 30 * 86_400_000
    const byUser = new Map<string, number>()
    for (const p of e.plays) {
      const id = normaliseId(p.userId)
      if (!id || p.at < from) continue
      byUser.set(id, (byUser.get(id) ?? 0) + 1)
    }
    const names = new Map(rows.map((r) => [r.id, r.name]))
    return [...byUser.entries()]
      .filter(([id]) => names.has(id))
      .sort((a, b) => b[1] - a[1])
      .slice(0, TOP_PEOPLE)
      .map(([id, value]) => ({ key: id, label: names.get(id) ?? id, value }))
  }, [events.data, rows, now])

  if (users.isError && isForbiddenError(users.error)) {
    return (
      <DashPage name="users">
        <PageBar title={t('web_admin_users_title')} />
        <AdminForbidden />
      </DashPage>
    )
  }

  const dash = '–'
  const filterOptions = USER_FILTERS.map((f) => ({ value: f, label: t(`web_admin_users_filter_${f}`) }))
  const sortOptions = USER_SORTS.map((s) => ({ value: s, label: t(`web_admin_users_sort_${s}`) }))
  const pick = (f: UserFilter) => {
    setParam('show', f === 'all' ? null : f)
    setShown(USERS_PAGE)
  }

  return (
    <DashPage name="users">
      <PageBar
        title={t('web_admin_users_title')}
        end={
          <AdminButton kind="text" onClick={() => setAdding(true)} data-admin-action="add-user">
            <LineIcon name="plus" />
            {t('web_admin_users_add')}
          </AdminButton>
        }
      >
        <span className={styles.search}>
          <LineIcon name="search" className={styles.searchIcon} />
          <TextInput
            value={query}
            onChange={(v) => {
              setQuery(v)
              setShown(USERS_PAGE)
            }}
            label={t('web_admin_users_search')}
            placeholder={rows.length > USERS_PAGE ? t('web_admin_users_search_many', { count: rows.length }) : t('web_admin_users_search')}
            width={280}
            className={styles.searchInput}
            name="search"
          />
        </span>
        <Select value={filter} onChange={(v) => pick(v as UserFilter)} options={filterOptions} label={t('web_admin_users_filter')} width={260} className={styles.select} name="show" />
        <Select value={sort} onChange={(v) => setParam('sort', v === 'seen' ? null : v)} options={sortOptions} label={t('web_admin_users_sort')} width={260} className={styles.select} name="sort" />
      </PageBar>

      <StatTiles label={t('web_admin_users_tiles')}>
        <StatTile name="users" icon={<TileIcon>{ICONS.users}</TileIcon>} value={users.data ? shortNumber(counts.total, i18n.language) : dash} caption={t('web_admin_users_tile_users')} onClick={() => pick('all')} pressed={filter === 'all'} />
        <StatTile name="active" icon={<TileIcon>{ICONS.play}</TileIcon>} value={users.data ? shortNumber(counts.active, i18n.language) : dash} caption={t('web_admin_users_tile_active')} onClick={() => pick('active')} pressed={filter === 'active'} />
        <StatTile name="admins" icon={<TileIcon>{ICONS.shield}</TileIcon>} value={users.data ? shortNumber(counts.admins, i18n.language) : dash} caption={t('web_admin_users_tile_admins', { count: counts.admins })} onClick={() => pick('admins')} pressed={filter === 'admins'} />
        <StatTile name="disabled" problem icon={<TileIcon>{ICONS.blocked}</TileIcon>} value={users.data ? shortNumber(counts.disabled, i18n.language) : dash} caption={t('web_admin_users_tile_disabled')} onClick={() => pick('disabled')} pressed={filter === 'disabled'} />
      </StatTiles>

      <SignupsPanel />

      <PanelGrid>
        <Panel
          name="users"
          span={8}
          title={t('web_admin_users_list')}
          end={
            <>
              {users.data && <span className={styles.count}>{t('web_admin_users_list_count', { count: counts.total, p1: counts.active })}</span>}
              <DefaultSettingsLink />
            </>
          }
        >
          {users.isError && !users.data ? (
            <BlockError onRetry={() => void users.refetch()} />
          ) : !users.data ? (
            <BlockLoading />
          ) : list.length === 0 ? (
            <BlockEmpty text={t('web_admin_users_none_match')} icon="search" />
          ) : (
            <div className={styles.table} role="table" aria-label={t('web_admin_users_list')}>
              <div className={styles.head} role="row">
                <span role="columnheader" className={styles.nameHead}>
                  {t('web_admin_users_column_name')}
                </span>
                <span role="columnheader">{t('web_admin_users_column_access')}</span>
                <span role="columnheader">{t('web_admin_users_column_watched')}</span>
                <span role="columnheader">{t('web_admin_users_column_seen')}</span>
              </div>
              {list.slice(0, shown).map((row) => (
                <UserLine key={row.id} row={row} libraryCount={libraryCount} now={now} lang={i18n.language} watched={watched.data ? (watched.data.get(row.id) ?? null) : undefined} />
              ))}
              {list.length > USERS_PAGE && (
                <div className={styles.footer}>
                  <span>{t(sort === 'name' ? 'web_admin_users_shown_name' : 'web_admin_users_shown', { p1: Math.min(shown, list.length), p2: list.length })}</span>
                  {shown < list.length && (
                    <AdminButton kind="text" onClick={() => setShown((s) => s + USERS_PAGE)} data-admin-more="users">
                      {t('web_admin_users_more', { count: Math.min(USERS_PAGE, list.length - shown) })}
                    </AdminButton>
                  )}
                </div>
              )}
            </div>
          )}
        </Panel>
        <div className={styles.side}>
          <Panel name="most-active" title={t('web_admin_users_most_active')} end={<PanelLink to={activityLink('play', 30, ALL_PEOPLE)}>{t('web_admin_overview_plays_all')}</PanelLink>} sub={events.data ? t(events.data.source === 'plugin' ? 'web_admin_users_most_active_plugin' : 'web_admin_users_most_active_core') : undefined}>
            {events.isError && !events.data ? (
              <BlockError onRetry={() => void events.refetch()} />
            ) : !events.data ? (
              <BlockLoading />
            ) : mostActive.length === 0 ? (
              <BlockEmpty text={t('web_admin_users_no_plays')} />
            ) : (
              <BarList items={mostActive} label={t('web_admin_users_most_active')} />
            )}
          </Panel>
          <Panel name="sign-ins" title={t('web_admin_users_signins')} end={<PanelLink to={activityLink('signin', 30, ALL_PEOPLE)}>{t('web_admin_overview_signins_all')}</PanelLink>}>
            {!stats ? (
              events.isError ? <BlockError onRetry={() => void events.refetch()} /> : <BlockLoading />
            ) : (
              <>
                <div className={styles.legend}>
                  <span className={styles.legendItem}>
                    <span className={styles.square} data-tone="ok" aria-hidden="true" />
                    {t('web_admin_overview_signed_in')}
                  </span>
                  <span className={styles.legendItem}>
                    <span className={styles.square} data-tone="bad" aria-hidden="true" />
                    {t('web_admin_overview_failed', { count: stats.signInsFailed })}
                  </span>
                </div>
                <SignInsChart days={stats.signInsPerDay} ok={stats.signInsOk} failed={stats.signInsFailed} />
              </>
            )}
          </Panel>
        </div>
      </PanelGrid>
      <AddUserDialog
        open={adding}
        onClose={() => {
          setAdding(false)
          if (params.get('add')) setParam('add', null)
        }}
        onCreated={(id) => navigate(nav.admin.user(id))}
      />
    </DashPage>
  )
}

/**
 * One account. The row is not one link: the name is the link to the account and covers the row (its ::after), so the
 * title in "Last watched" can be a link of its own on top.
 */
function UserLine({ row, libraryCount, now, lang, watched }: { row: UserRow; libraryCount: number; now: number; lang: string; watched: Watched | null | undefined }) {
  const { t } = useTranslation()
  const tag = row.admin
    ? { text: t('web_admin_users_tag_admin'), tone: 'admin' }
    : row.disabled
      ? { text: t('web_admin_users_tag_disabled'), tone: 'disabled' }
      : row.hidden
        ? { text: t('web_admin_users_tag_hidden'), tone: 'plain' }
        : row.maxRating != null
          ? { text: t('web_admin_users_tag_rating', { p1: row.maxRating }), tone: 'plain' }
          : null
  const access = row.allFolders ? t('web_admin_users_access_all') : t('web_admin_users_access_some', { p1: row.folders, p2: libraryCount || row.folders })
  const seenDate = row.lastSeen ? Date.parse(row.lastSeen) : NaN
  const seen = row.active
    ? null
    : !row.lastSeen || Number.isNaN(seenDate)
      ? t('web_admin_users_never_seen')
      : adminWhen(seenDate, now, lang)
  return (
    <div className={styles.row} role="row" data-admin-user={row.id} data-admin-row>
      <span role="cell" className={styles.nameCell}>
        <Avatar name={row.name} id={row.id} size={32} />
        <Link to={nav.admin.user(row.id)} className={styles.rowLink} aria-label={t('web_admin_users_open', { p1: row.name })} data-focusable>
          <span className={styles.name} dir="auto">
            {row.name}
          </span>
          {tag && (
            <span className={styles.tag} data-tone={tag.tone}>
              {' · '}
              {tag.text}
            </span>
          )}
        </Link>
      </span>
      <span role="cell" className={styles.muted}>
        {access}
      </span>
      <span role="cell" className={styles.watchedCell} data-admin-user-watched>
        {watched === undefined ? null : watched === null ? (
          <span className={styles.muted}>{t('web_admin_users_watched_none')}</span>
        ) : (
          <WatchedLine watched={watched} now={now} lang={lang} activity={personActivity(row.id)} />
        )}
      </span>
      <span role="cell" className={row.active ? styles.active : styles.muted}>
        {row.active ? (
          <>
            <span className={styles.activeDot} aria-hidden="true" />
            {t('web_admin_users_active_now')}
          </>
        ) : (
          seen
        )}
      </span>
      <span className={styles.chevron} aria-hidden="true">
        ›
      </span>
    </div>
  )
}

const ICONS = {
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.6-3.6 3.2-6 6.5-6s5.9 2.4 6.5 6" />
      <path d="M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14.4c2 .9 3.2 2.9 3.5 5.6" />
    </>
  ),
  play: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M10 8.5l5 3.5-5 3.5z" />
    </>
  ),
  shield: <path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z" />,
  blocked: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M5.6 5.6l12.8 12.8" />
    </>
  ),
}
