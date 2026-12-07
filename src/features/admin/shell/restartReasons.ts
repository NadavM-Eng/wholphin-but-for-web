// Why the server needs a restart, from what it reports: packages installed since it started, plugins that wait for a restart (enabled, disabled or removed), or only its own "restart pending" flag.
import type { PluginInfo, SystemInfo } from '@jellyfin/sdk/lib/generated-client/models'

export type RestartReason = { key: string; p1?: string; p2?: string }

export function restartReasons(info: SystemInfo | undefined, plugins: readonly PluginInfo[] | undefined, messageSeen: boolean): RestartReason[] {
  const out: RestartReason[] = []
  const named = new Set<string>()
  for (const inst of info?.CompletedInstallations ?? []) {
    if (!inst.Name) continue
    named.add(inst.Name)
    out.push({ key: 'web_admin_shell_reason_installed', p1: inst.Name, p2: inst.Version ?? '' })
  }
  for (const p of plugins ?? []) {
    if (p.Status !== 'Restart' || !p.Name || named.has(p.Name)) continue
    named.add(p.Name)
    out.push({ key: 'web_admin_shell_reason_plugin', p1: p.Name })
  }
  if (out.length === 0 && (info?.HasPendingRestart || messageSeen)) out.push({ key: 'web_admin_shell_reason_server' })
  return out
}

/**
 * The bar's few words for a list of reasons: "1 plugin installed", "3 plugins changed", "settings changed"; the
 * names stay in the tooltip and the confirmation.
 */
export function shortRestartReason(reasons: readonly RestartReason[]): { key: string; count?: number } | null {
  if (reasons.length === 0) return null
  const installed = reasons.filter((r) => r.key === 'web_admin_shell_reason_installed').length
  const changed = reasons.filter((r) => r.key === 'web_admin_shell_reason_plugin').length
  if (installed + changed === 0) return { key: 'web_admin_shell_short_server' }
  if (changed === 0) return { key: 'web_admin_shell_short_installed', count: installed }
  return { key: 'web_admin_shell_short_changed', count: installed + changed }
}
