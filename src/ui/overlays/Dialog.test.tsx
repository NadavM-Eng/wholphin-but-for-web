// Tests for the Dialog's phone bottom sheet: the marker the stylesheet keys on, the opt-out, and the keyboard inset.
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Dialog } from './Dialog'

afterEach(cleanup)

const backdrop = () => screen.getByRole('dialog').parentElement!

describe('Dialog on a phone', () => {
  it('marks its backdrop as a phone sheet by default (the stylesheet makes it one below 600px of width)', () => {
    render(
      <Dialog open onClose={() => {}} label="Menu">
        <button type="button">One</button>
      </Dialog>,
    )
    expect(backdrop().hasAttribute('data-phone-sheet')).toBe(true)
  })

  it('a dialog that lays itself out on phones opts out', () => {
    render(
      <Dialog open onClose={() => {}} label="Menu" phoneSheet={false}>
        <button type="button">One</button>
      </Dialog>,
    )
    expect(backdrop().hasAttribute('data-phone-sheet')).toBe(false)
  })

  it('stands on an on-screen keyboard: the covered height becomes --dialog-keyboard', () => {
    // a 900px layout viewport whose visual viewport the keyboard has cut to 560px
    const listeners: Array<() => void> = []
    const vv = { height: 900, offsetTop: 0, addEventListener: (_: string, cb: () => void) => listeners.push(cb), removeEventListener: () => {} }
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true })
    try {
      render(
        <Dialog open onClose={() => {}} label="Name">
          <input aria-label="Name" />
        </Dialog>,
      )
      expect(backdrop().style.getPropertyValue('--dialog-keyboard')).toBe('')
      vv.height = 560
      act(() => listeners.forEach((cb) => cb()))
      expect(backdrop().style.getPropertyValue('--dialog-keyboard')).toBe('340px')
    } finally {
      delete (window as unknown as { visualViewport?: unknown }).visualViewport
    }
  })
})
