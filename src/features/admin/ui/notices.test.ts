import { describe, expect, it } from 'vitest'
import { addNotice, closesByItself, type Notice } from './notices'

const n = (id: number): Notice => ({ id, kind: 'ok', text: String(id), closeAfterMs: 5000 })

describe('notices', () => {
  it('keeps the newest three, newest first', () => {
    let list: Notice[] = []
    for (const id of [1, 2, 3, 4]) list = addNotice(list, n(id))
    expect(list.map((x) => x.id)).toEqual([4, 3, 2])
  })
  it('a replacing notice takes the place of the old one', () => {
    const list = addNotice([n(2), n(1)], n(3), 1)
    expect(list.map((x) => x.id)).toEqual([3, 2])
  })
  it('only success and info without an action close by themselves', () => {
    expect(closesByItself('ok')).toBe(true)
    expect(closesByItself('info')).toBe(true)
    expect(closesByItself('ok', { label: 'Undo', run: () => {} })).toBe(false)
    expect(closesByItself('error')).toBe(false)
    expect(closesByItself('warn')).toBe(false)
    expect(closesByItself('working')).toBe(false)
  })
})
