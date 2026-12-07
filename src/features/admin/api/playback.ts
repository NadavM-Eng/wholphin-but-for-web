// Reads and saves behind the Playback pages: the server's encoding configuration (named configuration `encoding`), saved with the server configuration's resume, streaming and trickplay fields through the config queue.
import type { EncodingOptions, ServerConfiguration } from '@jellyfin/sdk/lib/generated-client/models'
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useApi } from '../../../api/session'
import { updateConfig, type PathChange } from './configQueue'
import { adminKey } from './keys'
import { namedConfigResource, serverConfigResource } from './resources'

export const playbackKeys = {
  encoding: () => adminKey('playback', 'encoding'),
}

export function useEncodingConfig(): UseQueryResult<EncodingOptions> {
  const api = useApi()
  return useQuery({
    queryKey: playbackKeys.encoding(),
    staleTime: 0,
    retry: false,
    queryFn: async () => (await getSystemApi(api).getNamedConfiguration({ key: 'encoding' })).data as unknown as EncodingOptions,
  })
}

/** Saves the changed paths only, each against a fresh read of its configuration. */
export async function savePlayback(api: ReturnType<typeof useApi>, config: readonly PathChange[], encoding: readonly PathChange[]): Promise<void> {
  if (config.length > 0) await updateConfig<ServerConfiguration>(serverConfigResource(api), config)
  if (encoding.length > 0) await updateConfig<EncodingOptions>(namedConfigResource<EncodingOptions>(api, 'encoding'), encoding)
}
