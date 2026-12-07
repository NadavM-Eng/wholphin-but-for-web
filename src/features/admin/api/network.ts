// The Network page's server data: the named configuration `network`, read fresh and saved path by path through the configuration queue (a save never writes back values it did not change).
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useApi } from '../../../api/session'
import type { NetworkConfig } from '../network/networkModel'
import { updateConfig, type PathChange } from './configQueue'
import { adminKey } from './keys'
import { namedConfigResource } from './resources'

export const networkKeys = { config: () => adminKey('network', 'config') }

export function useNetworkConfig(): UseQueryResult<NetworkConfig> {
  const api = useApi()
  return useQuery({ queryKey: networkKeys.config(), staleTime: 0, retry: false, queryFn: () => namedConfigResource<NetworkConfig>(api, 'network').read() })
}

export async function saveNetwork(api: ReturnType<typeof useApi>, changes: readonly PathChange[]): Promise<void> {
  if (changes.length > 0) await updateConfig<NetworkConfig>(namedConfigResource<NetworkConfig>(api, 'network'), changes)
}
