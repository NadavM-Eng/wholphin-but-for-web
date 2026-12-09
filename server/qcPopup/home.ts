// Whether a client is "at home" for one-tap QR sign-in: on one of this server's own networks, or exactly the public IPv4 the site's own name resolves to; never loopback, and off unless the owner turns it on.
import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os'
import { Resolver } from 'node:dns/promises'

/** Design: docs/spec/auth/qr-one-tap-plan.md, security review 8 (T1) and its addendum. */
export interface HomeTestOptions {
  /** QC_ONE_TAP: until the owner confirms the home's IPv4 is not shared with other customers, nobody is at home. */
  enabled: boolean
  /** The site's own public name (QC_HOME_NAME, else SIGNUP_PUBLIC_URL's host); null: only the own-network test. */
  homeName: string | null
  /** QC_HOME_INTERFACES: only these interfaces count as home; unset, every one but known virtual and VPN adapters. */
  interfaceNames?: string[] | null
  /** This server's interfaces (os.networkInterfaces in production). */
  interfaces?: () => Record<string, NetworkInterfaceInfo[] | undefined>
  /** The A records of a name (a DNS query, not the hosts file, in production). */
  resolve4?: (name: string) => Promise<string[]>
  now?: () => number
}

const INTERFACES_MS = 5 * 60_000
/** Security review 8, addendum 4: the site's address is cached for 60 s at most; a failure for 10 s. */
const RESOLVE_MS = 60_000
const RESOLVE_FAILED_MS = 10_000

/** An address as compared here: lower case, no brackets or zone, an IPv4-mapped IPv6 address as its IPv4. */
export function plainAddress(address: string | undefined | null): string {
  const a = (address ?? '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '')
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(a)
  return mapped ? mapped[1] : a
}

function v4(a: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(a)
  if (!m) return null
  const p = m.slice(1).map(Number)
  return p.every((n) => n <= 255) ? p : null
}
const v4Number = (p: number[]) => ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3]

