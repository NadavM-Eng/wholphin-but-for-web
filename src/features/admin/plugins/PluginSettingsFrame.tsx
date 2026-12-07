// A plugin's own settings page, run in a sandboxed frame (public/admin-plugin-host) inside a visible border that names the plugin: the frame has an opaque origin and no network, and this component answers its calls within the plugin's allowance (settingsBridge) only while it holds the page it loaded (a session token; a frame that navigates away is dropped), limits them, shows its messages and confirmations with the plugin's name, asks before opening its links, and sizes the frame to the page.
import axios from 'axios'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { notice } from '../ui/notices'
import { useApi, useSession } from '../../../api/session'
import { AdminConfirm } from '../ui/AdminConfirm'
import { AdminDialog } from '../ui/AdminDialog'
import { useConfigurationPages } from '../api/plugins'
import { rawRequest, updatePluginConfiguration } from '../api/raw'
import { useFolderFetchers } from '../api/server'
import { FolderBrowser } from '../ui/FolderBrowser'
import { createLimiter, newToken, parseHostMessage } from './bridgeGuard'
import { allowanceFor, canonicalPath, refusal, type BridgeCall } from './settingsBridge'
import styles from './Plugins.module.css'

const PARENT = 'wholphin-plugin-parent'
/** The host page, served by the app itself; the sandbox gives it an opaque origin all the same. */
export const PLUGIN_HOST_URL = '/admin-plugin-host/index.html'
/** No allow-same-origin (it would hand the frame our origin), no popups, no top navigation. */
export const PLUGIN_SANDBOX = 'allow-scripts allow-forms'

export type FrameStatus = { state: 'loading' } | { state: 'loaded'; page: string } | { state: 'failed'; message: string }

export interface PluginSettingsFrameProps {
  pluginId: string
  /** Said around the frame and in its dialogs and notices, so the plugin's content is never taken for ours. */
  pluginName: string
  /** The page to open (a name from /web/ConfigurationPages). */
  page: string
  /** More CSS for the plugin's page, after the theme (the host's own sheet draws the fields as our controls). */
  css?: string
  onStatus?: (s: FrameStatus) => void
  /** Development only: run this HTML instead of a plugin page (the hostile-page test). */
  testPage?: string
}

/** The host page's colour names (public/admin-plugin-host/host.css) and the app's variables they follow. */
const HOST_THEME: Record<string, string> = {
  '--h-surface': '--c-surface',
  '--h-on-surface': '--c-on-surface',
  '--h-on-surface-variant': '--c-on-surface-variant',
  '--h-surface-variant': '--c-surface-variant',
  '--h-primary': '--c-primary',
  '--h-on-primary': '--c-on-primary',
  '--h-error': '--c-error',
  '--h-error-container': '--c-error-container',
  '--h-on-error-container': '--c-on-error-container',
  '--h-ring': '--admin-ring',
  '--h-field-hover': '--admin-field-hover',
  '--h-pop': '--admin-pop',
  '--h-pop-line': '--admin-pop-line',
}

/** The current theme as the host page's variables, so a plugin's fields look like ours in every theme. */
export function hostThemeCss(): string {
  const cs = getComputedStyle(document.documentElement)
  const lines = Object.entries(HOST_THEME)
    .map(([h, app]) => [h, cs.getPropertyValue(app).trim()] as const)
    .filter(([, v]) => v !== '' && !/[;{}<]/.test(v))
    .map(([h, v]) => `${h}: ${v};`)
  return lines.length ? `:root { ${lines.join(' ')} }
` : ''
}

