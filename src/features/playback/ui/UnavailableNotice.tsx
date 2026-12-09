// The player's calm notice for a title the server no longer has (its item or file is gone): the title, what happened, Back, and "Request it" when the player was opened from Request content.
import { useSearchParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { nav, useNav } from '../../../app/nav'
import { Button } from '../../../ui'
import { usePlaybackStore } from '../engine'
import { requestHintFrom } from '../playbackErrors'
import { itemTitle } from './text'
import styles from './UnavailableNotice.module.css'

export function UnavailableNotice({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation()
  const [search] = useSearchParams()
  const go = useNav()
  const title = usePlaybackStore((s) => itemTitle(s.item))
  const req = requestHintFrom(search.get('req'))
  return (
    <div className={styles.root} role="alert" data-player-error="unavailable" data-focus-trap>
      {title && <p className={styles.title}>{title}</p>}
      <p className={styles.message}>{t('web_playback_unavailable')}</p>
      <div className={styles.actions}>
        <Button onClick={onBack} autoFocus data-unavailable-back>
          {t('web_back')}
        </Button>
        {req && (
          // the player is replaced by the title's request page, so Back from there returns to where Play was pressed
          <Button onClick={() => go.replace(nav.discoverItem(req.type, req.tmdbId))} data-unavailable-request>
            {t('web_playback_request_it')}
          </Button>
        )}
      </div>
    </div>
  )
}
