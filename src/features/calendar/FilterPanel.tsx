// The filter panel (a pop-up on wide screens, a bottom sheet on phones): OR / AND / NOT, the sentence in words, release types, status, collapse and unmonitored, and the count; changes apply at once.
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import { CalButton } from './CalButton'
import { CalCheckbox } from './CalCheckbox'
import { CalIcon } from './CalIcon'
import cal from './calendar.module.css'
import { episodeCode } from './calendarFormat'
import styles from './FilterPanel.module.css'
import { CHIP_KEYS, filterSentence } from './filterText'
import { TypeMark } from './TypeMark'
import type { CalendarFilter } from './types'
import type { CalendarState } from './useCalendarState'

export type FilterPanelProps = {
  state: CalendarState
  locale: string
  /** Releases shown and in total in the period. */
  shown: number
  total: number
  monthView: boolean
  /** The account is linked to Seerr: "My requests" can be ticked. */
  requestsLinked: boolean
  /** The admin forces "only requested": the row is hidden. */
  requestsForced: boolean
  showAnime: boolean
  /** Phone sheet: the "Show N releases" button that closes it. */
  onShow?: () => void
}

const TYPES: CalendarFilter[] = ['cinema', 'digital', 'physical', 'episode']

export function FilterPanel({ state, locale, shown, total, monthView, requestsLinked, requestsForced, showAnime, onShow }: FilterPanelProps) {
  const { t } = useTranslation()
  const f = state.filters
  const on = (c: CalendarFilter) => f.chips.includes(c)
  const kindOf = (c: CalendarFilter) => (c === 'anime' ? 'anime' : (c as 'cinema' | 'digital' | 'physical' | 'episode'))
  const types = showAnime ? [...TYPES, 'anime' as const] : TYPES
  return (
    <div className={clsx(styles.panel, onShow && styles.sheet)} data-calendar-filters>
      <div className={styles.head}>
        <h2 className={styles.heading}>{t('web_calendar_filters')}</h2>
        <CalButton variant="link" onClick={state.clearAll} data-calendar-clear>
          {t('web_calendar_clear_all')}
        </CalButton>
      </div>

      <div className={styles.section}>
        <span className={styles.caption}>{t('web_calendar_match')}</span>
        <div className={styles.matchRow}>
          <span className={styles.segment} role="radiogroup" aria-label={t('web_calendar_match')}>
            <CalButton size={36} aria-pressed={f.mode === 'any'} className={clsx(styles.seg, f.mode === 'any' && styles.segOn)} onClick={() => state.setMode('any')} data-calendar-match="any">
              {t('web_calendar_match_or')}
            </CalButton>
            <CalButton
              size={36}
              aria-pressed={f.mode === 'all'}
              disabled={f.chips.length < 2}
              className={clsx(styles.seg, f.mode === 'all' && styles.segOn)}
              onClick={() => state.setMode('all')}
              data-calendar-match="all"
            >
              {t('web_calendar_match_and')}
            </CalButton>
          </span>
          <CalCheckbox inline label={t('web_calendar_match_not')} checked={f.not} onChange={state.setNot} data-calendar-chip="not" />
        </div>
        <p className={clsx(cal.secondary, styles.sentence)} data-calendar-sentence>
          {filterSentence(t, f, locale)}
        </p>
      </div>

      <div className={styles.section}>
        <span className={styles.caption}>{t('web_calendar_release_type')}</span>
        {types.map((c) => (
          <CalCheckbox key={c} label={t(CHIP_KEYS[c])} checked={on(c)} onChange={() => state.toggleChip(c)} mark={<TypeMark kind={kindOf(c)} />} data-calendar-chip={c} />
        ))}
      </div>

      <div className={styles.section}>
        <span className={styles.caption}>{t('web_calendar_status')}</span>
        <CalCheckbox
          label={t('web_calendar_in_library')}
          checked={on('available')}
          onChange={() => state.toggleChip('available')}
          mark={
            <span className={styles.playMark}>
              <CalIcon name="play" size={12} />
            </span>
          }
          data-calendar-chip="available"
        />
        {!requestsForced && (
          <CalCheckbox
            label={t('web_calendar_my_requests')}
            checked={on('requested')}
            disabled={!requestsLinked}
            tip={requestsLinked ? undefined : t('web_calendar_my_requests_unlinked')}
            onChange={() => state.toggleChip('requested')}
            mark={<CalIcon name="bell" size={13} className={styles.bell} />}
            data-calendar-chip="requested"
          />
        )}
      </div>

      <hr className={styles.rule} />
      <div className={styles.section}>
        <CalCheckbox
          label={t('web_calendar_collapse')}
          checked={state.collapse}
          onChange={state.setCollapse}
          hint={<bdi dir="ltr">{t('web_calendar_collapse_hint', { range: episodeCode(1, 1, 4) })}</bdi>}
          data-calendar-chip="collapse"
        />
        <CalCheckbox
          label={t('web_calendar_show_unmonitored')}
          checked={f.showUnmonitored}
          onChange={state.setShowUnmonitored}
          hint={t('web_calendar_unmonitored_hint')}
          data-calendar-chip="unmonitored"
        />
      </div>
      <hr className={styles.rule} />
      <p className={clsx(cal.secondary, styles.count)} data-calendar-count>
        {t(monthView ? 'web_calendar_count_of' : 'web_calendar_count_of_period', { shown, total })}
        {' · '}
        {t('web_calendar_apply_now')}
      </p>
      {onShow && (
        <CalButton variant="filled" size={48} fullWidth onClick={onShow} data-calendar-show>
          {t('web_calendar_show_n', { count: shown })}
        </CalButton>
      )}
    </div>
  )
}
