// The guide viewer and the Help page: Next and Back move one step (no Back on the first card), the last card's Done returns to the list, arrows follow the reading direction, extra cards show only when they apply, and a guide without its pictures is "coming soon".
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { initI18n, setLanguage } from '../../i18n'
import GuidePage from './GuidePage'
import HelpPage from './HelpPage'

// every guide opens here whether or not its pictures were made, except tv-sign-in, which stands for one still without them
vi.mock('./guides', async (load) => {
  const real = await load<typeof import('./guides')>()
  return { ...real, guideReady: (g: { id: string; waitsFor?: string }) => !g.waitsFor && g.id !== 'tv-sign-in' }
})

beforeAll(async () => {
  await initI18n('en')
})
afterEach(async () => {
  cleanup()
  await setLanguage('en')
})

function show(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/help', element: <HelpPage /> },
      { path: '/help/:guideId', element: <GuidePage /> },
    ],
    { initialEntries: [path] },
  )
  render(<RouterProvider router={router} />)
  return router
}

const step = () => document.querySelector('[data-help-guide]')?.getAttribute('data-help-step')
const next = () => document.querySelector('[data-help-next]')!

describe('the guide viewer', () => {
  it('walks the steps with Next and Back, and Done returns to the list', async () => {
    const router = show('/help/watch')
    await screen.findByText('Watching and subtitles', { selector: 'h1' })
    expect(step()).toBe('1')
    expect(screen.getByText('Step 1 of 8')).toBeTruthy()
    // the first card has no Back
    expect(document.querySelector('[data-help-back]')).toBeNull()
    expect(document.querySelectorAll('[data-help-picture]').length).toBe(1)

    await act(async () => fireEvent.click(next()))
    expect(step()).toBe('2')
    expect(router.state.location.search).toBe('?step=2')
    await act(async () => fireEvent.click(document.querySelector('[data-help-back]')!))
    expect(step()).toBe('1')

    await act(async () => router.navigate('/help/watch?step=8'))
    expect(next().textContent).toContain('Done')
    await act(async () => fireEvent.click(next()))
    expect(router.state.location.pathname).toBe('/help')
    await screen.findByText('What do you need help with?')
  })

  it('turns pages with the arrow of the reading direction (right-to-left in Hebrew)', async () => {
    show('/help/watch')
    await screen.findByText('Watching and subtitles', { selector: 'h1' })
    await act(async () => fireEvent.keyDown(window, { key: 'ArrowRight' }))
    expect(step()).toBe('2')
    await act(async () => setLanguage('he'))
    await screen.findByText('צפייה וכתוביות', { selector: 'h1' })
    await act(async () => fireEvent.keyDown(window, { key: 'ArrowLeft' }))
    expect(step()).toBe('3')
    await act(async () => fireEvent.keyDown(window, { key: 'ArrowRight' }))
    expect(step()).toBe('2')
  })

  it('shows the "before you sign in" card only when opened from the sign-in page, with its own label', async () => {
    show('/help/language')
    await screen.findByText('Change the language', { selector: 'h1' })
    expect(screen.getByText('Step 1 of 4')).toBeTruthy()
    cleanup()
    show('/help/language?from=signin')
    await screen.findByText('Change the language', { selector: 'h1' })
    expect(screen.getByText('Before you sign in')).toBeTruthy()
    expect(document.querySelector('[data-help-guide] [class*="segments"]')?.children.length).toBe(5)
  })

  it('quotes labels of the other language as isolated text', async () => {
    show('/help/language?step=2')
    await screen.findByText('Change the language', { selector: 'h1' })
    const bdi = document.querySelector('[data-help-sentence] bdi')
    expect(bdi?.textContent).toBe('"הגדרות"')
  })

  it('says so for a guide that does not exist, or one that cannot open yet', async () => {
    show('/help/nope')
    await screen.findByText('This guide does not exist.')
    cleanup()
    show('/help/tv-sign-in')
    await screen.findByText('This guide does not exist.')
  })

  it('lists the guides with their steps, and "coming soon" for one that cannot open yet', async () => {
    show('/help')
    const link = await screen.findByRole('link', { name: /Watching and subtitles/ })
    expect(link.getAttribute('href')).toBe('/help/watch')
    expect(link.textContent).toContain('8 steps · about a minute')
    const soon = document.querySelector('[data-help-soon="tv-sign-in"]')
    expect(soon?.textContent).toContain('Coming soon')
    // signed out from the sign-in page: a way back and the language switch
    cleanup()
    show('/help?from=signin')
    await screen.findByText('What do you need help with?')
    expect(document.querySelector('[data-help-leave]')).toBeTruthy()
    expect(document.querySelector('[data-page-language]')).toBeTruthy()
    expect((await screen.findByRole('link', { name: /Change the language/ })).getAttribute('href')).toBe('/help/language?from=signin')
  })
})
