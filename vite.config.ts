import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib'
import react from '@vitejs/plugin-react'
import pxtorem from 'postcss-pxtorem'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { devSession } from './tools/vite-dev-session.ts'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

/**
 * Which release this bundle is: build-release.ps1 builds in a copy without .git and passes WW_BUILD_COMMIT /
 * WW_BUILD_DATE; a local `vite build` asks git; the dev server says "dev".
 */
function buildInfo(command: 'build' | 'serve'): { commit: string; date: string } {
  if (command === 'serve') return { commit: 'dev', date: '' }
  let commit = process.env.WW_BUILD_COMMIT
  if (!commit) {
    try {
      commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    } catch {
      commit = 'unknown'
    }
  }
  return { commit, date: process.env.WW_BUILD_DATE || new Date().toLocaleDateString('sv') }
}

/**
 * Dev only: the dev server serves the project root, and on a case-insensitive disk `/license` (an app route)
 * resolves to the repository's LICENSE file. Page loads (Accept: text/html) of extension-less paths go to the
 * SPA instead. Production serves dist/, which has no such files.
 */
function spaRoutesOverRootFiles(): Plugin {
  return {
    name: 'ww-spa-routes-over-root-files',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0] ?? ''
        const isPageLoad = req.method === 'GET' && /^\/[a-z-]+$/i.test(path) && !!req.headers.accept?.includes('text/html')
        if (!isPageLoad || !existsSync(resolve(server.config.root, path.slice(1)))) return next()
        server
          .transformIndexHtml(req.url ?? '/', readFileSync(resolve(server.config.root, 'index.html'), 'utf8'))
          .then((html) => {
            res.setHeader('Content-Type', 'text/html')
            res.end(html)
          })
          .catch(next)
      })
    },
  }
}

/**
 * Build only: a preload for the text font (Roboto, latin), which the browser would otherwise find only when the
 * first text is drawn, one round trip later. index.html cannot name it: the file comes from node_modules and its
 * built name carries a hash.
 */
function preloadTextFont(): Plugin {
  return {
    name: 'ww-preload-text-font',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const font = Object.keys(ctx.bundle ?? {}).find((f) => /roboto-latin-wght-normal-[\w-]+\.woff2$/.test(f))
        if (!font) return []
        return [{ tag: 'link', attrs: { rel: 'preload', href: `/${font}`, as: 'font', type: 'font/woff2', crossorigin: true }, injectTo: 'head' }]
      },
    },
  }
}

/**
 * Build only (experiment, perf/exotic): Brotli and gzip copies of the hashed assets, written once at build time,
 * so the server sends them as they are (server/static.ts) instead of compressing on every request; Brotli is about
 * 15-20 % smaller than gzip for scripts and styles.
 */
function precompressAssets(): Plugin {
  const COMPRESSIBLE = /\.(js|mjs|css|wasm|ttf|svg|json)$/
  let outDir = 'dist'
  return {
    name: 'ww-precompress-assets',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const dir = join(outDir, 'assets')
      if (!existsSync(dir)) return
      for (const name of readdirSync(dir)) {
        const file = join(dir, name)
        if (!COMPRESSIBLE.test(name) || statSync(file).size < 1024) continue
        const raw = readFileSync(file)
        const br = brotliCompressSync(raw, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 11, [zlibConstants.BROTLI_PARAM_SIZE_HINT]: raw.length } })
        const gz = gzipSync(raw, { level: 9 })
        // only where it pays: a file that hardly shrinks is sent as it is
        if (br.length < raw.length * 0.9) writeFileSync(`${file}.br`, br)
        if (gz.length < raw.length * 0.9) writeFileSync(`${file}.gz`, gz)
      }
    },
  }
}

/**
 * Supported browsers (lead decision): the stylesheets need relative colour syntax (`rgb(from …)`) and
 * `color-mix()`, which set the floor at Chrome/Edge 119, Firefox 128 and Safari 16.4. index.html shows a
 * "browser too old" notice below that (feature test, keep the two in sync).
 */
const BROWSER_TARGETS = ['chrome119', 'edge119', 'firefox128', 'safari16.4']

// https://vite.dev/config/
export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const seerr = env.DEV_SEERR_URL
  // Only this checkout's own worktrees folder: a dev server started inside a worktree (whose path contains
  // `.worktrees/`) must still watch its own sources.
  const ownWorktrees = `${process.cwd().replaceAll('\\', '/')}/.worktrees/**`

  return {
    // devSession() only registers in `vite serve` (apply: 'serve'); it is never part of a build.
    plugins: [react(), devSession(), spaRoutesOverRootFiles(), preloadTextFont(), precompressAssets()],
    // Parallel dev servers (one per agent) each need their own optimizer cache.
    cacheDir: process.env.WW_VITE_CACHE || 'node_modules/.vite',
    // scan only the app's entry; HTML files under shots/out and reference/ made the scan fail noisily
    optimizeDeps: { entries: ['index.html'] },
    // The on-device voice search (src/features/search/whisperWorker.ts) runs ONNX Runtime on the CPU only: its
    // WebAssembly-only build instead of the WebGPU one that transformers.js names, which would add a second, 27 MB
    // runtime to the build that nothing loads.
    resolve: { alias: [{ find: /^onnxruntime-web\/webgpu$/, replacement: 'onnxruntime-web/wasm' }] },
    build: {
      target: BROWSER_TARGETS,
      cssTarget: BROWSER_TARGETS,
    },
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      __APP_BUILD__: JSON.stringify(buildInfo(command)),
    },
    css: {
      modules: { localsConvention: 'camelCaseOnly' },
      postcss: {
        plugins: [
          // CSS is authored in px where 1px = 1 Android dp. Converting to rem lets the root font
          // size scale the whole interface (see src/theme/scale.ts). `1PX` (uppercase) is left alone.
          pxtorem({ rootValue: 16, propList: ['*'], minPixelValue: 0, mediaQuery: false, exclude: /node_modules/i }),
        ],
      },
    },
    server: {
      port: 5173,
      strictPort: true,
      watch: { ignored: [ownWorktrees, '**/reference/**', '**/dev/testserver/data/**', '**/refshots/**', '**/shots/out/**'] },
      proxy: seerr
        ? {
            // Seerr sends no CORS headers and uses a session cookie, so the browser must reach it
            // same-origin. Production does the same through server/.
            '/seerr-proxy': {
              target: seerr,
              changeOrigin: true,
              rewrite: (path) => path.replace(/^\/seerr-proxy/, ''),
            },
          }
        : undefined,
    },
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}', 'tools/**/*.test.ts', 'server/**/*.test.ts'],
    },
  }
})
