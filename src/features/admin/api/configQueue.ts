// Serialized whole-object writes: one queue per resource, each write reads a fresh copy, applies only the changed paths and posts the whole object.

export type PathSegment = string | number
export interface PathChange {
  path: readonly PathSegment[]
  /** `undefined` removes the field. */
  value: unknown
}

/** A whole-object resource: how to read and write it, and a stable id that names its queue. */
export interface ConfigResource<T extends object> {
  id: string
  read: () => Promise<T>
  write: (value: T) => Promise<void>
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** Deep copy of JSON data. */
export function cloneJson<T>(v: T): T {
  return v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T)
}

/** Deep equality of JSON data (key order does not matter, undefined fields count as absent). */
export function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => jsonEqual(x, b[i]))
  if (isPlainObject(a) && isPlainObject(b)) {
    const ka = Object.keys(a).filter((k) => a[k] !== undefined)
    const kb = Object.keys(b).filter((k) => b[k] !== undefined)
    return ka.length === kb.length && ka.every((k) => k in b && jsonEqual(a[k], b[k]))
  }
  return false
}

/**
 * The paths at which `draft` differs from `base`. Objects are walked; arrays and scalars are leaves
 * (a changed array is replaced as a whole, which is what the server stores anyway).
 */
export function diffPaths(base: unknown, draft: unknown, prefix: readonly PathSegment[] = []): PathChange[] {
  if (isPlainObject(base) && isPlainObject(draft)) {
    const out: PathChange[] = []
    for (const key of new Set([...Object.keys(base), ...Object.keys(draft)])) {
      out.push(...diffPaths(base[key], draft[key], [...prefix, key]))
    }
    return out
  }
  return jsonEqual(base, draft) ? [] : [{ path: prefix, value: cloneJson(draft) }]
}

/** Sets (or, for `undefined`, removes) one path in a deep copy of `obj`. */
export function setPath<T extends object>(obj: T, path: readonly PathSegment[], value: unknown): T {
  const out = cloneJson(obj) as Record<string, unknown>
  if (path.length === 0) return out as T
  let node = out
  for (let i = 0; i < path.length - 1; i++) {
    const seg = path[i] as string
    if (typeof node[seg] !== 'object' || node[seg] === null) node[seg] = typeof path[i + 1] === 'number' ? [] : {}
    node = node[seg] as Record<string, unknown>
  }
  const last = path[path.length - 1] as string
  if (value === undefined) delete node[last]
  else node[last] = cloneJson(value)
  return out as T
}

/** A copy of `fresh` with every change applied; fields not named in `changes` (including unknown ones) are untouched. */
export function applyChanges<T extends object>(fresh: T, changes: readonly PathChange[]): T {
  let out = fresh
  for (const { path, value } of changes) out = setPath(out, path, value)
  return changes.length === 0 ? cloneJson(fresh) : out
}

const tails = new Map<string, Promise<unknown>>()

/**
 * Applies `changes` to the resource: waits for earlier writes of the same resource, GETs a fresh copy,
 * applies the paths and writes the whole object. Resolves with the object that was written; a failed
 * write rejects its own caller only and does not block the queue.
 */
export function updateConfig<T extends object>(resource: ConfigResource<T>, changes: readonly PathChange[]): Promise<T> {
  const previous = tails.get(resource.id) ?? Promise.resolve()
  const run = previous.then(async () => {
    const fresh = await resource.read()
    const next = applyChanges(fresh, changes)
    await resource.write(next)
    return next
  })
  const tail = run.catch(() => undefined)
  tails.set(resource.id, tail)
  void tail.then(() => {
    if (tails.get(resource.id) === tail) tails.delete(resource.id)
  })
  return run
}

/** Convenience for one field. */
export function updateConfigPath<T extends object>(
  resource: ConfigResource<T>,
  path: readonly PathSegment[],
  value: unknown,
): Promise<T> {
  return updateConfig(resource, [{ path, value }])
}
