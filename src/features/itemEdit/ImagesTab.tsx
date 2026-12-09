// The Images tab: every kind of picture the title can have, with its stored pictures (move, delete), upload from disk, and download from the providers.
import type { BaseItemDto, ImageType } from '@jellyfin/sdk/lib/generated-client/models'
import { useMutation } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/session'
import { toast } from '../../app/toast'
import { Button, ConfirmDialog } from '../../ui'
import { ImageCard } from './ImageCard'
import { cleanForUpload, sniffFile } from './imageUpload'
import { imageTypesFor, imagesOfType, keepsOrder, movedIndex } from './imageModel'
import styles from './ItemEdit.module.css'
import { deleteImage, moveImage, uploadImage } from './itemEditApi'
import { RemoteImagesDialog } from './RemoteImagesDialog'
import { useImageInfos, useRefreshAfterEdit } from './useItemEdit'

const MAX_UPLOAD = 20 * 1024 * 1024

export function ImagesTab({ item }: { item: BaseItemDto }) {
  const { t } = useTranslation()
  const api = useApi()
  const id = item.Id ?? ''
  const infos = useImageInfos(id)
  const refresh = useRefreshAfterEdit(id)
  const picker = useRef<HTMLInputElement>(null)
  const [uploadFor, setUploadFor] = useState<ImageType | null>(null)
  const [remoteFor, setRemoteFor] = useState<ImageType | null>(null)
  const [toDelete, setToDelete] = useState<{ type: ImageType; index: number | null | undefined } | null>(null)

  const upload = useMutation({
    mutationFn: ({ type, file }: { type: ImageType; file: File }) => uploadImage(api, id, type, file),
    onSuccess: async () => {
      toast(t('web_item_edit_image_uploaded'))
      await refresh()
    },
    onError: () => toast(t('web_item_edit_image_upload_failed'), { long: true }),
  })
  const remove = useMutation({
    mutationFn: ({ type, index }: { type: ImageType; index: number | null | undefined }) => deleteImage(api, id, type, index),
    onSuccess: async () => {
      toast(t('web_item_edit_image_deleted'))
      await refresh()
    },
    onError: () => toast(t('web_item_edit_image_delete_failed'), { long: true }),
  })
  const move = useMutation({
    mutationFn: ({ type, index, to }: { type: ImageType; index: number; to: number }) => moveImage(api, id, type, index, to),
    onSuccess: refresh,
    onError: () => toast(t('web_item_edit_image_move_failed'), { long: true }),
  })

  const onFile = async (file: File | undefined) => {
    const type = uploadFor
    setUploadFor(null)
    if (!file || !type) return
    if (file.size > MAX_UPLOAD) return void toast(t('web_item_edit_image_too_big'))
    // Only the file's own first bytes decide; the picker's accept list and the declared type are hints.
    const kind = await sniffFile(file)
    if (!kind) return void toast(t('web_item_edit_image_not_image'), { long: true })
    try {
      upload.mutate({ type, file: await cleanForUpload(file, kind) })
    } catch {
      toast(t('web_item_edit_image_not_image'), { long: true })
    }
  }

  const all = infos.data ?? []
  const types = imageTypesFor(item.Type, all)
  return (
    <>
      <input
        ref={picker}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className={styles.hidden}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          void onFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {infos.isPending && <p className={styles.note}>{t('web_item_edit_loading')}</p>}
      {infos.isError && <p className={styles.warn}>{t('web_item_edit_load_failed')}</p>}
      {infos.data &&
        types.map((type) => {
          const list = imagesOfType(all, type)
          return (
            <section key={type} className={styles.section}>
              <h2 className={styles.sectionTitle}>{t(`web_item_edit_image_${type}`)}</h2>
              {list.length === 0 && <p className={styles.note}>{t('web_item_edit_no_image')}</p>}
              {list.length > 0 && (
                <div className={styles.imageGrid}>
                  {list.map((info, pos) => (
                    <ImageCard
                      key={`${info.ImageTag}-${info.ImageIndex}`}
                      baseUrl={api.basePath}
                      itemId={id}
                      info={info}
                      position={pos}
                      count={list.length}
                      movable={keepsOrder(type)}
                      onMove={(step) => {
                        const to = movedIndex(pos, step, list.length)
                        if (to != null) move.mutate({ type, index: info.ImageIndex ?? pos, to: list[to]?.ImageIndex ?? to })
                      }}
                      onDelete={() => setToDelete({ type, index: info.ImageIndex })}
                    />
                  ))}
                </div>
              )}
              <div className={styles.row}>
                <Button
                  disabled={upload.isPending}
                  onClick={() => {
                    setUploadFor(type)
                    picker.current?.click()
                  }}
                >
                  {t('web_item_edit_upload')}
                </Button>
                <Button onClick={() => setRemoteFor(type)}>{t('web_item_edit_from_providers')}</Button>
              </div>
            </section>
          )
        })}
      {remoteFor && <RemoteImagesDialog itemId={id} type={remoteFor} onClose={() => setRemoteFor(null)} />}
      <ConfirmDialog
        open={toDelete != null}
        title={t('web_item_edit_image_delete_title')}
        body={toDelete ? t('web_item_edit_image_delete_body', { p1: t(`web_item_edit_image_${toDelete.type}`) }) : ''}
        cancelLabel={t('cancel')}
        confirmLabel={t('delete')}
        tone="danger"
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          const d = toDelete
          setToDelete(null)
          if (d) remove.mutate(d)
        }}
      />
    </>
  )
}
