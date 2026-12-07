// Guard: every page under the app shell (src/app/routes.tsx) decides its own backdrop, so the previous page's picture never stays behind it.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const src = (p: string) => resolve(root, 'src', p)

/**
 * Pages that need not call the backdrop API themselves, with the reason. Keep this list short: a page that shows
 * no picture of its own must still clear the one the previous page left.
 */
const ALLOWED: Record<string, string> = {}

/** A call that requests or clears the backdrop (src/app/backdrop.ts and the Discover wrappers around it). */
const CALL = /\b(clearBackdrop|submitBackdrop|submitBackdropUrl|submitDiscoverBackdrop|clearDiscoverBackdrop|usePageBackdrop)\s*\(/

function resolveImport(from: string, spec: string): string | null {
  const base = resolve(dirname(from), spec)
  for (const cand of [base, `${base}.ts`, `${base}.tsx`, resolve(base, 'index.ts'), resolve(base, 'index.tsx')]) {
    if (/\.tsx?$/.test(cand) && existsSync(cand)) return cand
  }
  return null
}

/**
 * True when the page module, or a feature module it imports (directly or further down), calls the backdrop API.
 * Only modules under src/features are followed: the shell's own clears (Home re-entry, sign-out) do not count.
 */
function decidesBackdrop(file: string, seen = new Set<string>()): boolean {
  if (seen.has(file)) return false
  seen.add(file)
  const text = readFileSync(file, 'utf8')
  if (CALL.test(text)) return true
  for (const m of text.matchAll(/(?:import|export)[^'"]*?from\s+'(\.[^']+)'/g)) {
    const next = resolveImport(file, m[1])
    if (next && next.startsWith(src('features')) && !/\.test\.tsx?$/.test(next) && decidesBackdrop(next, seen)) return true
  }
  return false
}

/** The lazy page modules of the routes inside <AppShell /> (the drawer and stack pages; the admin area draws no backdrop). */
function shellPages(): string[] {
  const routes = readFileSync(src('app/routes.tsx'), 'utf8')
  const start = routes.indexOf('element: <AppShell />')
  const end = routes.indexOf("path: 'admin'", start)
  const block = routes.slice(start, end)
  return [...block.matchAll(/page\(\(\) => import\('\.\.\/(features\/[^']+)'\)\)/g)].map((m) => m[1])
}

describe('page backdrops', () => {
  const pages = shellPages()

  it('finds the shell pages in routes.tsx', () => {
    expect(pages.length).toBeGreaterThan(10)
    expect(pages).toContain('features/calendar/CalendarPage')
  })

  it('has every shell page clear or submit its backdrop (or say in ALLOWED why not)', () => {
    const missing = pages.filter((p) => {
      const file = resolveImport(src('x'), `./${p}`)
      if (!file) throw new Error(`page module not found: ${p}`)
      return !(p in ALLOWED) && !decidesBackdrop(file)
    })
    expect(missing).toEqual([])
  })

  it('keeps no stale allow-list entries', () => {
    expect(Object.keys(ALLOWED).filter((p) => !pages.includes(p))).toEqual([])
  })
})
