// The Quick Connect approve form (drawer page and Settings dialog): plain explanation, code field focused, answers in words.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { initI18n } from '../../i18n'
import { QuickConnectApprove } from './QuickConnectApprove'

const authorize = vi.fn()
vi.mock('../../api/session', () => ({ getSession: () => ({ api: {}, user: { id: 'u1' } }) }))
vi.mock('@jellyfin/sdk/lib/utils/api/authentication-api', () => ({
  getAuthenticationApi: () => ({ authorizeQuickConnect: (args: unknown) => authorize(args) }),
}))

beforeAll(async () => {
  await initI18n('en')
})
afterEach(() => {
  cleanup()
  authorize.mockReset()
})

const field = () => screen.getByRole('textbox') as HTMLInputElement
const press = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
  })
}

describe('approving a Quick Connect code', () => {
  it('says plainly what the code is for, and the code field has focus', () => {
    render(<QuickConnectApprove />)
    expect(screen.getByText(/Type the 6-digit code shown on the other device/)).toBeTruthy()
    expect(document.activeElement).toBe(field())
  })

  it('asks for 6 digits before asking the server', async () => {
    render(<QuickConnectApprove />)
    fireEvent.change(field(), { target: { value: '12a' } })
    await press()
    expect(screen.getByRole('alert').textContent).toBe('Code must be 6 digits')
    expect(authorize).not.toHaveBeenCalled()
  })

  it('approves for the signed-in user and says so in place, ready for another code', async () => {
    authorize.mockResolvedValue({ data: true })
    const onApproved = vi.fn()
    render(<QuickConnectApprove onApproved={onApproved} />)
    fireEvent.change(field(), { target: { value: ' 123456 ' } })
    await press()
    expect(authorize).toHaveBeenCalledWith({ code: '123456', userId: 'u1' })
    expect(screen.getByRole('status').textContent).toBe('That device is now signed in.')
    expect(field().value).toBe('')
    expect(onApproved).toHaveBeenCalledTimes(1)
  })

  it('warns that nobody will ever ask for the code', () => {
    render(<QuickConnectApprove />)
    expect(screen.getByText(/Nobody will ever ask you for it/)).toBeTruthy()
  })

  it('an unknown or expired code gets a plain line, not a raw error', async () => {
    authorize.mockRejectedValue(Object.assign(new Error('Request failed with status code 404'), { response: { status: 404 } }))
    render(<QuickConnectApprove />)
    fireEvent.change(field(), { target: { value: '654321' } })
    await press()
    expect(screen.getByRole('alert').textContent).toBe("That code didn't work. Check it and try again; a code lasts 10 minutes.")
  })
})
