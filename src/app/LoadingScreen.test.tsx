import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { initI18n } from '../i18n'
import { useSessionStore } from '../stores/session'
import { LoadingScreen, SLOW_START_MS } from './LoadingScreen'

const retryStartup = vi.fn()
const giveUpStartup = vi.fn()
vi.mock('../api/session', () => ({ retryStartup: () => retryStartup(), giveUpStartup: () => giveUpStartup() }))

beforeAll(async () => {
  await initI18n('en')
})
beforeEach(() => {
  vi.useFakeTimers()
  useSessionStore.setState({ startupStalled: false })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  retryStartup.mockClear()
  giveUpStartup.mockClear()
})

describe('loading screen during start-up', () => {
  it('says it is waiting for the server after a few seconds, and Retry starts again', () => {
    render(<LoadingScreen startup />)
    expect(screen.queryByText('Waiting for the server…')).toBeNull()
    act(() => vi.advanceTimersByTime(SLOW_START_MS))
    expect(screen.getByText('Waiting for the server…')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(retryStartup).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Choose another user' })).toBeNull()
  })

  it('when the server stays silent: the sign-in is kept, Retry and a way to the user list', () => {
    useSessionStore.setState({ startupStalled: true })
    render(<LoadingScreen startup />)
    expect(screen.getByText('The server is not answering. You are still signed in.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Choose another user' }))
    expect(giveUpStartup).toHaveBeenCalledTimes(1)
  })

  it('other loading screens stay a bare spinner', () => {
    render(<LoadingScreen />)
    act(() => vi.advanceTimersByTime(SLOW_START_MS * 2))
    expect(screen.queryByRole('button')).toBeNull()
  })
})
