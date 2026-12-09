// Admin › Server › Request service (board SA-Seerr-Connect): the "Request service (Seerr)" card: one sentence, the address set on the server, then either Connected (version, Seerr users, when checked; "New access requests: Wait for my approval"; Replace key, Disconnect) or the write-only API key field (the kit's eye shows what was typed), the hint, Test and Save (Save only after a passing test), "Testing…" and what went wrong; read-only when the server's configuration sets the key.
import { useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { nav } from '../../../app/nav'
import { BlockError, BlockLoading } from '../overview/BlockStates'
import { useNow } from '../overview/useNow'
import { AdminButton } from '../ui/AdminButton'
import { AdminConfirm } from '../ui/AdminConfirm'
import { durationText } from '../signups/signupsModel'
import { EmptyState } from '../ui/EmptyState'
import { LineIcon } from '../ui/LineIcon'
import { notice } from '../ui/notices'
import { DashPage, PageBar } from '../ui/PageBar'
import { Panel, PanelGrid } from '../ui/Panel'
import { TextInput } from '../ui/TextInput'
import type { SeerrConnection, SeerrConnectionState } from '../../../api/seerrAccess/types'
import { cleanKey, errorCode, errorKey, keyEditable, STATE_KEY } from './accessModel'
import { accessAdminApi, accessKeys, useRefreshAccess, useSeerrConnection } from './accessQueries'
import styles from './SeerrConnection.module.css'

/** What the key field says under it: testing, a passed test (for which key), or what went wrong. */
type Check = { kind: 'testing' } | { kind: 'ok'; key: string; text: string } | { kind: 'failed'; text: string }

export default function SeerrConnectionPage() {
  const { t } = useTranslation()
  const connection = useSeerrConnection()
  const c = connection.data

  const bar = <PageBar title={t('web_admin_seerr_page_title')} parent={{ label: t('web_admin_shell_subject_server'), to: nav.admin.server() }} />
  if (connection.isError && c === undefined) {
    return (
      <DashPage name="request-service">
        {bar}
        <BlockError onRetry={() => void connection.refetch()} />
      </DashPage>
    )
  }
  if (c === null || accessAdminApi() == null) {
    return (
      <DashPage name="request-service">
        {bar}
        <EmptyState icon="empty" title={t('web_admin_seerr_absent')} />
      </DashPage>
    )
  }
  return (
    <DashPage name="request-service">
      {bar}
      <PanelGrid>
        <Panel name="request-service" span={6} title={t('web_admin_seerr_card_title')}>
          {c ? <ConnectionCard c={c} /> : <BlockLoading />}
        </Panel>
      </PanelGrid>
    </DashPage>
  )
}

/** "checked just now" under a minute, else "checked 2 minutes ago". */
function checkedText(t: TFunction, ago: number, lang: string): string {
  return ago < 60_000 ? t('web_admin_seerr_checked_now') : t('web_admin_seerr_checked', { p1: durationText(ago, lang) })
}

/** The words for a state, with the address where Seerr did not answer. */
function stateText(t: TFunction, state: SeerrConnectionState, address: string | null): string {
  return state === 'unreachable' && address ? t('web_admin_seerr_not_answered_at', { p1: address }) : t(STATE_KEY[state])
}

function ConnectionCard({ c }: { c: SeerrConnection }) {
  const { t, i18n } = useTranslation()
  const qc = useQueryClient()
  const refresh = useRefreshAccess()
  const now = useNow()
  const [key, setKey] = useState('')
  const [check, setCheck] = useState<Check | null>(null)
  const [saving, setSaving] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)
  const [busyDisconnect, setBusyDisconnect] = useState(false)
  const api = accessAdminApi()!
  const pasted = cleanKey(key)
  const testing = check?.kind === 'testing'
  const tested = check?.kind === 'ok' && check.key === pasted
  const connected = c.configured && c.state === 'ok'
  const editing = keyEditable(c) && (!connected || replacing)

  const test = async () => {
    setCheck({ kind: 'testing' })
    try {
      const r = await api.testKey(pasted)
      setCheck(
        r.ok
          ? { kind: 'ok', key: pasted, text: r.seerrVersion ? t('web_admin_seerr_test_ok', { p1: r.seerrVersion }) : t('web_admin_seerr_test_ok_plain') }
          : { kind: 'failed', text: stateText(t, r.state, c.address) },
      )
    } catch (e) {
      setCheck({ kind: 'failed', text: errorCode(e) === 'unreachable' ? stateText(t, 'unreachable', c.address) : t('web_admin_seerr_test_failed', { p1: t(errorKey(e)) }) })
    }
  }
  const save = async () => {
    setSaving(true)
    try {
      const saved = await api.saveKey(pasted)
      qc.setQueryData(accessKeys.connection(), saved)
      setKey('')
      setCheck(null)
      setReplacing(false)
      notice(t('web_admin_seerr_saved'))
    } catch (e) {
      setCheck({ kind: 'failed', text: t('web_admin_seerr_save_failed', { p1: t(errorKey(e)) }) })
    } finally {
      setSaving(false)
      void refresh()
    }
  }
  const disconnect = async () => {
    setBusyDisconnect(true)
    try {
      const after = await api.removeKey()
      qc.setQueryData(accessKeys.connection(), after)
      notice(t('web_admin_seerr_disconnected'))
      setDisconnecting(false)
    } catch (e) {
      notice(t('web_admin_seerr_disconnect_failed', { p1: t(errorKey(e)) }), { kind: 'error' })
    } finally {
      setBusyDisconnect(false)
      void refresh()
    }
  }

  const facts = [
    c.seerrVersion ? t('web_admin_seerr_version', { p1: c.seerrVersion }) : null,
    c.seerrUsers != null ? t('web_admin_seerr_users', { count: c.seerrUsers }) : null,
    c.checkedAt ? checkedText(t, now - Date.parse(c.checkedAt), i18n.language) : null,
  ].filter(Boolean)

  return (
    <div className={styles.body} data-admin-seerr-state={c.state} data-admin-seerr-source={c.source ?? 'none'}>
      <p className={styles.intro}>{t('web_admin_seerr_intro')}</p>
      {c.address && (
        <p className={styles.address}>
          {t('web_admin_seerr_address')} <code dir="ltr">{c.address}</code>
        </p>
      )}
      {c.source === 'env' && (
        <p className={styles.fixed} data-admin-seerr-env>
          {t('web_admin_seerr_source_env')}
        </p>
      )}
      {connected ? (
        <p className={styles.good} data-admin-seerr-connected>
          <LineIcon name="ok" />
          <span>{[t('web_admin_seerr_connected'), facts.join(' · ')].filter(Boolean).join(' ')}</span>
        </p>
      ) : (
        c.configured && (
          <p className={styles.bad} data-admin-seerr-problem={c.state}>
            <LineIcon name="warn" />
            <span>{stateText(t, c.state, c.address)}</span>
          </p>
        )
      )}
      {(c.duplicateLinks ?? 0) > 0 && (
        <p className={styles.bad} data-admin-seerr-duplicates>
          <LineIcon name="warn" />
          <span>{t('web_admin_seerr_duplicates', { count: c.duplicateLinks ?? 0 })}</span>
        </p>
      )}
      {connected && !replacing && (
        <>
          <div className={styles.factRow}>
            <span>{t('web_admin_seerr_new_requests')}</span>
            <span className={styles.factValue}>{t('web_admin_seerr_new_requests_value')}</span>
          </div>
          {keyEditable(c) && (
            <div className={styles.actions}>
              <AdminButton kind="text" onClick={() => setReplacing(true)} data-admin-seerr-action="replace">
                {t('web_admin_seerr_replace')}
              </AdminButton>
              <AdminButton kind="textDanger" onClick={() => setDisconnecting(true)} data-admin-seerr-action="disconnect">
                {t('web_admin_seerr_disconnect')}
              </AdminButton>
            </div>
          )}
        </>
      )}
      {editing && (
        <div className={styles.keyBox}>
          <span className={styles.keyLabel}>{t('web_admin_seerr_key_label')}</span>
          <div className={styles.keyRow}>
            <TextInput
              value={key}
              onChange={(v) => {
                setKey(v)
                if (!testing) setCheck(null)
              }}
              label={t('web_admin_seerr_key_label')}
              type="password"
              autoComplete="off"
              name="seerr-api-key"
              width={360}
              mono
              disabled={testing || saving}
              data-admin-seerr-key
            />
          </div>
          {check == null && <p className={styles.hint}>{t('web_admin_seerr_key_hint')}</p>}
          {testing && (
            <p className={styles.hint} role="status" data-admin-seerr-result="testing">
              <span className={styles.spinner} aria-hidden="true" />
              {t('web_admin_seerr_testing')}
            </p>
          )}
          {check?.kind === 'ok' && (
            <p className={styles.good} role="status" data-admin-seerr-result="ok">
              <LineIcon name="ok" />
              <span>{check.text}</span>
            </p>
          )}
          {check?.kind === 'failed' && (
            <p className={styles.bad} role="status" data-admin-seerr-result="failed">
              <LineIcon name="warn" />
              <span>{check.text}</span>
            </p>
          )}
          <div className={styles.actions}>
            <AdminButton kind="text" disabled={!pasted || testing || saving} onClick={() => void test()} data-admin-seerr-action="test">
              {t('web_admin_seerr_test')}
            </AdminButton>
            <AdminButton kind="primary" disabled={!tested || saving} loading={saving} onClick={() => void save()} data-admin-seerr-action="save">
              {t('web_admin_seerr_save')}
            </AdminButton>
            {replacing && (
              <AdminButton
                kind="textMuted"
                onClick={() => {
                  setReplacing(false)
                  setKey('')
                  setCheck(null)
                }}
                data-admin-seerr-action="cancel-replace"
              >
                {t('web_admin_access_cancel')}
              </AdminButton>
            )}
          </div>
        </div>
      )}
      <AdminConfirm
        open={disconnecting}
        title={t('web_admin_seerr_disconnect_title')}
        body={t('web_admin_seerr_disconnect_body')}
        cancelLabel={t('web_admin_access_cancel')}
        confirmLabel={t('web_admin_seerr_disconnect')}
        tone="danger"
        busy={busyDisconnect}
        onCancel={() => setDisconnecting(false)}
        onConfirm={() => void disconnect()}
        marker="admin-seerr-disconnect"
      />
    </div>
  )
}
