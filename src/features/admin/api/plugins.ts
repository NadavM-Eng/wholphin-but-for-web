// Reads and changes behind the Plugins subject: installed plugins with the catalogue merged in (update available, what runs on this server), settings pages, repositories, and install, update, downgrade, enable, disable, uninstall; every change refreshes the plugin list and the server's restart state.
import type { ConfigurationPageInfo, PackageInfo, RepositoryInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { getPluginApi } from '@jellyfin/sdk/lib/utils/api/plugin-api'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useApi } from '../../../api/session'
import { mergePlugins, type PluginEntry } from '../plugins/pluginsModel'
import { adminKey, adminKeys } from './keys'
import { usePlugins, useSystemInfo } from './queries'
import { useAdminMutation } from './useAdminMutation'

export const pluginKeys = {
  packages: () => adminKey('plugins', 'packages'),
  pages: () => adminKey('plugins', 'pages'),
  repositories: () => adminKey('plugins', 'repositories'),
}

/** The catalogue of every enabled repository (it changes rarely: kept 15 minutes, as jellyfin-web does). */
export function usePackages(): UseQueryResult<PackageInfo[]> {
  const api = useApi()
  return useQuery({ queryKey: pluginKeys.packages(), staleTime: 15 * 60_000, queryFn: async () => (await getPluginApi(api).getPackages()).data })
}

/** Every file plugins offer to the dashboard (pages and their scripts). */
export function useConfigurationPages(): UseQueryResult<ConfigurationPageInfo[]> {
  const api = useApi()
  return useQuery({ queryKey: pluginKeys.pages(), staleTime: 60_000, queryFn: async () => (await getPluginApi(api).getConfigurationPages()).data })
}

export function useRepositories(): UseQueryResult<RepositoryInfo[]> {
  const api = useApi()
  return useQuery({ queryKey: pluginKeys.repositories(), staleTime: 60_000, queryFn: async () => (await getPluginApi(api).getRepositories()).data })
}

/** Installed and catalogue plugins in one list (null while the installed list loads; the catalogue may follow later). */
export function usePluginList(): { list: PluginEntry[] | null; serverVersion: string | null; packagesFailed: boolean } {
  const installed = usePlugins()
  const packages = usePackages()
  const info = useSystemInfo()
  const serverVersion = info.data?.Version ?? null
  const list = useMemo(() => (installed.data ? mergePlugins(installed.data, packages.data, serverVersion) : null), [installed.data, packages.data, serverVersion])
  return { list, serverVersion, packagesFailed: packages.isError }
}

/** What changes after any plugin action: the list, its pages, and the restart line (system info). */
const AFTER_CHANGE = [adminKeys.plugins(), pluginKeys.pages(), adminKeys.systemInfo()]

/** Install, update or downgrade: one call with the chosen version (the server swaps it at the next restart). */
export function useInstallPlugin() {
  const api = useApi()
  return useAdminMutation<{ name: string; guid: string; version: string; repositoryUrl?: string | null }>({
    mutationFn: async ({ name, guid, version, repositoryUrl }) => {
      await getPluginApi(api).installPackage({ name, assemblyGuid: guid, version, repositoryUrl: repositoryUrl ?? undefined })
    },
    invalidate: AFTER_CHANGE,
  })
}

export function useSetPluginEnabled() {
  const api = useApi()
  return useAdminMutation<{ id: string; version: string; enabled: boolean }>({
    mutationFn: async ({ id, version, enabled }) => {
      if (enabled) await getPluginApi(api).enablePlugin({ pluginId: id, version })
      else await getPluginApi(api).disablePlugin({ pluginId: id, version })
    },
    invalidate: AFTER_CHANGE,
  })
}

export function useUninstallPlugin() {
  const api = useApi()
  return useAdminMutation<{ id: string; version: string }>({
    mutationFn: async ({ id, version }) => {
      await getPluginApi(api).uninstallPluginByVersion({ pluginId: id, version })
    },
    invalidate: AFTER_CHANGE,
  })
}

export function useCancelInstall() {
  const api = useApi()
  return useAdminMutation<string>({
    mutationFn: async (packageId) => {
      await getPluginApi(api).cancelPackageInstallation({ packageId })
    },
    invalidate: AFTER_CHANGE,
  })
}

/** The server keeps repositories as one list: add and remove both send the whole new list. */
export function useSetRepositories() {
  const api = useApi()
  return useAdminMutation<RepositoryInfo[]>({
    mutationFn: async (repositoryInfo) => {
      await getPluginApi(api).setRepositories({ repositoryInfo })
    },
    invalidate: [pluginKeys.repositories(), pluginKeys.packages()],
  })
}
