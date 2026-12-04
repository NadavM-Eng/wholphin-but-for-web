import { describe, expect, it } from 'vitest'
import { BACK_THEN_REPLACE_TIMEOUT_MS, backThenReplace, planDrawerNav, planGoHome, setupRunLength, stackPaths, updateStack, type BackThenReplaceDeps, type StackEntry } from './historyMirror'

function run(steps: Array<[path: string, type: 'PUSH' | 'REPLACE' | 'POP', idx?: number]>) {
  let entries: (StackEntry | null)[] = []
  let idx = 0
  for (const [path, type, at] of steps) {
    if (type === 'PUSH') idx = idx + 1
    if (at != null) idx = at
    entries = updateStack(entries, idx, path, type)
  }
  return { entries, idx }
}

describe('updateStack', () => {
  it('tracks depth above Home', () => {
    const { entries, idx } = run([
      ['/', 'POP', 0],
      ['/library/a', 'PUSH'],
      ['/item/1', 'PUSH'],
    ])
    expect(entries.map((e) => e?.depth)).toEqual([0, 1, 2])
    expect(stackPaths(entries, idx)).toEqual(['/', '/library/a', '/item/1'])
  })

  it('treats a deep link as one level above an implied Home', () => {
    const { entries } = run([['/item/1', 'POP', 0]])
    expect(entries[0]).toEqual({ path: '/item/1', depth: 1 })
  })

  it('PUSH truncates forward entries', () => {
    const { entries } = run([
      ['/', 'POP', 0],
      ['/a', 'PUSH'],
      ['/b', 'PUSH'],
      ['/a', 'POP', 1],
      ['/c', 'PUSH'],
    ])
    expect(entries.map((e) => e?.path)).toEqual(['/', '/a', '/c'])
  })

  it('REPLACE keeps the depth', () => {
    const { entries } = run([
      ['/', 'POP', 0],
      ['/library/a', 'PUSH'],
      ['/library/b', 'REPLACE'],
    ])
    expect(entries[1]).toEqual({ path: '/library/b', depth: 1 })
  })
})

describe('plans', () => {
  it('drawer navigation from Home pushes, from a drawer page replaces, from deeper pops back first', () => {
    const home = run([['/', 'POP', 0]])
    expect(planDrawerNav(home.entries, home.idx)).toEqual({ kind: 'push' })
    const lib = run([
      ['/', 'POP', 0],
      ['/library/a', 'PUSH'],
    ])
    expect(planDrawerNav(lib.entries, lib.idx)).toEqual({ kind: 'replace' })
    const deep = run([
      ['/', 'POP', 0],
      ['/library/a', 'PUSH'],
      ['/item/1', 'PUSH'],
      ['/item/2', 'PUSH'],
    ])
    expect(planDrawerNav(deep.entries, deep.idx)).toEqual({ kind: 'popThenReplace', delta: -2 })
  })

  it('home pops to the Home entry or reloads when already there', () => {
    const deep = run([
      ['/', 'POP', 0],
      ['/library/a', 'PUSH'],
      ['/item/1', 'PUSH'],
    ])
    expect(planGoHome(deep.entries, deep.idx)).toEqual({ kind: 'pop', delta: -2 })
    expect(planGoHome(deep.entries, 0)).toEqual({ kind: 'reload' })
    const deepLink = run([['/item/1', 'POP', 0]])
    expect(planGoHome(deepLink.entries, 0)).toEqual({ kind: 'push' })
  })
})

describe('setupRunLength (no sign-in screen stays behind Home after a sign-in)', () => {
  const e = (path: string): StackEntry => ({ path, depth: 0 })
  it('counts the sign-in screens of this visit, ending at the current entry', () => {
    // a fresh tab: server list, user list, login dialog
    expect(setupRunLength([e('/setup/servers'), e('/setup/users'), e('/setup/login?username=x')], 2)).toBe(3)
    // switch user from inside the app: Home, a page, then the user list and its login dialog
    expect(setupRunLength([e('/'), e('/item/1'), e('/setup/users'), e('/setup/login')], 3)).toBe(2)
  })
  it('is 0 off the sign-in screens and stops at an unknown entry', () => {
    expect(setupRunLength([e('/setup/servers'), e('/')], 1)).toBe(0)
    expect(setupRunLength([null, e('/setup/users')], 1)).toBe(1)
  })
})

describe('backThenReplace (after a sign-in: back to the first sign-in screen, which becomes Home)', () => {
  /** A fake page: records calls; `pop()` and `tick()` deliver the popstate and the timeout. */
  function page() {
    const calls: string[] = []
    let pop: (() => void) | null = null
    let timer: (() => void) | null = null
    const deps: BackThenReplaceDeps = {
      go: (d) => calls.push(`go ${d}`),
      replace: () => calls.push('replace'),
      onPop: (cb) => {
        pop = cb
        return () => {
          pop = null
        }
      },
      later: (cb, ms) => {
        expect(ms).toBe(BACK_THEN_REPLACE_TIMEOUT_MS)
        timer = cb
        return () => {
          timer = null
        }
      },
    }
    return { deps, calls, pop: () => pop?.(), tick: () => timer?.(), armed: () => pop != null || timer != null }
  }

  it('steps back, then replaces where it landed; nothing stays armed', () => {
    const p = page()
    backThenReplace(2, p.deps)
    expect(p.calls).toEqual(['go -2'])
    p.pop()
    expect(p.calls).toEqual(['go -2', 'replace'])
    expect(p.armed()).toBe(false)
  })

  it('when the history did not move, the timeout removes the listener and replaces the current entry instead', () => {
    const p = page()
    backThenReplace(1, p.deps)
    p.tick()
    expect(p.calls).toEqual(['go -1', 'replace'])
    expect(p.armed()).toBe(false)
    // the user's next Back is not taken over
    p.pop()
    expect(p.calls).toEqual(['go -1', 'replace'])
  })

  it('with nothing to step back over it only replaces', () => {
    const p = page()
    backThenReplace(0, p.deps)
    expect(p.calls).toEqual(['replace'])
    expect(p.armed()).toBe(false)
  })
})
