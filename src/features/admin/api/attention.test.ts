// Tests of the Overview's "needs attention" list and the now-playing view model.
import type { SessionInfoDto, SystemStorageDto } from '@jellyfin/sdk/lib/generated-client/models'
import { describe, expect, it } from 'vitest'
import { toNowPlaying } from './nowPlaying'
import { buildAttention, diskUsages, unmeasuredLibraries } from './useAttention'
import { hmToTimeOfDayTicks, minutesToTicks, timeOfDayTicksToHm } from './ticks'

const folder = (path: string, used: number, free: number, deviceId: string | null) => ({
  Path: path,
  UsedSpace: used,
  FreeSpace: free,
  DeviceId: deviceId,
})

describe('buildAttention', () => {
  it('is empty when everything is fine', () => {
    expect(
      buildAttention({
        systemInfo: { HasPendingRestart: false, HasUpdateAvailable: false },
        tasks: [{ Id: 't', LastExecutionResult: { Status: 'Completed' } }],
        plugins: [{ Id: 'p', Name: 'P', Status: 'Active' }],
      }),
    ).toEqual([])
  })

  it('lists one restart item for a pending restart, a message or a plugin that needs one', () => {
    for (const input of [
      { systemInfo: { HasPendingRestart: true } },
      { restartRequiredMessage: true },
      { plugins: [{ Id: 'p', Name: 'P', Status: 'Restart' as const }] },
    ]) {
      expect(buildAttention(input).filter((i) => i.kind === 'restart')).toHaveLength(1)
    }
  })

  it('lists failed task runs but not cancelled ones', () => {
    const items = buildAttention({
      tasks: [
        { Id: 'a', Name: 'Scan', LastExecutionResult: { Status: 'Failed' } },
        { Id: 'b', Name: 'Other', LastExecutionResult: { Status: 'Cancelled' } },
        { Id: 'c', Name: 'Never ran' },
      ],
    })
    expect(items.map((i) => i.id)).toEqual(['task:a'])
    expect(items[0]?.values).toEqual({ p1: 'Scan' })
  })

  it('flags disks from 90 percent, once per device, named after a library', () => {
    const storage = {
      ProgramDataFolder: folder('/data', 91, 9, 'd1'),
      CacheFolder: folder('/cache', 91, 9, 'd1'),
      Libraries: [{ Id: 'l', Name: 'Movies', Folders: [folder('/movies', 96, 4, 'd2')] }],
    } as SystemStorageDto
    const items = buildAttention({ storage })
    expect(items.map((i) => [i.id, i.severity, i.values])).toEqual([
      ['disk:/movies', 'err', { p1: 'Movies', p2: 96 }],
      ['disk:/data', 'warn', { p1: '/data', p2: 91 }],
    ])
    expect(diskUsages(storage)).toHaveLength(2)
  })

  it('merges folders of one disk whose device ids all differ (the test server)', () => {
    const storage = {
      ProgramDataFolder: folder('/config', 95, 5, 'a'),
      CacheFolder: folder('/cache', 95, 5, 'b'),
      LogFolder: folder('/config/log', 95, 5, 'c'),
    } as SystemStorageDto
    expect(diskUsages(storage).map((d) => d.path)).toEqual(['/config'])
    expect(buildAttention({ storage })).toHaveLength(1)
  })

  it('keeps two disks under one library apart, with unique ids and labels', () => {
    const storage = {
      Libraries: [{ Id: 'l', Name: 'Movies', Folders: [folder('/m1', 96, 4, 'x'), folder('/m2', 50, 50, 'y')] }],
    } as SystemStorageDto
    expect(diskUsages(storage).map((d) => d.label)).toEqual(['Movies (/m1)', 'Movies (/m2)'])
    const items = buildAttention({ storage })
    expect(items.map((i) => i.id)).toEqual(['disk:/m1'])
    const both = buildAttention({ storage: { Libraries: [{ Id: 'l', Name: 'M', Folders: [folder('/a', 95, 5, 'x'), folder('/b', 96, 4, 'y')] }] } as SystemStorageDto })
    expect(new Set(both.map((i) => i.id)).size).toBe(2)
  })

  it('merges folders of one disk whose byte counts drifted a little between two reads', () => {
    const storage = {
      ProgramDataFolder: folder('/config', 3_000_000_000_000, 500_000_000_000, 'a'),
      CacheFolder: folder('/cache', 3_000_000_100_000, 499_999_900_000, 'b'),
    } as SystemStorageDto
    expect(diskUsages(storage)).toHaveLength(1)
  })

  it('treats folders with one device id as one disk although their bytes differ slightly', () => {
    const storage = {
      ProgramDataFolder: folder('/config', 95, 5, 'same'),
      CacheFolder: folder('/cache', 95.1, 4.9, 'same'),
    } as SystemStorageDto
    expect(diskUsages(storage).map((d) => d.path)).toEqual(['/config'])
  })

  it('names every library on a shared disk, Windows paths too (owner: only one of several showed)', () => {
    const storage = {
      ProgramDataFolder: folder(String.raw`C:\ProgramData\Jellyfin\Server`, 300, 700, 'c'),
      Libraries: [
        { Id: '1', Name: 'Films', Folders: [folder(String.raw`D:\Media\Films`, 940, 60, 'd')] },
        { Id: '2', Name: 'Series', Folders: [folder(String.raw`D:\Media\Series`, 940, 60, 'd')] },
        { Id: '3', Name: 'Kids', Folders: [folder(String.raw`D:\Kids`, 940.0001, 59.9999, 'e')] },
        { Id: '4', Name: 'Archive', Folders: [folder(String.raw`\\nas\archive`, 0, 0, null)] },
      ],
    } as SystemStorageDto
    const disks = diskUsages(storage)
    expect(disks.map((d) => d.label)).toEqual(['Films, Series, Kids', String.raw`C:\ProgramData\Jellyfin\Server`])
    expect(disks[0]?.libraries).toEqual(['Films', 'Series', 'Kids'])
    // a network share the server reports no size for is still listed, apart
    expect(unmeasuredLibraries(storage)).toEqual([{ name: 'Archive', path: String.raw`\\nas\archive` }])
  })

  it('flags broken plugins and an available update', () => {
    const items = buildAttention({
      systemInfo: { HasUpdateAvailable: true },
      plugins: [{ Id: 'x', Name: 'X', Status: 'Malfunctioned' }],
    })
    expect(items.map((i) => i.kind)).toEqual(['pluginBroken', 'updateAvailable'])
  })
})

