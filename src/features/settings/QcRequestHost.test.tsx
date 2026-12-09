// Where "Someone wants to sign in as you" shows: one at a time, not in the player, a note after Approve, and a note when another page ended it; the poller never asks for administrators.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { QcPendingAnswer, QcPendingRequest } from '../../api/qcPopup/types'
import { setAppConfig } from '../../api/config'
import { initI18n } from '../../i18n'
import { QcRequestHost } from './QcRequestHost'
import { qcPollDelay, useQcRequests } from './useQcRequests'

const fetchPending = vi.fn<(auth: string) => Promise<QcPendingAnswer>>()
const settle = vi.fn()
const authorize = vi.fn()
let admin = false
const session = () => ({ api: { authorizationHeader: 'MediaBrowser Token="t"' }, user: { id: 'u1' }, userDto: { Policy: { IsAdministrator: admin } } })
vi.mock('../../api/session', () => ({ getSession: () => session(), useSession: () => session() }))
vi.mock('../../api/qcPopup/client', async (orig) => ({
  ...(await orig<typeof import('../../api/qcPopup/client')>()),
  fetchQcPending: (auth: string) => fetchPending(auth),
  settleQcRequest: (...args: unknown[]) => settle(...args),
}))
vi.mock('@jellyfin/sdk/lib/utils/api/authentication-api', () => ({
  getAuthenticationApi: () => ({ authorizeQuickConnect: (args: unknown) => authorize(args) }),
}))

beforeAll(async () => {
  await initI18n('en')
})
beforeEach(() => {
  admin = false
  setAppConfig({ qcPopup: true })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  setAppConfig({})
})

const req = (id: string): QcPendingRequest => ({ id, device: { browser: 'edge', system: 'windows' }, askedAt: Date.now(), expiresAt: Date.now() + 600_000, home: false })
const answer = (over: Partial<QcPendingAnswer> = {}): QcPendingAnswer => ({ requests: [], settled: [], pausedUntil: null, ...over })

function wrap(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
    </QueryClientProvider>
  )
}

describe('the sign-in request host', () => {
  it('shows the first waiting request, one at a time', async () => {
    fetchPending.mockResolvedValue(answer({ requests: [req('a'), req('b')] }))
    render(<QcRequestHost />, { wrapper: wrap('/') })
    await screen.findByRole('dialog', { name: 'Someone wants to sign in as you' })
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.getByText('“Edge on Windows”')).toBeTruthy()
    expect(fetchPending).toHaveBeenCalledWith('MediaBrowser Token="t"')
  })

  it('waits while a video or slideshow plays', async () => {
    fetchPending.mockResolvedValue(answer({ requests: [req('a')] }))
    render(<QcRequestHost />, { wrapper: wrap('/play/abc') })
    await waitFor(() => expect(fetchPending).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('after Approve: "Done: … is signed in" with our label, gone after about 1.5 s, and the request does not come back here', async () => {
    fetchPending.mockResolvedValue(answer({ requests: [req('a')] }))
    authorize.mockResolvedValue({ data: true })
    settle.mockResolvedValue({ pausedUntil: null })
    render(<QcRequestHost />, { wrapper: wrap('/') })
    await screen.findByRole('dialog')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '482913' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    })
    expect(screen.getByRole('status').textContent).toMatch(/^Done: .*“Edge on Windows”.* is signed in/)
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull(), { timeout: 3000 })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('after Not me: "Got it. No device was signed in."', async () => {
    fetchPending.mockResolvedValue(answer({ requests: [req('a')] }))
    settle.mockResolvedValue({ pausedUntil: null })
    render(<QcRequestHost />, { wrapper: wrap('/') })
    await screen.findByRole('dialog')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Not me' }))
    })
    expect(screen.getByRole('status').textContent).toMatch(/Got it\. No device was signed in\./)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('says so when another page of this person approved the request it showed', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    fetchPending.mockResolvedValue(answer({ requests: [req('a')] }))
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <QcRequestHost />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    await screen.findByRole('dialog')
    fetchPending.mockResolvedValue(answer({ settled: [{ id: 'a', how: 'approved', at: Date.now() }] }))
    await act(async () => {
      await client.refetchQueries()
    })
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/Approved on another device/))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('the poller', () => {
  function Probe() {
    useQcRequests()
    return null
  }

  it('never asks for an administrator, nor when the server has no pop-up routes', async () => {
    admin = true
    render(<Probe />, { wrapper: wrap('/') })
    setAppConfig({})
    admin = false
    render(<Probe />, { wrapper: wrap('/') })
    await new Promise((r) => setTimeout(r, 20))
    expect(fetchPending).not.toHaveBeenCalled()
  })

  it('asks every 5 s, slower after failures, at most a minute apart', () => {
    expect([0, 1, 2, 3, 4, 9].map(qcPollDelay)).toEqual([5000, 10000, 20000, 40000, 60000, 60000])
  })
})
