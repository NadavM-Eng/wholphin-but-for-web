// Tests of Request content without a Seerr sign-in on the app's side: Seerr calls go to our own server with the Jellyfin sign-in (never a Seerr key or cookie), and the server's answers become the account states.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAppConfig } from '../config'
import { useSessionStore, type CurrentSession } from '../../stores/session'
import { buildSeerrUrl, seerrFetch, serverCode, setSeerrApiKey, SeerrError } from './client'
import { refreshSeerr, useSeerrStore } from './session'

const AUTH = 'MediaBrowser Client="Wholphin Web", Token="tok"'

function signIn() {
  useSessionStore.setState({
    current: {
      server: { id: 's1', url: 'http://jf.example', name: 'Home media' },
      user: { id: 'u1', name: 'Noa' },
      userDto: {},
      api: { authorizationHeader: AUTH },
    } as unknown as CurrentSession,
  })
}

type Answer = { status: number; body: unknown }
function answer(byPath: Record<string, Answer>) {
  const fetchMock = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
    const path = String(url).replace(/\?.*$/, '')
    const a = byPath[path] ?? { status: 404, body: { code: 'not_found' } }
    return new Response(JSON.stringify(a.body), { status: a.status, headers: { 'content-type': 'application/json' } })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

beforeEach(() => {
  setAppConfig({ seerrServer: true, seerrProxyPath: '/seerr-proxy' })
  signIn()
})

afterEach(() => {
  setAppConfig({})
  setSeerrApiKey(null)
  useSessionStore.setState({ current: null })
  vi.unstubAllGlobals()
})

describe('Seerr through our server', () => {
  it('asks /wh-api/seerr with the Jellyfin sign-in, never a Seerr key or cookie', async () => {
    setSeerrApiKey('a-seerr-key')
    const f = answer({ '/wh-api/seerr/search': { status: 200, body: { results: [] } } })
    expect(buildSeerrUrl('/search', { query: 'a b' })).toBe('/wh-api/seerr/search?query=a%20b')
    await seerrFetch('/search', { query: { query: 'dune' } })
    const init = f.mock.calls[0][1] as RequestInit
    const headers = init.headers as Record<string, string>
    expect(headers.Authorization).toBe(AUTH)
    expect(headers['X-Api-Key']).toBeUndefined()
    expect(init.credentials).toBe('omit')
  })

  it('reads our server’s reason from an error', async () => {
    answer({ '/wh-api/seerr/auth/me': { status: 403, body: { code: 'no_seerr_account', message: 'No request account yet' } } })
    const e = await seerrFetch('/auth/me').catch((x: unknown) => x)
    expect(e).toBeInstanceOf(SeerrError)
    expect(serverCode(e)).toBe('no_seerr_account')
  })

  it.each([
    [{ status: 403, body: { code: 'no_seerr_account' } }, 'noAccount', true],
    [{ status: 403, body: { code: 'no_password' } }, 'notEligible', true],
    [{ status: 503, body: { code: 'not_configured' } }, 'unavailable', false],
    [{ status: 409, body: { code: 'account_conflict' } }, 'error', true],
  ] as const)('turns %j into the %s state', async (me, status, available) => {
    answer({ '/wh-api/seerr/auth/me': me })
    await refreshSeerr()
    expect(useSeerrStore.getState()).toMatchObject({ status, available })
  })

  it('is linked through the server when the account exists, with no sign-in kept', async () => {
    answer({
      '/wh-api/seerr/auth/me': { status: 200, body: { id: 2, permissions: 32, displayName: 'Noa' } },
      '/wh-api/seerr/settings/public': { status: 200, body: { mediaServerType: 2 } },
    })
    await refreshSeerr()
    const st = useSeerrStore.getState()
    expect(st.status).toBe('linked')
    expect(st.link).toMatchObject({ method: 'server', seerrUserId: 2 })
    expect(localStorage.getItem('wholphin.seerr.links.v1')).toBeNull()
  })
})
