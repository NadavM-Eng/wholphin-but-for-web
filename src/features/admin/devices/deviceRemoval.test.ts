// Tests for removing devices: the server's device list repeats an id once per sign-in and one DELETE signs out all of them, so removal goes by id, takes "already gone" (404) as removed, and reports "X of N removed" on real failures.
import type { Api } from '@jellyfin/sdk'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { removeDevices } from '../api/activity'
import { removeDeviceBody, reportRemoval } from './deviceMutations'
import { peopleOnDevice } from './devicesModel'

const notice = vi.hoisted(() => vi.fn())
vi.mock('../ui/notices', () => ({ notice }))
// texts show as their keys
vi.mock('i18next', () => ({ default: { t: (key: string, opts?: object) => (opts ? `${key} ${JSON.stringify(opts)}` : key) } }))

const httpError = (status: number) => Object.assign(new Error(`Request failed with status code ${status}`), { response: { status } })

/** Jellyfin 10.11's DELETE /Devices?id=: 404 when no sign-in has that device id, else every sign-in of it is signed out. */
function fakeServer(rows: string[]) {
  const left = [...rows]
  const calls: string[] = []
  const deleteOne = async (id: string) => {
    calls.push(id)
    if (!left.includes(id)) throw httpError(404)
    for (let i = left.length - 1; i >= 0; i--) if (left[i] === id) left.splice(i, 1)
  }
  return { left, calls, deleteOne }
}

const api = {} as Api

describe('removeDevices', () => {
  // a long list, some device ids signed in by more than one person
  const rows = ['tv', 'tv', 'phone', 'laptop', 'laptop', 'laptop', 'tablet']

  it('reproduces the fault: one request per row 404s on the second sign-in of a device', async () => {
    const server = fakeServer(rows)
    const onePerRow = async () => {
      for (const id of rows) await server.deleteOne(id)
    }
    await expect(onePerRow()).rejects.toMatchObject({ response: { status: 404 } })
    expect(server.calls).toEqual(['tv', 'tv'])
  })

  it('sends one request per device id and removes every row', async () => {
    const server = fakeServer(rows)
    const result = await removeDevices(api, rows, server.deleteOne)
    expect(server.calls).toEqual(['tv', 'phone', 'laptop', 'tablet'])
    expect(server.left).toEqual([])
    expect(result).toEqual({ removed: 7, total: 7, firstError: null })
  })

  it('counts a device that is already gone as removed', async () => {
    const server = fakeServer(['phone'])
    const result = await removeDevices(api, ['tv', 'phone'], server.deleteOne)
    expect(result).toMatchObject({ removed: 2, total: 2, firstError: null })
  })

  it('goes on after a real failure and says how many went', async () => {
    const server = fakeServer(rows)
    const failing = async (id: string) => {
      if (id === 'laptop') throw httpError(500)
      return server.deleteOne(id)
    }
    const result = await removeDevices(api, rows, failing)
    expect(server.calls).toEqual(['tv', 'phone', 'tablet'])
    expect(result.removed).toBe(4)
    expect(result.total).toBe(7)
    expect(result.firstError).toMatchObject({ response: { status: 500 } })
  })
})

describe('reportRemoval', () => {
  beforeEach(() => notice.mockClear())

  it('shows the done message when every device went', () => {
    expect(reportRemoval({ removed: 73, total: 73, firstError: null }, '73 devices removed.')).toBe(true)
    expect(notice).toHaveBeenCalledWith('73 devices removed.')
  })

  it('shows "X of N removed" with the server reason, as an error, when some failed', () => {
    expect(reportRemoval({ removed: 70, total: 73, firstError: httpError(500) }, 'unused')).toBe(false)
    const [text, opts] = notice.mock.calls[0] as [string, { kind: string }]
    expect(text).toContain('web_admin_devices_removed_partial')
    expect(text).toContain('web_admin_api_error_status')
    expect(opts).toEqual({ kind: 'error' })
  })
})

describe('the Remove confirmation', () => {
  const rows = [
    { id: 'den', userName: 'Robin' },
    { id: 'attic', userName: 'Sam' },
    { id: 'den', userName: 'Sam' },
    { id: 'den', userName: 'Robin' },
    { id: 'den', userName: 'Alex' },
  ]

  it('finds everyone signed in on the device, each once', () => {
    expect(peopleOnDevice(rows, 'den')).toEqual(['Robin', 'Sam', 'Alex'])
    expect(peopleOnDevice(rows, 'attic')).toEqual(['Sam'])
    expect(peopleOnDevice(rows, 'gone')).toEqual([])
  })

  it('names them all when several people use it, one person otherwise', () => {
    const shared = removeDeviceBody('Den PC', ['Robin', 'Sam', 'Alex'], 'en')
    expect(shared).toContain('web_admin_devices_remove_body_shared')
    // each name in a direction isolate, so it keeps its own direction inside a Hebrew sentence
    expect(shared.replace(/[⁦-⁩]/g, '')).toContain('Robin, Sam, and Alex')
    expect(shared).toContain('⁨Robin⁩')
    expect(shared).toContain('"count":3')
    expect(removeDeviceBody('Attic TV', ['Sam'], 'en')).toContain('web_admin_devices_remove_body_person')
    expect(removeDeviceBody('Old phone', [], 'en')).toContain('web_admin_devices_remove_body ')
  })
})
