// The registry of the Overview's quick actions (id, text, icon, subject, look, confirmation, what runs) and the pure rules for a user's chosen set; later waves add their actions here.
import { nav } from '../../../app/nav'
import type { AdminButtonKind } from '../ui/AdminButton'
import { isShipped, SUBJECTS, type Subject, type SubjectId } from './subjects'

export type QuickActionId = 'scan' | 'restart' | 'shutdown' | 'addUser'
export type QuickIconName = 'scan' | 'restart' | 'power' | 'personAdd'
/** What `useQuickActionRunners` does when the action is confirmed (an action with a `route` opens it instead). */
export type QuickRunId = 'refreshLibraries' | 'restart' | 'shutdown'

export interface QuickActionConfirm {
  titleKey: string
  bodyKey: string
  confirmKey: string
  /** The confirm button stays off until this phrase (a text key) is typed. */
  typed?: { phraseKey: string; labelKey: string }
}

export interface QuickAction {
  id: QuickActionId
  labelKey: string
  icon: QuickIconName
  /** The subject the action belongs to; `route` or `run` need it shipped when `needsSubject` is set. */
  subject: SubjectId
  kind: AdminButtonKind
  confirm?: QuickActionConfirm
  run?: QuickRunId
  /** Opens this address instead of running something. */
  route?: () => string
  /** The action does nothing until its subject is shipped ("not available yet"). */
  needsSubject?: boolean
}

export const QUICK_ACTIONS: readonly QuickAction[] = [
  {
    id: 'scan',
    labelKey: 'web_admin_shell_qa_scan',
    icon: 'scan',
    subject: 'libraries',
    kind: 'default',
    run: 'refreshLibraries',
    confirm: {
      titleKey: 'web_admin_shell_qa_scan_title',
      bodyKey: 'web_admin_shell_qa_scan_body',
      confirmKey: 'web_admin_shell_qa_scan_confirm',
    },
  },
  {
    id: 'addUser',
    labelKey: 'web_admin_shell_qa_add_user',
    icon: 'personAdd',
    subject: 'users',
    kind: 'default',
    needsSubject: true,
    route: () => `${nav.admin.users()}?add=1`,
  },
  {
    id: 'restart',
    labelKey: 'web_admin_shell_qa_restart',
    icon: 'restart',
    subject: 'server',
    kind: 'danger',
    run: 'restart',
    confirm: {
      titleKey: 'web_admin_api_restart_confirm_title',
      bodyKey: 'web_admin_api_restart_confirm_body',
      confirmKey: 'web_admin_api_restart',
    },
  },
  {
    id: 'shutdown',
    labelKey: 'web_admin_shell_qa_shutdown',
    icon: 'power',
    subject: 'server',
    kind: 'danger',
    run: 'shutdown',
    confirm: {
      titleKey: 'web_admin_shell_qa_shutdown_title',
      bodyKey: 'web_admin_shell_qa_shutdown_body',
      confirmKey: 'web_admin_shell_qa_shutdown_confirm',
      typed: { phraseKey: 'web_admin_shell_qa_shutdown_phrase', labelKey: 'web_admin_shell_qa_shutdown_field' },
    },
  },
]

/** What a user sees before choosing anything. */
export const DEFAULT_QUICK_ACTIONS: readonly QuickActionId[] = ['scan', 'addUser']

/** True when the action can run now: no subject needed, or its subject is shipped. */
export function isActionAvailable(action: QuickAction, subjects: readonly Subject[] = SUBJECTS): boolean {
  return !action.needsSubject || isShipped(action.subject, subjects)
}

/**
 * The ids to show: `saved` in its order with unknown ids and repeats dropped; the default set when nothing was saved
 * (an empty saved list is a real choice and stays empty).
 */
export function resolveQuickActions(
  saved: readonly string[] | null | undefined,
  registry: readonly QuickAction[] = QUICK_ACTIONS,
): QuickActionId[] {
  const known = new Set<string>(registry.map((a) => a.id))
  const source = saved ?? DEFAULT_QUICK_ACTIONS
  const out: QuickActionId[] = []
  for (const id of source) if (known.has(id) && !out.includes(id as QuickActionId)) out.push(id as QuickActionId)
  return out
}

export function quickActionById(id: string, registry: readonly QuickAction[] = QUICK_ACTIONS): QuickAction | undefined {
  return registry.find((a) => a.id === id)
}
