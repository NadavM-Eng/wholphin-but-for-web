// The release calendar page (/calendar, web only): the header, then Month, Week, Day or Agenda from the Jellyfin Enhanced plugin's events, with every state of the C3 boards.
import clsx from 'clsx'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { clearBackdrop } from '../../app/backdrop'
import { useNav } from '../../app/nav'
import { useSeerrSession } from '../../api/seerr'
import { useCalendarEvents, useEnhancedConfig, useMyRequestKeys } from './api'
import { AgendaView } from './AgendaView'
import { CalButton } from './CalButton'
import { CalIcon } from './CalIcon'
import cal from './calendar.module.css'
import { addMonths, dayKey, fetchRange, fromDayKey, monthGridRange, resolveWeekStart, stepAnchor, viewRange } from './calendarDates'
import { buildEntries, countReleases, groupByDay } from './calendarEntries'
import { formatMonthName, formatPeriodTitle } from './calendarFormat'
import { CalendarHeader } from './CalendarHeader'
import { CalendarLegend } from './CalendarLegend'
import { CalendarOverlays } from './CalendarOverlays'
import styles from './CalendarPage.module.css'
import { useCalendarShortcuts } from './calendarShortcuts'
import { DayView } from './DayView'
import { noMatchSentence } from './filterText'
import { LoadingGrid } from './LoadingGrid'
import { MonthGrid } from './MonthGrid'
import { PartialNotice } from './PartialNotice'
import { PhoneDayList } from './PhoneDayList'
import { PhoneMonth } from './PhoneMonth'
import { StateMessage } from './StateMessage'
import type { CalendarView, EnhancedPublicConfig } from './types'
import { useCalendarLayout } from './useCalendarLayout'
import { useCalendarState } from './useCalendarState'
import { useNow } from './useNow'
import { useToday } from './useToday'
import { WeekView } from './WeekView'

export default function CalendarPage() {
  const config = useEnhancedConfig()
  // the calendar shows no backdrop: the previous page's picture must not stay behind it (tools/page-backdrop.test.ts)
  useEffect(() => clearBackdrop(), [])
  if (config.isError) return <CalendarBody config={null} configState="error" retryConfig={() => void config.refetch()} />
  if (config.isPending) return <CalendarBody config={null} configState="loading" />
  if (!config.data || config.data.CalendarPageEnabled !== true) return <CalendarBody config={null} configState="missing" />
  return <CalendarBody config={config.data} configState="ok" />
}

type BodyProps = {
  config: EnhancedPublicConfig | null
  configState: 'ok' | 'loading' | 'missing' | 'error'
  retryConfig?: () => void
}

