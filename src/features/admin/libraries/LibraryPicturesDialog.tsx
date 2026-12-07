// "Pictures of Shows" (board S-Server-Libraries): the library's own pictures shown on the home screen (Primary, Backdrop, Thumb, Logo), each with Replace, or Add where there is none; a chosen file is uploaded at once.
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { buildItemImageUrl } from '../../../api/images'
import { useApi } from '../../../api/session'
import { LIBRARY_IMAGE_TYPES, useLibraryImages, useSetLibraryImage, type LibraryImageType } from '../api/libraries'
import { AdminButton } from '../ui/AdminButton'
import { AdminDialog } from '../ui/AdminDialog'
import { LineIcon } from '../ui/LineIcon'
import { notice } from '../ui/notices'
import { pictureProblem, PICTURE_TYPES } from '../ui/PictureDrop'
import styles from './LibraryPicturesDialog.module.css'

const SHAPE: Record<LibraryImageType, 'poster' | 'wide' | 'logo'> = { Primary: 'poster', Backdrop: 'wide', Thumb: 'wide', Logo: 'logo' }

export function LibraryPicturesDialog({ open, itemId, name, onClose }: { open: boolean; itemId: string | null; name: string; onClose: () => void }) {
  const { t } = useTranslation()
  const api = useApi()
  const images = useLibraryImages(open ? itemId : null)
  const set = useSetLibraryImage(itemId)
  const input = useRef<HTMLInputElement>(null)
  const [target, setTarget] = useState<LibraryImageType | null>(null)
  return (
    <AdminDialog
      open={open}
      onClose={onClose}
      title={t('web_admin_library_pictures_title', { p1: name })}
      size="wide"
      busy={set.isPending}
      marker="admin-library-pictures"
      buttons={
        <AdminButton kind="primary" onClick={onClose} disabled={set.isPending}>
          {t('web_admin_user_done')}
        </AdminButton>
      }
    >
      <div className={styles.grid}>
        {LIBRARY_IMAGE_TYPES.map((type) => {
          const tag = images.data?.[type]
          const url = tag != null && itemId ? buildItemImageUrl(api.basePath, itemId, type, { tag: tag || undefined, maxWidth: 480 }) : null
          return (
            <div key={type} className={styles.tile} data-admin-library-picture={type}>
              <div className={styles.frame} data-shape={SHAPE[type]} data-empty={!url || undefined}>
                {url ? <img src={url} alt="" className={styles.img} /> : <LineIcon name="picture" size={20} />}
              </div>
              <span className={styles.label}>{t(`web_admin_library_picture_${type.toLowerCase()}`)}</span>
              <AdminButton
                kind="text"
                className={styles.action}
                loading={set.isPending && target === type}
                onClick={() => {
                  setTarget(type)
                  input.current?.click()
                }}
              >
                {t(url ? 'web_admin_library_picture_replace' : 'web_admin_library_picture_add')}
              </AdminButton>
            </div>
          )
        })}
      </div>
      <p className={styles.note}>{t('web_admin_library_pictures_note')}</p>
      <input
        ref={input}
        type="file"
        accept={PICTURE_TYPES.join(',')}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file || !target) return
          const problem = pictureProblem(file)
          if (problem) return void notice(t(problem.key, { p1: problem.p1 }), { kind: 'error' })
          set.mutate({ type: target, file }, { onSuccess: () => notice(t('web_admin_library_picture_saved')) })
        }}
        data-admin-library-picture-input
      />
    </AdminDialog>
  )
}
