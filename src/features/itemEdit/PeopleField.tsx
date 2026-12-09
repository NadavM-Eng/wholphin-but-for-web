// The cast and crew list of the editor: one row per person (name, kind, role) with Add and Remove.
import { useTranslation } from 'react-i18next'
import { Button, MaterialIcon, TextField } from '../../ui'
import styles from './ItemEdit.module.css'
import { PERSON_KINDS, type PersonDraft } from './metadataModel'
import { SelectField } from './SelectField'

export function PeopleField({ people, onChange }: { people: PersonDraft[]; onChange: (people: PersonDraft[]) => void }) {
  const { t } = useTranslation()
  const set = (i: number, patch: Partial<PersonDraft>) => onChange(people.map((p, n) => (n === i ? { ...p, ...patch } : p)))
  const kinds = PERSON_KINDS.map((k) => ({ value: k, label: t(`web_item_edit_person_${k}`, { defaultValue: k }) }))
  return (
    <div className={styles.field}>
      <span className={styles.label}>{t('web_item_edit_people')}</span>
      {people.map((p, i) => (
        <div key={i} className={styles.person}>
          <TextField variant="box" label={t('web_item_edit_person_name')} value={p.name} onChange={(name) => set(i, { name })} />
          <SelectField hideLabel label={t('web_item_edit_person_kind')} value={p.type} options={kinds} onChange={(v) => set(i, { type: v as PersonDraft['type'] })} />
          <TextField variant="box" label={t('web_item_edit_person_role')} value={p.role} onChange={(role) => set(i, { role })} />
          <Button variant="icon" label={t('web_item_edit_remove', { p1: p.name })} onClick={() => onChange(people.filter((_, n) => n !== i))}>
            <MaterialIcon name="close" size={20} />
          </Button>
        </div>
      ))}
      <div>
        <Button onClick={() => onChange([...people, { name: '', type: 'Actor', role: '' }])}>{t('web_item_edit_add_person')}</Button>
      </div>
    </div>
  )
}
