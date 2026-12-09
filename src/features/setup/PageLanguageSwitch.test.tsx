// The עברית | English switch on the sign-in pages: applies at once, remembered in this browser; a person's own setting wins (owner).
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { chosenLanguage, i18next, initI18n, setLanguage } from '../../i18n'
import { PageLanguageSwitch } from './PageLanguageSwitch'

beforeAll(async () => {
  await initI18n('en')
})
beforeEach(async () => {
  localStorage.clear()
  await setLanguage('en')
})
afterEach(() => cleanup())

describe('the page language switch', () => {
  it('shows English then עברית, and switches the page at once', async () => {
    const { container } = render(<PageLanguageSwitch />)
    const buttons = screen.getAllByRole('radio')
    expect(buttons.map((b) => b.textContent)).toEqual(['English', 'עברית'])
    // just the pair, no globe (owner)
    expect(container.querySelector('svg')).toBeNull()
    expect(buttons[0].getAttribute('aria-checked')).toBe('true')
    await act(async () => {
      fireEvent.click(buttons[1])
    })
    // the Hebrew strings load on demand
    await vi.waitFor(() => expect(i18next.language).toBe('he'))
    expect(document.documentElement.dir).toBe('rtl')
  })

  it('is remembered in this browser and stands in for "follow the system"', async () => {
    render(<PageLanguageSwitch />)
    await act(async () => {
      fireEvent.click(screen.getAllByRole('radio')[1])
    })
    expect(chosenLanguage()).toBe('he')
    // a new page, or a person whose own setting is "follow the system": the remembered choice
    await setLanguage(null)
    expect(i18next.language).toBe('he')
  })

  it("a signed-in person's own language setting wins over it", async () => {
    localStorage.setItem('wholphin.language.v1', 'he')
    await setLanguage('en')
    expect(i18next.language).toBe('en')
  })
})
