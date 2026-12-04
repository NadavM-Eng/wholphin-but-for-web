// Tests of the whole-object write queue: round trip, changed-path apply and write order.
import { describe, expect, it } from 'vitest'
import { applyChanges, diffPaths, updateConfig, type ConfigResource } from './configQueue'

interface Cfg {
  Name: string
  Nested: { A: number; B: string; List: number[] }
  Extra?: string
}

function fakeResource(initial: Cfg, opts: { delay?: (n: number) => number; fail?: (n: number) => boolean } = {}) {
  let calls = 0
  const state = { value: structuredClone(initial), reads: 0, writes: [] as Cfg[], order: [] as string[] }
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const resource: ConfigResource<Cfg> = {
    id: `fake-${Math.random()}`,
    read: async () => {
      state.reads++
      return structuredClone(state.value)
    },
    write: async (v) => {
      const n = calls++
      await wait(opts.delay?.(n) ?? 0)
      if (opts.fail?.(n)) throw new Error('boom')
      state.writes.push(structuredClone(v))
      state.value = structuredClone(v)
    },
  }
  return { state, resource }
}

describe('diffPaths', () => {
  it('reports only changed leaves, arrays as a whole', () => {
    const base: Cfg = { Name: 'a', Nested: { A: 1, B: 'x', List: [1, 2] } }
    const draft: Cfg = { Name: 'a', Nested: { A: 2, B: 'x', List: [1, 2, 3] } }
    expect(diffPaths(base, draft)).toEqual([
      { path: ['Nested', 'A'], value: 2 },
      { path: ['Nested', 'List'], value: [1, 2, 3] },
    ])
  })
  it('is empty for equal values', () => {
    expect(diffPaths({ a: { b: 1 } }, { a: { b: 1 } })).toEqual([])
  })
})

describe('applyChanges', () => {
  it('changes only the named paths and keeps unknown fields', () => {
    const fresh = { Name: 'a', Nested: { A: 1, B: 'x' }, Unknown: { deep: true } }
    const out = applyChanges(fresh, [{ path: ['Nested', 'A'], value: 9 }])
    expect(out).toEqual({ Name: 'a', Nested: { A: 9, B: 'x' }, Unknown: { deep: true } })
    expect(fresh.Nested.A).toBe(1)
  })
  it('keeps edits made by someone else after the draft was taken', () => {
    const fresh = { A: 1, B: 2 }
    expect(applyChanges(fresh, [{ path: ['A'], value: 5 }])).toEqual({ A: 5, B: 2 })
  })
  it('removes a field when the value is undefined and creates missing parents', () => {
    expect(applyChanges({ A: 1, B: 2 } as Record<string, number>, [{ path: ['A'], value: undefined }])).toEqual({ B: 2 })
    expect(applyChanges({} as Record<string, unknown>, [{ path: ['X', 'Y'], value: 1 }])).toEqual({ X: { Y: 1 } })
  })
})

describe('updateConfig', () => {
  it('round trips: unchanged fields come back identical', async () => {
    const initial: Cfg = { Name: 'a', Nested: { A: 1, B: 'x', List: [1] }, Extra: 'keep' }
    const { state, resource } = fakeResource(initial)
    await updateConfig(resource, [])
    expect(state.writes[0]).toEqual(initial)
  })

  it('reads a fresh copy per write and applies only the changed path', async () => {
    const { state, resource } = fakeResource({ Name: 'a', Nested: { A: 1, B: 'x', List: [] } })
    state.value.Nested.B = 'changed elsewhere'
    await updateConfig(resource, [{ path: ['Name'], value: 'b' }])
    expect(state.reads).toBe(1)
    expect(state.writes[0]).toEqual({ Name: 'b', Nested: { A: 1, B: 'changed elsewhere', List: [] } })
  })

  it('runs writes of one resource in call order even when an earlier write is slower', async () => {
    const { state, resource } = fakeResource(
      { Name: 'a', Nested: { A: 0, B: 'x', List: [] } },
      { delay: (n) => (n === 0 ? 30 : 0) },
    )
    const first = updateConfig(resource, [{ path: ['Nested', 'A'], value: 1 }])
    const second = updateConfig(resource, [{ path: ['Name'], value: 'second' }])
    await Promise.all([first, second])
    expect(state.writes.map((w) => [w.Nested.A, w.Name])).toEqual([
      [1, 'a'],
      [1, 'second'],
    ])
  })

  it('a failed write rejects only its caller and the queue keeps going', async () => {
    const { state, resource } = fakeResource({ Name: 'a', Nested: { A: 0, B: 'x', List: [] } }, { fail: (n) => n === 0 })
    const first = updateConfig(resource, [{ path: ['Name'], value: 'lost' }])
    const second = updateConfig(resource, [{ path: ['Nested', 'A'], value: 2 }])
    await expect(first).rejects.toThrow('boom')
    await expect(second).resolves.toBeDefined()
    expect(state.value.Name).toBe('a')
    expect(state.value.Nested.A).toBe(2)
  })
})
