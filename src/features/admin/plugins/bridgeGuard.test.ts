import { describe, expect, it } from 'vitest'
import { createLimiter, HOST, parseHostMessage } from './bridgeGuard'

describe('bridge guard (security review MEDIUM-2, LOW-1, LOW-2)', () => {
  it('takes one "ready" before the token is given, then only messages with the token', () => {
    expect(parseHostMessage({ wh: HOST, kind: 'ready' }, null)).toEqual({ kind: 'ready' })
    // a second document (the frame navigated) saying "ready" again is refused
    expect(parseHostMessage({ wh: HOST, kind: 'ready' }, 'tok')).toBeNull()
    expect(parseHostMessage({ wh: HOST, kind: 'call', id: 1, call: { op: 'getUsers' } }, 'tok')).toBeNull()
    expect(parseHostMessage({ wh: HOST, kind: 'call', id: 1, token: 'nope', call: { op: 'getUsers' } }, 'tok')).toBeNull()
    expect(parseHostMessage({ wh: HOST, kind: 'call', id: 1, token: 'tok', call: { op: 'getUsers' } }, 'tok')).toEqual({ kind: 'call', id: 1, call: { op: 'getUsers' } })
  })
  it('checks the type of every field', () => {
    const t = 'tok'
    expect(parseHostMessage({ wh: HOST, kind: 'call', id: '1', token: t, call: { op: 'getUsers' } }, t)).toBeNull()
    expect(parseHostMessage({ wh: HOST, kind: 'ui', id: 2, token: t, action: 'eval' }, t)).toBeNull()
    expect(parseHostMessage({ wh: HOST, kind: 'height', token: t, height: Number.NaN }, t)).toBeNull()
    expect(parseHostMessage({ wh: HOST, kind: 'height', token: t, height: 1e9 }, t)).toEqual({ kind: 'height', height: 4000 })
    expect(parseHostMessage({ wh: HOST, kind: 'ui', id: 3, token: t, action: 'openLink', href: { toString: () => 'x' } }, t)).toMatchObject({ href: '' })
    expect(parseHostMessage('x', t)).toBeNull()
  })
  it('limits calls in flight and per second', () => {
    let clock = 0
    const l = createLimiter(2, 3, () => clock)
    expect(l.take()).toBe(true)
    expect(l.take()).toBe(true)
    expect(l.take()).toBe(false)
    l.done()
    expect(l.take()).toBe(true)
    l.done()
    expect(l.take()).toBe(false)
    clock = 1000
    l.done()
    expect(l.take()).toBe(true)
  })
})
