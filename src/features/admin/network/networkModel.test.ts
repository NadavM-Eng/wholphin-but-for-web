import { describe, expect, it } from 'vitest'
import { netChanges, netProblems, parseList, type NetworkConfig } from './networkModel'

const base: NetworkConfig = {
  InternalHttpPort: 8096,
  InternalHttpsPort: 8920,
  PublicHttpPort: 8096,
  PublicHttpsPort: 8920,
  EnableHttps: false,
  RequireHttps: false,
  CertificatePath: '',
  EnableRemoteAccess: true,
  EnableIPv4: true,
  EnableIPv6: false,
  KnownProxies: [],
  RemoteIPFilter: [],
}
const words = { on: 'on', off: 'off', empty: 'empty', allow: 'Allow only these', block: 'Block these' }

describe('network model', () => {
  it('reads lists', () => {
    expect(parseList(' 192.0.2.0/24, ,10.0.0.0/8\nfd00::/8')).toEqual(['192.0.2.0/24', '10.0.0.0/8', 'fd00::/8'])
  })
  it('refuses what the stock page refuses', () => {
    expect(netProblems(base, base)).toEqual([])
    const bad = { ...base, PublicHttpsPort: 8096, RequireHttps: true, EnableIPv4: false, InternalHttpPort: 70000 }
    expect(netProblems(bad, base).map((p) => p.key)).toEqual(['web_admin_net_bad_port', 'web_admin_net_same_public', 'web_admin_net_no_family', 'web_admin_net_require_no_cert'])
    expect(netProblems({ ...base, BaseUrl: '/jellyfin' }, base)).toEqual([])
    expect(netProblems({ ...base, BaseUrl: 'http://x' }, base)[0]!.key).toBe('web_admin_net_bad_base')
  })
  it('warns about cutting off remote people', () => {
    expect(netProblems({ ...base, EnableRemoteAccess: false }, base)).toEqual([{ level: 'warn', key: 'web_admin_net_warn_remote_off', fields: ['EnableRemoteAccess'] }])
  })
  it('lists the changes as the review says them', () => {
    const after = { ...base, RequireHttps: true, PublicHttpsPort: 443, KnownProxies: ['192.0.2.10'] }
    expect(netChanges(base, after, words)).toEqual([
      { key: 'RequireHttps', before: 'off', after: 'on' },
      { key: 'KnownProxies', before: 'empty', after: '192.0.2.10' },
      { key: 'PublicHttpsPort', before: '8920', after: '443' },
    ])
  })
})
