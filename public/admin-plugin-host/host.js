// The plugin settings host's compatibility layer: the small part of jellyfin-web a plugin's settings page expects (window.ApiClient, window.Dashboard, LibraryMenu, the __plugin/ module loader, page events, emby-* fields, ${Key} strings), each call answered by the parent admin panel through postMessage. This document has an opaque origin and no fetch, XHR or WebSocket of its own: it never sees a sign-in token.
// A classic script in one closure: a sandboxed frame cannot load module scripts from the app (they need CORS), and plugin pages declare their own globals.
;(() => {

const HOST = 'wholphin-plugin-host'
const PARENT = 'wholphin-plugin-parent'
// Kept once, before any plugin code runs: a plugin could replace window.parent later and read the session token from our messages.
const PARENT_WIN = window.parent

/** English for the jellyfin-web text keys plugin pages use; any other key is shown as readable words. */
const STRINGS = {
  Save: 'Save',
  ButtonSave: 'Save',
  ButtonCancel: 'Cancel',
  ButtonLearnMore: 'Learn more',
  ButtonOk: 'OK',
  SettingsSaved: 'Settings saved.',
}

const state = { pluginId: '', userId: '', parentOrigin: '*', page: '', params: {}, token: '' }
const pending = new Map()
let seq = 0

function post(message) {
  // every message but the first "ready" carries the session token the parent gave in "init"
  PARENT_WIN.postMessage({ wh: HOST, ...message, ...(state.token ? { token: state.token } : {}) }, state.parentOrigin)
}

/** One call answered by the parent's bridge (it alone talks to the server, within this plugin's allowance). */
function call(op) {
  return new Promise((resolve, reject) => {
    const id = ++seq
    pending.set(id, { resolve, reject })
    post({ kind: 'call', id, call: op })
  })
}

function ui(action, extra = {}) {
  return new Promise((resolve) => {
    const id = ++seq
    pending.set(id, { resolve, reject: resolve })
    post({ kind: 'ui', id, action, ...extra })
  })
}

/** A failed call, shaped like the Response jellyfin-web's client rejects with (some pages read status and text()). */
function failure(error) {
  const text = error?.text ?? String(error?.message ?? 'Request failed')
  return { status: error?.status ?? 0, statusText: error?.statusText ?? text, text: () => Promise.resolve(text), json: () => Promise.resolve({ message: text }) }
}

window.addEventListener('message', (e) => {
  if (e.source !== PARENT_WIN) return
  const m = e.data
  if (!m || m.wh !== PARENT) return
  if (m.kind === 'init') return void start(m)
  const p = pending.get(m.id)
  if (!p) return
  pending.delete(m.id)
  if (m.ok) p.resolve(m.data)
  else p.reject(failure(m.error))
})

const norm = (id) => String(id ?? '').replace(/-/g, '').toLowerCase()

/** `ApiClient.getUrl` hands back a marked path; only marked paths may be requested (through the bridge). */
const MARK = 'jf:/'
function marked(name, params) {
  const q = params && typeof params === 'object' ? new URLSearchParams(Object.entries(params).filter(([, v]) => v != null)).toString() : ''
  return MARK + String(name).replace(/^\/+/, '') + (q ? (String(name).includes('?') ? '&' : '?') + q : '')
}

function request(req) {
  const r = typeof req === 'string' ? { url: req } : req || {}
  const url = String(r.url || '')
  if (!url.startsWith(MARK)) return Promise.reject(failure({ status: 0, text: 'Only server paths from ApiClient.getUrl can be requested here.' }))
  const method = String(r.type || r.method || 'GET').toUpperCase()
  let body = r.data
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body)
    } catch {
      /* form text stays text */
    }
  }
  return call({ op: 'request', method, path: url.slice(MARK.length), body })
}

