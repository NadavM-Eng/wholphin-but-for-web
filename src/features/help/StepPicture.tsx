// One guide step's picture as on the designer's GD boards: the screen cropped to the area around the spot to tap, everything else dimmed, the spot ringed in yellow with a tap dot at its bottom end corner.
import { useTranslation } from 'react-i18next'
import { cropFor } from './crop'
import type { ShotInfo } from './guides'
import styles from './StepPicture.module.css'

export type StepPictureProps = {
  shot: (ShotInfo & { url: string }) | null
  /** The step's sentence, as the picture's text alternative. */
  alt: string
}

export function StepPicture({ shot, alt }: StepPictureProps) {
  const { t } = useTranslation()
  if (!shot) {
    return (
      <div className={styles.frame} data-help-picture="missing">
        <p className={styles.missing}>{t('web_help_picture_missing')}</p>
      </div>
    )
  }
  const crop = cropFor(shot)
  const s = shot.spot
  return (
    <div className={styles.frame} data-help-picture>
      <img
        className={styles.image}
        src={shot.url}
        alt={alt}
        width={shot.width}
        height={shot.height}
        draggable={false}
        // the picture is as wide as the frame; the slice around the spot shows
        style={{ top: `${(-crop.top / crop.height) * 100}%` }}
      />
      {s ? (
        // the spot is measured from the picture's left edge in every page direction
        <span
          className={styles.spot}
          data-help-spot
          aria-hidden="true"
          style={{
            left: `${s.x * 100}%`,
            width: `${s.w * 100}%`,
            top: `${((s.y - crop.top) / crop.height) * 100}%`,
            height: `${(s.h / crop.height) * 100}%`,
          }}
        >
          <span className={styles.dot} />
        </span>
      ) : null}
    </div>
  )
}
