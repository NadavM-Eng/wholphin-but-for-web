// A server-folder browser in design D's look (board P-AddLibrary): the folder being looked at with "Up one level", its subfolders to click into, then the path, an optional network path and "Add folder".
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AdminButton } from './AdminButton'
import { folderChoices, parentOf, type FolderEntry } from './folderPath'
import styles from './FolderBrowser.module.css'
import { TextInput } from './TextInput'

export type FolderBrowserProps = {
  fetchDirectory: (path: string) => Promise<FolderEntry[]>
  fetchDrives: () => Promise<FolderEntry[]>
  initialPath?: string
  /** Show the network share path field (10.11 servers). */
  networkPath?: boolean
  /** The button's text ("Add folder", "Choose"). */
  actionLabel: string
  onPick: (path: string, networkPath?: string) => void
  /** A quiet Cancel before the main action (the browser is the whole dialog). */
  onCancel?: () => void
  /** A line under the path field ("Empty uses the server default…"). */
  help?: string
}

type Listing = { path: string; choices: { name: string; path: string }[]; failed: boolean } | 'loading'

export function FolderBrowser({ fetchDirectory, fetchDrives, initialPath = '', networkPath = false, actionLabel, onPick, onCancel, help }: FolderBrowserProps) {
  const { t } = useTranslation()
  const [browsing, setBrowsing] = useState(initialPath)
  const [path, setPath] = useState(initialPath)
  const [network, setNetwork] = useState('')
  const [listing, setListing] = useState<Listing>('loading')

  useEffect(() => {
    let live = true
    const load = browsing === '' ? fetchDrives() : fetchDirectory(browsing)
    load.then(
      (entries) => live && setListing({ path: browsing, choices: folderChoices(entries), failed: false }),
      () => live && setListing({ path: browsing, choices: [], failed: true }),
    )
    return () => {
      live = false
    }
  }, [browsing, fetchDirectory, fetchDrives])

  const open = (p: string) => {
    setListing('loading')
    setBrowsing(p)
    setPath(p)
  }
  const parent = browsing === '' ? null : (parentOf(browsing) ?? '')

  return (
    <div className={styles.browser} data-admin-folder-browser>
      {/* the path on top: typing works too (S-Server-Libraries) */}
      <TextInput value={path} onChange={setPath} label={t('web_admin_libraries_folder_path')} width="full" mono autoFocus />
      <div className={styles.listBox}>
      <div className={styles.head}>
        <span className={styles.current} dir="ltr">
          {browsing || '/'}
        </span>
        {parent !== null && (
          <button type="button" className={styles.up} onClick={() => open(parent)} data-focusable>
            <svg className={styles.upIcon} viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 15l6-6 6 6" />
            </svg>
            {t('web_admin_libraries_up')}
          </button>
        )}
      </div>
      <ul className={styles.list} role="listbox" aria-label={browsing || '/'}>
        {listing === 'loading' ? (
          <li className={styles.note}>…</li>
        ) : listing.failed ? (
          <li className={styles.note}>{t('web_admin_libraries_cannot_open')}</li>
        ) : listing.choices.length === 0 ? (
          <li className={styles.note}>{t('web_admin_libraries_empty_folder')}</li>
        ) : (
          listing.choices.map((c) => (
            <li key={c.path} role="option" aria-selected={path === c.path}>
              <button type="button" className={styles.folder} data-selected={path === c.path || undefined} onClick={() => setPath(c.path)} onDoubleClick={() => open(c.path)} onKeyDown={(e) => e.key === 'ArrowRight' && open(c.path)} data-focusable>
                <FolderIcon />
                <span dir="ltr" data-tip={c.path} data-tip-when="overflow">
                  {c.path.split(/[\\/]/).filter(Boolean).pop() ?? c.path}
                </span>
              </button>
              <button type="button" className={styles.into} aria-label={c.path} onClick={() => open(c.path)} data-focusable>
                ›
              </button>
            </li>
          ))
        )}
      </ul>
      </div>
      {help && <p className={styles.help}>{help}</p>}
      {networkPath && (
        <label className={styles.network}>
          <span className={styles.networkLabel}>{t('web_admin_libraries_network_path')}</span>
          <TextInput value={network} onChange={setNetwork} label={t('web_admin_libraries_network_path')} width="full" mono />
          <span className={styles.help}>{t('web_admin_libraries_network_help')}</span>
        </label>
      )}
      <div className={styles.foot} data-admin-dialog-buttons>
        {onCancel && (
          <AdminButton kind="text" onClick={onCancel}>
            {t('web_admin_libraries_cancel')}
          </AdminButton>
        )}
        <AdminButton kind="primary" disabled={path.trim() === ''} onClick={() => onPick(path.trim(), network.trim() || undefined)} data-admin-pick-folder>
          {actionLabel}
        </AdminButton>
      </div>
    </div>
  )
}

function FolderIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>
      <path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
    </svg>
  )
}
