// Refresh this title's metadata with jellyfin-web's three modes; replacing everything asks first.
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/session'
import { toast } from '../../app/toast'
import { Button, ConfirmDialog, SwitchWithLabel } from '../../ui'
import styles from './ItemEdit.module.css'
import { refreshItem, type RefreshKind } from './itemEditApi'
import { SelectField } from './SelectField'
import { itemTitleOf } from './itemTitle'
import { useRefreshAfterEdit } from './useItemEdit'

const KINDS: readonly RefreshKind[] = ['scan', 'missing', 'replaceAll']

export function RefreshPanel({ item }: { item: BaseItemDto }) {
  const { t } = useTranslation()
  const api = useApi()
  const id = item.Id ?? ''
  const refresh = useRefreshAfterEdit(id)
  const [kind, setKind] = useState<RefreshKind>('scan')
  const [images, setImages] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const run = useMutation({
    mutationFn: () => refreshItem(api, id, kind, images),
    onSuccess: async () => {
      toast(t('web_item_edit_refresh_started'))
      await refresh()
    },
    onError: () => toast(t('web_item_edit_refresh_failed'), { long: true }),
  })
  const start = () => (kind === 'replaceAll' ? setConfirm(true) : run.mutate())
  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>{t('web_item_edit_refresh')}</h2>
      <SelectField
        label={t('web_item_edit_refresh_mode')}
        value={kind}
        options={KINDS.map((k) => ({ value: k, label: t(`web_item_edit_refresh_${k}`) }))}
        onChange={(v) => setKind(v as RefreshKind)}
      />
      <p className={styles.note}>{t(`web_item_edit_refresh_${kind}_help`)}</p>
      {kind !== 'scan' && <SwitchWithLabel label={t('web_item_edit_replace_images')} checked={images} onChange={setImages} />}
      <div className={styles.row}>
        <Button disabled={run.isPending} onClick={start}>
          {t('web_item_edit_refresh_now')}
        </Button>
      </div>
      <ConfirmDialog
        open={confirm}
        title={t('web_item_edit_replace_all_title')}
        body={t('web_item_edit_replace_all_body', { p1: itemTitleOf(item) })}
        cancelLabel={t('cancel')}
        confirmLabel={t('web_item_edit_replace_all_confirm')}
        tone="danger"
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false)
          run.mutate()
        }}
      />
    </section>
  )
}
