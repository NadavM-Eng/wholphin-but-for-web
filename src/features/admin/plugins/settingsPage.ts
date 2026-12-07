// Which of a plugin's configuration pages is its settings page: script files are left out, a page named like "settings" or "config" wins, else the first.
import type { ConfigurationPageInfo } from '@jellyfin/sdk/lib/generated-client/models'

export function settingsPageOf(pages: readonly ConfigurationPageInfo[] | undefined, pluginId: string): string | null {
  const id = pluginId.replace(/-/g, '').toLowerCase()
  const mine = (pages ?? []).filter((p) => (p.PluginId ?? '').replace(/-/g, '').toLowerCase() === id && p.Name)
  const names = mine.map((p) => p.Name!)
  // "Webhook.js", or "fanartjs" beside "fanart": the page's own script, not a page
  const pagesOnly = names.filter((n) => !/\.js$/i.test(n) && !(/js$/i.test(n) && names.includes(n.slice(0, -2))))
  return pagesOnly.find((n) => /settings|config/i.test(n)) ?? pagesOnly[0] ?? null
}
