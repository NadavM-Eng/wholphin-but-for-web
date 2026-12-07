// Unit tests of the restart reasons: installed packages first, then plugins that wait, else the server's own flag.
import { describe, expect, it } from 'vitest'
import { restartReasons, shortRestartReason } from './restartReasons'

describe('restartReasons', () => {
  it('names installed packages and waiting plugins once each', () => {
    const reasons = restartReasons(
      { HasPendingRestart: true, CompletedInstallations: [{ Name: 'Playback Reporting', Version: '17.0.0.0' }] },
      [
        { Name: 'Playback Reporting', Status: 'Restart' },
        { Name: 'Open Subtitles', Status: 'Restart' },
        { Name: 'TMDb', Status: 'Active' },
      ],
      false,
    )
    expect(reasons).toEqual([
      { key: 'web_admin_shell_reason_installed', p1: 'Playback Reporting', p2: '17.0.0.0' },
      { key: 'web_admin_shell_reason_plugin', p1: 'Open Subtitles' },
    ])
  })

  it('falls back to the server flag or the socket message; nothing when no restart is due', () => {
    expect(restartReasons({ HasPendingRestart: true }, [], false)).toEqual([{ key: 'web_admin_shell_reason_server' }])
    expect(restartReasons({ HasPendingRestart: false }, [], true)).toEqual([{ key: 'web_admin_shell_reason_server' }])
    expect(restartReasons({ HasPendingRestart: false }, [], false)).toEqual([])
  })
})

describe('shortRestartReason', () => {
  it('counts plugins and says nothing longer', () => {
    expect(shortRestartReason([])).toBeNull()
    expect(shortRestartReason([{ key: 'web_admin_shell_reason_server' }])).toEqual({ key: 'web_admin_shell_short_server' })
    expect(shortRestartReason([{ key: 'web_admin_shell_reason_installed', p1: 'A' }, { key: 'web_admin_shell_reason_installed', p1: 'B' }])).toEqual({ key: 'web_admin_shell_short_installed', count: 2 })
    expect(shortRestartReason([{ key: 'web_admin_shell_reason_installed', p1: 'A' }, { key: 'web_admin_shell_reason_plugin', p1: 'B' }])).toEqual({ key: 'web_admin_shell_short_changed', count: 2 })
  })
})
