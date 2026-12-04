// A server-folder picker: shortcut buttons for the drives or the subfolders, a path field, and an Add folder button.
import clsx from 'clsx'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TextField } from '../../../ui/inputs/TextField'
import { AdminButton } from './AdminButton'
import { folderChoices, parentOf, type FolderEntry } from './folderPath'
import styles from './FolderPicker.module.css'

export type FolderPickerProps = {
  /** Subfolders of a path (`GET /Environment/DirectoryContents`, directories only); rejects when it cannot be opened. */
  fetchDirectory: (path: string) => Promise<FolderEntry[]>
  /** The drives or mount points shown before any folder is chosen (`GET /Environment/Drives`). */
  fetchDrives: () => Promise<FolderEntry[]>
  /** Where to start; the drives are listed when it is empty. */
  initialPath?: string
  /** Called with the chosen path and the network path, which is undefined when left empty. */
  onAdd: (path: string, networkPath?: string) => void
  /** Show the optional network share path field (default true). */
  networkPath?: boolean
  className?: string
}

type Listing = { path: string; choices: { name: string; path: string }[]; failed: boolean } | 'loading'

export function FolderPicker({ fetchDirectory, fetchDrives, initialPath = '', onAdd, networkPath = true, className }: FolderPickerProps) {
  const { t } = useTranslation()
  // `browsing` is the folder being listed ("" = the drives); `path` is what the field holds, which may differ while typing.
  const [browsing, setBrowsing] = useState(initialPath)
  const [path, setPath] = useState(initialPath)
  const [network, setNetwork] = useState('')
  const [listing, setListing] = useState<Listing>('loading')

  useEffect(() => {
    let live = true
    const load = browsing === '' ? fetchDrives() : fetchDirectory(browsing)
    load.then(
      (entries) => live && setListing({ path: browsing, choices: folderChoices(entries), failed: false }),
      // a missing folder answers 404: that is "cannot open", not an empty folder
      () => live && setListing({ path: browsing, choices: [], failed: true }),
    )
    return () => {
      live = false
    }
  }, [browsing, fetchDirectory, fetchDrives])

  const browse = (p: string) => {
    setListing('loading')
    setBrowsing(p)
  }
  const go = (p: string) => {
    browse(p)
    setPath(p)
  }
  const parent = parentOf(browsing)
  const canGoUp = browsing !== ''
  const add = () => {
    const p = path.trim()
    if (p === '') return
    onAdd(p, network.trim() === '' ? undefined : network.trim())
    setNetwork('')
  }

  return (
    <div className={clsx(styles.picker, className)}>
      <span className={styles.heading}>{t('web_admin_kit_folder_heading')}</span>
      <div className={styles.shortcuts}>
        <AdminButton kind="outline" disabled={!canGoUp} onClick={() => go(parent ?? '')}>
          {t('web_admin_kit_folder_up')}
        </AdminButton>
        {listing !== 'loading' &&
          listing.choices.map((c) => (
            <AdminButton key={c.path} kind="outline" onClick={() => go(c.path)} title={c.path}>
              {c.name}
            </AdminButton>
          ))}
      </div>
      <div className={styles.status} role="status">
        {listing === 'loading' && t('web_admin_kit_folder_loading')}
        {listing !== 'loading' && listing.failed && <span className={styles.error}>{t('web_admin_kit_folder_error')}</span>}
        {listing !== 'loading' && !listing.failed && listing.choices.length === 0 && t('web_admin_kit_folder_empty')}
      </div>
      <div className={styles.fields}>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>{t('web_admin_kit_folder_path')}</span>
          <TextField
            variant="box"
            className={styles.mono}
            value={path}
            onChange={setPath}
            onSubmit={(v) => browse(v.trim())}
            label={t('web_admin_kit_folder_path')}
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="none"
          />
        </div>
        {networkPath && (
          <div className={styles.field}>
            <span className={styles.fieldLabel}>{t('web_admin_kit_folder_network')}</span>
            <TextField
              variant="box"
              className={styles.mono}
              value={network}
              onChange={setNetwork}
              onSubmit={add}
              label={t('web_admin_kit_folder_network')}
              placeholder={t('web_admin_kit_folder_network_placeholder')}
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
            />
          </div>
        )}
        <AdminButton disabled={path.trim() === ''} onClick={add}>
          {t('web_admin_kit_folder_add')}
        </AdminButton>
      </div>
      {networkPath && <span className={styles.help}>{t('web_admin_kit_folder_network_help')}</span>}
    </div>
  )
}
