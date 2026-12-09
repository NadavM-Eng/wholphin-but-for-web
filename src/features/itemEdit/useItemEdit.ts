// Query hooks of the item editor (the title, the editor's option lists, its pictures) and the refresh of every list that shows a title after a change.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { itemKey, qk, qkUser } from '../../api/queryKeys'
import { useApi, useSession } from '../../api/session'
import { fetchEditItem, fetchEditorInfo, fetchExternalIds, fetchImageInfos } from './itemEditApi'

export function useIsAdmin(): boolean {
  return useSession()?.userDto?.Policy?.IsAdministrator === true
}

export function useEditItem(itemId: string) {
  const api = useApi()
  const userId = useSession()?.user.id ?? ''
  return useQuery({
    queryKey: qk('itemEdit', 'item', itemId),
    enabled: !!itemId,
    refetchOnMount: 'always',
    queryFn: ({ signal }) => fetchEditItem(api, userId, itemId, signal),
  })
}

export function useEditorInfo(itemId: string) {
  const api = useApi()
  return useQuery({
    queryKey: qk('itemEdit', 'info', itemId),
    enabled: !!itemId,
    staleTime: 60_000,
    queryFn: ({ signal }) => fetchEditorInfo(api, itemId, signal),
  })
}

export function useExternalIds(itemId: string, enabled: boolean) {
  const api = useApi()
  return useQuery({
    queryKey: qk('itemEdit', 'externalIds', itemId),
    enabled: !!itemId && enabled,
    staleTime: 60_000,
    queryFn: ({ signal }) => fetchExternalIds(api, itemId, signal),
  })
}

export function useImageInfos(itemId: string) {
  const api = useApi()
  return useQuery({
    queryKey: qk('itemEdit', 'images', itemId),
    enabled: !!itemId,
    refetchOnMount: 'always',
    queryFn: ({ signal }) => fetchImageInfos(api, itemId, signal),
  })
}

/** After a change to a title: the editor's own reads and every cached list or page that shows the title read again. */
export function useRefreshAfterEdit(itemId: string) {
  const qc = useQueryClient()
  return useCallback(async () => {
    await qc.invalidateQueries({ queryKey: qk('itemEdit') })
    await qc.invalidateQueries({ queryKey: itemKey(itemId) })
    // Names, pictures and ratings show in rows and grids all over the app; only the ones on screen are read again.
    await qc.invalidateQueries({ queryKey: qkUser(), refetchType: 'none' })
  }, [qc, itemId])
}
