// Tests of the quick-details line: each part is its own direction isolate, so a right-to-left page keeps the parts in order.
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { QuickDetails } from './QuickDetails'

afterEach(cleanup)

const isolates = (el: HTMLElement) => [...el.querySelectorAll('bdi')].map((b) => [b.textContent, b.getAttribute('dir')])

describe('QuickDetails', () => {
  it('isolates every text part: numbers left to right, worded parts in their own direction', () => {
    const { container } = render(<QuickDetails parts={['2006', '5 פריטים', '2010–2015']} officialRating="G" endsAt="מסתיים ב־20:00" />)
    expect(isolates(container)).toEqual([
      ['2006', 'ltr'],
      ['5 פריטים', null],
      ['2010–2015', 'ltr'],
      ['G', null],
      ['מסתיים ב־20:00', null],
    ])
  })

  it('keeps the dots outside the isolates', () => {
    const { container } = render(<QuickDetails parts={['2013', '1m']} />)
    expect(container.textContent).toBe('2013  •  1m')
    expect(container.querySelectorAll('bdi')).toHaveLength(2)
  })
})
