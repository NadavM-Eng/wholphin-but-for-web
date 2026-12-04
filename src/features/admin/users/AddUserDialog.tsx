// The "Add a user" dialog (board P-AddUser): name, optional password, library access; creating opens the new user's page for everything else.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog } from '../../../ui/overlays/Dialog'
import { Switch } from '../../../ui/inputs/Switch'
import { useStatsLibraries } from '../api/statsQueries'
import { useCreateUser, useUsersList } from '../api/users'
import { describeAdminError } from '../api/useAdminMutation'
import { normaliseId } from '../overview/statsModel'
import { AdminButton } from '../ui/AdminButton'
import { CheckList } from '../ui/CheckList'
import { TextInput } from '../ui/TextInput'
import styles from './UserDialogs.module.css'

export function AddUserDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (userId: string) => void }) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onClose={onClose} variant="basic" elevation={1} label={t('web_admin_users_add_title')}>
      {open && <AddUserForm onClose={onClose} onCreated={onCreated} />}
    </Dialog>
  )
}

function AddUserForm({ onClose, onCreated }: { onClose: () => void; onCreated: (userId: string) => void }) {
  const { t } = useTranslation()
  const libraries = useStatsLibraries()
  const users = useUsersList()
  const create = useCreateUser()
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [all, setAll] = useState(true)
  const [folders, setFolders] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const chosen = folders ?? (libraries.data ?? []).map((l) => l.id)
  const trimmed = name.trim()
  const taken = trimmed !== '' && (users.data ?? []).some((u) => (u.Name ?? '').toLocaleLowerCase() === trimmed.toLocaleLowerCase())

  const submit = () => {
    if (!trimmed || taken || create.isPending) return
    setError(null)
    create.mutate(
      { name: trimmed, password, allFolders: all, folders: chosen },
      {
        onSuccess: (user) => {
          onClose()
          const id = normaliseId(user.Id)
          if (id) onCreated(id)
        },
        onError: (e) => setError(t('web_admin_users_add_failed', { p1: describeAdminError(e) })),
      },
    )
  }

  return (
    <form
      className={styles.dialog}
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
      data-admin-add-user
    >
      <div className={styles.titleRow}>
        <h2 className={styles.title}>{t('web_admin_users_add_title')}</h2>
        <button type="button" className={styles.close} aria-label={t('web_admin_users_close')} onClick={onClose} data-focusable>
          ×
        </button>
      </div>
      <label className={styles.field}>
        <span className={styles.label}>{t('web_admin_users_add_name')}</span>
        <TextInput value={name} onChange={setName} label={t('web_admin_users_add_name')} width={480} invalid={taken} autoFocus maxLength={64} name="name" />
        {taken && (
          <span className={styles.error} role="alert">
            {t('web_admin_users_add_name_taken')}
          </span>
        )}
      </label>
      <label className={styles.field}>
        <span className={styles.label}>{t('web_admin_users_add_password')}</span>
        <TextInput value={password} onChange={setPassword} label={t('web_admin_users_add_password')} width={480} type="password" autoComplete="new-password" name="password" />
        <span className={styles.help}>{t('web_admin_users_add_password_help')}</span>
      </label>
      <div className={styles.switchRow}>
        <span>{t('web_admin_users_add_all_libraries')}</span>
        <Switch checked={all} onChange={setAll} label={t('web_admin_users_add_all_libraries')} />
      </div>
      {!all && (
        <CheckList
          items={(libraries.data ?? []).map((l) => ({ value: l.id, label: l.name }))}
          value={chosen}
          onChange={setFolders}
          label={t('web_admin_users_add_libraries')}
        />
      )}
      <p className={styles.help}>{t('web_admin_users_add_next')}</p>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.buttons}>
        <AdminButton kind="text" onClick={onClose}>
          {t('web_admin_users_cancel')}
        </AdminButton>
        <AdminButton kind="primary" type="submit" disabled={!trimmed || taken || create.isPending} data-admin-add-user-submit>
          {t('web_admin_users_add')}
        </AdminButton>
      </div>
    </form>
  )
}
