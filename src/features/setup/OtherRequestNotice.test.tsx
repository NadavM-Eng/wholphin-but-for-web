// "One request at a time": the reset page says plainly that this browser already waits on another request, with Cancel right there (owner).
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { SignupStatus } from '../../api/signup'
import { initI18n } from '../../i18n'
import { OtherRequestNotice } from './OtherRequestNotice'
import { readStoredRequest, storeRequest, type StoredRequest } from './signupStore'

let status: SignupStatus | 'gone' | undefined
const withdraw = vi.fn(async (_ticket: string) => undefined)
vi.mock('./useSignupQueries', () => ({ useRequestStatus: () => ({ data: status, isError: false }) }))
vi.mock('../../api/signup', async (orig) => ({ ...(await orig<typeof import('../../api/signup')>()), signupApi: { withdraw: (t: string) => withdraw(t) } }))

beforeAll(async () => {
  await initI18n('en')
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  withdraw.mockClear()
})

const reset: StoredRequest = { ticket: 't'.repeat(40), kind: 'reset', askedName: 'Dana', language: null, sentAt: 1 }
const pending = { kind: 'reset', state: 'pending', username: null, linkExpired: false } as unknown as SignupStatus

function show(stored: StoredRequest, onCleared = vi.fn()) {
  storeRequest(stored)
  render(
    <MemoryRouter>
      <OtherRequestNotice stored={stored} onCleared={onCleared} />
    </MemoryRouter>,
  )
  return onCleared
}

describe('one request at a time', () => {
  it("names the other account and offers Cancel right there, instead of refusing in silence", () => {
    status = pending
    show(reset)
    expect(screen.getByText("You're already asking to reset the password of ⁨Dana⁩. Cancel that request to ask for another account.")).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Cancel that request' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'See that request' })).toBeTruthy()
  })

  it('says the same for a sign-up request still waiting', () => {
    status = { ...pending, kind: 'signup' } as SignupStatus
    show({ ...reset, kind: 'signup', askedName: 'noa.k' })
    expect(screen.getByText("You're already asking for an account (⁨noa.k⁩). Cancel that request to ask for a password reset.")).toBeTruthy()
  })

  it('Cancel withdraws the other request, forgets it here, and lets the page ask again', async () => {
    status = pending
    const cleared = show(reset)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel that request' }))
    })
    expect(withdraw).toHaveBeenCalledWith(reset.ticket)
    expect(readStoredRequest()).toBeNull()
    expect(cleared).toHaveBeenCalled()
  })

  it('holds nothing back once the other request has nothing left to wait for', () => {
    status = { ...pending, state: 'rejected' } as SignupStatus
    const cleared = show(reset)
    expect(screen.queryByText(/already asking/)).toBeNull()
    expect(readStoredRequest()).toBeNull()
    expect(cleared).toHaveBeenCalled()
  })
})
