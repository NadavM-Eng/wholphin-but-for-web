// Delete a title together with its files on disk, behind a typed confirmation that says what is lost (a series: every episode).
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useApi } from '../../api/session'
import { nav } from '../../app/nav'
import { toast } from '../../app/toast'
import { invalidateItemDeps, removeItemFromCaches } from '../common/itemCache'
import { Button, ConfirmDialog } from '../../ui'
import styles from './ItemEdit.module.css'
import { deleteItemWithFiles } from './itemEditApi'
import { itemTitleOf } from './itemTitle'

/** Kinds that hold other titles whose files go too. */
const HOLDS_CHILDREN = new Set(['Series', 'Season', 'BoxSet', 'MusicAlbum', 'MusicArtist', 'Folder', 'CollectionFolder'])

export function DeletePanel({ item }: { item: BaseItemDto }) {
  const { t } = useTranslation()
  const api = useApi()
  const qc = useQueryClient()
  const go = useNavigate()
  const [open, setOpen] = useState(false)
  const id = item.Id ?? ''
  const title = itemTitleOf(item)
  const children = HOLDS_CHILDREN.has(item.Type ?? '')
  const allowed = item.CanDelete !== false
  const del = useMutation({
    mutationFn: () => deleteItemWithFiles(api, id),
    onSuccess: async () => {
      toast(t('web_deleted'))
      removeItemFromCaches(qc, id)
      void invalidateItemDeps(qc, ['deleted'])
      void go(nav.home(), { replace: true })
    },
    onError: () => toast(t('web_item_edit_delete_failed'), { long: true }),
  })
  const lines = [
    t(item.Type === 'Series' ? 'web_item_edit_delete_series' : children ? 'web_item_edit_delete_children' : 'web_item_edit_delete_files', { p1: title }),
    item.Path ? item.Path : null,
    children ? null : t('web_item_edit_delete_folder'),
    t('web_item_edit_delete_forever'),
  ].filter(Boolean)
  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>{t('web_item_edit_delete')}</h2>
      <p className={styles.warn}>{t(item.Type === 'Series' ? 'web_item_edit_delete_series_help' : 'web_item_edit_delete_help')}</p>
      {!allowed && <p className={styles.note}>{t('web_item_edit_delete_not_allowed')}</p>}
      <div className={styles.row}>
        <Button disabled={!allowed || del.isPending} onClick={() => setOpen(true)}>
          {t('web_item_edit_delete_button')}
        </Button>
      </div>
      <ConfirmDialog
        open={open}
        title={t('web_item_edit_delete_title', { p1: title })}
        body={lines.join('\n\n')}
        cancelLabel={t('cancel')}
        confirmLabel={t('web_item_edit_delete_confirm')}
        tone="danger"
        typedConfirm={{ phrase: t('web_item_edit_delete_phrase'), label: t('web_item_edit_delete_type', { p1: t('web_item_edit_delete_phrase') }) }}
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false)
          del.mutate()
        }}
      />
    </section>
  )
}
