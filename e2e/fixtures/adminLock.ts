// Cross-worker lock so @admin tests never overlap, however many workers the run uses (safety rule 7: admin writes run one at a time).
import { mkdirSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import { OUTPUT_DIR } from '../projects'

const LOCK = path.join(OUTPUT_DIR, 'admin.lock')
const STALE_MS = 5 * 60_000

/** Waits for the lock and returns the function that releases it. A lock older than five minutes belongs to a crashed run and is taken over. */
export async function acquireAdminLock(timeoutMs = 10 * 60_000): Promise<() => void> {
  mkdirSync(OUTPUT_DIR, { recursive: true })
  const deadline = Date.now() + timeoutMs
  for (;;) {
    try {
      mkdirSync(LOCK) // atomic: fails when it exists
      return () => rmSync(LOCK, { recursive: true, force: true })
    } catch {
      try {
        if (Date.now() - statSync(LOCK).mtimeMs > STALE_MS) rmSync(LOCK, { recursive: true, force: true })
      } catch {
        // released between the two calls: try again
      }
      if (Date.now() > deadline) throw new Error('e2e admin: waited too long for the admin lock')
      await new Promise((r) => setTimeout(r, 250))
    }
  }
}
