// The "Needs attention" rows as the Overview shows them: tone, a short title, a one-line detail and the kind, errors first; shared by the list and the status figure.
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { nav } from '../../../app/nav'
import { adminBytes } from '../ui/bytes'
import { useFailedSignIns, usePlugins, useScheduledTasks, useStorage } from '../api/queries'
import { diskUsages, useAttention, type AttentionItem } from '../api/useAttention'
import { attentionHref, attentionTagKey, attentionTone, failedSignIns, relativeTime, subjectLink, type AttentionTone } from './overviewModel'
import { useNow } from './useNow'

export interface AttentionLine {
  id: string
  tone: AttentionTone
  title: string
  detail: string | null
  kind: string
  href: string | null
}

const ORDER: readonly AttentionTone[] = ['err', 'warn', 'note']

export function useAttentionLines(): { lines: AttentionLine[]; isPending: boolean } {
  const { t, i18n } = useTranslation()
  const { items, isPending } = useAttention()
  const failed = useFailedSignIns()
  const tasks = useScheduledTasks()
  const storage = useStorage()
  const plugins = usePlugins()
  const now = useNow()
  const lang = i18n.language

  const lines = useMemo(() => {
    const out: AttentionLine[] = []
    const signIns = failedSignIns(failed.data, now)
    if (signIns) {
      const when = relativeTime(signIns.latestDate, now, lang)
      out.push({
        id: 'signins',
        tone: 'warn',
        title: t('web_admin_overview_att_signins', { count: signIns.count }),
        detail: [t('web_admin_overview_att_signins_last', { p1: signIns.latest }), when].filter(Boolean).join(' · '),
        kind: t(attentionTagKey('signIn')),
        href: subjectLink('devices', `${nav.admin.activity()}?kind=failed`),
      })
    }
    const disks = diskUsages(storage.data)
    const describe = (item: AttentionItem): { title: string; detail: string | null } | null => {
      switch (item.kind) {
        // the restart line at the top of the page already says this
        case 'restart':
          return null
        case 'taskFailed': {
          const task = tasks.data?.find((x) => x.Id === item.target.id)
          const when = relativeTime(task?.LastExecutionResult?.EndTimeUtc, now, lang)
          return { title: t('web_admin_overview_att_task_failed'), detail: [String(item.values.p1 ?? ''), when].filter(Boolean).join(' · ') }
        }
        case 'diskFull': {
          const disk = disks.find((d) => d.label === item.values.p1)
          return {
            title: t('web_admin_overview_att_disk_full', { p1: item.values.p1, p2: item.values.p2 }),
            detail: disk ? t('web_admin_overview_volume_free', { p1: adminBytes(disk.freeBytes, lang) }) : null,
          }
        }
        case 'pluginRestart':
        case 'pluginBroken': {
          const plugin = plugins.data?.find((p) => p.Id === item.target.id)
          return {
            title: t(item.kind === 'pluginRestart' ? 'web_admin_overview_att_plugin_restart' : 'web_admin_overview_att_plugin_broken'),
            detail: [String(item.values.p1 ?? ''), plugin?.Version ?? ''].filter(Boolean).join(' '),
          }
        }
        case 'updateAvailable':
          return { title: t('web_admin_overview_att_update'), detail: null }
      }
    }
    for (const item of items) {
      const text = describe(item)
      if (!text) continue
      out.push({ id: item.id, tone: attentionTone(item), ...text, kind: t(attentionTagKey(item.kind)), href: attentionHref(item) })
    }
    return out.sort((a, b) => ORDER.indexOf(a.tone) - ORDER.indexOf(b.tone))
  }, [items, failed.data, tasks.data, storage.data, plugins.data, now, lang, t])

  return { lines, isPending }
}
