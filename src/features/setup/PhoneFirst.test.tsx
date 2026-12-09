// "Sign in with your phone": once a Quick Connect code is on screen it tells our server whom it is for (the pop-up), and never the code.
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { SavedServer } from '../../api/session'
import { initI18n } from '../../i18n'
import { PhoneFirst } from './PhoneFirst'

const announce = vi.fn()
const initiate = vi.fn()
const wait = vi.fn((): Promise<unknown> => new Promise(() => undefined))
const toast = vi.fn()
vi.mock('../../app/toast', () => ({ toast: (m: string) => toast(m) }))
vi.mock('../../api/qcPopup/client', () => ({ announceQuickConnect: (body: unknown) => announce(body) }))
vi.mock('../../api/session', async (orig) => ({
  ...(await orig<typeof import('../../api/session')>()),
  initiateQuickConnect: () => initiate(),
  waitForQuickConnect: () => wait(),
}))
vi.mock('./QuickConnectQr', () => ({ QuickConnectQr: () => null }))

beforeAll(async () => {
  await initI18n('en')
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const server = { id: 's1', url: 'http://jf.test', name: 'Test' } as SavedServer

describe('sign in with your phone', () => {
  it('says who this device is now signed in as (option E), then goes on', async () => {
    initiate.mockResolvedValue({ code: '482913', secret: 'x'.repeat(64) })
    wait.mockResolvedValueOnce({ user: { name: 'Noa' } })
    const onSignedIn = vi.fn()
    render(<PhoneFirst server={server} onSignedIn={onSignedIn} />)
    await waitFor(() => expect(onSignedIn).toHaveBeenCalled())
    expect(toast).toHaveBeenCalledWith('Signed in as Noa')
  })

  it('announces the person once the code shows, with no code in it', async () => {
    initiate.mockResolvedValue({ code: '482913', secret: 'x'.repeat(64) })
    render(<PhoneFirst server={server} onSignedIn={vi.fn()} person={{ userId: 'c'.repeat(32) }} />)
    await screen.findByTestId('quick-connect-code')
    await waitFor(() => expect(announce).toHaveBeenCalledTimes(1))
    expect(announce).toHaveBeenCalledWith({ userId: 'c'.repeat(32) })
    expect(JSON.stringify(announce.mock.calls)).not.toContain('482913')
  })

  it('starts no second code when the saved server comes back as a new object (it does while signing in)', async () => {
    initiate.mockResolvedValue({ code: '482913', secret: 'x'.repeat(64) })
    const person = { name: 'Noa' }
    const { rerender } = render(<PhoneFirst server={server} onSignedIn={vi.fn()} person={person} />)
    await screen.findByTestId('quick-connect-code')
    rerender(<PhoneFirst server={{ ...server, name: 'Test, renamed' }} onSignedIn={vi.fn()} person={person} />)
    await new Promise((r) => setTimeout(r, 20))
    expect(initiate).toHaveBeenCalledTimes(1)
    expect(announce).toHaveBeenCalledTimes(1)
  })

  it('announces nothing when the page does not know whom the sign-in is for, or no code came', async () => {
    initiate.mockResolvedValue({ code: '482913', secret: 'x'.repeat(64) })
    render(<PhoneFirst server={server} onSignedIn={vi.fn()} />)
    await screen.findByTestId('quick-connect-code')
    cleanup()
    initiate.mockRejectedValue(new Error('down'))
    render(<PhoneFirst server={server} onSignedIn={vi.fn()} person={{ name: 'Noa' }} />)
    await new Promise((r) => setTimeout(r, 20))
    expect(announce).not.toHaveBeenCalled()
  })
})
