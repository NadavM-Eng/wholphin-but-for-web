// The Network page's fields and checks (boards N-Network, N-Review): each setting's kind, whether it takes effect only after a restart and what a wrong value breaks; what is wrong with a draft (errors block saving), the warnings, and the list of changes the review shows.
import type { NetworkConfiguration } from '@jellyfin/sdk/lib/generated-client/models'

/** The named configuration `network`, with the address families 10.11 also keeps. */
export type NetworkConfig = NetworkConfiguration & { EnableIPv4?: boolean; EnableIPv6?: boolean }
export type NetKey = keyof NetworkConfig & string

export type FieldKind = 'port' | 'switch' | 'text' | 'list' | 'password' | 'filterMode'
export type Panel = 'ports' | 'addresses' | 'remote'

export interface NetField {
  key: NetKey
  kind: FieldKind
  panel: Panel
  /** Takes effect only after a restart (marked ↻). */
  restart: boolean
  /** What a wrong value breaks, said under the label in the warning colour; risky changes need the "I can still reach the server" tick. */
  risky: boolean
}

export const NET_FIELDS: readonly NetField[] = [
  { key: 'InternalHttpPort', kind: 'port', panel: 'ports', restart: true, risky: true },
  { key: 'EnableHttps', kind: 'switch', panel: 'ports', restart: true, risky: false },
  { key: 'InternalHttpsPort', kind: 'port', panel: 'ports', restart: true, risky: false },
  { key: 'RequireHttps', kind: 'switch', panel: 'ports', restart: false, risky: true },
  { key: 'CertificatePath', kind: 'text', panel: 'ports', restart: true, risky: true },
  { key: 'CertificatePassword', kind: 'password', panel: 'ports', restart: true, risky: false },
  { key: 'BaseUrl', kind: 'text', panel: 'ports', restart: true, risky: true },
  { key: 'LocalNetworkAddresses', kind: 'list', panel: 'addresses', restart: true, risky: true },
  { key: 'LocalNetworkSubnets', kind: 'list', panel: 'addresses', restart: false, risky: false },
  { key: 'KnownProxies', kind: 'list', panel: 'addresses', restart: false, risky: true },
  { key: 'IgnoreVirtualInterfaces', kind: 'switch', panel: 'addresses', restart: true, risky: false },
  { key: 'VirtualInterfaceNames', kind: 'list', panel: 'addresses', restart: true, risky: false },
  { key: 'AutoDiscovery', kind: 'switch', panel: 'addresses', restart: true, risky: false },
  { key: 'PublishedServerUriBySubnet', kind: 'list', panel: 'addresses', restart: false, risky: false },
  { key: 'EnablePublishedServerUriByRequest', kind: 'switch', panel: 'addresses', restart: false, risky: false },
  { key: 'EnableRemoteAccess', kind: 'switch', panel: 'remote', restart: false, risky: true },
  { key: 'RemoteIPFilter', kind: 'list', panel: 'remote', restart: false, risky: true },
  { key: 'IsRemoteIPFilterBlacklist', kind: 'filterMode', panel: 'remote', restart: false, risky: true },
  { key: 'PublicHttpPort', kind: 'port', panel: 'remote', restart: true, risky: false },
  { key: 'PublicHttpsPort', kind: 'port', panel: 'remote', restart: true, risky: false },
  { key: 'EnableIPv4', kind: 'switch', panel: 'remote', restart: true, risky: true },
  { key: 'EnableIPv6', kind: 'switch', panel: 'remote', restart: true, risky: false },
  { key: 'EnableUPnP', kind: 'switch', panel: 'remote', restart: true, risky: false },
]

export const fieldOf = (key: string) => NET_FIELDS.find((f) => f.key === key)

/** "a, b , ,c" → ["a", "b", "c"]. */
export function parseList(text: string): string[] {
  return text
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export const validPort = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 65535

export interface NetProblem {
  /** Errors block saving; warnings are said in the review. */
  level: 'error' | 'warn'
  /** A text key and its values. */
  key: string
  fields: NetKey[]
}

/** What the stock page refuses, and what we warn about (research note, "Validations"). */
export function netProblems(c: NetworkConfig, before: NetworkConfig): NetProblem[] {
  const out: NetProblem[] = []
  for (const f of NET_FIELDS) if (f.kind === 'port' && !validPort(c[f.key])) out.push({ level: 'error', key: 'web_admin_net_bad_port', fields: [f.key] })
  if (c.InternalHttpPort === c.InternalHttpsPort) out.push({ level: 'error', key: 'web_admin_net_same_internal', fields: ['InternalHttpPort', 'InternalHttpsPort'] })
  if (c.PublicHttpPort === c.PublicHttpsPort) out.push({ level: 'error', key: 'web_admin_net_same_public', fields: ['PublicHttpPort', 'PublicHttpsPort'] })
  if (c.EnableIPv4 === false && c.EnableIPv6 === false) out.push({ level: 'error', key: 'web_admin_net_no_family', fields: ['EnableIPv4', 'EnableIPv6'] })
  if ((c.EnableHttps || c.RequireHttps) && !c.CertificatePath?.trim()) out.push({ level: 'error', key: c.RequireHttps ? 'web_admin_net_require_no_cert' : 'web_admin_net_https_no_cert', fields: ['CertificatePath'] })
  if (c.BaseUrl && !/^(\/[A-Za-z0-9._~-]+)*\/?$/.test(c.BaseUrl.trim())) out.push({ level: 'error', key: 'web_admin_net_bad_base', fields: ['BaseUrl'] })
  if (before.EnableRemoteAccess !== false && c.EnableRemoteAccess === false) out.push({ level: 'warn', key: 'web_admin_net_warn_remote_off', fields: ['EnableRemoteAccess'] })
  if ((c.RemoteIPFilter ?? []).length > 0 && !c.IsRemoteIPFilterBlacklist && JSON.stringify(c.RemoteIPFilter) !== JSON.stringify(before.RemoteIPFilter)) out.push({ level: 'warn', key: 'web_admin_net_warn_allowlist', fields: ['RemoteIPFilter'] })
  return out
}

export interface NetChange {
  key: NetKey
  before: string
  after: string
}

/** The changed settings, as text for the review ("off → on", "8920 → 443", "empty → 192.0.2.10"); a password shows as dots. */
export function netChanges(before: NetworkConfig, after: NetworkConfig, words: { on: string; off: string; empty: string; allow: string; block: string }): NetChange[] {
  const text = (f: NetField, v: unknown): string => {
    if (f.kind === 'switch') return v ? words.on : words.off
    if (f.kind === 'filterMode') return v ? words.block : words.allow
    if (f.kind === 'password') return v ? '••••••' : words.empty
    if (Array.isArray(v)) return v.length ? v.join(', ') : words.empty
    return v == null || v === '' ? words.empty : String(v)
  }
  const out: NetChange[] = []
  for (const f of NET_FIELDS) {
    const a = before[f.key]
    const b = after[f.key]
    if (JSON.stringify(a ?? null) === JSON.stringify(b ?? null)) continue
    if (f.kind === 'switch' && !!a === !!b) continue
    if (f.kind === 'list' && JSON.stringify(a ?? []) === JSON.stringify(b ?? [])) continue
    out.push({ key: f.key, before: text(f, a), after: text(f, b) })
  }
  return out
}
