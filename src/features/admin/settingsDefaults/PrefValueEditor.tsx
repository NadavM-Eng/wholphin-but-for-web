// The control that edits one app setting's value in the admin panel: a switch, a list, a number in the unit Settings shows, a language.
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { LOCALES } from '../../../i18n'
import { PREFERENCE_DEFAULTS } from '../../../stores/preferences.gen'
import { sliderSpec } from '../../settings/prefModel'
import { uiLocaleOptions } from '../../settings/uiLocales'
import { useLanguageOptions } from './useLanguageName'
import { AdminSwitch } from '../ui/AdminSwitch'
import { CheckList } from '../ui/CheckList'
import { NumberField } from '../ui/NumberField'
import { Select } from '../ui/Select'
import { valueText, type SettingDesc } from './settingsModel'

/** Select values are strings: booleans and numbers of an option list travel as JSON. */
const enc = (v: unknown) => JSON.stringify(v)

/** `width`: the list's width (the person page's control column is 240). */
export function PrefValueEditor({ desc, value, onChange, width }: { desc: SettingDesc; value: unknown; onChange: (value: unknown) => void; width?: number }) {
  const { t } = useTranslation()
  const { key, meta } = desc
  const label = t(desc.titleKey)
  const languages = useLanguageOptions()
  const locales = useMemo(() => uiLocaleOptions(LOCALES), [])

  if (key === 'userInterfaceLanguage') {
    return (
      <Select
        width={width}
        label={label}
        value={value == null ? '' : String(value)}
        onChange={(v) => onChange(v === '' ? null : v)}
        options={[{ value: '', label: t('web_admin_settings_device_language') }, ...locales.map((l) => ({ value: l.tag, label: l.name }))]}
      />
    )
  }
  if (key === 'preferredAudioLang' || key === 'preferredSubtitleLang') {
    return (
      <Select
        width={width}
        label={label}
        value={String(value ?? '')}
        onChange={onChange}
        options={[
          { value: '', label: t('web_admin_settings_use_profile') },
          { value: '_any-language', label: t('any_language') },
          ...languages,
        ]}
      />
    )
  }
  if (meta.widget === 'slider') {
    const spec = sliderSpec(meta)
    // every position of the app's slider, in the words Settings shows ("30 seconds", "No limit"): never a list index
    const stored = meta.valueList
      ? [...meta.valueList, ...(meta.valueList.includes(PREFERENCE_DEFAULTS[key] as number) ? [] : [PREFERENCE_DEFAULTS[key] as number])]
      : Array.from({ length: Math.floor((spec.max - spec.min) / spec.step) + 1 }, (_, i) => spec.fromUi(spec.min + i * spec.step))
    if (stored.length <= 200) {
      return <Select width={width} label={label} value={String(value)} onChange={(v) => onChange(Number(v))} options={stored.map((s) => ({ value: String(s), label: valueText(desc, s, { t }) }))} />
    }
    return (
      <NumberField
        label={label}
        value={typeof value === 'number' ? spec.toUi(value) : null}
        min={spec.min}
        max={spec.max}
        integer
        unit={meta.uiUnit ? t(`web_admin_settings_unit_${meta.uiUnit}`, { defaultValue: '' }) || undefined : undefined}
        onChange={(v) => v != null && onChange(spec.fromUi(v))}
      />
    )
  }
  if (meta.widget === 'multichoice' && meta.options) {
    const items = meta.options.map((o) => ({ value: enc(o.value), label: t(o.labelKey) }))
    const chosen = Array.isArray(value) ? value.map(enc) : []
    return <CheckList column label={label} items={items} value={chosen} onChange={(next) => onChange(meta.options!.filter((o) => next.includes(enc(o.value))).map((o) => o.value))} />
  }
  if (meta.options) {
    return <Select width={width} label={label} value={enc(value)} onChange={(v) => onChange(JSON.parse(v) as unknown)} options={meta.options.map((o) => ({ value: enc(o.value), label: t(o.labelKey) }))} />
  }
  if (typeof value === 'boolean') return <AdminSwitch checked={value} label={label} onChange={(next) => onChange(next)} />
  return null
}
