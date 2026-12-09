// "Play" of a title already in the library: a film from where the person stopped, a show from its next episode (else its page).
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useApi, useSession } from '../../api/session'
import { useNav } from '../../app/nav'
import { toast } from '../../app/toast'
import { resumeMs } from '../common/itemMenu'
import { findEpisodeToPlay } from '../detail/series/seriesQueries'

/** `tmdbId` rides along so the player can offer "Request it" when the file turns out to be gone. */
export function usePlayTitle(): (type: 'movie' | 'tv', jellyfinId: string, tmdbId: number) => Promise<void> {
  const api = useApi()
  const userId = useSession()?.user.id
  const go = useNav()
  const { t } = useTranslation()
  return useCallback(
    async (type, jellyfinId, tmdbId) => {
      const req = { type, tmdbId }
      try {
        if (type === 'tv') {
          const ep = await findEpisodeToPlay(api, userId, jellyfinId)
          if (ep?.Id) go.play(ep.Id, { t: resumeMs(ep), req })
          else go.series(jellyfinId)
          return
        }
        const item = (await getLibraryApi(api).getItem({ itemId: jellyfinId, userId })).data
        go.play(jellyfinId, { t: resumeMs(item), req })
      } catch {
        toast(t('web_calendar_not_found'))
      }
    },
    [api, userId, go, t],
  )
}
