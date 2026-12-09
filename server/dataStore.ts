// The server's data folder: one JSON file per concern (signup.json now, catalog.json later), versioned, written atomically through one queue per file.
import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { open, readFile, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'

/** Another process wrote the file since this one read it: nothing was written. */
export class StoreConflictError extends Error {}

interface FileShape<T> {
  version: number
  data: T
}

export interface JsonStore<T extends object> {
  /** The current data (do not change it outside `mutate`). */
  read(): T
  /**
   * Runs `fn` on the data, one call at a time. When the data changed, the file is rewritten (temporary file, flush,
   * rename) before the promise settles; when `fn` throws or the write fails, the data goes back to what it was.
   */
  mutate<R>(fn: (data: T) => R): Promise<R>
  /** The file's write counter (tests, diagnostics). */
  version(): number
}

export interface JsonStoreOptions<T extends object> {
  dir: string
  /** File name without folder, e.g. `signup.json`. */
  name: string
  /** The data of a new file. */
  init: () => T
  /** Turns what was read into valid data (fill new fields, drop broken entries); throws when it cannot. */
  revive?: (raw: unknown) => T
}

const RETRY_CODES = new Set(['EPERM', 'EACCES', 'EBUSY'])

/** Windows refuses a rename over a file another program (a virus scanner, a backup) holds open for a moment. */
async function renameWithRetry(from: string, to: string) {
  for (let i = 0; ; i++) {
    try {
      await rename(from, to)
      return
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code ?? ''
      if (i >= 5 || !RETRY_CODES.has(code)) throw e
      await new Promise((r) => setTimeout(r, 50 * (i + 1)))
    }
  }
}

/** Opens (or starts) `dir/name`. Reads synchronously, once, at start-up. */
export function openJsonStore<T extends object>(opts: JsonStoreOptions<T>): JsonStore<T> {
  mkdirSync(opts.dir, { recursive: true })
  const file = join(opts.dir, opts.name)
  let version = 0
  let data: T
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<FileShape<unknown>>
    if (!Number.isInteger(raw.version)) throw new Error(`${opts.name}: no version`)
    version = raw.version as number
    data = opts.revive ? opts.revive(raw.data) : (raw.data as T)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error(`${opts.name} cannot be read: ${(e as Error).message}`)
    data = opts.init()
  }

  async function write(next: T) {
    // Refuse to overwrite what another process wrote meanwhile (one server per data folder is the rule; this keeps it).
    try {
      const onDisk = JSON.parse(await readFile(file, 'utf8')) as Partial<FileShape<unknown>>
      if (onDisk.version !== version) throw new StoreConflictError(`${opts.name} was changed by another process`)
    } catch (e) {
      if (e instanceof StoreConflictError) throw e
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    }
    const body = JSON.stringify({ version: version + 1, data: next } satisfies FileShape<T>)
    const tmp = `${file}.${randomBytes(6).toString('hex')}.tmp`
    const h = await open(tmp, 'w', 0o600)
    try {
      await h.writeFile(body, 'utf8')
      await h.sync()
    } finally {
      await h.close()
    }
    try {
      await renameWithRetry(tmp, file)
    } catch (e) {
      await rm(tmp, { force: true })
      throw e
    }
    version += 1
  }

  let queue: Promise<unknown> = Promise.resolve()

  return {
    read: () => data,
    version: () => version,
    mutate<R>(fn: (d: T) => R): Promise<R> {
      const run = async () => {
        const before = JSON.stringify(data)
        const snapshot = structuredClone(data)
        try {
          const result = fn(data)
          if (JSON.stringify(data) !== before) await write(data)
          return result
        } catch (e) {
          // in place: callers may hold this very object
          for (const k of Object.keys(data)) delete (data as Record<string, unknown>)[k]
          Object.assign(data, snapshot)
          throw e
        }
      }
      const p = queue.then(run, run)
      queue = p.catch(() => undefined)
      return p
    },
  }
}
