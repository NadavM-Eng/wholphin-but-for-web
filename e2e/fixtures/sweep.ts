// Sweep of leftover `wholphin-e2e-*` objects (users, libraries, API keys) on the throwaway Jellyfin; run before and after every suite run.
import { AdminApi, E2E_PREFIX } from './adminApi'
import { assertThrowaway, e2eDeviceId, testServerAdmin, testServerEnv } from './env'

/** Deletes what earlier admin tests left behind. Does nothing without administrator credentials; throws on any server but the throwaway one. Returns what it removed. */
export async function sweepLeftovers(): Promise<string[]> {
  assertThrowaway(testServerEnv().url)
  if (!testServerAdmin()) return []
  const api = await AdminApi.signIn(e2eDeviceId('sweep'))
  const removed: string[] = []
  try {
    const users = await api.request<{ Id: string; Name: string }[]>('GET', '/Users')
    for (const u of users) {
      if (!u.Name.startsWith(E2E_PREFIX) || u.Id === api.userId) continue
      await api.request('DELETE', `/Users/${u.Id}`).then(() => removed.push(`user ${u.Name}`), () => undefined)
    }
    const folders = await api.request<{ Name: string }[]>('GET', '/Library/VirtualFolders')
    for (const f of folders) {
      if (!f.Name.startsWith(E2E_PREFIX)) continue
      await api.request('DELETE', '/Library/VirtualFolders', { query: { name: f.Name, refreshLibrary: false } }).then(() => removed.push(`library ${f.Name}`), () => undefined)
    }
    const keys = await api.request<{ Items?: { AccessToken: string; AppName: string }[] }>('GET', '/Auth/Keys')
    for (const k of keys.Items ?? []) {
      if (!k.AppName.startsWith(E2E_PREFIX)) continue
      await api.request('DELETE', `/Auth/Keys/${k.AccessToken}`).then(() => removed.push(`api key ${k.AppName}`), () => undefined)
    }
  } finally {
    await api.dispose()
  }
  return removed
}