export function PluginSettingsFrame({ pluginId, pluginName, page, css, onStatus, testPage }: PluginSettingsFrameProps) {
  const { t } = useTranslation()
  const api = useApi()
  const me = useSession()?.user.id ?? ''
  const pages = useConfigurationPages()
  const frame = useRef<HTMLIFrameElement>(null)
  const folders = useFolderFetchers()
  const [height, setHeight] = useState(320)
  const [confirming, setConfirming] = useState<{ id: number; title: string; message: string } | null>(null)
  const [picking, setPicking] = useState<{ id: number; path: string } | null>(null)
  const [linking, setLinking] = useState<{ id: number; href: string; host: string } | null>(null)
  const [dead, setDead] = useState(false)
  const allowance = useMemo(() => allowanceFor(pluginId, pages.data ?? []), [pluginId, pages.data])
  const latest = useRef({ api, me, page, css, onStatus, testPage, allowance, t, pluginName })
  useEffect(() => {
    latest.current = { api, me, page, css, onStatus, testPage, allowance, t, pluginName }
  })
  // one session per mounted frame: its token, its load count, whether a dialog of it is open
  const session = useRef({ token: null as string | null, loads: 0, dead: false, uiOpen: false, limiter: createLimiter() })

  const send = (msg: object) => {
    if (session.current.dead) return
    // an opaque origin cannot be named as a target; only the frame's own window receives it
    frame.current?.contentWindow?.postMessage({ wh: PARENT, ...msg }, '*')
  }
  const kill = (why: string) => {
    if (session.current.dead) return
    session.current.dead = true
    setDead(true)
    latest.current.onStatus?.({ state: 'failed', message: why })
  }

  useEffect(() => {
    if (!pages.data) return
    const run = async (call: BridgeCall): Promise<unknown> => {
      const { api } = latest.current
      const enc = encodeURIComponent
      switch (call.op) {
        case 'getPluginConfiguration':
          return (await rawRequest(api, { method: 'GET', url: `/Plugins/${enc(call.pluginId)}/Configuration` })).data
        case 'updatePluginConfiguration':
          await updatePluginConfiguration(api, call.pluginId, (call.config ?? {}) as object)
          return {}
        case 'getNamedConfiguration':
          return (await rawRequest(api, { method: 'GET', url: `/System/Configuration/${enc(call.key)}` })).data
        case 'updateNamedConfiguration':
          await rawRequest(api, { method: 'POST', url: `/System/Configuration/${enc(call.key)}`, data: call.config, contentType: 'application/json' })
          return {}
        case 'getPage':
          return (await api.axiosInstance.get<string>(`${api.basePath}/web/ConfigurationPage`, { params: { name: call.name }, responseType: 'text', transformResponse: (d: string) => d })).data
        case 'getUsers': {
          const users = (await rawRequest<{ Id?: string; Name?: string }[]>(api, { method: 'GET', url: '/Users' })).data
          return users.map((u) => ({ Id: u.Id, Name: u.Name }))
        }
        case 'request': {
          // only the canonical path that was checked is sent (security review HIGH-1)
          const c = canonicalPath(call.path)
          if (!c) throw new Error('refused')
          return (await rawRequest(api, { method: call.method.toUpperCase() as 'GET' | 'POST', url: `/${c.path}${c.search}`, data: call.body })).data ?? {}
        }
      }
    }
    const onMessage = async (e: MessageEvent) => {
      const s = session.current
      // the frame's own window, with the sandbox's opaque origin, and only while it holds the page it loaded
      if (s.dead || e.source !== frame.current?.contentWindow || e.origin !== 'null') return
      const m = parseHostMessage(e.data, s.token)
      if (!m) {
        // a second "ready": a new document is in the frame (it navigated); drop the frame
        if ((e.data as { kind?: unknown } | null)?.kind === 'ready' && s.token != null) kill('navigated')
        return
      }
      const cur = latest.current
      if (m.kind === 'ready') {
        s.token = newToken()
        cur.onStatus?.({ state: 'loading' })
        send({ kind: 'init', token: s.token, pluginId, page: cur.testPage ?? cur.page, test: cur.testPage ? 'hostile' : undefined, userId: cur.me, parentOrigin: window.location.origin, css: hostThemeCss() + (cur.css ?? '') })
      } else if (m.kind === 'call') {
        const why = refusal(m.call, cur.allowance)
        if (why) return send({ kind: 'result', id: m.id, ok: false, error: { status: 403, text: `Not allowed here: ${why}` } })
        if (!s.limiter.take()) return send({ kind: 'result', id: m.id, ok: false, error: { status: 429, text: 'Too many requests from this page' } })
        try {
          const data = await run(m.call)
          send({ kind: 'result', id: m.id, ok: true, data })
        } catch (err) {
          const r = axios.isAxiosError(err) ? err.response : undefined
          send({ kind: 'result', id: m.id, ok: false, error: { status: r?.status ?? 0, statusText: r?.statusText ?? '', text: typeof r?.data === 'string' ? r.data.slice(0, 1000) : (err as Error).message } })
        } finally {
          s.limiter.done()
        }
      } else if (m.kind === 'ui') {
        const name = cur.pluginName
        if (m.action === 'saved') {
          notice(cur.t('web_admin_plugins_saved_by', { p1: name }))
          return send({ kind: 'result', id: m.id, ok: true })
        }
        if (m.action === 'alert') {
          notice(`${name}: ${[m.title, m.message].filter(Boolean).join(' · ') || cur.t('web_admin_plugins_saved')}`, { kind: 'info' })
          return send({ kind: 'result', id: m.id, ok: true })
        }
        // one dialog at a time: anything asked while one is open is answered "no" at once
        if (s.uiOpen) return send({ kind: 'result', id: m.id, ok: true, data: m.action === 'confirm' ? false : null })
        if (m.action === 'confirm') {
          s.uiOpen = true
          setConfirming({ id: m.id, title: m.title, message: m.message })
        } else if (m.action === 'pickFolder') {
          s.uiOpen = true
          setPicking({ id: m.id, path: m.path })
        } else if (m.action === 'openLink') {
          let url: URL | null = null
          try {
            url = new URL(m.href)
          } catch {
            url = null
          }
          if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:')) return send({ kind: 'result', id: m.id, ok: true })
          s.uiOpen = true
          setLinking({ id: m.id, href: url.href, host: url.host })
        }
      } else if (m.kind === 'height') setHeight(m.height)
      else if (m.kind === 'loaded') cur.onStatus?.({ state: 'loaded', page: m.page })
      else if (m.kind === 'failed') cur.onStatus?.({ state: 'failed', message: m.message })
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
    // kill and send read refs only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages.data, pluginId])

  const answer = (id: number, data: unknown) => {
    session.current.uiOpen = false
    send({ kind: 'result', id, ok: true, data })
  }

  if (!pages.data || dead) return null
  return (
    <figure className={styles.frameBox} data-admin-plugin-frame-box>
      <figcaption className={styles.frameCaption}>{t('web_admin_plugins_content_from', { p1: pluginName })}</figcaption>
      <iframe
        ref={frame}
        // a new frame for each plugin or page: nothing carries over from the last one
        key={`${pluginId}:${page}:${testPage ? 'test' : ''}`}
        src={PLUGIN_HOST_URL}
        sandbox={PLUGIN_SANDBOX}
        title={t('web_admin_plugins_settings_frame_of', { p1: pluginName })}
        className={styles.frame}
        style={{ blockSize: height }}
        referrerPolicy="no-referrer"
        // a second load is another document: the plugin page navigated away (security review MEDIUM-2)
        onLoad={() => {
          session.current.loads += 1
          if (session.current.loads > 1) kill('navigated')
        }}
        data-admin-plugin-frame={pluginId}
      />
      <AdminConfirm
        open={confirming != null}
        title={t('web_admin_plugins_asks', { p1: pluginName, p2: confirming?.title || t('web_admin_plugins_confirm') })}
        body={confirming?.message || null}
        cancelLabel={t('web_admin_users_cancel')}
        confirmLabel={t('web_admin_plugins_ok')}
        onCancel={() => {
          if (confirming) answer(confirming.id, false)
          setConfirming(null)
        }}
        onConfirm={() => {
          if (confirming) answer(confirming.id, true)
          setConfirming(null)
        }}
        marker="admin-plugin-confirm"
      />
      <AdminConfirm
        open={linking != null}
        title={t('web_admin_plugins_link_title', { p1: pluginName })}
        body={linking ? t('web_admin_plugins_link_body', { p1: linking.host }) : null}
        cancelLabel={t('web_admin_users_cancel')}
        confirmLabel={t('web_admin_plugins_link_open')}
        onCancel={() => {
          if (linking) answer(linking.id, false)
          setLinking(null)
        }}
        onConfirm={() => {
          if (linking) {
            window.open(linking.href, '_blank', 'noopener,noreferrer')
            answer(linking.id, true)
          }
          setLinking(null)
        }}
        marker="admin-plugin-link"
      >
        {linking && (
          <code className={styles.linkHref} dir="ltr">
            {linking.href}
          </code>
        )}
      </AdminConfirm>
      <AdminDialog
        open={picking != null}
        onClose={() => {
          if (picking) answer(picking.id, null)
          setPicking(null)
        }}
        size="wide"
        title={t('web_admin_plugins_asks_folder', { p1: pluginName })}
      >
        {picking && (
          <FolderBrowser
            fetchDirectory={folders.fetchDirectory}
            fetchDrives={folders.fetchDrives}
            initialPath={picking.path}
            actionLabel={t('web_admin_server_choose_this_folder')}
            onCancel={() => {
              answer(picking.id, null)
              setPicking(null)
            }}
            onPick={(path) => {
              answer(picking.id, path)
              setPicking(null)
            }}
          />
        )}
      </AdminDialog>
    </figure>
  )
}
