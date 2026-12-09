// The Details tab: every field of jellyfin-web's metadata editor for one title, a draft kept here, and a Save bar that writes it with POST /Items/{id}.
import type { BaseItemDto, MetadataEditorInfo, MetadataField } from '@jellyfin/sdk/lib/generated-client/models'
import { useMutation } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/session'
import { toast } from '../../app/toast'
import { Button, SwitchWithLabel, TextField } from '../../ui'
import { ChipListField } from './ChipListField'
import { Field } from './Field'
import styles from './ItemEdit.module.css'
import { saveItem } from './itemEditApi'
import {
  AIR_DAYS,
  DISPLAY_ORDERS,
  LOCKABLE_FIELDS,
  STATUSES,
  draftOf,
  isDirty,
  itemOfDraft,
  showsField,
  type MetadataDraft,
} from './metadataModel'
import { PeopleField } from './PeopleField'
import { SelectField } from './SelectField'
import { useRefreshAfterEdit } from './useItemEdit'

export function MetadataTab({ item, info }: { item: BaseItemDto; info: MetadataEditorInfo | undefined }) {
  const { t } = useTranslation()
  const api = useApi()
  const refresh = useRefreshAfterEdit(item.Id ?? '')
  const [draft, setDraft] = useState<MetadataDraft>(() => draftOf(item))
  // The page re-reads the title after a save; the draft restarts from the saved title then.
  const [seen, setSeen] = useState(item)
  if (seen !== item) {
    setSeen(item)
    setDraft(draftOf(item))
  }
  const type = item.Type
  const show = (f: Parameters<typeof showsField>[1]) => showsField(type, f)
  const set = (patch: Partial<MetadataDraft>) => setDraft((d) => ({ ...d, ...patch }))
  const dirty = isDirty(item, draft)

  const save = useMutation({
    mutationFn: () => saveItem(api, item.Id ?? '', itemOfDraft(item, draft)),
    onSuccess: async () => {
      toast(t('web_item_edit_saved'))
      await refresh()
    },
    onError: () => toast(t('web_item_edit_save_failed'), { long: true }),
  })

  const ratings = useMemo(() => (info?.ParentalRatingOptions ?? []).map((r) => ({ value: r.Name ?? '', label: r.Name ?? '' })).filter((o) => o.value), [info])
  const cultures = useMemo(() => (info?.Cultures ?? []).map((c) => ({ value: c.TwoLetterISOLanguageName ?? '', label: c.DisplayName ?? '' })).filter((o) => o.value), [info])
  const countries = useMemo(() => (info?.Countries ?? []).map((c) => ({ value: c.TwoLetterISORegionName ?? '', label: c.DisplayName ?? c.Name ?? '' })).filter((o) => o.value), [info])
  const providerKeys = useMemo(() => {
    const known = (info?.ExternalIdInfos ?? []).map((e) => ({ key: e.Key ?? '', name: e.Name ?? e.Key ?? '' })).filter((e) => e.key)
    const have = new Set(known.map((k) => k.key))
    for (const key of Object.keys(draft.providerIds)) if (!have.has(key)) known.push({ key, name: key })
    return known
  }, [info, draft.providerIds])

  const toggleLock = (f: MetadataField, on: boolean) => set({ lockedFields: on ? [...draft.lockedFields, f] : draft.lockedFields.filter((x) => x !== f) })
  const toggleDay = (day: string, on: boolean) => set({ airDays: on ? [...draft.airDays, day] : draft.airDays.filter((x) => x !== day) })

  return (
    <>
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{t('web_item_edit_general')}</h2>
        <div className={styles.fields}>
          <Field label={t('web_item_edit_name')}>
            <TextField variant="box" label={t('web_item_edit_name')} value={draft.name} onChange={(name) => set({ name })} invalid={draft.name.trim() === ''} />
          </Field>
          {show('originalTitle') && (
            <Field label={t('web_item_edit_original_title')}>
              <TextField variant="box" label={t('web_item_edit_original_title')} value={draft.originalTitle} onChange={(originalTitle) => set({ originalTitle })} />
            </Field>
          )}
          {show('sortName') && (
            <Field label={t('web_item_edit_sort_title')}>
              <TextField variant="box" label={t('web_item_edit_sort_title')} value={draft.sortName} onChange={(sortName) => set({ sortName })} />
            </Field>
          )}
          {show('tagline') && (
            <Field label={t('web_item_edit_tagline')}>
              <TextField variant="box" label={t('web_item_edit_tagline')} value={draft.tagline} onChange={(tagline) => set({ tagline })} />
            </Field>
          )}
          {show('index') && (
            <Field label={t(type === 'Season' ? 'web_item_edit_season_number' : 'web_item_edit_episode_number')}>
              <TextField variant="box" label={t('web_item_edit_number')} type="number" inputMode="numeric" value={draft.indexNumber} onChange={(indexNumber) => set({ indexNumber })} />
            </Field>
          )}
          {show('parentIndex') && (
            <Field label={t(type === 'Audio' ? 'web_item_edit_disc_number' : 'web_item_edit_season_number')}>
              <TextField variant="box" label={t('web_item_edit_number')} type="number" inputMode="numeric" value={draft.parentIndexNumber} onChange={(parentIndexNumber) => set({ parentIndexNumber })} />
            </Field>
          )}
          <Field label={t('web_item_edit_overview')} wide>
            <TextField variant="box" label={t('web_item_edit_overview')} maxLines={6} value={draft.overview} onChange={(overview) => set({ overview })} />
          </Field>
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{t('web_item_edit_dates_ratings')}</h2>
        <div className={styles.fields}>
          {show('dates') && (
            <>
              <Field label={t('web_item_edit_release_date')}>
                <TextField variant="box" label={t('web_item_edit_release_date')} type="date" value={draft.premiereDate} onChange={(premiereDate) => set({ premiereDate })} />
              </Field>
              <Field label={t('web_item_edit_year')}>
                <TextField variant="box" label={t('web_item_edit_year')} type="number" inputMode="numeric" value={draft.productionYear} onChange={(productionYear) => set({ productionYear })} />
              </Field>
              <Field label={t('web_item_edit_date_added')}>
                <TextField variant="box" label={t('web_item_edit_date_added')} type="date" value={draft.dateCreated} onChange={(dateCreated) => set({ dateCreated })} />
              </Field>
            </>
          )}
          {show('endDate') && (
            <Field label={t('web_item_edit_end_date')}>
              <TextField variant="box" label={t('web_item_edit_end_date')} type="date" value={draft.endDate} onChange={(endDate) => set({ endDate })} />
            </Field>
          )}
          {show('ratings') && (
            <>
              <Field label={t('web_item_edit_community_rating')}>
                <TextField variant="box" label={t('web_item_edit_community_rating')} inputMode="decimal" value={draft.communityRating} onChange={(communityRating) => set({ communityRating })} />
              </Field>
              <Field label={t('web_item_edit_critic_rating')}>
                <TextField variant="box" label={t('web_item_edit_critic_rating')} inputMode="decimal" value={draft.criticRating} onChange={(criticRating) => set({ criticRating })} />
              </Field>
              <SelectField label={t('web_item_edit_parental_rating')} value={draft.officialRating} options={ratings} emptyLabel={t('web_item_edit_none')} onChange={(officialRating) => set({ officialRating })} />
              <Field label={t('web_item_edit_custom_rating')}>
                <TextField variant="box" label={t('web_item_edit_custom_rating')} value={draft.customRating} onChange={(customRating) => set({ customRating })} />
              </Field>
            </>
          )}
        </div>
      </section>

      {show('series') && (
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>{t('web_item_edit_airing')}</h2>
          <div className={styles.fields}>
            <SelectField
              label={t('web_item_edit_status')}
              value={draft.status}
              emptyLabel={t('web_item_edit_none')}
              options={STATUSES.map((s) => ({ value: s, label: t(`web_item_edit_status_${s}`) }))}
              onChange={(status) => set({ status })}
            />
            <SelectField
              label={t('web_item_edit_display_order')}
              value={draft.displayOrder}
              emptyLabel={t('web_item_edit_default')}
              options={DISPLAY_ORDERS.map((s) => ({ value: s, label: s }))}
              onChange={(displayOrder) => set({ displayOrder })}
            />
            <Field label={t('web_item_edit_air_time')}>
              <TextField variant="box" label={t('web_item_edit_air_time')} type="time" value={draft.airTime} onChange={(airTime) => set({ airTime })} />
            </Field>
          </div>
          <div className={styles.checks} role="group" aria-label={t('web_item_edit_air_days')}>
            {AIR_DAYS.map((day) => (
              <label key={day} className={styles.check}>
                <input type="checkbox" data-focusable checked={draft.airDays.includes(day)} onChange={(e) => toggleDay(day, e.target.checked)} />
                {t(`web_item_edit_day_${day}`)}
              </label>
            ))}
          </div>
        </section>
      )}

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{t('web_item_edit_lists')}</h2>
        {show('genres') && <ChipListField label={t('web_item_edit_genres')} values={draft.genres} onChange={(genres) => set({ genres })} />}
        <ChipListField label={t('web_item_edit_tags')} values={draft.tags} onChange={(tags) => set({ tags })} />
        {show('studios') && <ChipListField label={t('web_item_edit_studios')} values={draft.studios} onChange={(studios) => set({ studios })} />}
        {show('people') && <PeopleField people={draft.people} onChange={(people) => set({ people })} />}
      </section>

      {providerKeys.length > 0 && (
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>{t('web_item_edit_provider_ids')}</h2>
          <div className={styles.fields}>
            {providerKeys.map((p) => (
              <Field key={p.key} label={p.name}>
                <TextField variant="box" label={p.name} dir="ltr" spellCheck={false} value={draft.providerIds[p.key] ?? ''} onChange={(v) => set({ providerIds: { ...draft.providerIds, [p.key]: v } })} />
              </Field>
            ))}
          </div>
        </section>
      )}

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{t('web_item_edit_language_locks')}</h2>
        <div className={styles.fields}>
          <SelectField label={t('web_item_edit_meta_language')} value={draft.language} options={cultures} emptyLabel={t('web_item_edit_default')} onChange={(language) => set({ language })} />
          <SelectField label={t('web_item_edit_meta_country')} value={draft.country} options={countries} emptyLabel={t('web_item_edit_default')} onChange={(country) => set({ country })} />
        </div>
        <SwitchWithLabel label={t('web_item_edit_lock_all')} checked={draft.lockData} onChange={(lockData) => set({ lockData })} />
        {!draft.lockData && (
          <div className={styles.checks} role="group" aria-label={t('web_item_edit_lock_fields')}>
            {LOCKABLE_FIELDS.map((f) => (
              <label key={f} className={styles.check}>
                <input type="checkbox" data-focusable checked={draft.lockedFields.includes(f)} onChange={(e) => toggleLock(f, e.target.checked)} />
                {t(`web_item_edit_lock_${f}`)}
              </label>
            ))}
          </div>
        )}
      </section>

      <div className={styles.saveBar}>
        <p className={styles.note}>{dirty ? t('web_item_edit_unsaved') : t('web_item_edit_no_changes')}</p>
        <Button disabled={!dirty || save.isPending} onClick={() => setDraft(draftOf(item))}>
          {t('web_item_edit_discard')}
        </Button>
        <Button disabled={!dirty || save.isPending || draft.name.trim() === ''} onClick={() => save.mutate()}>
          {t(save.isPending ? 'web_item_edit_saving' : 'web_item_edit_save')}
        </Button>
      </div>
    </>
  )
}