window.ApiClient = {
  getPluginConfiguration: (id) => call({ op: 'getPluginConfiguration', pluginId: norm(id) }),
  updatePluginConfiguration: (id, config) => call({ op: 'updatePluginConfiguration', pluginId: norm(id), config }).then(() => ({})),
  getNamedConfiguration: (key) => call({ op: 'getNamedConfiguration', key: String(key) }),
  updateNamedConfiguration: (key, config) => call({ op: 'updateNamedConfiguration', key: String(key), config }).then(() => ({})),
  getUsers: () => call({ op: 'getUsers' }),
  getUrl: marked,
  fetch: request,
  ajax: request,
  getJSON: (url) => request({ url, type: 'GET', dataType: 'json' }),
  getCurrentUserId: () => state.userId,
  getCurrentUser: () => Promise.resolve({ Id: state.userId }),
  serverAddress: () => '',
  accessToken: () => '',
  serverId: () => '',
}

class DirectoryBrowser {
  show(options = {}) {
    ui('pickFolder', { includeFiles: !!options.includeFiles, path: options.path || '' }).then((path) => {
      if (path && typeof options.callback === 'function') options.callback(path)
    })
  }
  close() {}
}

const loading = () => document.getElementById('loading')
window.Dashboard = {
  showLoadingMsg: () => (loading().hidden = false),
  hideLoadingMsg: () => (loading().hidden = true),
  processPluginConfigurationUpdateResult: () => {
    loading().hidden = true
    ui('saved')
  },
  processServerConfigurationUpdateResult: () => {
    loading().hidden = true
    ui('saved')
  },
  processErrorResponse: (response) => {
    loading().hidden = true
    ui('alert', { message: response?.statusText || 'Something went wrong.' })
  },
  alert: (options) => {
    const o = typeof options === 'string' ? { message: options } : options || {}
    return ui('alert', { title: o.title || '', message: o.message || o.text || '' }).then(() => o.callback?.())
  },
  confirm: (message, title, callback) => ui('confirm', { title: title || '', message: message || '' }).then((yes) => callback?.(!!yes)),
  navigate: (url) => {
    const m = /configurationpage\?name=([^&]+)/i.exec(String(url))
    if (m) loadPage(decodeURIComponent(m[1]))
  },
  getPluginUrl: (name) => `configurationpage?name=${encodeURIComponent(name)}`,
  getConfigurationResourceUrl: (name) => marked(`web/ConfigurationPage?name=${encodeURIComponent(name)}`),
  getCurrentUserId: () => state.userId,
  pageIdOn: (event, id, fn) => document.addEventListener(event, (e) => e.target?.id === id && fn.call(e.target, e)),
  pageClassOn: (event, cls, fn) => document.addEventListener(event, (e) => e.target?.classList?.contains(cls) && fn.call(e.target, e)),
  DirectoryBrowser,
}

// sandboxed frames cannot show the browser's own dialogs: route them to the admin panel
window.alert = (message) => void ui('alert', { message: String(message ?? '') })

/** Plugin pages with their own tab bar (Playback Reporting): tabs open the plugin's other pages here. */
window.LibraryMenu = {
  setTabs: (_name, index, getTabs) => {
    const tabs = document.getElementById('tabs')
    const list = typeof getTabs === 'function' ? getTabs() : []
    tabs.replaceChildren(
      ...list.map((t, i) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.textContent = t.name
        if (i === index) b.setAttribute('aria-current', 'page')
        b.addEventListener('click', () => Dashboard.navigate(t.href))
        return b
      }),
    )
    tabs.hidden = list.length === 0
  },
  setTitle: () => {},
}

const humanize = (key) => key.replace(/^(Button|Label|Header|Option|Title)/, '').replace(/([a-z])([A-Z])/g, '$1 $2')
const translate = (html) => html.replace(/\$\{([A-Za-z0-9_]+)\}/g, (_, k) => STRINGS[k] ?? humanize(k))

/** emby-* fields draw their label from a `label` attribute: give them a real one. */
function upgrade(root) {
  for (const el of root.querySelectorAll('input[label], select[label], textarea[label]')) {
    if (el.dataset.phUpgraded) continue
    el.dataset.phUpgraded = '1'
    if (el.type === 'checkbox') continue
    const label = document.createElement('label')
    label.className = 'ph-label'
    label.textContent = el.getAttribute('label')
    if (el.id) label.htmlFor = el.id
    el.before(label)
  }
}

