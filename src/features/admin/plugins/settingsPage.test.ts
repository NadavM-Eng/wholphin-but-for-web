import { describe, expect, it } from 'vitest'
import { settingsPageOf } from './settingsPage'

const p = (Name: string, PluginId = 'aa') => ({ Name, PluginId })

describe('settingsPageOf', () => {
  it('leaves scripts out and prefers a settings page', () => {
    expect(settingsPageOf([p('fanart'), p('fanartjs')], 'aa')).toBe('fanart')
    expect(settingsPageOf([p('Webhook'), p('Webhook.js')], 'aa')).toBe('Webhook')
    expect(settingsPageOf([p('custom_query'), p('custom_query.js'), p('playback_report_settings'), p('user_playback_report')], 'aa')).toBe('playback_report_settings')
    expect(settingsPageOf([p('TMDb', 'bb')], 'aa')).toBeNull()
    expect(settingsPageOf([p('TMDb', 'B8-71')], 'b871')).toBe('TMDb')
  })
})
