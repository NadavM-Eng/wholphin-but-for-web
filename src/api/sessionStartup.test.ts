import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BUSY_SERVER_TIMEOUT_MS, CURRENT_USER_TIMEOUT_MS, getPublicUsers, handleUnauthorized, initSession, jellyfin, retryStartup } from './session'
import { setAppConfig } from './config'
import { useSessionStore } from '../stores/session'
import { queryClient } from './queryClient'
import { saveSnapshot } from './sessionSnapshot'

const SERVER = 'http://jf.test'
const SID = '0123456789abcdef0123456789abcdef'
const UID = 'fedcba9876543210fedcba9876543210'

type Answer = 'ok' | 'silent' | 'expired' | 'forbidden'
let me: Answer = 'ok'
const asked: string[] = []
const timeouts: Record<string, number | undefined> = {}

function respond(config: InternalAxiosRequestConfig, status: number, data: unknown): AxiosResponse {
  return { data, status, statusText: '', headers: {}, config }
}

beforeEach(() => {
  asked.length = 0
  localStorage.clear()
  queryClient.clear()
  // the deployment config: one preset server (src/api/config.ts reads /config.json with fetch)
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ serverUrl: SERVER }), { status: 200 })))
  setAppConfig({})
  // every SDK call goes through axios' shared instance: answer like Jellyfin would
  jellyfin.createApi(SERVER).axiosInstance.defaults.adapter = async (config) => {
    const url = config.url ?? ''
    asked.push(url.replace(SERVER, ''))
    timeouts[url.replace(SERVER, '').split('?')[0]] = config.timeout
    if (url.includes('/Users/Public')) return respond(config, 200, [{ Id: UID, Name: 'tester' }])
    if (url.endsWith('/System/Info/Public')) return respond(config, 200, { Id: SID, ServerName: 'Test', Version: '10.11.11' })
    if (url.endsWith('/Users/Me')) {
      if (me === 'expired') throw Object.assign(new Error('401'), { isAxiosError: true, config, response: respond(config, 401, '') })
      if (me === 'forbidden') throw Object.assign(new Error('403'), { isAxiosError: true, config, response: respond(config, 403, '') })
      if (me === 'silent') {
        expect(config.timeout).toBe(CURRENT_USER_TIMEOUT_MS)
        throw Object.assign(new Error('timeout of 20000ms exceeded'), { isAxiosError: true, code: 'ECONNABORTED', config })
      }
      return respond(config, 200, { Id: UID, Name: 'tester' })
    }
    return respond(config, 404, '')
  }
  useSessionStore.setState({
    servers: { [SID]: { id: SID, name: 'Test', url: SERVER, version: '10.11.11', lastUsed: 1 } },
    users: { [`${SID}:${UID}`]: { id: UID, serverId: SID, name: 'tester', accessToken: 'tok', primaryImageTag: null, pin: null, requireLogin: false, lastUsed: 1 } },
    mostRecent: { serverId: SID, userId: UID },
    status: 'init',
    current: null,
    signedOut: null,
    startupStalled: false,
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('start-up with the saved user', () => {
  it('asks /Users/Me and the server check together, and is ready with the session', async () => {
    me = 'ok'
    await initSession({ signInAutomatically: true })
    const s = useSessionStore.getState()
    expect(s.status).toBe('ready')
    expect(s.current?.user.id).toBe(UID)
    // the server's public info is asked once, not again after /Users/Me
    expect(asked.filter((u) => u.endsWith('/System/Info/Public'))).toHaveLength(1)
  })

  it('a server that does not answer keeps the sign-in and the loading screen, and Retry asks again', async () => {
    me = 'silent'
    await initSession({ signInAutomatically: true })
    let s = useSessionStore.getState()
    expect(s.startupStalled).toBe(true)
    expect(s.status).toBe('init')
    expect(s.current).toBeNull()
    expect(s.users[`${SID}:${UID}`].accessToken).toBe('tok')

    me = 'ok'
    retryStartup()
    await vi.waitFor(() => expect(useSessionStore.getState().status).toBe('ready'))
    s = useSessionStore.getState()
    expect(s.startupStalled).toBe(false)
    expect(s.current?.user.id).toBe(UID)
  })

  it('a rejected token still ends at the user list, as before', async () => {
    me = 'expired'
    await initSession({ signInAutomatically: true })
    const s = useSessionStore.getState()
    expect(s.status).toBe('ready')
    // the sign-in page says whose sign-in ended (flow test G03)
    expect(s.signedOut).toEqual({ serverId: SID, userId: UID, name: 'tester' })
    expect(s.startupStalled).toBe(false)
    expect(s.users[`${SID}:${UID}`].accessToken).toBeNull()
  })

  it('a sign-in the server ends later (revoked, or the account disabled: 401) leaves the same notice and drops the token', async () => {
    me = 'ok'
    await initSession({ signInAutomatically: true })
    expect(useSessionStore.getState().current?.user.id).toBe(UID)
    handleUnauthorized()
    const s = useSessionStore.getState()
    expect(s.current).toBeNull()
    expect(s.signedOut).toEqual({ serverId: SID, userId: UID, name: 'tester' })
    expect(s.users[`${SID}:${UID}`].accessToken).toBeNull()
  })

  it('a refused account (403: disabled or locked) ends at the user list with the same notice, and keeps its token', async () => {
    me = 'forbidden'
    await initSession({ signInAutomatically: true })
    const s = useSessionStore.getState()
    expect(s.status).toBe('ready')
    expect(s.current).toBeNull()
    expect(s.signedOut).toEqual({ serverId: SID, userId: UID, name: 'tester' })
    expect(s.users[`${SID}:${UID}`].accessToken).toBe('tok')
  })

  it('with a snapshot of the last Home, a server that does not answer leaves that Home up (no loading screen)', async () => {
    queryClient.setQueryData([SID, UID, 'userViews'], [{ Id: 'v1' }])
    saveSnapshot(queryClient, SID, UID, { Id: UID, Name: 'tester' })
    queryClient.clear()
    me = 'silent'
    await initSession({ signInAutomatically: true })
    const s = useSessionStore.getState()
    expect(s.status).toBe('ready')
    expect(s.startupStalled).toBe(false)
    expect(s.current?.user.id).toBe(UID)
    expect(queryClient.getQueryData([SID, UID, 'userViews'])).toEqual([{ Id: 'v1' }])
    expect(s.users[`${SID}:${UID}`].accessToken).toBe('tok')
  })
})

describe('the sign-in page on a busy server', () => {
  it('waits up to 30 s for the people list (a library scan made it take 20 s), not the 6 s of a probe', async () => {
    const users = await getPublicUsers({ id: SID, name: 'Test', url: SERVER, version: '10.11.11', lastUsed: 1 })
    expect(users).toHaveLength(1)
    expect(timeouts['/Users/Public']).toBe(BUSY_SERVER_TIMEOUT_MS)
    expect(BUSY_SERVER_TIMEOUT_MS).toBe(30_000)
  })
})
