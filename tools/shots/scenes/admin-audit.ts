// Layout audit of the admin pages: measures the clock, the top bar's title and controls, the tiles, the panels and every panel heading's baseline against its link, and writes the numbers to shots/out/admin-audit/<viewport>.json (no picture is the point of these scenes).
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'
import type { Scene, SceneCtx } from '../types.ts'

// TESTSRV_INSTANCE=admin npx tsx tools/shots/cli.ts --as admin --scene 'admin-audit*' --viewport desktop-1920x1080,admin-1536x864 --channel msedge

const OUT = path.resolve('shots/out/admin-audit')

async function measure(page: Page, ctx: SceneCtx, name: string) {
  // sent as text: the TypeScript loader adds helpers to named functions that do not exist in the page
  const data = (await page.evaluate(`(() => {
    const r = (el) => {
      if (!el) return null
      const b = el.getBoundingClientRect()
      return { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom), cy: Math.round((b.top + b.bottom) / 2) }
    }
    const baseline = (el) => {
      if (!el) return null
      const probe = document.createElement('span')
      probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'
      el.insertBefore(probe, el.firstChild)
      const y = probe.getBoundingClientRect().top
      probe.remove()
      return Math.round(y)
    }
    const clockEl = document.querySelector('[data-shell-clock]')
    const bar = document.querySelector('[data-admin-page-bar], [data-admin-filter-bar]')
    const title = bar ? bar.querySelector('h1') : null
    const tr = r(title)
    const controls = bar ? [...bar.querySelectorAll('button, select, input, a, [role="combobox"]')].filter((e) => e.offsetParent) : []
    const firstRow = controls.map((c) => r(c)).filter((c) => tr && Math.abs(c.cy - tr.cy) < 30)
    const panels = [...document.querySelectorAll('[data-admin-panel]')].map((p) => r(p))
    const heads = [...document.querySelectorAll('[data-admin-panel]')].map((p) => {
      const h = p.querySelector('h2')
      const head = h && h.parentElement ? h.parentElement.parentElement : null
      const link = head ? [...head.children].find((c) => !c.contains(h)) : null
      const linkText = link ? (link.querySelector('a, button') || link) : null
      return { panel: p.getAttribute('data-admin-panel'), heading: baseline(h), link: linkText ? baseline(linkText) : null }
    })
    return {
      clock: r(clockEl), clockBaseline: baseline(clockEl), title: tr, titleBaseline: baseline(title),
      barRight: firstRow.length ? Math.max(...firstRow.map((c) => c.right)) : null,
      controlCentres: firstRow.map((c) => c.cy),
      tiles: r(document.querySelector('[data-admin-status]')),
      panelsLeft: panels.length ? Math.min(...panels.map((p) => p.left)) : null,
      panelsRight: panels.length ? Math.max(...panels.map((p) => p.right)) : null,
      heads: heads.filter((h) => h.link != null),
    }
  })()`)) as Record<string, unknown>
  mkdirSync(OUT, { recursive: true })
  const file = path.join(OUT, `${ctx.viewport.name}.json`)
  const all = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>) : {}
  all[name] = data
  writeFileSync(file, JSON.stringify(all, null, 2))
}

const scene = (name: string, url: string, open?: (page: Page) => Promise<void>): Scene => ({
  name: `admin-audit-${name}`,
  group: 'admin',
  path: url,
  adminOnly: true,
  servers: ['test'],
  waitFor: 'h1',
  compareOnly: true,
  prepare: async (page, ctx) => {
    if (open) await open(page)
    await page.waitForTimeout(400)
    await measure(page, ctx, name)
  },
})

const firstRow = (sel: string) => async (page: Page) => {
  await page.locator(sel).first().click()
  await page.locator('[data-admin-panel]').first().waitFor()
}

export const adminAuditScenes: Scene[] = [
  scene('overview', '/admin', async (p) => void (await p.locator('[data-admin-panel="volumes"]').waitFor())),
  scene('users', '/admin/users', async (p) => void (await p.locator('[data-admin-user]').first().waitFor())),
  scene('user', '/admin/users', async (p) => {
    await p.locator('[data-admin-user]').first().waitFor()
    await firstRow('[data-admin-user] a[aria-label]')(p)
  }),
  scene('server', '/admin/server', async (p) => void (await p.locator('[data-admin-panel="general"]').waitFor())),
  scene('libraries', '/admin/libraries', async (p) => void (await p.locator('[data-admin-library]').first().waitFor())),
  scene('library', '/admin/libraries', async (p) => {
    await p.locator('[data-admin-library]').first().waitFor()
    await firstRow('[data-admin-library]')(p)
  }),
  scene('defaults', '/admin/libraries/defaults', async (p) => void (await p.locator('[data-admin-panel="display"]').waitFor())),
]
