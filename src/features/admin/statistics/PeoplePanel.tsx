// Statistics › "People and their requests": each requester's number of requests, what happened to them, how many they and others watched, and their last request.
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Avatar } from '../ui/Avatar'
import { adminWhen } from '../ui/adminWhen'
import { DataTable, useDataTable, useSortedRows, type TableColumn } from '../ui/DataTable'
import { Panel } from '../ui/Panel'
import styles from './Statistics.module.css'
import { StatsOutcomeBar } from './StatsOutcomeBar'
import { StatsShareBar } from './StatsShareBar'
import type { PersonRequests } from './statsModel'

const LEGEND = ['arrived', 'waiting', 'declined', 'failed'] as const

export function PeoplePanel({ people, now }: { people: readonly PersonRequests[]; now: number }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const columns = useMemo(
    (): TableColumn<PersonRequests>[] => [
      {
        id: 'person',
        header: t('web_admin_stats_p_person'),
        width: 180,
        sortValue: (p) => p.person.name,
        cell: (p) => (
          <span className={styles.person}>
            <Avatar name={p.person.name} id={p.person.id} size={24} />
            <span dir="auto">{p.person.name}</span>
          </span>
        ),
      },
      { id: 'requests', header: t('web_admin_stats_p_requests'), width: 110, firstDesc: true, sortValue: (p) => p.requests, cell: (p) => p.requests },
      { id: 'outcome', header: t('web_admin_stats_p_outcome'), width: 220, sortValue: (p) => p.arrived / p.requests, firstDesc: true, cell: (p) => <StatsOutcomeBar p={p} /> },
      { id: 'own', header: t('web_admin_stats_p_own'), width: 190, firstDesc: true, sortValue: (p) => p.own ?? -1, cell: (p) => <StatsShareBar share={p.own} tone="own" /> },
      { id: 'others', header: t('web_admin_stats_p_others'), width: 190, firstDesc: true, sortValue: (p) => p.others ?? -1, cell: (p) => <StatsShareBar share={p.others} tone="others" /> },
      { id: 'last', header: t('web_admin_stats_p_last'), width: 120, firstDesc: true, sortValue: (p) => p.last, cell: (p) => adminWhen(p.last, now, lang) },
    ],
    [t, lang, now],
  )
  const table = useDataTable('stats-people', t('web_admin_stats_people'), columns, { id: 'requests', desc: true })
  const sorted = useSortedRows(table, people)
  return (
    <Panel
      name="stats-people"
      title={t('web_admin_stats_people')}
      end={
        <span className={styles.legend}>
          {LEGEND.map((k) => (
            <span key={k}>
              <span className={styles.dot} data-state={k === 'waiting' ? 'pending' : k} aria-hidden="true" />
              {t(`web_admin_stats_l_${k}`)}
            </span>
          ))}
        </span>
      }
    >
      <DataTable table={table} rows={sorted} rowKey={(p) => p.person.id} rowProps={(p) => ({ 'data-admin-stats-person': p.person.id })} />
      <p className={styles.note}>{t('web_admin_stats_p_note')}</p>
    </Panel>
  )
}