/** The eight 16-bit groups of an IPv6 address, or null. */
function v6(a: string): number[] | null {
  if (!a.includes(':') || !/^[0-9a-f:]+$/.test(a)) return null
  const [head, tail = ''] = a.split('::')
  if (a.split('::').length > 2) return null
  const h = head ? head.split(':') : []
  const t = a.includes('::') && tail ? tail.split(':') : []
  const groups = a.includes('::') ? [...h, ...Array<string>(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h
  if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null
  return groups.map((g) => parseInt(g, 16))
}

/** Loopback never counts, in any form (review 8, addendum 1): the PC types the code. */
export function isLoopback(address: string): boolean {
  const a = plainAddress(address)
  const p4 = v4(a)
  if (p4) return p4[0] === 127
  const p6 = v6(a)
  return !!p6 && p6.slice(0, 7).every((g) => g === 0) && p6[7] === 1
}

/** A public IPv4: not private, loopback, carrier NAT (100.64/10), link-local, "this network", multicast or reserved. */
export function isPublicIPv4(address: string): boolean {
  const p = v4(plainAddress(address))
  if (!p) return false
  const [a, b] = p
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false
  if (a === 100 && b >= 64 && b <= 127) return false
  if (a === 169 && b === 254) return false
  if (a === 172 && b >= 16 && b <= 31) return false
  if (a === 192 && b === 168) return false
  return true
}

type Net = { kind: 4; base: number; mask: number } | { kind: 6; prefix: number[] }

/**
 * Adapters that are not the home network, left out by name unless QC_HOME_INTERFACES lists them: virtual machines and
 * WSL (the PC's own guests), and VPNs, whose peers can be anywhere (Tailscale's IPv6 is a ULA, Hamachi and Radmin use
 * public IPv4 ranges). Names are what Windows, macOS and Linux call them.
 */
const VIRTUAL_ADAPTER = /vEthernet|Hyper-V|VMware|VirtualBox|vboxnet|Parallels|Tailscale|ZeroTier|Hamachi|Radmin|WireGuard|NordLynx|OpenVPN|Npcap|TAP-Windows|^(?:wg|tun|tap|utun|docker|br-|veth|virbr|vmnet|zt|ham)\d*/i

/** 10/8, 172.16/12, 192.168/16: the only IPv4 ranges a home LAN uses. */
const isRfc1918 = (p: number[]) => p[0] === 10 || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168)

/**
 * This server's own networks (review 8, T1), with the interface each came from: IPv4 by the interface's netmask, IPv6
 * (global or ULA) by its /64. IPv4 counts only on a private (RFC 1918) address with a mask of /16 or narrower (review 8,
 * T5): mesh and gaming VPNs put public ranges on a virtual adapter (Hamachi 25.0.0.0/8, Radmin 26.0.0.0/8), whose
 * peers, and anyone really holding such an address, must not be home. Carrier NAT (100.64/10, Tailscale) and
 * link-local are not private, so they never count.
 */
export function ownNetworkList(list: Record<string, NetworkInterfaceInfo[] | undefined>, only: readonly string[] | null = null): Array<{ name: string; net: Net }> {
  const out: Array<{ name: string; net: Net }> = []
  for (const [name, infos] of Object.entries(list)) {
    if (only ? !only.includes(name) : VIRTUAL_ADAPTER.test(name)) continue
    for (const i of infos ?? []) {
      if (i.internal || isLoopback(i.address)) continue
      if (i.family === 'IPv4') {
        const p = v4(i.address)
        const m = v4(i.netmask)
        if (!p || !m || !isRfc1918(p)) continue
        const mask = v4Number(m)
        // wider than /16: not one home LAN
        if (((mask >>> 16) & 0xffff) !== 0xffff) continue
        out.push({ name, net: { kind: 4, base: (v4Number(p) & mask) >>> 0, mask } })
      } else {
        const g = v6(plainAddress(i.address))
        if (!g) continue
        // link-local (fe80::/10) cannot come through the proxy; only global (2000::/3) and ULA (fc00::/7) count
        const global = (g[0] & 0xe000) === 0x2000
        const ula = (g[0] & 0xfe00) === 0xfc00
        if (!global && !ula) continue
        out.push({ name, net: { kind: 6, prefix: g.slice(0, 4) } })
      }
    }
  }
  return out
}

export const ownNetworks = (list: Record<string, NetworkInterfaceInfo[] | undefined>, only: readonly string[] | null = null): Net[] =>
  ownNetworkList(list, only).map((x) => x.net)

/** The names (never the addresses) of the interfaces that count as home, for the start-up log (review 8, T5). */
export function homeInterfaceNames(only: readonly string[] | null = null, list: Record<string, NetworkInterfaceInfo[] | undefined> = networkInterfaces()): string[] {
  return [...new Set(ownNetworkList(list, only).map((x) => x.name))]
}

export function inNetworks(address: string, nets: Net[]): boolean {
  const a = plainAddress(address)
  if (isLoopback(a)) return false
  const p4 = v4(a)
  if (p4) {
    const n = v4Number(p4)
    return nets.some((x) => x.kind === 4 && ((n & x.mask) >>> 0) === x.base)
  }
  const g = v6(a)
  if (!g) return false
  return nets.some((x) => x.kind === 6 && x.prefix.every((v, i) => v === g[i]))
}

export interface HomeTest {
  /** True only when the client is at home; any doubt or failure is "not home". */
  isHome(address: string | undefined | null): Promise<boolean>
  readonly enabled: boolean
}

export function createHomeTest(opts: HomeTestOptions): HomeTest {
  const now = opts.now ?? Date.now
  const readInterfaces = opts.interfaces ?? networkInterfaces
  const resolver = new Resolver({ timeout: 3000, tries: 2 })
  const resolve4 = opts.resolve4 ?? ((name: string) => resolver.resolve4(name))
  let nets: Net[] = []
  let netsAt = -Infinity
  let site: { address: string | null; until: number; pending?: Promise<string | null> } = { address: null, until: -Infinity }

  const networks = () => {
    const t = now()
    if (t - netsAt >= INTERFACES_MS) {
      try {
        nets = ownNetworks(readInterfaces(), opts.interfaceNames ?? null)
      } catch {
        nets = []
      }
      netsAt = t
    }
    return nets
  }

  /** The site's one public IPv4 right now, or null (no name, a failure, none, several, or not public). */
  const siteAddress = async (): Promise<string | null> => {
    if (!opts.homeName) return null
    const t = now()
    if (site.until > t) return site.address
    if (site.pending) return site.pending
    const pending = (async () => {
      try {
        const list = await resolve4(opts.homeName as string)
        const one = list.length === 1 && isPublicIPv4(list[0]) ? plainAddress(list[0]) : null
        site = { address: one, until: now() + RESOLVE_MS }
        return one
      } catch {
        site = { address: null, until: now() + RESOLVE_FAILED_MS }
        return null
      }
    })()
    site = { ...site, pending }
    return pending
  }

  return {
    enabled: opts.enabled,
    async isHome(address) {
      if (!opts.enabled || !address) return false
      const a = plainAddress(address)
      if (!a || isLoopback(a)) return false
      if (inNetworks(a, networks())) return true
      // only IPv4 can equal the site's address: the name has no AAAA record (review 8, addendum 4)
      if (!v4(a)) return false
      const s = await siteAddress()
      return s != null && s === a
    },
  }
}
