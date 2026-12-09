// The admin panel's subject list: path, label key and the `shipped` flag that hides a subject until its pages are built.
import { nav } from '../../../app/nav'

export type SubjectId =
  | 'overview'
  | 'server'
  | 'users'
  | 'libraries'
  | 'playback'
  | 'devices'
  | 'statistics'
  | 'plugins'
  | 'maintenance'
  | 'livetv'
  | 'network'

export interface Subject {
  id: SubjectId
  path: string
  /** i18n key of the name (src/i18n/extra/admin/en/shell.json) */
  labelKey: string
  /** false: absent from the side navigation and from Overview's list, and its routes show Overview */
  shipped: boolean
  /** extra path prefixes that belong to the subject (Devices and Activity share one entry) */
  alsoPrefixes?: readonly string[]
}

/** Order is the order of the side navigation. Flip `shipped` at the end of the wave that ships a subject. */
export const SUBJECTS: readonly Subject[] = [
  { id: 'overview', path: nav.admin.overview(), labelKey: 'web_admin_shell_subject_overview', shipped: true },
  { id: 'server', path: nav.admin.server(), labelKey: 'web_admin_shell_subject_server', shipped: true },
  { id: 'users', path: nav.admin.users(), labelKey: 'web_admin_shell_subject_users', shipped: true },
  { id: 'libraries', path: nav.admin.libraries(), labelKey: 'web_admin_shell_subject_libraries', shipped: true },
  { id: 'playback', path: nav.admin.playback(), labelKey: 'web_admin_shell_subject_playback', shipped: true },
  {
    id: 'devices',
    // the owner's main wish is what each person watched and when: the side menu opens the Activity tab
    path: nav.admin.activity(),
    labelKey: 'web_admin_shell_subject_devices',
    shipped: true,
    alsoPrefixes: [nav.admin.devices()],
  },
  { id: 'statistics', path: nav.admin.statistics(), labelKey: 'web_admin_shell_subject_statistics', shipped: true },
  { id: 'plugins', path: nav.admin.plugins(), labelKey: 'web_admin_shell_subject_plugins', shipped: true },
  { id: 'maintenance', path: '/admin/maintenance', labelKey: 'web_admin_shell_subject_maintenance', shipped: true },
  { id: 'livetv', path: nav.admin.liveTv(), labelKey: 'web_admin_shell_subject_livetv', shipped: true },
  { id: 'network', path: nav.admin.network(), labelKey: 'web_admin_shell_subject_network', shipped: true },
]

/** Subjects that show in the side navigation (and in Overview's "all admin settings" list). */
export function shippedSubjects(subjects: readonly Subject[] = SUBJECTS): Subject[] {
  return subjects.filter((s) => s.shipped)
}

export function isShipped(id: SubjectId, subjects: readonly Subject[] = SUBJECTS): boolean {
  return subjects.find((s) => s.id === id)?.shipped === true
}

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`)

/** The subject a path belongs to (any admin page), or null outside /admin. */
export function subjectForPath(pathname: string, subjects: readonly Subject[] = SUBJECTS): Subject | null {
  const p = pathname.split('?')[0].replace(/\/+$/, '') || '/'
  if (p === nav.admin.overview()) return subjects.find((s) => s.id === 'overview') ?? null
  return subjects.find((s) => s.id !== 'overview' && [s.path, ...(s.alsoPrefixes ?? [])].some((x) => under(p, x))) ?? null
}
