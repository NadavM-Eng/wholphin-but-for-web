// The sign-in page's Quick Connect dialog: the code in boxes beside the QR, how this screen shows, name and password and Close, a code that ran out, and "Signed in as …" before Home.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { SessionError, type SavedServer } from '../../api/session'
import { initI18n } from '../../i18n'
import { QuickConnectDialog } from './QuickConnectDialog'

const initiate = vi.fn()
const wait = vi.fn((): Promise<unknown> => new Promise(() => undefined))
const qrProps = vi.fn()
vi.mock('../../api/session', async (orig) => ({
  ...(await orig<typeof import('../../api/session')>()),
  initiateQuickConnect: () => initiate(),
  waitForQuickConnect: () => wait(),
}))
vi.mock('./QuickConnectQr', () => ({
  QuickConnectQr: (p: { code: string | null; dim?: boolean; note?: string }) => {
    qrProps(p)
    return <div data-qr-stub data-dim={p.dim ? 'yes' : 'no'} />
  },
}))

beforeAll(async () => {
  await initI18n('en')
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.useRealTimers()
})

const server = { id: 's1', url: 'http://jf.test', name: 'Test' } as SavedServer
const open = (props: Partial<Parameters<typeof QuickConnectDialog>[0]> = {}) => {
  const handlers = { onClose: vi.fn(), onSuccess: vi.fn(), onUsePassword: vi.fn(), onQuickConnectRejected: vi.fn(), ...props }
  render(
    <MemoryRouter>
      <QuickConnectDialog server={server} {...handlers} />
    </MemoryRouter>,
  )
  return handlers
}

describe('the Quick Connect dialog', () => {
  it('shows the code in boxes beside the QR, how this screen shows, and quiet buttons for name and password and Close', async () => {
    initiate.mockResolvedValue({ code: '673285', secret: 'x'.repeat(64) })
    const h = open()
    const code = await screen.findByTestId('quick-connect-code')
    expect(code.textContent).toBe('673285')
    expect(screen.getByRole('dialog', { name: 'Quick Connect' })).toBeTruthy()
    expect(screen.getByText('or type a code')).toBeTruthy()
    expect(screen.getByText('Waiting. This screen signs in by itself. The code works for 10 minutes.')).toBeTruthy()
    expect(document.querySelector('[data-quick-connect-shows-as]')?.textContent).toMatch(/^“.+”$/)
    expect(qrProps).toHaveBeenLastCalledWith(expect.objectContaining({ code: '673285', layout: 'dialog', dim: false }))
    fireEvent.click(screen.getByRole('button', { name: 'Use name and password' }))
    expect(h.onUsePassword).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(h.onClose).toHaveBeenCalled()
  })

  it('a code Jellyfin forgot: "This code ran out", the QR fades and asks no more, New code gives a fresh one', async () => {
    initiate.mockResolvedValueOnce({ code: '111222', secret: 'x'.repeat(64) })
    wait.mockRejectedValueOnce(new SessionError('invalid-response', 'gone', { status: 404 }))
    open()
    await waitFor(() => expect(document.querySelector('[data-quick-connect-expired]')?.textContent).toBe('This code ran out. Get a new code to try again.'))
    expect(screen.getByTestId('quick-connect-code').textContent).toBe('111222')
    // said under the faded QR, which asks for no number now
    expect(qrProps).toHaveBeenLastCalledWith(expect.objectContaining({ code: null, dim: true, note: 'This code ran out.' }))
    initiate.mockResolvedValueOnce({ code: '333444', secret: 'x'.repeat(64) })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'New code' }))
    })
    await waitFor(() => expect(screen.getByTestId('quick-connect-code').textContent).toBe('333444'))
    expect(document.querySelector('[data-quick-connect-expired]')).toBeNull()
  })

  it('signed in: says as whom, then opens Home', async () => {
    initiate.mockResolvedValue({ code: '673285', secret: 'x'.repeat(64) })
    wait.mockResolvedValueOnce({ user: { name: 'Dana' } })
    const h = open()
    await screen.findByText('Signed in as Dana')
    expect(screen.getByText('Opening Home…')).toBeTruthy()
    expect(h.onSuccess).not.toHaveBeenCalled()
    await waitFor(() => expect(h.onSuccess).toHaveBeenCalled(), { timeout: 3000 })
  })

  it('keeps its code when the saved server comes back as a new object (the page refreshes it while a phone approves)', async () => {
    initiate.mockResolvedValue({ code: '673285', secret: 'x'.repeat(64) })
    const handlers = { onClose: vi.fn(), onSuccess: vi.fn(), onUsePassword: vi.fn() }
    const { rerender } = render(
      <MemoryRouter>
        <QuickConnectDialog server={server} {...handlers} />
      </MemoryRouter>,
    )
    await screen.findByTestId('quick-connect-code')
    rerender(
      <MemoryRouter>
        <QuickConnectDialog server={{ ...server, name: 'Test, refreshed' }} {...handlers} />
      </MemoryRouter>,
    )
    await new Promise((r) => setTimeout(r, 20))
    expect(initiate).toHaveBeenCalledTimes(1)
  })

  it('Quick Connect switched off since the page asked (401): the sign-in page hears it', async () => {
    initiate.mockRejectedValue(new SessionError('expired', 'no', { status: 401 }))
    const h = open()
    await screen.findByTestId('login-error')
    expect(h.onQuickConnectRejected).toHaveBeenCalled()
  })
})
