// Tests for plugin versions: four-part comparison, what runs on the server, update available, and the merged list.
import { describe, expect, it } from 'vitest'
import { compareVersions, isThirdParty, mergePlugins, newestCompatible, runsOn, versionsFor } from './pluginsModel'

const pkg = {
  name: 'Webhook',
  guid: '71552a5a-5c5c-4350-a2ae-ebe451a30173',
  category: 'Administration',
  owner: 'jellyfin',
  versions: [
    { version: '18.0.0.0', targetAbi: '10.11.0.0' },
    { version: '21.0.0.0', targetAbi: '10.11.8.0' },
    { version: '15.0.0.0', targetAbi: '10.9.7.0' },
    { version: '22.0.0.0', targetAbi: '12.4.0.0' },
  ],
}

describe('plugin versions', () => {
  it('compares four-part versions as numbers', () => {
    expect(compareVersions('10.11.11', '10.11.8.0')).toBeGreaterThan(0)
    expect(compareVersions('10.9.0.0', '10.11.0.0')).toBeLessThan(0)
    expect(compareVersions('14.0.0.0', '14.0')).toBe(0)
  })
  it('knows which versions run on the server and which is the newest that does', () => {
    expect(runsOn({ targetAbi: '10.11.8.0' }, '10.11.11')).toBe(true)
    expect(runsOn({ targetAbi: '12.4.0.0' }, '10.11.11')).toBe(false)
    expect(versionsFor(pkg, '10.11.11').map((v) => [v.version, v.compatible])).toEqual([
      ['22.0.0.0', false],
      ['21.0.0.0', true],
      ['18.0.0.0', true],
      ['15.0.0.0', true],
    ])
    expect(newestCompatible(pkg, '10.11.5')?.version).toBe('18.0.0.0')
  })
  it('merges installed and catalogue, with an update only when a newer compatible version exists', () => {
    const installed = [
      { Id: '71552a5a5c5c4350a2aeebe451a30173', Name: 'Webhook', Version: '18.0.0.0', CanUninstall: true, Status: 'Active' as const },
      { Id: 'b8715ed16c4745289ad3f72deb539cd4', Name: 'TMDb', Version: '10.11.11.0', CanUninstall: false, Status: 'Active' as const },
    ]
    const list = mergePlugins(installed, [pkg, { name: 'Fanart', guid: '170a157fac6c437aabddca9c25cebd39', versions: [] }], '10.11.11')
    expect(list.map((p) => p.name)).toEqual(['Fanart', 'TMDb', 'Webhook'])
    expect(list.find((p) => p.name === 'Webhook')?.update?.version).toBe('21.0.0.0')
    expect(list.find((p) => p.name === 'TMDb')).toMatchObject({ builtIn: true, category: 'MoviesAndShows', update: null })
    expect(list.find((p) => p.name === 'Fanart')?.installed).toBeNull()
    expect(mergePlugins([{ ...installed[0]!, Version: '21.0.0.0' }], [pkg], '10.11.11')[0]?.update).toBeNull()
  })
  it('flags repositories other than the official one', () => {
    expect(isThirdParty('https://repo.jellyfin.org/files/plugin/manifest.json')).toBe(false)
    expect(isThirdParty('https://example.test/manifest.json')).toBe(true)
  })
})

describe('plugin states and names', () => {
  it('reads the status and makes initials', async () => {
    const { pluginState, initials, majorMinor } = await import('./pluginsModel')
    const e = (Status?: string) => ({ id: 'x', name: 'n', description: '', category: null, owner: null, installed: Status ? ({ Status } as never) : null, pkg: null, update: null, builtIn: false })
    expect(pluginState(e('Active'))).toBe('active')
    expect(pluginState(e('Restart'))).toBe('restart')
    expect(pluginState(e('Malfunctioned'))).toBe('failed')
    expect(pluginState(e('NotSupported'))).toBe('notSupported')
    expect(pluginState(e())).toBe('available')
    expect(initials('Playback Reporting')).toBe('PR')
    expect(initials('Trakt')).toBe('T')
    expect(initials('LDAP-Auth')).toBe('LA')
    expect(majorMinor('10.11.11')).toBe('10.11')
  })
})

describe('repository trust (security review LOW-3, LOW-4)', () => {
  it('a package without an address is third party; http is not secure', async () => {
    const { isInsecure, isThirdParty } = await import('./pluginsModel')
    expect(isThirdParty(undefined)).toBe(true)
    expect(isThirdParty('')).toBe(true)
    expect(isThirdParty('https://repo.jellyfin.org/files/plugin/manifest.json')).toBe(false)
    expect(isThirdParty('https://repo.jellyfin.org.evil.test/manifest.json')).toBe(true)
    expect(isInsecure('http://plugins.invented.example/manifest.json')).toBe(true)
    expect(isInsecure('https://plugins.invented.example/manifest.json')).toBe(false)
  })
})
