// The "Add a library" dialog (board P-AddLibrary): content type, display name, folders picked from the server's disks; a library with folders is scanned at once, its page opens next.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog } from '../../../ui/overlays/Dialog'
import { useAddLibrary, useAvailableOptions, useVirtualFolders, type PathInfo } from '../api/libraries'
import { useFolderFetchers } from '../api/server'
import { describeAdminError } from '../api/useAdminMutation'
import { normaliseId } from '../overview/statsModel'
import { AdminButton } from '../ui/AdminButton'
import { FolderBrowser } from '../ui/FolderBrowser'
import { RowAction } from '../ui/FormRow'
import { TextInput } from '../ui/TextInput'
import styles from './LibraryDialogs.module.css'
import { defaultLibraryOptions, NEW_LIBRARY_TYPES, typeKey, type NewLibraryType } from './librariesModel'

export function AddLibraryDialog({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (itemId: string | null) => void }) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onClose={onClose} variant="basic" elevation={1} label={t('web_admin_libraries_add_title')}>
      {open && <AddLibraryForm onClose={onClose} onAdded={onAdded} />}
    </Dialog>
  )
}

function AddLibraryForm({ onClose, onAdded }: { onClose: () => void; onAdded: (itemId: string | null) => void }) {
  const { t } = useTranslation()
  const folders = useVirtualFolders()
  const add = useAddLibrary()
  const fetchers = useFolderFetchers()
  const [type, setType] = useState<NewLibraryType>('movies')
  const available = useAvailableOptions(type, true)
  const [name, setName] = useState<string | null>(null)
  const [paths, setPaths] = useState<PathInfo[]>([])
  const [error, setError] = useState<string | null>(null)
  const shownName = name ?? t(typeKey(type))
  const trimmed = shownName.trim()
  const taken = trimmed !== '' && (folders.data ?? []).some((f) => (f.Name ?? '').toLocaleLowerCase() === trimmed.toLocaleLowerCase())

  const submit = () => {
    if (!trimmed || taken || add.isPending || !available.data) return
    setError(null)
    add.mutate(
      { name: trimmed, type, paths, options: defaultLibraryOptions(available.data) },
      {
        onSuccess: async () => {
          const fresh = await folders.refetch()
          const created = fresh.data?.find((f) => f.Name === trimmed)
          onClose()
          onAdded(normaliseId(created?.ItemId))
        },
        onError: (e) => setError(t('web_admin_libraries_add_failed', { p1: describeAdminError(e) })),
      },
    )
  }

  return (
    <div className={styles.dialog} data-admin-add-library>
      <div className={styles.titleRow}>
        <h2 className={styles.title}>{t('web_admin_libraries_add_title')}</h2>
        <button type="button" className={styles.close} aria-label={t('web_admin_libraries_close')} onClick={onClose} data-focusable>
          ×
        </button>
      </div>
      <div className={styles.field}>
        <span className={styles.label} id="add-library-type">
          {t('web_admin_libraries_content_type')}
        </span>
        <div className={styles.types} role="radiogroup" aria-labelledby="add-library-type">
          {NEW_LIBRARY_TYPES.map((ty) => (
            <button key={ty} type="button" role="radio" aria-checked={type === ty} className={styles.type} onClick={() => setType(ty)} data-focusable data-admin-library-type={ty}>
              {t(typeKey(ty))}
            </button>
          ))}
        </div>
        <span className={styles.help}>{t(`web_admin_libraries_about_${type}`)}</span>
      </div>
      <label className={styles.field}>
        <span className={styles.label}>{t('web_admin_libraries_display_name')}</span>
        <TextInput value={shownName} onChange={setName} label={t('web_admin_libraries_display_name')} width={600} invalid={taken} maxLength={80} name="name" />
        {taken && <span className={styles.error}>{t('web_admin_libraries_name_taken')}</span>}
      </label>
      <div className={styles.field}>
        <span className={styles.label}>{t('web_admin_libraries_folders')}</span>
        {paths.length === 0 ? (
          <span className={styles.help}>{t('web_admin_libraries_no_folders_yet')}</span>
        ) : (
          <ul className={styles.paths}>
            {paths.map((p) => (
              <li key={p.Path} className={styles.pathRow}>
                <span dir="ltr" className={styles.mono}>
                  {p.Path}
                  {p.NetworkPath && <span className={styles.muted}> · {p.NetworkPath}</span>}
                </span>
                <RowAction danger onClick={() => setPaths((list) => list.filter((x) => x.Path !== p.Path))}>
                  {t('web_admin_libraries_remove')}
                </RowAction>
              </li>
            ))}
          </ul>
        )}
        <FolderBrowser
          fetchDirectory={fetchers.fetchDirectory}
          fetchDrives={fetchers.fetchDrives}
          networkPath
          actionLabel={t('web_admin_libraries_add_folder')}
          onPick={(path, networkPath) => setPaths((list) => (list.some((x) => x.Path === path) ? list : [...list, { Path: path, ...(networkPath ? { NetworkPath: networkPath } : {}) }]))}
        />
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.buttons}>
        <AdminButton kind="text" onClick={onClose}>
          {t('web_admin_libraries_cancel')}
        </AdminButton>
        <AdminButton kind="primary" disabled={!trimmed || taken || add.isPending || !available.data} onClick={submit} data-admin-add-library-submit>
          {t('web_admin_libraries_add')}
        </AdminButton>
      </div>
    </div>
  )
}