describe('toNowPlaying', () => {
  it('returns null for a session that plays nothing', () => {
    expect(toNowPlaying({ Id: 's' })).toBeNull()
  })

  it('treats every nested field as optional', () => {
    const row = toNowPlaying({ Id: 's', NowPlayingItem: {} } as SessionInfoDto)
    expect(row).toMatchObject({ name: null, positionPercent: 0, transcode: null, isPaused: false })
  })

  it('reads position, runtime and the transcode details', () => {
    const row = toNowPlaying({
      Id: 's',
      UserName: 'u',
      NowPlayingItem: { Name: 'Ep', SeriesName: 'Show', ParentIndexNumber: 2, IndexNumber: 3, RunTimeTicks: 1000 },
      PlayState: { PositionTicks: 250, PlayMethod: 'Transcode' },
      TranscodingInfo: { CompletionPercentage: 140, TranscodeReasons: ['VideoCodecNotSupported'], VideoCodec: 'h264' },
    })
    expect(row).toMatchObject({ parentName: 'Show', seasonNumber: 2, episodeNumber: 3, positionPercent: 25, playMethod: 'Transcode' })
    expect(row?.transcode).toMatchObject({ completionPercent: 100, reasons: ['VideoCodecNotSupported'], videoCodec: 'h264' })
  })
})

describe('ticks', () => {
  it('converts a time of day both ways', () => {
    expect(timeOfDayTicksToHm(minutesToTicks(3 * 60 + 5))).toBe('03:05')
    expect(hmToTimeOfDayTicks('03:05')).toBe(minutesToTicks(185))
    expect(hmToTimeOfDayTicks('25:00')).toBeNull()
  })
})
