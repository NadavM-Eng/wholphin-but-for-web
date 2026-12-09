// The Settings row mark's bubble: shown on pointing and on a tap, one bubble at a time, drawn above the page.
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { initI18n } from '../../i18n'
import { PrefMark } from './PrefMark'

beforeAll(async () => {
  await initI18n('en')
})
afterEach(() => cleanup())

const tips = () => [...document.body.querySelectorAll('[data-pref-mark-tip]')].map((e) => e.getAttribute('data-pref-mark-tip'))

describe('PrefMark', () => {
  it('shows its bubble while pointed at, above the page, with the date', () => {
    const { container } = render(<PrefMark kind="admin" at={Date.UTC(2026, 11, 9, 12)} />)
    const mark = container.querySelector('[data-pref-mark="admin"]')!
    act(() => {
      fireEvent.pointerEnter(mark, { pointerType: 'mouse' })
    })
    const tip = document.body.querySelector('[data-pref-mark-tip]')!
    expect(tip.textContent).toMatch(/Set by the administrator on Dec 9/)
    expect(container.contains(tip)).toBe(false)
    act(() => {
      fireEvent.pointerLeave(mark, { pointerType: 'mouse' })
    })
    expect(tips()).toEqual([])
  })

  it('one bubble at a time: the last one wanted wins', () => {
    const { container } = render(
      <>
        <PrefMark kind="device" />
        <PrefMark kind="admin" />
      </>,
    )
    act(() => {
      fireEvent.click(container.querySelector('[data-pref-mark="device"]')!)
    })
    expect(tips()).toEqual(['device'])
    act(() => {
      fireEvent.pointerEnter(container.querySelector('[data-pref-mark="admin"]')!, { pointerType: 'mouse' })
    })
    expect(tips()).toEqual(['admin'])
  })

  it('a tap shows it without opening the row', () => {
    let opened = 0
    const { container } = render(
      <button type="button" onClick={() => opened++}>
        Title <PrefMark kind="admin" />
      </button>,
    )
    act(() => {
      fireEvent.click(container.querySelector('[data-pref-mark]')!)
    })
    expect(opened).toBe(0)
    expect(tips()).toEqual(['admin'])
  })
})
