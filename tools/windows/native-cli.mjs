// Command-line front of native-lib.mjs for the PowerShell scripts: reads the configuration file, picks the release to
// update to, checks a commit's lockfile against node_modules, and tells whether a release stops cleanly over IPC.
//
//   node native-cli.mjs config <file>                       -> JSON {config, unknown} (exit 2 + message on error)
//   node native-cli.mjs pick-release <releasesDir> <commit> -> release name, or nothing (exit 1)
//   node native-cli.mjs check-lock <commitLock> <installedLock> -> problems, one per line (exit 1 when any)
//   node native-cli.mjs has-ipc <server.js>                 -> true | false
//   node native-cli.mjs endpoint <file> [port]              -> JSON {port, host, node} for WholphinWeb.exe (no other values)
//
// The configuration JSON goes to the calling script through a pipe; the scripts never print values.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { compareLockfiles, healthHost, parseEnvFile, pickRelease, serverHasIpcShutdown } from './native-lib.mjs'

const [cmd, ...rest] = process.argv.slice(2)

function readJson(p) {
  return JSON.parse(readFileSync(p, 'utf8'))
}

try {
  if (cmd === 'config') {
    process.stdout.write(JSON.stringify(parseEnvFile(readFileSync(rest[0]))))
  } else if (cmd === 'pick-release') {
    const [dir, head] = rest
    const releases = existsSync(dir)
      ? readdirSync(dir, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => {
            const base = join(dir, d.name)
            let info = {}
            try {
              info = readJson(join(base, 'release.json'))
            } catch {
              // no metadata: never picked
            }
            return {
              name: d.name,
              commit: info.commit ?? '',
              dirty: info.dirty !== false,
              builtAt: info.builtAt ?? '',
              valid: existsSync(join(base, 'server.js')) && existsSync(join(base, 'dist', 'index.html')),
            }
          })
      : []
    const pick = pickRelease(releases, head)
    if (!pick) process.exit(1)
    process.stdout.write(pick)
  } else if (cmd === 'check-lock') {
    const problems = compareLockfiles(readJson(rest[0]), readJson(rest[1]))
    if (problems.length) {
      process.stdout.write(problems.join('\n'))
      process.exit(1)
    }
  } else if (cmd === 'has-ipc') {
    process.stdout.write(String(serverHasIpcShutdown(readFileSync(rest[0], 'utf8'))))
  } else if (cmd === 'endpoint') {
    // What the tray app needs from the configuration: the port (or the override), the host to call, the pinned node.exe.
    const { config } = parseEnvFile(readFileSync(rest[0]))
    const raw = rest[1] || config.PORT
    const port = Number(raw)
    if (!raw || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT is missing from the configuration file or is not a port number')
    process.stdout.write(JSON.stringify({ port, host: healthHost(config.HOST), node: config.NATIVE_NODE ?? '' }))
  } else {
    console.error('usage: node native-cli.mjs config|pick-release|check-lock|has-ipc|endpoint ...')
    process.exit(2)
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e))
  process.exit(2)
}
