// Tests for the plugin settings bridge's allowance: a page reaches its own settings and pages only, plus the extras listed for it.
import { describe, expect, it } from 'vitest'
import { allowanceFor, refusal } from './settingsBridge'

const PAGES = [
  { Name: 'fanart', PluginId: '170a157fac6c437aabddca9c25cebd39' },
  { Name: 'fanartjs', PluginId: '170a157fac6c437aabddca9c25cebd39' },
  { Name: 'playback_report_settings', PluginId: '5c53438191a343cb907a35aa02eb9d2c' },
]
const fanart = allowanceFor('170a157f-ac6c-437a-abdd-ca9c25cebd39', PAGES)
const pr = allowanceFor('5c53438191a343cb907a35aa02eb9d2c', PAGES)

describe('plugin settings bridge', () => {
  it('lets a page read and save its own settings and read its own pages', () => {
    expect(refusal({ op: 'getPluginConfiguration', pluginId: '170a157f-ac6c-437a-abdd-ca9c25cebd39' }, fanart)).toBeNull()
    expect(refusal({ op: 'updatePluginConfiguration', pluginId: '170a157fac6c437aabddca9c25cebd39', config: {} }, fanart)).toBeNull()
    expect(refusal({ op: 'getPage', name: 'fanartjs' }, fanart)).toBeNull()
    expect(refusal({ op: 'getUsers' }, fanart)).toBeNull()
  })
  it('refuses other plugins, server settings and API paths that are not listed', () => {
    expect(refusal({ op: 'getPluginConfiguration', pluginId: '5c53438191a343cb907a35aa02eb9d2c' }, fanart)).not.toBeNull()
    expect(refusal({ op: 'getPage', name: 'playback_report_settings' }, fanart)).not.toBeNull()
    expect(refusal({ op: 'getNamedConfiguration', key: 'network' }, fanart)).not.toBeNull()
    expect(refusal({ op: 'request', method: 'GET', path: 'Users' }, fanart)).not.toBeNull()
    expect(refusal({ op: 'request', method: 'POST', path: 'System/Restart' }, pr)).not.toBeNull()
  })
  it('gives a listed plugin its extras, and nothing that climbs out of them', () => {
    expect(refusal({ op: 'getNamedConfiguration', key: 'playback_reporting' }, pr)).toBeNull()
    expect(refusal({ op: 'request', method: 'GET', path: 'user_usage_stats/user_list?stamp=1' }, pr)).toBeNull()
    expect(refusal({ op: 'request', method: 'POST', path: 'user_usage_stats/user_list' }, pr)).not.toBeNull()
    expect(refusal({ op: 'request', method: 'GET', path: 'user_usage_stats/../Users' }, pr)).not.toBeNull()
    expect(refusal({ op: 'request', method: 'GET', path: 'user_usage_stats/%2e%2e/Users' }, pr)).not.toBeNull()
    expect(refusal({ op: 'request', method: 'GET', path: 'https://evil.test/x' }, pr)).not.toBeNull()
  })
})

describe('the bridge path check (security review HIGH-1)', () => {
  const tmdb = allowanceFor('b8715ed16c4745289ad3f72deb539cd4', [])
  it('refuses control characters, encoded dots and slashes, backslashes, double slashes and climbing', async () => {
    const { canonicalPath } = await import('./settingsBridge')
    for (const bad of [
      'user_usage_stats/.\t./Auth/Keys',
      'user_usage_stats/.\n./Auth/Keys',
      'user_usage_stats/.\r./Auth/Keys',
      'user_usage_stats/%2e%2e/Users',
      'user_usage_stats/%2E%2E/Users',
      'user_usage_stats/%2fUsers',
      'user_usage_stats\\..\\Users',
      'user_usage_stats//Users',
      'user_usage_stats/../../../Users',
      'user_usage_stats/./x',
      '../Auth/Keys',
      '/Users',
      'https://evil.test/x',
      'user_usage_stats/a b',
      'user_usage_stats/x?a=1?b=2',
    ]) {
      expect(canonicalPath(bad), JSON.stringify(bad)).toBeNull()
      expect(refusal({ op: 'request', method: 'GET', path: bad }, pr), JSON.stringify(bad)).not.toBeNull()
    }
    expect(refusal({ op: 'request', method: 'GET', path: 'tmdb/ClientConfiguration/.\t./.\t./Users' }, tmdb)).not.toBeNull()
    expect(canonicalPath(42)).toBeNull()
  })
  it('matches on a segment boundary, TMDb exactly, and sends the canonical path and query', async () => {
    const { canonicalPath } = await import('./settingsBridge')
    expect(refusal({ op: 'request', method: 'GET', path: 'tmdb/ClientConfiguration' }, tmdb)).toBeNull()
    expect(refusal({ op: 'request', method: 'GET', path: 'tmdb/ClientConfigurationX' }, tmdb)).not.toBeNull()
    expect(refusal({ op: 'request', method: 'GET', path: 'tmdb/ClientConfiguration/x' }, tmdb)).not.toBeNull()
    expect(refusal({ op: 'request', method: 'GET', path: 'user_usage_statsX/Users' }, pr)).not.toBeNull()
    expect(refusal({ op: 'request', method: 'GET', path: 'user_usage_stats/user_list' }, pr)).toBeNull()
    expect(canonicalPath('user_usage_stats/user_list?stamp=1&x=a%20b')).toEqual({ path: 'user_usage_stats/user_list', search: '?stamp=1&x=a%20b' })
  })
  it('type-checks every message field, and a "__proto__" plugin id finds no extras', async () => {
    const { parseCall } = await import('./settingsBridge')
    expect(parseCall({ op: 'getPluginConfiguration', pluginId: 5 })).toBeNull()
    expect(parseCall({ op: 'request', method: 'DELETE', path: 'x' })).toBeNull()
    expect(parseCall({ op: 'request', method: 'GET', path: ['x'] })).toBeNull()
    expect(parseCall({ op: 'updatePluginConfiguration', pluginId: 'a', config: 'x' })).toBeNull()
    expect(parseCall({ op: 'nope' })).toBeNull()
    expect(parseCall(null)).toBeNull()
    expect(parseCall({ op: 'getUsers' })).toEqual({ op: 'getUsers' })
    expect(() => allowanceFor('__proto__', [])).not.toThrow()
    expect(allowanceFor('__proto__', []).api).toEqual([])
  })
})
