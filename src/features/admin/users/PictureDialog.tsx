// "Picture for Sam" (board S-Overview-Users): choose a picture (drop or "Choose a file"), then place the round crop on it (drag to move, wheel or +/− to zoom, arrow keys to move), and Save picture uploads the square inside the circle.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { AdminButton } from '../ui/AdminButton'
import { AdminDialog } from '../ui/AdminDialog'
import { PictureDrop, pictureProblem } from '../ui/PictureDrop'
import { centreCrop, clampCrop, cropScale, sourceSquare, zoomAt, type Crop } from './cropMath'
import styles from './PictureDialog.module.css'

/** The crop view's size in CSS pixels, and the uploaded square's size. */
const VIEW = 160
const OUT = 512

export function PictureDialog({ open, name, busy, onClose, onSave }: { open: boolean; name: string; busy: boolean; onClose: () => void; onSave: (picture: Blob) => void }) {
  const { t } = useTranslation()
  return (
    <AdminDialog open={open} onClose={onClose} label={t('web_admin_user_picture_title', { p1: name })} busy={busy} size="normal">
      {open && <PictureForm name={name} busy={busy} onClose={onClose} onSave={onSave} />}
    </AdminDialog>
  )
}

function PictureForm({ name, busy, onClose, onSave }: { name: string; busy: boolean; onClose: () => void; onSave: (picture: Blob) => void }) {
  const { t } = useTranslation()
  const [url, setUrl] = useState<string | null>(null)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [crop, setCrop] = useState<Crop | null>(null)
  const drag = useRef<{ x: number; y: number; c: Crop } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const size = img ? { w: img.naturalWidth, h: img.naturalHeight } : null

  // the object URL lives as long as the chosen file
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])
  const choose = (file: File) => {
    if (pictureProblem(file)) return
    const next = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      setImg(image)
      setCrop(centreCrop({ w: image.naturalWidth, h: image.naturalHeight }, VIEW))
    }
    image.src = next
    setUrl(next)
  }

  const save = () => {
    if (!img || !crop || !size) return
    const { sx, sy, size: side } = sourceSquare(crop, size, VIEW)
    const canvas = document.createElement('canvas')
    canvas.width = OUT
    canvas.height = OUT
    canvas.getContext('2d')?.drawImage(img, sx, sy, side, side, 0, 0, OUT, OUT)
    canvas.toBlob((blob) => blob && onSave(blob), 'image/jpeg', 0.9)
  }

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!crop || !size) return
    const step = 8
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }
    if (e.key in moves) {
      const [dx, dy] = moves[e.key]!
      setCrop(clampCrop({ ...crop, x: crop.x + dx, y: crop.y + dy }, size, VIEW))
    } else if (e.key === '+' || e.key === '=') setCrop(zoomAt(crop, size, VIEW, 1.15))
    else if (e.key === '-') setCrop(zoomAt(crop, size, VIEW, 1 / 1.15))
    else return
    e.preventDefault()
    e.stopPropagation()
  }

  const s = crop && size ? cropScale(size, VIEW, crop.zoom) : 1
  return (
    <div className={styles.dialog} data-admin-picture-dialog>
      <h2 className={styles.title}>{t('web_admin_user_picture_title', { p1: name })}</h2>
      {!url || !crop || !size ? (
        <PictureDrop onFile={choose} shape="wide" hint={t('web_admin_user_picture_hint')} marker="user" />
      ) : (
        <div className={styles.place}>
          <div
            className={styles.view}
            style={{ inlineSize: VIEW, blockSize: VIEW }}
            tabIndex={0}
            role="img"
            aria-label={t('web_admin_user_picture_place')}
            onKeyDown={onKey}
            onWheel={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              setCrop(zoomAt(crop, size, VIEW, e.deltaY < 0 ? 1.1 : 1 / 1.1, ((e.clientX - r.left) / r.width) * VIEW, ((e.clientY - r.top) / r.height) * VIEW))
            }}
            onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = { x: e.clientX, y: e.clientY, c: crop }
            }}
            onPointerMove={(e) => {
              const d = drag.current
              if (!d) return
              const r = e.currentTarget.getBoundingClientRect()
              const k = VIEW / r.width
              setCrop(clampCrop({ ...d.c, x: d.c.x + (e.clientX - d.x) * k, y: d.c.y + (e.clientY - d.y) * k }, size, VIEW))
            }}
            onPointerUp={() => (drag.current = null)}
            data-admin-picture-crop
          >
            <img
              src={url}
              alt=""
              draggable={false}
              className={styles.img}
              style={{ inlineSize: size.w * s, blockSize: size.h * s, transform: `translate(${crop.x}px, ${crop.y}px)` }}
            />
            <span className={styles.circle} aria-hidden="true" />
          </div>
          <div className={styles.side}>
            <p className={styles.help}>{t('web_admin_user_picture_how')}</p>
            <AdminButton kind="outline" onClick={() => fileInput.current?.click()}>
              {t('web_admin_kit_picture_another')}
            </AdminButton>
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) choose(f)
              }}
            />
          </div>
        </div>
      )}
      <div className={styles.buttons} data-admin-dialog-buttons>
        <AdminButton kind="text" onClick={onClose} disabled={busy}>
          {t('web_admin_users_cancel')}
        </AdminButton>
        <AdminButton kind="primary" onClick={save} disabled={!crop} loading={busy} data-admin-picture-save>
          {t('web_admin_user_picture_save')}
        </AdminButton>
      </div>
    </div>
  )
}
