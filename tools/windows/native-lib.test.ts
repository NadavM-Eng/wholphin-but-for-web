// Unit tests of the Windows-native hosting helpers: config parsing (and agreement with the PowerShell side), release
// picking, lockfile check, and that state and log writes survive injected failures without throwing.
import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { compareLockfiles, healthHost, parseEnvFile, pickRelease, RotatingLog, serverHasIpcShutdown, writeJsonSafe } from './native-lib.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const dirs: string[] = []
function tempDir(): string {
  const d = mkdtempSync(join(tmpdir(), 'ww-native-'))
  dirs.push(d)
  return d
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

const SAMPLE = '﻿# comment\nPORT=8091\nHOST = 127.0.0.1\nJELLYFIN_URL="http://example.invalid:8097"\nHSTS=\'false\'\nNATIVE_LOG_FILES=3\nEXTRA_THING=1\nnot a line\n'

describe('parseEnvFile', () => {
  it('reads keys, trims, strips quotes and a UTF-8 BOM, and lists unknown keys', () => {
    const { config, unknown } = parseEnvFile(SAMPLE)
    expect(config).toEqual({ PORT: '8091', HOST: '127.0.0.1', JELLYFIN_URL: 'http://example.invalid:8097', HSTS: 'false', NATIVE_LOG_FILES: '3', EXTRA_THING: '1' })
    expect(unknown).toEqual(['EXTRA_THING'])
  })

  it('refuses UTF-16 (PowerShell 5.1 Out-File) and NUL bytes', () => {
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('PORT=8091\n', 'utf16le')])
    expect(() => parseEnvFile(utf16)).toThrow(/UTF-16/)
    expect(() => parseEnvFile(Buffer.from('PORT=80\u000091'))).toThrow(/NUL/)
  })

  it('refuses a known key written in another case instead of dropping it', () => {
    expect(() => parseEnvFile('port=8090\n')).toThrow(/PORT/)
    expect(() => parseEnvFile('Jellyfin_Url=http://x\n')).toThrow(/JELLYFIN_URL/)
  })
})

describe.skipIf(process.platform !== 'win32')('PowerShell reads the configuration exactly as the supervisor does', () => {
  const common = join(here, 'common.ps1').replaceAll("'", "''")
  const ps = (file: string) =>
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `. '${common}'; Read-NativeConfig '${file.replaceAll("'", "''")}' | ConvertTo-Json -Compress`], {
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 30_000,
    })

  it('gives the same keys and values', () => {
    const f = join(tempDir(), 'a.env')
    writeFileSync(f, SAMPLE)
    expect(JSON.parse(ps(f))).toEqual(parseEnvFile(readFileSync(f)).config)
  }, 30_000)

  it('refuses the files the supervisor refuses', () => {
    const f = join(tempDir(), 'b.env')
    writeFileSync(f, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('PORT=8091\n', 'utf16le')]))
    expect(() => ps(f)).toThrow()
    writeFileSync(f, 'port=8091\n')
    expect(() => ps(f)).toThrow()
  }, 30_000)
})

describe('native-cli endpoint (what the tray app WholphinWeb.exe reads)', () => {
  const run = (...args: string[]) =>
    execFileSync(process.execPath, [join(here, 'native-cli.mjs'), 'endpoint', ...args], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })

  it('gives the port (or the override), the host to call and the pinned node.exe, and no other value', () => {
    const f = join(tempDir(), 'e.env')
    writeFileSync(f, SAMPLE)
    expect(JSON.parse(run(f))).toEqual({ port: 8091, host: '127.0.0.1', node: '' })
    expect(JSON.parse(run(f, '8095')).port).toBe(8095)
    writeFileSync(f, 'PORT=8090\nHOST=0.0.0.0\nNATIVE_NODE=C:\\node\\node.exe\n')
    expect(JSON.parse(run(f))).toEqual({ port: 8090, host: '127.0.0.1', node: 'C:\\node\\node.exe' })
  })

  it('refuses a file without a usable port', () => {
    const f = join(tempDir(), 'e.env')
    writeFileSync(f, 'HOST=127.0.0.1\n')
    expect(() => run(f)).toThrow()
    writeFileSync(f, 'PORT=99999\n')
    expect(() => run(f)).toThrow()
  })
})