/** Scripts in parsed HTML do not run: re-create them so they do (as jellyfin-web's loader does). */
function runScripts(container) {
  for (const old of container.querySelectorAll('script')) {
    const s = document.createElement('script')
    for (const a of old.attributes) s.setAttribute(a.name, a.value)
    s.textContent = old.textContent
    old.replaceWith(s)
  }
}

function fire(view, names) {
  const detail = { params: state.params, isRestored: false, type: view.getAttribute('data-type') }
  for (const n of names) {
    view.dispatchEvent(new CustomEvent(`view${n}`, { bubbles: true, cancelable: false, detail }))
    view.dispatchEvent(new CustomEvent(`page${n}`, { bubbles: true, cancelable: false, detail }))
  }
}

async function loadPage(name) {
  state.page = name
  Dashboard.showLoadingMsg()
  try {
    const html = await call({ op: 'getPage', name })
    await render(String(html))
    post({ kind: 'loaded', page: name })
  } catch (e) {
    post({ kind: 'failed', page: name, message: e?.statusText || String(e) })
  } finally {
    Dashboard.hideLoadingMsg()
  }
}

async function render(html) {
  const doc = new DOMParser().parseFromString(translate(html), 'text/html')
  const page = doc.querySelector('[data-role="page"]') ?? doc.body
  const root = document.getElementById('root')
  document.getElementById('tabs').hidden = true
  const view = document.importNode(page, true)
  view.classList.add('page')
  root.replaceChildren(view)
  // scripts outside the page element (a few plugins put them at the end of <body>)
  for (const s of doc.body.querySelectorAll(':scope > script')) if (!page.contains(s)) root.append(document.importNode(s, true))
  upgrade(view)
  runScripts(root)
  const controller = view.getAttribute('data-controller')
  if (controller?.startsWith('__plugin/')) {
    const js = await call({ op: 'getPage', name: controller.slice('__plugin/'.length) })
    const url = URL.createObjectURL(new Blob([String(js)], { type: 'text/javascript' }))
    const mod = await import(url)
    const Controller = mod.default
    // a default export that is a class or a plain function both work with `new`
    if (typeof Controller === 'function') new Controller(view, state.params)
  }
  fire(view, ['init', 'beforeshow', 'show'])
}

function start(m) {
  // "init" comes once: a second one is ignored
  if (state.token) return
  state.token = typeof m.token === 'string' ? m.token : ''
  state.pluginId = norm(m.pluginId)
  state.userId = m.userId || ''
  state.parentOrigin = m.parentOrigin || '*'
  state.params = { id: state.pluginId }
  if (m.css) {
    const style = document.createElement('style')
    style.textContent = m.css
    document.head.append(style)
  }
  new MutationObserver((records) => {
    for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1) upgrade(n.parentElement ?? n)
  }).observe(document.getElementById('root'), { childList: true, subtree: true })
  // the admin panel sizes the frame to the page: the content's own height, not the document's, which never shrinks
  // below the frame it is in (audit F27: about 1,000px of empty frame under a short page)
  const root = document.getElementById('root')
  const report = () => post({ kind: 'height', height: Math.ceil(root.getBoundingClientRect().bottom + window.scrollY + 16) })
  new ResizeObserver(report).observe(root)
  // links leave through the admin panel (this frame may not open windows)
  document.addEventListener('click', (e) => {
    // only a real click on a link (the parent still asks before opening it)
    if (!e.isTrusted) return
    const a = e.target instanceof Element ? e.target.closest('a[href]') : null
    if (!a) return
    const href = a.getAttribute('href') || ''
    if (/^https?:\/\//i.test(href)) {
      e.preventDefault()
      void ui('openLink', { href })
    } else if (/configurationpage\?name=/i.test(href)) {
      e.preventDefault()
      Dashboard.navigate(href)
    }
  })
  if (m.test === 'hostile' && typeof m.page === 'string') void render(m.page).then(() => post({ kind: 'loaded', page: 'test' }))
  else void loadPage(m.page)
}

post({ kind: 'ready' })
})()
