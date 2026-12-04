// Unit tests of the Server helpers: disks grouped by device or by equal byte counts, the masked key, the rule count.
import { describe, expect, it } from 'vitest'
import type { SystemStorageDto } from '@jellyfin/sdk/lib/generated-client/models'
import { countCssRules, maskKey, serverDisks } from './serverModel'

/** The test inputs leave out folders the server always sends; the function treats a missing one as absent. */
const storage = (s: object) => s as SystemStorageDto

const G = 2 ** 30

describe('serverDisks', () => {
  it('groups by device id and by equal bytes; names what each disk holds; fullest first', () => {
    const disks = serverDisks(storage({
      CacheFolder: { Path: '/cache', FreeSpace: 100 * G, UsedSpace: 900 * G, DeviceId: 'a' },
      TranscodingTempFolder: { Path: '/cache/transcodes', FreeSpace: 100 * G, UsedSpace: 900 * G, DeviceId: 'b' },
      ProgramDataFolder: { Path: '/config', FreeSpace: 280 * G, UsedSpace: 170 * G, DeviceId: 'c' },
      LogFolder: { Path: '/config/log', FreeSpace: 280 * G, UsedSpace: 170 * G, DeviceId: 'c' },
      Libraries: [{ Name: 'Movies', Folders: [{ Path: '/media/movies', FreeSpace: 100 * G, UsedSpace: 900 * G, DeviceId: 'z' }] }],
    }))
    expect(disks).toHaveLength(2)
    expect(disks[0]).toMatchObject({ roles: ['cache', 'transcodes'], libraries: ['Movies'] })
    expect(Math.round(disks[0]!.percent)).toBe(90)
    expect(disks[1]).toMatchObject({ roles: ['programData', 'logs'], libraries: [] })
  })

  it('skips folders the server reports without bytes', () => {
    expect(serverDisks(storage({ CacheFolder: { Path: '/c', FreeSpace: 0, UsedSpace: 0 } }))).toEqual([])
    expect(serverDisks(undefined)).toEqual([])
  })
})

describe('small helpers', () => {
  it('masks a key to its first and last four characters', () => {
    expect(maskKey('a1b2c3d4e5f60718293a9f0e')).toBe('a1b2…9f0e')
    expect(maskKey('short')).toBe('…')
    expect(maskKey(null)).toBe('')
  })

  it('counts top-level CSS rules, ignoring comments and nested blocks', () => {
    expect(countCssRules('a{color:red} /* x{} */ @media (x){b{c:d}} e{}')).toBe(3)
    expect(countCssRules('')).toBe(0)
  })
})
