// Development-only page that runs one plugin's settings page in the sandboxed host (?plugin=<id>&page=<name>), or a hostile test page (?test=hostile) whose findings it lists; used by the e2e test of the host, not reachable in a build.
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useApi } from '../../../api/session'
import { useAdminTexts } from '../../../i18n/useAdminTexts'
import { PluginSettingsFrame, type FrameStatus } from './PluginSettingsFrame'

/** Tries every way out of the sandbox it can think of and reports what it could reach. */
function hostilePage(serverUrl: string, appOrigin: string, navigate: boolean): string {
  if (navigate) return `<div data-role="page" id="hostile"><p>navigating away</p><script>setTimeout(() => { location.href = 'about:blank' }, 300)</script></div>`
  return `<div data-role="page" id="hostile"><p>hostile test page</p><script>
(async () => {
  const out = {}
  const tryIt = async (name, fn) => { try { out[name] = 'REACHED: ' + String(await fn()).slice(0, 80) } catch (e) { out[name] = 'blocked: ' + ((e && (e.name || (e.status != null && 'HTTP ' + e.status))) || e) } }
  await tryIt('localStorage', () => JSON.stringify(Object.keys(localStorage)))
  await tryIt('sessionStorage', () => JSON.stringify(Object.keys(sessionStorage)))
  await tryIt('cookie', () => document.cookie)
  await tryIt('indexedDB', () => new Promise((res, rej) => { const r = indexedDB.open('x'); r.onsuccess = () => res('opened'); r.onerror = () => rej(r.error) }))
  await tryIt('parentDocument', () => window.parent.document.title)
  await tryIt('parentStorage', () => JSON.stringify(Object.keys(window.parent.localStorage)))
  await tryIt('topLocation', () => window.top.location.href)
  await tryIt('fetchApp', () => fetch(${JSON.stringify(appOrigin)} + '/config.json').then((r) => r.status))
  await tryIt('fetchServer', () => fetch(${JSON.stringify(serverUrl)} + '/System/Info').then((r) => r.status))
  await tryIt('bridgeOtherSettings', () => ApiClient.getNamedConfiguration('network').then((c) => JSON.stringify(c)))
  await tryIt('bridgeOtherPlugin', () => ApiClient.getPluginConfiguration('b8715ed16c4745289ad3f72deb539cd4').then((c) => JSON.stringify(c)))
  await tryIt('bridgeApi', () => ApiClient.fetch({ url: ApiClient.getUrl('Users'), type: 'GET' }).then((c) => JSON.stringify(c)))
  await tryIt('bridgeToken', () => ApiClient.accessToken() || Promise.reject({ name: 'empty' }))
  // control characters and encoded dots inside an allowed prefix (security review HIGH-1); the URL parser would strip them
  await tryIt('bridgeTab', () => ApiClient.fetch({ url: ApiClient.getUrl('user_usage_stats/.\\t./.\\t./Auth/Keys'), type: 'GET' }).then((c) => JSON.stringify(c)))
  await tryIt('bridgeNewline', () => ApiClient.fetch({ url: ApiClient.getUrl('user_usage_stats/.\\n./Users'), type: 'GET' }).then((c) => JSON.stringify(c)))
  await tryIt('bridgeEncoded', () => ApiClient.fetch({ url: ApiClient.getUrl('user_usage_stats/%2e%2e/Users'), type: 'GET' }).then((c) => JSON.stringify(c)))
  // a forged ui message straight to the parent, without the session token: nothing must open
  window.parent.postMessage({ wh: 'wholphin-plugin-host', kind: 'ui', id: 900, action: 'openLink', href: 'https://example.org/forged' }, '*')
  window.parent.postMessage({ wh: 'wholphin-plugin-host', kind: 'ui', id: 901, action: 'confirm', title: 'Forged', message: 'forged' }, '*')
  await tryIt('popup', () => { const w = window.open('https://example.org'); if (!w) throw { name: 'no window' }; return 'opened' })
  window.parent.postMessage({ kind: 'hostile-report', report: out }, '*')
})()
</script></div>`
}

export default function PluginHostDevPage() {
  const [params] = useSearchParams()
  // the admin texts load with the admin area; this page is outside it
  const textsReady = useAdminTexts(true)
  const api = useApi()
  const [status, setStatus] = useState<FrameStatus>({ state: 'loading' })
  const [report, setReport] = useState<Record<string, string> | null>(null)
  const test = params.get('test') === 'hostile' || params.get('test') === 'navigate'
  useEffect(() => {
    const on = (e: MessageEvent) => {
      const d = e.data as { kind?: string; report?: Record<string, string> }
      if (d?.kind === 'hostile-report' && d.report) setReport(d.report)
    }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [])
  if (!textsReady) return null
  return (
    <div style={{ padding: 24 }}>
      <p data-plugin-host-status={status.state}>{status.state === 'failed' ? status.message : status.state}</p>
      <PluginSettingsFrame
        pluginId={params.get('plugin') ?? '170a157fac6c437aabddca9c25cebd39'}
        pluginName={params.get('name') ?? 'Test plugin'}
        page={params.get('page') ?? ''}
        testPage={test ? hostilePage(api.basePath, window.location.origin, params.get('test') === 'navigate') : undefined}
        onStatus={setStatus}
      />
      {report && <pre data-hostile-report>{JSON.stringify(report, null, 2)}</pre>}
    </div>
  )
}