describe('pickRelease', () => {
  const head = 'a'.repeat(40)
  const r = (name: string, commit: string, dirty: boolean, builtAt: string, valid = true) => ({ name, commit, dirty, builtAt, valid })

  it('takes the newest clean build of the checked-out commit, never a newer old-commit or dirty build', () => {
    const releases = [
      r('aaaaaaa', head, false, '2026-12-01T10:00:00Z'),
      r('bbbbbbb', 'b'.repeat(40), false, '2026-12-03T10:00:00Z'),
      r('aaaaaaa-dirty-1', head, true, '2026-12-04T10:00:00Z'),
    ]
    expect(pickRelease(releases, head)).toBe('aaaaaaa')
  })

  it('returns null when there is no clean, complete build of the commit', () => {
    expect(pickRelease([r('x', head, true, '1'), r('y', head, false, '2', false)], head)).toBeNull()
    expect(pickRelease([], head)).toBeNull()
  })
})

describe('compareLockfiles', () => {
  const lock = {
    packages: {
      '': { version: '1.0.0' },
      'node_modules/a': { version: '1.0.0', integrity: 'sha-a' },
      'node_modules/b': { version: '2.0.0' },
      'node_modules/@x/linux-only': { version: '1.0.0', optional: true },
    },
  }
  const installed = { packages: { 'node_modules/a': { version: '1.0.0', integrity: 'sha-a' }, 'node_modules/b': { version: '2.0.0' } } }

  it('accepts what npm installed for this lockfile (other platforms\' optional packages absent)', () => {
    expect(compareLockfiles(lock, installed)).toEqual([])
  })

  it('reports a different version, a missing package and an extra one', () => {
    const drifted = { packages: { 'node_modules/a': { version: '1.0.1', integrity: 'sha-a2' }, 'node_modules/c': { version: '1.0.0' } } }
    const problems = compareLockfiles(lock, drifted)
    expect(problems.some((p) => p.includes('node_modules/a') && p.includes('1.0.1'))).toBe(true)
    expect(problems.some((p) => p.includes('node_modules/b') && p.includes('not installed'))).toBe(true)
    expect(problems.some((p) => p.includes('node_modules/c') && p.includes('not in the commit'))).toBe(true)
  })

  it('matches the lockfile and node_modules of this checkout', () => {
    const root = join(here, '..', '..')
    const hidden = join(root, 'node_modules', '.package-lock.json')
    if (!fs.existsSync(hidden)) return
    expect(compareLockfiles(JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')), JSON.parse(readFileSync(hidden, 'utf8')))).toEqual([])
  })
})

describe('writeJsonSafe (the supervisor state file)', () => {
  it('writes through a rename', () => {
    const p = join(tempDir(), 'state.json')
    expect(writeJsonSafe(p, { a: 1 })).toBe(true)
    expect(JSON.parse(readFileSync(p, 'utf8'))).toEqual({ a: 1 })
  })

  it('retries a rename blocked by a reader, then succeeds', () => {
    const p = join(tempDir(), 'state.json')
    let fails = 2
    const f = { ...fs, renameSync: (a: fs.PathLike, b: fs.PathLike) => (fails-- > 0 ? (() => { throw Object.assign(new Error('EPERM'), { code: 'EPERM' }) })() : fs.renameSync(a, b)) }
    expect(writeJsonSafe(p, { a: 2 }, f, { delayMs: 1 })).toBe(true)
    expect(JSON.parse(readFileSync(p, 'utf8'))).toEqual({ a: 2 })
  })

  it('falls back to writing in place when every rename fails, and leaves no temp file', () => {
    const d = tempDir()
    const p = join(d, 'state.json')
    const f = { ...fs, renameSync: () => { throw new Error('EPERM') } }
    expect(writeJsonSafe(p, { a: 3 }, f, { attempts: 2, delayMs: 1 })).toBe(true)
    expect(JSON.parse(readFileSync(p, 'utf8'))).toEqual({ a: 3 })
    expect(readdirSync(d)).toEqual(['state.json'])
  })

  it('never throws, even on a full disk', () => {
    const f = { ...fs, writeFileSync: () => { throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' }) } }
    expect(writeJsonSafe(join(tempDir(), 'state.json'), { a: 4 }, f)).toBe(false)
  })
})

describe('RotatingLog (the supervisor log)', () => {
  const sizes = (d: string) => readdirSync(d).map((n) => statSync(join(d, n)).size)

  it('rotates by copy and truncate and keeps at most (1 + files) x max bytes', () => {
    const d = tempDir()
    const log = new RotatingLog(d, 1000, 2)
    for (let i = 0; i < 500; i++) log.write('[out]', `line ${i} ${'x'.repeat(50)}`)
    expect(readdirSync(d).sort()).toEqual(['server.log', 'server.log.1', 'server.log.2'])
    for (const s of sizes(d)) expect(s).toBeLessThanOrEqual(1000)
    expect(readFileSync(join(d, 'server.log'), 'utf8')).toContain('line 499')
  })

  it('keeps logging, within the cap, when copies cannot be made (a reader or scanner holds the files)', () => {
    const d = tempDir()
    const f = { ...fs, copyFileSync: () => { throw new Error('EBUSY') }, renameSync: () => { throw new Error('EPERM') } }
    const log = new RotatingLog(d, 1000, 2, f)
    for (let i = 0; i < 500; i++) log.write('[out]', `line ${i} ${'x'.repeat(50)}`)
    const text = readFileSync(join(d, 'server.log'), 'utf8')
    expect(text).toContain('line 499')
    expect(text).toContain('could not keep a copy')
    expect(statSync(join(d, 'server.log')).size).toBeLessThanOrEqual(1200)
  })

  it('drops a line it cannot write instead of throwing, and carries on with the next', () => {
    const d = tempDir()
    let failNext = false
    const realWrite = fs.writeSync as (...args: unknown[]) => number
    const f = { ...fs, writeSync: ((...args: unknown[]) => { if (failNext) { failNext = false; throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' }) } return realWrite(...args) }) as typeof fs.writeSync }
    const log = new RotatingLog(d, 10_000, 2, f)
    log.write('[out]', 'first')
    failNext = true
    expect(() => log.write('[out]', 'lost')).not.toThrow()
    log.write('[out]', 'after')
    expect(log.dropped).toBe(1)
    const text = readFileSync(join(d, 'server.log'), 'utf8')
    expect(text).toContain('first')
    expect(text).toContain('after')
    expect(text).not.toContain('lost')
  })
})

describe('small helpers', () => {
  it('healthHost maps the bind address to one the health check can call', () => {
    expect(healthHost('')).toBe('127.0.0.1')
    expect(healthHost('0.0.0.0')).toBe('127.0.0.1')
    expect(healthHost('::1')).toBe('[::1]')
    expect(healthHost('::')).toBe('[::1]')
    expect(healthHost('127.0.0.2')).toBe('127.0.0.2')
    expect(healthHost('fe80::1')).toBe('[fe80::1]')
  })

  it('serverHasIpcShutdown recognises a server that stops over IPC', () => {
    expect(serverHasIpcShutdown("if (process.send) { process.on('disconnect', shutdown) }")).toBe(true)
    expect(serverHasIpcShutdown("process.on('SIGTERM', shutdown)")).toBe(false)
  })
})
