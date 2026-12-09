// One stored picture of a title: a preview, its size, and move earlier / later (kinds with an order) and Delete.
import type { ImageInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { useTranslation } from 'react-i18next'
import { buildItemImageUrl } from '../../api/images'
import { Button, MaterialIcon } from '../../ui'
import styles from './ItemEdit.module.css'
import { sizeLabel } from './imageModel'

export function ImageCard({
  baseUrl,
  itemId,
  info,
  position,
  count,
  movable,
  onMove,
  onDelete,
}: {
  baseUrl: string
  itemId: string
  info: ImageInfo
  /** Place among the pictures of its kind (0-based) and how many there are. */
  position: number
  count: number
  movable: boolean
  onMove: (step: -1 | 1) => void
  onDelete: () => void
}) {
  const { t } = useTranslation()
  const url = info.ImageType ? buildItemImageUrl(baseUrl, itemId, info.ImageType, { imageIndex: info.ImageIndex ?? 0, tag: info.ImageTag, maxWidth: 360 }) : null
  const dims = info.Width && info.Height ? `${info.Width} x ${info.Height}` : ''
  const meta = [dims, sizeLabel(info.Size)].filter(Boolean).join(' · ')
  return (
    <div className={styles.imageCard}>
      <div className={styles.imageFrame}>{url && <img src={url} alt="" loading="lazy" />}</div>
      {meta && <span className={styles.imageMeta} dir="ltr">{meta}</span>}
      <div className={styles.row}>
        {movable && count > 1 && (
          <>
            <Button variant="icon" label={t('web_item_edit_move_earlier')} disabled={position === 0} onClick={() => onMove(-1)}>
              <MaterialIcon name="keyboard_arrow_up" size={22} />
            </Button>
            <Button variant="icon" label={t('web_item_edit_move_later')} disabled={position === count - 1} onClick={() => onMove(1)}>
              <MaterialIcon name="keyboard_arrow_down" size={22} />
            </Button>
          </>
        )}
        <Button variant="icon" label={t('delete')} onClick={onDelete}>
          <MaterialIcon name="delete" size={22} />
        </Button>
      </div>
    </div>
  )
}
