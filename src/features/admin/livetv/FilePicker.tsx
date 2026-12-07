// A server-file picker in the folder browser's look, for the Live TV fields that name a file (an M3U playlist, an XMLTV guide, the program run after a recording): folders open, files are chosen; the kit's FolderBrowser lists folders only.
import type { FileSystemEntryInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AdminButton } from '../ui/AdminButton'
import browserStyles from '../ui/FolderBrowser.module.css'
import { parentOf } from '../ui/folderPath'
import { TextInput } from '../ui/TextInput'
import { fileChoices, type FileEntry } from './liveTvModel'

export type FilePickerProps = {
  fetchEntries: (path: string) => Promise<FileSystemEntryInfo[]>
  fetchDrives: () => Promise<FileSystemEntryInfo[]>
  initialPath?: string
  onPick: (path: string) => void
  onCancel: () => void
}

type Listing = { entries: FileEntry[]; failed: boolean } | 'loading'

export function FilePicker({ fetchEntries, fetchDrives, initialPath = '', onPick, onCancel }: FilePickerProps) {
  const { t } = useTranslation()
  // a file's own folder is where browsing starts
  const startFolder = initialPath ? (parentOf(initialPath) ?? '') : ''
  const [browsing, setBrowsing] = useState(startFolder)
  const [path, setPath] = useState(initialPath)
  const [listing, setListing] = useState<Listing>('loading')

  useEffect(() => {
    let live = true
    const load = browsing === '' ? fetchDrives() : fetchEntries(browsing)
    load.then(
      (list) => live && setListing({ entries: fileChoices(list), failed: false }),
      () => live && setListing({ entries: [], failed: true }),
    )
    return () => {
      live = false
    }
  }, [browsing, fetchEntries, fetchDrives])

  const open = (p: string) => {
    setListing('loading')
    setBrowsing(p)
  }
  const parent = browsing === '' ? null : (parentOf(browsing) ?? '')

  return (
    <div className={browserStyles.browser} data-admin-file-picker>
      <TextInput value={path} onChange={setPath} label={t('web_admin_livetv_file_path')} width="full" mono autoFocus />
      <div className={browserStyles.listBox}>
        <div className={browserStyles.head}>
          <span className={browserStyles.current} dir="ltr">
            {browsing || '/'}
          </span>
          {parent !== null && (
            <button type="button" className={browserStyles.up} onClick={() => open(parent)} data-focusable>
              <svg className={browserStyles.upIcon} viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 15l6-6 6 6" />
              </svg>
              {t('web_admin_livetv_up')}
            </button>
          )}
        </div>
        <ul className={browserStyles.list} role="listbox" aria-label={browsing || '/'}>
          {listing === 'loading' ? (
            <li className={browserStyles.note}>…</li>
          ) : listing.failed ? (
            <li className={browserStyles.note}>{t('web_admin_livetv_cannot_open')}</li>
          ) : listing.entries.length === 0 ? (
            <li className={browserStyles.note}>{t('web_admin_livetv_empty_folder')}</li>
          ) : (
            listing.entries.map((e) => (
              <li key={e.path} role="option" aria-selected={path === e.path}>
                <button
                  type="button"
                  className={browserStyles.folder}
                  data-selected={path === e.path || undefined}
                  onClick={() => (e.folder ? open(e.path) : setPath(e.path))}
                  onDoubleClick={() => !e.folder && onPick(e.path)}
                  data-focusable
                  data-admin-file-entry={e.folder ? 'folder' : 'file'}
                >
                  <EntryIcon folder={e.folder} />
                  <span dir="ltr" data-tip={e.path} data-tip-when="overflow">
                    {e.path.split(/[\\/]/).filter(Boolean).pop() ?? e.path}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
      <div className={browserStyles.foot} data-admin-dialog-buttons>
        <AdminButton kind="text" onClick={onCancel}>
          {t('web_admin_livetv_cancel')}
        </AdminButton>
        <AdminButton kind="primary" disabled={path.trim() === ''} onClick={() => onPick(path.trim())} data-admin-pick-file>
          {t('web_admin_livetv_choose')}
        </AdminButton>
      </div>
    </div>
  )
}

function EntryIcon({ folder }: { folder: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>
      {folder ? <path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" /> : <path d="M6 3h8l4 4v14H6zM14 3v4h4" />}
    </svg>
  )
}
