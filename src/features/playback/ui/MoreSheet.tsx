// Web addition (phones): the sheet behind the phone strip's "More" button, with the player buttons the phone strip leaves out.
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { DrawableIcon, FaIcon, ListItem, MaterialIcon } from '../../../ui'
import { useItemActions } from '../../common/useItemActions'
import { usePlaybackStore } from '../engine'
import { favoriteTarget, itemIsEntry } from './favoriteTarget'
import styles from './PlaybackDialogs.module.css'
import { AUDIO_TRACK_ICON, CHAPTERS_ICON, QUEUE_ICON } from './playerIcons'
import { PlayerSheet } from './PlayerSheet'
import { plainT } from './text'
import type { PlayerDialog } from './types'

export interface MoreSheetProps {
  setDialog: (d: PlayerDialog | null) => void
  pip?: { supported: boolean; active: boolean; toggle: () => void }
}

/**
 * On a phone the strip keeps the buttons a hand needs while watching (play / pause, skip back and forward, previous
 * and next, fullscreen, mute; Controller.tsx). The others are rows here, in the order a phone user needs them:
 * subtitles and audio (chosen at the start, often), chapters and queue (when there are any), settings (speed,
 * scale, subtitle delay and style, bitrate), favourite, picture in picture. A row that opens another sheet replaces
 * this one; the keys and their shortcuts are unchanged.
 */
export function MoreSheet({ setDialog, pip }: MoreSheetProps) {
  const t = plainT(useTranslation().t)
  const actions = useItemActions()
  const hasChapters = usePlaybackStore((s) => s.chapters.length > 0)
  const hasQueue = usePlaybackStore((s) => s.queue.length > 1)
  const favItem = usePlaybackStore(favoriteTarget)
  const favLoaded = usePlaybackStore(itemIsEntry)
  const favorite = favItem?.UserData?.IsFavorite ?? false
  const icon = (node: ReactNode) => <span className={styles.moreIcon}>{node}</span>

  const rows: Array<{ key: string; label: string; leading: ReactNode; onClick: () => void; disabled?: boolean }> = [
    { key: 'captions', label: t('subtitles'), leading: <DrawableIcon name="captions" size={24} />, onClick: () => setDialog('captions') },
    { key: 'audio', label: t('audio'), leading: <MaterialIcon name={AUDIO_TRACK_ICON} size={24} />, onClick: () => setDialog('audio') },
  ]
  if (hasChapters) rows.push({ key: 'chapters', label: t('chapters'), leading: <MaterialIcon name={CHAPTERS_ICON} size={24} />, onClick: () => setDialog('chapters') })
  if (hasQueue) rows.push({ key: 'queue', label: t('queue'), leading: <MaterialIcon name={QUEUE_ICON} size={24} />, onClick: () => setDialog('queue') })
  rows.push({ key: 'settings', label: t('settings'), leading: <MaterialIcon name="settings" size={24} />, onClick: () => setDialog('settings') })
  if (favItem) {
    rows.push({
      key: 'favorite',
      label: favorite ? t('remove_favorite') : t('add_favorite'),
      leading: <FaIcon name="heart" size={22} color={favorite ? 'var(--fx-favorite-active)' : undefined} />,
      disabled: !favLoaded,
      onClick: () => void actions.setFavorite(favItem, !favorite),
    })
  }
  if (pip?.supported) {
    rows.push({
      key: 'pip',
      label: t('web_playback_pip'),
      leading: <MaterialIcon name="picture_in_picture_alt" size={24} />,
      onClick: () => {
        setDialog(null)
        pip.toggle()
      },
    })
  }

  return (
    <PlayerSheet label={t('more')} placement="bottom-right" className={styles.compactSheet} surface={1} onClose={() => setDialog(null)}>
      {rows.map((r) => (
        <div key={r.key} data-more-row={r.key}>
          <ListItem
            headline={<span className={styles.line}>{r.label}</span>}
            leading={icon(r.leading)}
            className={styles.row}
            disabled={r.disabled}
            onClick={r.onClick}
          />
        </div>
      ))}
    </PlayerSheet>
  )
}
