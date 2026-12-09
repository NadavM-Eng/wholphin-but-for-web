// The settings layers as pure functions: reading the two per-person documents, merging a device's changes key by key, and deciding which layer's value a person sees for each portable key.
import type { ChosenValue, DefaultValue, ManagedDoc, ManagedValue, MineDoc, PrefSource } from './types.ts'
import { isPortableKey, validPrefValue } from './values.ts'

const MAX_TIME = 8.64e15
/** A document larger than this is not ours (every portable key with its largest value fits in a few KB): ignored. */
export const MAX_DOC_CHARS = 64 * 1024

function validTime(at: unknown): at is number {
  return typeof at === 'number' && Number.isFinite(at) && at > 0 && at <= MAX_TIME
}

/**
 * A time a little in the future (a clock running ahead) counts as now; one more than a day ahead is not believed and
 * its entry is dropped. Clamping alone would let a far-future time count as "now" on every read and win for ever.
 */
const FUTURE_SLACK_MS = 24 * 3_600_000
const believable = (at: number, now: number) => at <= now + FUTURE_SLACK_MS
const clamp = (at: number, now: number) => Math.min(at, now)

function parseJson(json: string | null | undefined): Record<string, unknown> | null {
  if (!json || json.length > MAX_DOC_CHARS) return null
  try {
    const raw: unknown = JSON.parse(json)
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function valuesOf(raw: Record<string, unknown> | null): Record<string, unknown> {
  const v = raw?.values
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
}

export function emptyMine(): MineDoc {
  return { v: 1, values: {} }
}

export function emptyManaged(): ManagedDoc {
  return { v: 1, values: {}, presets: [] }
}

/**
 * The person's own document; unknown keys and broken entries are dropped (a newer app may have written more). Any app
 * holding the person's token can write it, so it is checked like any outside data.
 */
export function parseMineDoc(json: string | null | undefined, now = Date.now()): MineDoc {
  const doc = emptyMine()
  for (const [k, e] of Object.entries(valuesOf(parseJson(json)))) {
    const c = e as Partial<ChosenValue> | null
    if (c && isPortableKey(k) && validTime(c.at) && believable(c.at, now) && validPrefValue(k, c.v)) doc.values[k] = { v: c.v, at: clamp(c.at, now) }
  }
  return doc
}

/** The administrator's document for one person. `by` is a label only: the person can write this document too. */
export function parseManagedDoc(json: string | null | undefined, now = Date.now()): ManagedDoc {
  const raw = parseJson(json)
  const doc = emptyManaged()
  for (const [k, e] of Object.entries(valuesOf(raw))) {
    const c = e as Partial<ManagedValue> | null
    if (c && isPortableKey(k) && validTime(c.at) && believable(c.at, now) && validPrefValue(k, c.v)) {
      doc.values[k] = { v: c.v, at: clamp(c.at, now), by: typeof c.by === 'string' && /^(admin|preset:[a-z0-9-]{1,32})$/.test(c.by) ? c.by : 'admin' }
    }
  }
  if (Array.isArray(raw?.presets)) doc.presets = raw.presets.filter((p): p is string => typeof p === 'string' && /^[a-z0-9-]{1,32}$/.test(p)).slice(0, 20)
  return doc
}

/** Server defaults as our server answers them (checked again here: the answer is data, not trusted code). */
export function cleanDefaults(raw: unknown, now = Date.now()): Record<string, DefaultValue> {
  const out: Record<string, DefaultValue> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [k, e] of Object.entries(raw as Record<string, unknown>)) {
    const d = e as Partial<DefaultValue> | null
    if (d && isPortableKey(k) && validTime(d.at) && believable(d.at, now) && validPrefValue(k, d.v)) out[k] = { v: d.v, at: clamp(d.at, now), everyone: d.everyone === true }
  }
  return out
}

/** One device's change to the person's own document: a new choice, or "back to the default" (a reset). */
export type MineOp = { key: string; at: number; set: unknown } | { key: string; at: number; remove: true }

/**
 * Applies a device's changes to the document as the server has it. Key by key the later change wins: a choice made
 * on another device after this one's change stays. On equal times what is there stays (the same change sent twice,
 * or two devices' old values moved in with the same early time: the first one in keeps its place).
 */
export function applyMineOps(doc: MineDoc, ops: readonly MineOp[]): MineDoc {
  const values = { ...doc.values }
  for (const op of ops) {
    const cur = values[op.key]
    if (!isPortableKey(op.key) || (cur && cur.at >= op.at)) continue
    if ('remove' in op) delete values[op.key]
    else if (isPortableKey(op.key) && validPrefValue(op.key, op.set)) values[op.key] = { v: op.set, at: op.at }
  }
  return { v: 1, values }
}

/**
 * Old values moved in from this browser (dated `migratedAt`) against what the account already holds: never
 * overwrite, never lose. A key the account has with the same value needs nothing; with a different value, this
 * device keeps its own as "only on this device" (`pins`), so nothing on its screen changes; a key the account lacks
 * goes up. Every other change is left as it is.
 */
export function settleMigrated(doc: MineDoc, ops: readonly MineOp[], migratedAt: number): { ops: MineOp[]; pins: Record<string, unknown> } {
  const pins: Record<string, unknown> = {}
  const out: MineOp[] = []
  for (const op of ops) {
    const there = doc.values[op.key]
    if (op.at !== migratedAt || !('set' in op) || !there) {
      out.push(op)
      continue
    }
    if (JSON.stringify(there.v) !== JSON.stringify(op.set)) pins[op.key] = op.set
  }
  return { ops: out, pins }
}

export interface Layers {
  mine: Record<string, ChosenValue>
  managed: Record<string, ManagedValue>
  defaults: Record<string, DefaultValue>
}

export interface Resolved {
  value: unknown
  source: Exclude<PrefSource, 'builtin' | 'device'>
  at: number
  /** for `admin`: `admin` or `preset:<id>` */
  by?: string
}

const RANK = { mine: 1, default: 2, admin: 3 } as const

/**
 * What a person sees for one portable key (before "only on this device"), or null for the built-in default:
 * the newest of their own choice, the value the administrator set for them and a default given to everyone;
 * else a default for people who never chose; else built-in. On equal times the administrator's value wins.
 */
export function resolveKey(key: string, layers: Layers): Resolved | null {
  const cands: Resolved[] = []
  const m = layers.mine[key]
  if (m) cands.push({ value: m.v, source: 'mine', at: m.at })
  const a = layers.managed[key]
  if (a) cands.push({ value: a.v, source: 'admin', at: a.at, by: a.by })
  const d = layers.defaults[key]
  if (d?.everyone) cands.push({ value: d.v, source: 'default', at: d.at })
  let best: Resolved | null = null
  for (const c of cands) {
    if (!best || c.at > best.at || (c.at === best.at && RANK[c.source] > RANK[best.source])) best = c
  }
  if (best) return best
  if (d) return { value: d.v, source: 'default', at: d.at }
  return null
}

/** Every portable key the layers decide, with where its value comes from. */
export function resolveAll(keys: readonly string[], layers: Layers): Map<string, Resolved> {
  const out = new Map<string, Resolved>()
  for (const k of keys) {
    const r = resolveKey(k, layers)
    if (r) out.set(k, r)
  }
  return out
}
