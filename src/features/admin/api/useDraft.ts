// Draft state for the long admin pages (User, Library, Transcoding, Network): changed paths, dirty count, summary and a router blocker.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBlocker, type Blocker } from 'react-router'
import { cloneJson, diffPaths, setPath, type PathChange, type PathSegment } from './configQueue'

export interface Draft<T extends object> {
  /** The value to render: the server value with the edits on top. */
  value: T
  /** Paths the user changed relative to the server value. */
  changes: PathChange[]
  dirtyCount: number
  dirty: boolean
  /** Dotted names of the changed paths, for a "N changes" summary. */
  summary: string[]
  set: (path: readonly PathSegment[], value: unknown) => void
  /** Replace the whole draft (an editor that returns a new object). */
  replace: (next: T) => void
  reset: () => void
  /** Blocks in-app navigation and tab close while dirty; `blocker.proceed()` / `reset()` answer a prompt. */
  blocker: Blocker
}

const samePath = (a: readonly PathSegment[], b: readonly PathSegment[]) =>
  a.length === b.length && a.every((s, i) => s === b[i])

/**
 * Edits on top of `serverValue`. The draft is derived (server value plus the user's edits), so when the server
 * value changes while the user is editing, only the paths the user touched stay edited; every other field follows the server.
 */
export function useDraft<T extends object>(serverValue: T | undefined): Draft<T> {
  const [edits, setEdits] = useState<PathChange[]>([])

  const value = useMemo(() => {
    if (!serverValue) return serverValue as unknown as T
    let out = serverValue
    for (const e of edits) out = setPath(out, e.path, cloneJson(e.value))
    return out
  }, [serverValue, edits])

  const changes = useMemo(() => (serverValue ? diffPaths(serverValue, value) : []), [serverValue, value])

  const set = useCallback((path: readonly PathSegment[], v: unknown) => {
    setEdits((prev) => [...prev.filter((e) => !samePath(e.path, path)), { path, value: v }])
  }, [])

  const serverRef = useRef(serverValue)
  useEffect(() => {
    serverRef.current = serverValue
  }, [serverValue])

  const replace = useCallback((next: T) => {
    const base = serverRef.current
    setEdits(base ? diffPaths(base, next) : [])
  }, [])

  const reset = useCallback(() => setEdits([]), [])

  const dirty = changes.length > 0
  const dirtyRef = useRef(dirty)
  useEffect(() => {
    dirtyRef.current = dirty
  }, [dirty])
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirtyRef.current && currentLocation.pathname !== nextLocation.pathname,
  )
  useEffect(() => {
    if (!dirty) return
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [dirty])

  return {
    value,
    changes,
    dirtyCount: changes.length,
    dirty,
    summary: changes.map((c) => c.path.join('.')),
    set,
    replace,
    reset,
    blocker,
  }
}
