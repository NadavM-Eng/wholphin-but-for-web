// The "Add a user" dialog (board P-AddUser): name, optional password, library access starting with nothing ticked (a new account must not get a library by accident; a gold notice keeps Add off until a library is ticked or all are allowed); creating opens the new user's page for everything else.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AdminSwitch } from '../ui/AdminSwitch'
import { useStatsLibraries } from '../api/statsQueries'
import { useCreateUser, useUsersList } from '../api/users'
import { describeAdminError } from '../api/useAdminMutation'
import { isolate } from '../../../lib/bidi'
import { CreateUserError } from './createUser'
import { normaliseId } from '../overview/statsModel'
import { AdminButton } from '../ui/AdminButton'
import { CheckList } from '../ui/CheckList'
import { useNewAccountLockout } from '../signups/signupQueries'
import { TextInput } from '../ui/TextInput'
import styles from './UserDialogs.module.css'
import { AdminDialog } from '../ui/AdminDialog'

export function AddUserDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (userId: string) => void }) {
  const { t } = useTranslation()
  return (
    <AdminDialog open={open} onClose={onClose} label={t('web_admin_users_add_title')} size="form">
      {open && <AddUserForm onClose={onClose} onCreated={onCreated} />}
    </AdminDialog>
  )
}

function AddUserForm({ onClose, onCreated }: { onClose: () => void; onCreated: (userId: string) => void }) {
  const { t } = useTranslation()
  const libraries = useStatsLibraries()
  const users = useUsersList()
  const create = useCreateUser()
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [all, setAll] = useState(false)
  const [folders, setFolders] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const known = new Set((libraries.data ?? []).map((l) => l.id))
  const chosen = folders.filter((id) => known.has(id))
  const trimmed = name.trim()
  const taken = trimmed !== '' && (users.data ?? []).some((u) => (u.Name ?? '').toLocaleLowerCase() === trimmed.toLocaleLowerCase())
  // never an account with no library by accident
  const noLibrary = !all && chosen.length === 0
  const lockoutAfter = useNewAccountLockout()

  const submit = () => {
    if (!trimmed || taken || noLibrary || create.isPending) return
    setError(null)
    create.mutate(
      { name: trimmed, password, allFolders: all, folders: chosen, lockoutAfter },
      {
        onSuccess: (user) => {
          onClose()
          const id = normaliseId(user.Id)
          if (id) onCreated(id)
        },
        onError: (e) =>
          setError(
            e instanceof CreateUserError && e.userId
              ? t(e.removed ? 'web_admin_users_add_failed_removed' : 'web_admin_users_add_failed_left', { p1: describeAdminError(e.cause), p2: isolate(trimmed) })
              : t('web_admin_users_add_failed', { p1: describeAdminError(e instanceof CreateUserError ? e.cause : e) }),
          ),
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
      </label>
      <div className={styles.switchRow}>
        <span>{t('web_admin_users_add_all_libraries')}</span>
        <AdminSwitch checked={all} onChange={setAll} label={t('web_admin_users_add_all_libraries')} />
      </div>
      {!all && (
        <CheckList
          items={(libraries.data ?? []).map((l) => ({ value: l.id, label: l.name }))}
          value={chosen}
          onChange={setFolders}
          label={t('web_admin_users_add_libraries')}
        />
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.buttons} data-admin-dialog-buttons>
        <AdminButton kind="text" onClick={onClose}>
          {t('web_admin_users_cancel')}
        </AdminButton>
        <AdminButton kind="primary" type="submit" disabled={!trimmed || taken || noLibrary || create.isPending} data-admin-add-user-submit>
          {t('web_admin_users_add')}
        </AdminButton>
      </div>
    </form>
  )
}
