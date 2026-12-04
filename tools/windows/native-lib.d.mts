// Types for native-lib.mjs, so its unit tests (TypeScript) can import the plain-JavaScript module the supervisor runs.
import type * as nodeFs from 'node:fs'

export declare const SERVER_KEYS: string[]
export declare const NATIVE_KEYS: string[]
export declare class ConfigFileError extends Error {}
export declare function parseEnvFile(input: string | Buffer): { config: Record<string, string>; unknown: string[] }
export declare function healthHost(host: string | undefined): string
export declare function serverHasIpcShutdown(serverJsText: string): boolean

type Fs = Pick<typeof nodeFs, 'writeFileSync' | 'renameSync' | 'rmSync'>
export declare function writeJsonSafe(path: string, value: unknown, fs?: Fs, opts?: { attempts?: number; delayMs?: number }): boolean

type LogFs = Pick<typeof nodeFs, 'mkdirSync' | 'openSync' | 'closeSync' | 'fstatSync' | 'rmSync' | 'existsSync' | 'renameSync' | 'copyFileSync' | 'ftruncateSync' | 'writeSync'>
export declare class RotatingLog {
  constructor(dir: string, maxBytes: number, files: number, fs?: LogFs)
  path: string
  size: number
  dropped: number
  fd: number | null
  write(source: string, text: string, now?: Date): void
}

export interface ReleaseInfo {
  name: string
  commit: string
  dirty: boolean
  valid: boolean
  builtAt: string
}
export declare function pickRelease(releases: ReleaseInfo[], headCommit: string): string | null

interface Lock {
  packages?: Record<string, { version?: string; integrity?: string; optional?: boolean; peer?: boolean }>
}
export declare function compareLockfiles(exportedLock: Lock, installedLock: Lock, limit?: number): string[]
