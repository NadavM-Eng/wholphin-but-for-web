// Shows "Someone wants to sign in as you" on every signed-in page (not in the player): one request at a time, then a short note (done, nothing signed in, ended on another device, paused).
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import type { QcDevice } from '../../api/qcPopup/types'
import { isolateIn } from './leaveQuickConnect'
import { QcNote, type QcNoteKind } from './QcNote'
import { QcRequestCard } from './QcRequestCard'
import styles from './QcRequestCard.module.css'
import { qcDeviceLabel, qcPausedUntil } from './qcPopupText'
import { useQcRequests } from './useQcRequests'

type Note = { kind: Exclude<QcNoteKind, 'paused' | 'approved'> } | { kind: 'approved'; device: QcDevice } | { kind: 'paused'; until: number }

/**
 * How long a note stays. "Done" about 1.5 s, then the card is gone (owner: nothing is left to do here); "Not me" a little
 * longer (designer, board QP-States: 3 s); the pause longest, since it says what to do instead.
 */
const NOTE_MS = { approved: 1500, notme: 3000, elsewhere_approved: 6000, elsewhere_notme: 8000, paused: 15000 } as const

/** Playback and slideshows are full screen: the request waits until the person leaves them (plan section 4). */
const HIDDEN_PATHS = /^\/(?:play|slideshow)(?:\/|$)/

export function QcRequestHost() {
  const { t, i18n } = useTranslation()
  const { pathname } = useLocation()
  const { data } = useQcRequests()
  // requests this page ended or saw expire: never shown again here, whatever the next poll says
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set())
  // requests this page has shown: if another page ends one of them, this one says so
  const shown = useRef(new Set<string>())
  const [note, setNote] = useState<Note | null>(null)
  const [noteFocus, setNoteFocus] = useState(false)
  const hostRef = useRef<HTMLDivElement>(null)
  const hidden = HIDDEN_PATHS.test(pathname)

  const current = hidden ? null : (data?.requests.find((r) => !gone.has(r.id)) ?? null)
  useEffect(() => {
    if (current) shown.current.add(current.id)
  }, [current])

  // ended on another page of this person
  useEffect(() => {
    for (const s of data?.settled ?? []) {
      if (!shown.current.has(s.id) || gone.has(s.id)) continue
      shown.current.delete(s.id)
      setGone((g) => new Set(g).add(s.id))
      setNote({ kind: s.how === 'approved' ? 'elsewhere_approved' : 'elsewhere_notme' })
    }
  }, [data, gone])

  useEffect(() => {
    if (!note) return
    const timer = setTimeout(() => setNote(null), NOTE_MS[note.kind])
    return () => clearTimeout(timer)
  }, [note])

  const end = (id: string, next: Note | null) => {
    // focus inside the card goes to the note's Close, not to the page's start
    setNoteFocus(!!hostRef.current?.contains(document.activeElement))
    shown.current.delete(id)
    setGone((g) => new Set(g).add(id))
    setNote(next)
  }
  const onExpired = useCallback(() => {
    if (current) setGone((g) => new Set(g).add(current.id))
  }, [current])

  if (!current && !note) return null
  return (
    <div ref={hostRef} className={styles.host} data-qc-host>
      {note && <QcNote text={noteText(t, note, i18n.language, i18n.dir(i18n.language))} focus={noteFocus} onClose={() => setNote(null)} kind={note.kind} />}
      {current && (
        <QcRequestCard
          key={current.id}
          request={current}
          onExpired={onExpired}
          onEnded={(how, pausedUntil) =>
            end(current.id, how === 'approved' ? { kind: 'approved', device: current.device } : pausedUntil != null ? { kind: 'paused', until: pausedUntil } : { kind: 'notme' })
          }
        />
      )}
    </div>
  )
}

function noteText(t: ReturnType<typeof useTranslation>['t'], note: Note, lang: string, dir: 'ltr' | 'rtl') {
  switch (note.kind) {
    case 'approved':
      return t('web_qc_done', { device: isolateIn(dir, t('web_qc_popup_quoted', { text: qcDeviceLabel(t, note.device) })) })
    case 'notme':
      return t('web_qc_nothing_signed_in')
    case 'elsewhere_approved':
      return t('web_qc_popup_elsewhere_approved')
    case 'elsewhere_notme':
      return t('web_qc_popup_elsewhere_notme')
    case 'paused':
      return t('web_qc_popup_paused', { time: qcPausedUntil(note.until, lang) })
  }
}

