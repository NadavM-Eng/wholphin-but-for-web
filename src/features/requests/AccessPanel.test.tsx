// The ask-for-access panel (server mode, no Seerr account): ask with a note, waiting with Cancel, declined with the owner's note and the day to ask again, and approved opening the page.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { MyAccess } from '../../api/seerrAccess/types'
import { initI18n } from '../../i18n'
import { AccessPanel } from './AccessPanel'

const { viewer, refreshSeerr } = vi.hoisted(() => ({
  viewer: { mine: vi.fn<() => Promise<MyAccess>>(), ask: vi.fn<(note?: string) => Promise<MyAccess>>(), cancel: vi.fn<() => Promise<MyAccess>>() },
  refreshSeerr: vi.fn(),
}))
vi.mock('../../api/seerrAccess', async (orig) => ({ ...(await orig<typeof import('../../api/seerrAccess')>()), seerrAccessApi: { viewer } }))
vi.mock('../../api/seerr', () => ({ refreshSeerr: () => refreshSeerr() }))
vi.mock('../../api/session', () => ({ useSession: () => ({ server: { name: 'Home media' } }) }))

const none: MyAccess = { state: 'none', reason: null, at: null, canAskAgainAt: null, ownerNote: null }

function show() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <AccessPanel />
    </QueryClientProvider>,
  )
  return qc
}

beforeAll(async () => {
  await initI18n('en')
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.useRealTimers()
})

describe('AccessPanel', () => {
  it('asks with the note and then waits, with a way to withdraw', async () => {
    viewer.mine.mockResolvedValue(none)
    viewer.ask.mockResolvedValue({ ...none, state: 'waiting', reason: 'no_account', at: new Date().toISOString() })
    viewer.cancel.mockResolvedValue(none)
    show()
    await screen.findByText('Ask to request films and shows')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'mostly cartoons' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Ask for access' })))
    expect(viewer.ask).toHaveBeenCalledWith('mostly cartoons')
    await screen.findByText('Asked. Waiting for approval')
    expect(screen.getByText(/Home media/)).toBeTruthy()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Cancel the request' })))
    await screen.findByText('Ask to request films and shows')
  })

  it('shows a decline with the owner’s note, and no asking before the day', async () => {
    viewer.mine.mockResolvedValue({
      state: 'declined',
      reason: 'no_account',
      at: new Date().toISOString(),
      canAskAgainAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      ownerNote: 'Let’s talk on Saturday',
    })
    show()
    await screen.findByText('Not approved')
    expect(screen.getByText('From the owner: Let’s talk on Saturday')).toBeTruthy()
    expect(screen.getByText(/You can ask again on/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ask again' }).getAttribute('aria-disabled')).toBe('true')
  })

  it('says it is approved when it happens here, then opens the page; an old approval is a fresh start', async () => {
    viewer.mine.mockResolvedValue({ ...none, state: 'approved', at: new Date().toISOString() })
    show()
    await screen.findByText('Ask to request films and shows')
    cleanup()
    viewer.mine.mockResolvedValue({ ...none, state: 'waiting', reason: 'no_account', at: new Date().toISOString() })
    viewer.ask.mockResolvedValue({ ...none, state: 'approved', at: new Date().toISOString() })
    const qc = show()
    await screen.findByText('Asked. Waiting for approval')
    viewer.mine.mockResolvedValue({ ...none, state: 'approved', at: new Date().toISOString() })
    await act(async () => qc.invalidateQueries())
    await screen.findByText('You can request now', undefined, { timeout: 3000 })
    await waitFor(() => expect(refreshSeerr).toHaveBeenCalled(), { timeout: 3000 })
  })
})