function CalendarBody({ config, configState, retryConfig }: BodyProps) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const go = useNav()
  const layout = useCalendarLayout()
  const phone = layout === 'phone'
  const today = useToday()
  const now = useNow()
  const state = useCalendarState(today)
  const { view, anchor, filters, collapse } = state
  const weekStart = resolveWeekStart(config?.CalendarFirstDayOfWeek, locale)
  const [filterOpen, setFilterOpen] = useState(false)

  const visible = useMemo(() => viewRange(view, anchor, weekStart), [view, anchor, weekStart])
  // Month draws whole weeks: the neighbours' days are shown faded, with their releases.
  const drawn = useMemo(() => (view === 'month' ? monthGridRange(anchor, weekStart) : visible), [view, anchor, weekStart, visible])
  const fetched = useMemo(() => fetchRange(view, anchor, weekStart), [view, anchor, weekStart])
  const events = useCalendarEvents(fetched, configState === 'ok')

  const seerr = useSeerrSession()
  const requests = useMyRequestKeys()
  const requested = seerr.active ? requests.data : undefined
  const forceRequested = config?.CalendarForceOnlyRequested === true && requested != null
  const context = useMemo(() => ({ requested, forceRequested }), [requested, forceRequested])

  const all = events.data?.events
  const entries = useMemo(() => (all ? buildEntries(all, drawn, { filters, collapse, context }) : []), [all, drawn, filters, collapse, context])
  const days = useMemo(() => groupByDay(entries, drawn, view !== 'agenda'), [entries, drawn, view])
  const counts = useMemo(() => (all ? countReleases(all, visible, filters, context) : { shown: 0, total: 0 }), [all, visible, filters, context])
  const inPeriod = useMemo(
    () => (all ? countReleases(all, visible, { chips: [], mode: 'any', not: false, showUnmonitored: true }).total : 0),
    [all, visible],
  )

  // the partial-failure notice can be dismissed for the range it was shown for
  const [dismissed, setDismissed] = useState<string | null>(null)
  const rangeKey = `${fetched.start.getTime()}-${fetched.end.getTime()}`
  const failedSources = events.data?.errors.length ?? 0

  const openDayView = useCallback((day: string) => state.go('day', fromDayKey(day)), [state])
  const toToday = () => state.setAnchor(today)
  useCalendarShortcuts((v) => state.setView(v), toToday)

  const title = formatPeriodTitle(view, visible, locale, today)
  const header = (
    <CalendarHeader
      title={title}
      view={view}
      phone={phone}
      onPrevious={() => state.setAnchor(stepAnchor(view, anchor, -1))}
      onNext={() => state.setAnchor(stepAnchor(view, anchor, 1))}
      onToday={toToday}
      onView={(v: CalendarView) => state.setView(v)}
      activeFilters={filters.chips.length}
      filterOpen={filterOpen}
      onFilterOpen={setFilterOpen}
      filterPanel={{
        state,
        locale,
        shown: counts.shown,
        total: counts.total,
        monthView: view === 'month',
        requestsLinked: seerr.active,
        requestsForced: config?.CalendarForceOnlyRequested === true,
        showAnime: config?.ShokoConfigured === true,
      }}
    />
  )

  let content
  if (configState === 'missing' || configState === 'error') {
    content =
      configState === 'missing' ? (
        <StateMessage state="missing" icon="plug" title={t('web_calendar_missing_title')} body={t('web_calendar_missing_body')}>
          <CalButton icon={<CalIcon name="home" size={16} />} onClick={() => go.home()}>
            {t('web_calendar_go_home')}
          </CalButton>
        </StateMessage>
      ) : (
        <StateMessage state="error" tone="error" icon="warning" title={t('web_calendar_error_title')} body={t('web_calendar_error_body')}>
          <CalButton variant="filled" icon={<CalIcon name="refresh" size={16} />} onClick={retryConfig}>
            {t('web_calendar_try_again')}
          </CalButton>
        </StateMessage>
      )
  } else if (configState === 'loading' || (events.isPending && !events.data)) {
    content = <LoadingGrid />
  } else if (events.isError && !events.data) {
    content = (
      <StateMessage state="error" tone="error" icon="warning" title={t('web_calendar_error_title')} body={t('web_calendar_error_body')}>
        <CalButton variant="filled" icon={<CalIcon name="refresh" size={16} />} onClick={() => void events.refetch()}>
          {t('web_calendar_try_again')}
        </CalButton>
      </StateMessage>
    )
  } else if (counts.shown === 0 && inPeriod > 0) {
    content = (
      <StateMessage state="empty-filtered" icon="filter" title={t('web_calendar_nomatch_title')} body={noMatchSentence(t, filters, locale, view === 'month')}>
        <CalButton variant="filled" onClick={state.clearFilters}>
          {t('web_calendar_clear_filters')}
        </CalButton>
        <CalButton onClick={() => setFilterOpen(true)}>{t('web_calendar_edit_filters')}</CalButton>
      </StateMessage>
    )
  } else if (inPeriod === 0 && entries.length === 0) {
    const month = view === 'month'
    const nextKey = month ? 'web_calendar_next_month' : view === 'week' ? 'web_calendar_next_week' : view === 'day' ? 'web_calendar_next_day' : 'web_calendar_next_range'
    content = (
      <StateMessage
        state="empty"
        icon="calendar"
        title={month ? t('web_calendar_empty_title', { month: formatMonthName(anchor, locale) }) : t('web_calendar_empty_title_period')}
        body={month ? t('web_calendar_empty_body') : t('web_calendar_empty_body_period')}
      >
        <CalButton onClick={() => state.setAnchor(month ? addMonths(anchor, 1) : stepAnchor(view, anchor, 1))}>{t(nextKey)}</CalButton>
        <CalButton onClick={toToday}>{t('web_calendar_back_today')}</CalButton>
      </StateMessage>
    )
  } else if (phone) {
    content =
      view === 'month' ? (
        <>
          <PhoneMonth days={days} month={anchor.getMonth()} weekStart={weekStart} selected={dayKey(anchor)} onSelect={(d) => state.setAnchor(fromDayKey(d))} />
          <CalendarLegend />
        </>
      ) : (
        <PhoneDayList days={days.filter((d) => d.entries.length > 0)} view={view} />
      )
  } else {
    content = (
      <>
        {view === 'month' && <MonthGrid days={days} month={anchor.getMonth()} weekStart={weekStart} limit={layout === 'narrow' ? 3 : 4} />}
        {view === 'week' && <WeekView days={days} compact={layout === 'narrow'} />}
        {view === 'day' && days[0] && <DayView day={days[0]} />}
        {view === 'agenda' && <AgendaView days={days} />}
        <CalendarLegend />
      </>
    )
  }

  return (
    <CalendarOverlays locale={locale} now={now} today={today} phone={phone} requested={requested} openDayView={openDayView}>
      <div
        className={clsx(cal.cal, styles.page, phone && styles.phone)}
        data-calendar-view={view}
        data-calendar-layout={layout}
        aria-busy={events.isFetching || undefined}
      >
        {header}
        {failedSources > 0 && dismissed !== rangeKey && configState === 'ok' && (
          <PartialNotice onRetry={() => void events.refetch()} onDismiss={() => setDismissed(rangeKey)} />
        )}
        {content}
      </div>
    </CalendarOverlays>
  )
}
