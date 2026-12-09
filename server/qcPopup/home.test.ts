// The "at home" test for one-tap QR sign-in: this server's own networks or exactly the site's public IPv4; never loopback, never carrier NAT, never another /64, never when switched off.
import type { NetworkInterfaceInfo } from 'node:os'
import { describe, expect, it } from 'vitest'
import { createHomeTest, homeInterfaceNames, isLoopback, isPublicIPv4 } from './home.ts'

const iface = (address: string, netmask: string, family: 'IPv4' | 'IPv6', internal = false) =>
  ({ address, netmask, family, internal, mac: '00:00:00:00:00:00', cidr: null }) as unknown as NetworkInterfaceInfo
/** A home PC: a /24 LAN, a global IPv6 /64 and a ULA /64, loopback, Tailscale, a link-local IPv6. */
const HOME = {
  Ethernet: [iface('192.168.1.10', '255.255.255.0', 'IPv4'), iface('2001:db8:1234:5678::10', 'ffff:ffff:ffff:ffff::', 'IPv6'), iface('fd12:3456:789a:1::10', 'ffff:ffff:ffff:ffff::', 'IPv6'), iface('fe80::1', 'ffff:ffff:ffff:ffff::', 'IPv6')],
  'Loopback Pseudo-Interface 1': [iface('127.0.0.1', '255.0.0.0', 'IPv4', true), iface('::1', 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', 'IPv6', true)],
  Tailscale: [iface('100.101.102.103', '255.192.0.0', 'IPv4')],
}
const SITE = '203.0.113.20'

function make(opts: { enabled?: boolean; homeName?: string | null; answer?: string[] | Error } = {}) {
  let t = 0
  let lookups = 0
  const home = createHomeTest({
    enabled: opts.enabled ?? true,
    homeName: opts.homeName === undefined ? 'watch.example' : opts.homeName,
    interfaces: () => HOME,
    resolve4: async () => {
      lookups += 1
      if (opts.answer instanceof Error) throw opts.answer
      return opts.answer ?? [SITE]
    },
    now: () => t,
  })
  return { home, advance: (ms: number) => (t += ms), lookups: () => lookups }
}

describe('one-tap home test', () => {
  it("counts this server's own networks: the LAN by its netmask, IPv6 global and ULA by the /64", async () => {
    const { home } = make({ homeName: null })
    for (const a of ['192.168.1.33', '::ffff:192.168.1.200', '2001:db8:1234:5678:abcd::1', '[fd12:3456:789a:1::99]']) expect(await home.isHome(a)).toBe(true)
  })

  it('never counts loopback, carrier NAT or Tailscale, link-local, another /64, another LAN, or nothing', async () => {
    const { home } = make({ homeName: null })
    for (const a of ['127.0.0.1', '::1', '::ffff:127.0.0.1', '100.101.102.200', 'fe80::2', '2001:db8:1234:5679::1', '192.168.2.5', '10.0.0.5', '', 'unknown']) expect(await home.isHome(a)).toBe(false)
    expect(await home.isHome(undefined)).toBe(false)
  })

  it("counts exactly the public IPv4 the site's name resolves to, and nothing near it", async () => {
    const { home } = make()
    expect(await home.isHome(SITE)).toBe(true)
    expect(await home.isHome(`::ffff:${SITE}`)).toBe(true)
    expect(await home.isHome('203.0.113.21')).toBe(false)
    // an IPv6 client never matches the name: it has no AAAA record
    expect(await home.isHome('2001:db8:ffff::1')).toBe(false)
  })

  it('treats a failed lookup, several addresses, or a non-public answer as not home', async () => {
    for (const answer of [new Error('ENOTFOUND'), [SITE, '203.0.113.21'], [], ['192.168.1.1'], ['100.64.1.1'], ['127.0.0.1']]) {
      const { home } = make({ answer })
      expect(await home.isHome(SITE)).toBe(false)
    }
  })

  it('caches the site address for 60 s at most', async () => {
    const m = make()
    await m.home.isHome(SITE)
    await m.home.isHome(SITE)
    expect(m.lookups()).toBe(1)
    m.advance(60_000)
    await m.home.isHome(SITE)
    expect(m.lookups()).toBe(2)
  })

  it('counts an IPv4 network only when it is private and /16 or narrower: VPN adapters with public ranges never count (T5)', async () => {
    const home = createHomeTest({
      enabled: true,
      homeName: null,
      interfaces: () => ({
        ...HOME,
        Hamachi: [iface('25.12.34.56', '255.0.0.0', 'IPv4')],
        'Radmin VPN': [iface('26.1.2.3', '255.0.0.0', 'IPv4')],
        'Wide LAN': [iface('10.20.30.40', '255.0.0.0', 'IPv4')],
        'Wide 172': [iface('172.16.5.5', '255.240.0.0', 'IPv4')],
        'Office LAN': [iface('10.1.2.3', '255.255.255.0', 'IPv4')],
      }),
      resolve4: async () => [],
    })
    for (const a of ['25.99.88.77', '26.1.2.4', '10.99.0.1', '172.20.1.1']) expect(await home.isHome(a)).toBe(false)
    expect(await home.isHome('10.1.2.200')).toBe(true)
    expect(homeInterfaceNames(null, { ...HOME, Hamachi: [iface('25.12.34.56', '255.0.0.0', 'IPv4')] })).toEqual(['Ethernet'])
  })

  it('leaves out virtual machine, WSL and VPN adapters by name, unless QC_HOME_INTERFACES lists exactly what counts', async () => {
    const list = {
      'Ethernet 2': [iface('192.168.1.10', '255.255.255.0', 'IPv4')],
      'vEthernet (WSL (Hyper-V firewall))': [iface('172.20.112.1', '255.255.240.0', 'IPv4')],
      'VMware Network Adapter VMnet8': [iface('192.168.80.1', '255.255.255.0', 'IPv4')],
      Tailscale: [iface('fd7a:115c:a1e0::1', 'ffff:ffff:ffff:ffff::', 'IPv6')],
      docker0: [iface('172.17.0.1', '255.255.0.0', 'IPv4')],
    }
    expect(homeInterfaceNames(null, list)).toEqual(['Ethernet 2'])
    const byDefault = createHomeTest({ enabled: true, homeName: null, interfaces: () => list, resolve4: async () => [] })
    for (const a of ['172.20.112.5', '192.168.80.5', 'fd7a:115c:a1e0::99', '172.17.0.5']) expect(await byDefault.isHome(a)).toBe(false)
    expect(await byDefault.isHome('192.168.1.77')).toBe(true)
    const listed = createHomeTest({ enabled: true, homeName: null, interfaceNames: ['VMware Network Adapter VMnet8'], interfaces: () => list, resolve4: async () => [] })
    expect(await listed.isHome('192.168.80.5')).toBe(true)
    expect(await listed.isHome('192.168.1.77')).toBe(false)
  })

  it('counts nobody while switched off', async () => {
    const { home } = make({ enabled: false })
    for (const a of ['192.168.1.33', SITE, '2001:db8:1234:5678::1']) expect(await home.isHome(a)).toBe(false)
  })

  it('knows loopback and public IPv4 when it sees them', () => {
    expect(isLoopback('127.8.9.10')).toBe(true)
    expect(isLoopback('0:0:0:0:0:0:0:1')).toBe(true)
    expect(isLoopback('192.168.1.1')).toBe(false)
    for (const a of ['8.8.8.8', SITE]) expect(isPublicIPv4(a)).toBe(true)
    for (const a of ['10.1.1.1', '172.20.0.1', '192.168.0.1', '100.64.0.1', '169.254.1.1', '0.1.2.3', '224.0.0.1', '255.255.255.255', 'example']) expect(isPublicIPv4(a)).toBe(false)
  })
})
