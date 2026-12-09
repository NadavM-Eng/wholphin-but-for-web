// The Identify tab: search the metadata providers by name, year or provider id, pick a match and apply it (overwrites the title's metadata, so it asks first).
import type { BaseItemDto, RemoteSearchResult } from '@jellyfin/sdk/lib/generated-client/models'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/session'
import { toast } from '../../app/toast'
import { Button, ConfirmDialog, SwitchWithLabel, TextField } from '../../ui'
import { Field } from './Field'
import styles from './ItemEdit.module.css'
import { applyIdentify, identifyKindOf, searchRemote } from './itemEditApi'
import { itemTitleOf } from './itemTitle'
import { useExternalIds, useRefreshAfterEdit } from './useItemEdit'

export function IdentifyTab({ item }: { item: BaseItemDto }) {
  const { t } = useTranslation()
  const api = useApi()
  const id = item.Id ?? ''
  const kind = identifyKindOf(item.Type)
  const ids = useExternalIds(id, kind != null)
  const refresh = useRefreshAfterEdit(id)
  const [name, setName] = useState(item.Name ?? '')
  const [year, setYear] = useState(item.ProductionYear != null ? String(item.ProductionYear) : '')
  const [providerIds, setProviderIds] = useState<Record<string, string>>(() => ({ ...(item.ProviderIds ?? {}) }) as Record<string, string>)
  const [replaceImages, setReplaceImages] = useState(false)
  const [picked, setPicked] = useState<RemoteSearchResult | null>(null)

  const search = useMutation({
    mutationFn: () => {
      const y = Number.parseInt(year, 10)
      const clean = Object.fromEntries(Object.entries(providerIds).filter(([, v]) => v.trim() !== '').map(([k, v]) => [k, v.trim()]))
      return searchRemote(api, id, kind!, { name: name.trim(), year: Number.isFinite(y) ? y : undefined, providerIds: clean })
    },
    onError: () => toast(t('web_item_edit_search_failed'), { long: true }),
  })
  const apply = useMutation({
    mutationFn: (r: RemoteSearchResult) => applyIdentify(api, id, r, replaceImages),
    onSuccess: async () => {
      toast(t('web_item_edit_identified'))
      search.reset()
      await refresh()
    },
    onError: () => toast(t('web_item_edit_identify_failed'), { long: true }),
  })

  if (kind == null) {
    return (
      <section className={styles.section}>
        <p className={styles.note}>{t('web_item_edit_identify_unavailable')}</p>
      </section>
    )
  }
  const results = search.data
  return (
    <>
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{t('web_item_edit_identify')}</h2>
        <p className={styles.note}>{t('web_item_edit_identify_help')}</p>
        <div className={styles.fields}>
          <Field label={t('web_item_edit_name')}>
            <TextField variant="box" label={t('web_item_edit_name')} value={name} onChange={setName} onSubmit={() => search.mutate()} />
          </Field>
          <Field label={t('web_item_edit_year')}>
            <TextField variant="box" label={t('web_item_edit_year')} type="number" inputMode="numeric" value={year} onChange={setYear} onSubmit={() => search.mutate()} />
          </Field>
          {(ids.data ?? []).map((e) => (
            <Field key={e.Key} label={e.Name ?? e.Key ?? ''}>
              <TextField
                variant="box"
                label={e.Name ?? e.Key ?? ''}
                dir="ltr"
                spellCheck={false}
                value={providerIds[e.Key ?? ''] ?? ''}
                onChange={(v) => setProviderIds({ ...providerIds, [e.Key ?? '']: v })}
                onSubmit={() => search.mutate()}
              />
            </Field>
          ))}
        </div>
        <SwitchWithLabel label={t('web_item_edit_replace_images')} checked={replaceImages} onChange={setReplaceImages} />
        <div className={styles.row}>
          <Button disabled={search.isPending || apply.isPending} onClick={() => search.mutate()}>
            {t(search.isPending ? 'web_item_edit_searching' : 'web_item_edit_search')}
          </Button>
        </div>
      </section>
      {results && (
        <section className={styles.section} aria-live="polite">
          <h2 className={styles.sectionTitle}>{t('web_item_edit_results')}</h2>
          {results.length === 0 && <p className={styles.note}>{t('web_item_edit_no_results')}</p>}
          <div className={styles.results}>
            {results.map((r, i) => (
              <div key={`${r.SearchProviderName}-${r.Name}-${r.ProductionYear}-${i}`} className={styles.result}>
                {r.ImageUrl && <img className={styles.thumb} src={r.ImageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                <div className={styles.resultBody}>
                  <span className={styles.resultTitle} dir="auto">
                    {r.Name}
                    {r.ProductionYear ? ` (${r.ProductionYear})` : ''}
                  </span>
                  {r.SearchProviderName && <span className={styles.imageMeta}>{r.SearchProviderName}</span>}
                  {r.Overview && (
                    <span className={styles.resultText} dir="auto">
                      {r.Overview}
                    </span>
                  )}
                </div>
                <Button disabled={apply.isPending} onClick={() => setPicked(r)}>
                  {t('web_item_edit_pick')}
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}
      <ConfirmDialog
        open={picked != null}
        title={t('web_item_edit_apply_title')}
        body={t(replaceImages ? 'web_item_edit_apply_body_images' : 'web_item_edit_apply_body', { p1: itemTitleOf(item), p2: picked?.Name ?? '' })}
        cancelLabel={t('cancel')}
        confirmLabel={t('web_item_edit_apply')}
        tone="danger"
        onCancel={() => setPicked(null)}
        onConfirm={() => {
          const r = picked
          setPicked(null)
          if (r) apply.mutate(r)
        }}
      />
    </>
  )
}
