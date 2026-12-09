import { useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import { getAppConfig } from '../../api/config'
import { getUserImageUrl } from '../../api/images'
import {
  BUSY_SERVER_TIMEOUT_MS,
  clearSelectedServer,
  getQuickConnectEnabled,
  loginWithPassword,
  needsLogin,
  needsPin,
  removeUser,
  SessionError,
  signOut,
  switchUser,
  type SavedUser,
} from '../../api/session'
import { signupAvailable, signupEntry } from '../../api/signup'
import { LoadingScreen } from '../../app/LoadingScreen'
import { nav } from '../../app/nav'
import { backThenReplace } from '../../app/shell/historyMirror'
import { currentSetupRun } from '../../app/shell/useAppStack'
import { toast } from '../../app/toast'
import { useSessionStore } from '../../stores/session'
import {
  Button,
  CircularProgress,
  ContextMenu,
  contextMenuPoint,
  ErrorMessage,
  FaIcon,
  MaterialIcon,
  type DialogEntry,
  type MenuPoint,
} from '../../ui'
import { classifyServerVersion, serverSupportedMessage } from '../../lib/serverVersion'
import { CalButton } from '../calendar/CalButton'
import { QuickConnectDialog } from './QuickConnectDialog'
import { NameFilter } from './NameFilter'
import { PasswordPanel } from './PasswordPanel'
import { PeopleGrid } from './PeopleGrid'
import { PersonCircle } from './PersonCircle'
import { PinEntryDialog } from './PinEntryDialog'
import { ProfileProtectionDialog } from './ProfileProtectionDialog'
import { errorDetail, focusInitialCard, peopleListError, safeNext, sessionErrorMessage } from './setupHelpers'
import { asksForSecret, COUNT_FROM, FEW_MAX, FILTER_FROM, filterPeople, type SignInPerson } from './signInPeople'
import { SignInIcon } from './SignInIcon'
import { SignUpSoonNotice } from './SignUpSoonNotice'
import { CalmNotice } from './CalmNotice'
import { RequestCard } from './RequestCard'
import { readStoredRequest } from './signupStore'
import { requestCardShows } from './signupView'
import { useRequestStatus, useSignupInfo } from './useSignupQueries'
import { Wordmark } from './Wordmark'
import styles from './SwitchUserScreen.module.css'
import setup from './setup.module.css'
import { useSetupServer } from './useSetupServer'
import { useSignInPeople } from './useSignInPeople'
import { useStillWaiting } from './useStillWaiting'
import { useTypeToFind } from './useTypeToFind'

/**
 * Sign-in request carried by the /setup/login route: `password` opens the password panel, `pin` the PIN pad of a saved
 * person, else Quick Connect. Each has its own history entry, so Back closes it in every browser (flow test F02).
 */
export interface LoginRequest {
  username: string
  password: boolean
  pin?: boolean
}

/** History state marking a /setup/login entry pushed from the list (dismiss = go back). */
interface FromListState {
  fromList?: boolean
}

/** Isolates a name inside a sentence, so a Hebrew name in English text (or the reverse) keeps its order. */
const isolate = (s: string) => `⁨${s}⁩`

/**
 * "Who's watching?" (the owner's revised design A, boards SI-*; upstream SwitchUserContent + UserList +
 * SwitchUserViewModel): a circle per person (saved users of this browser plus the server's public users), a press
 * signs in, opens the password panel under the person's row, or asks for the PIN; "Another account", Create an
 * account, Quick Connect, Change server, the server-version message, and the PIN / Quick Connect dialogs.
 * `login` set = the /setup/login route: the same screen with the password panel (or the Quick Connect dialog) open.
 */
export function SwitchUserScreen({ login }: { login: LoginRequest | null }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const { server, presetPending, presetError, retry } = useSetupServer()
  const preset = !!getAppConfig().serverUrl
  const current = useSessionStore((s) => s.current)
  const signedOut = useSessionStore((s) => s.signedOut)
  const { people, query: usersQuery } = useSignInPeople(server)
  const [protectUser, setProtectUser] = useState<SavedUser | null>(null)
  const [menu, setMenu] = useState<{ user: SignInPerson; point: MenuPoint | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState('')
  const [soon, setSoon] = useState(false)
  const column = useRef<HTMLDivElement>(null)
  const filterRef = useRef<HTMLInputElement>(null)
  const createRef = useRef<HTMLButtonElement>(null)
  const signupInfo = useSignupInfo()
  // the request this browser waits on (sign-up or reset), read once per visit to the page
  const [storedRequest] = useState(() => (signupAvailable() ? readStoredRequest() : null))
  // the same query as the card's: while the card shows, it takes the place of "Create an account" (flow test G07)
  const requestStatus = useRequestStatus(storedRequest?.ticket ?? null)
  const requestShows = requestCardShows(!!storedRequest, requestStatus.data, requestStatus.isError)
  const queryClient = useQueryClient()

  const qcEnabled = useQuery({
    queryKey: ['setup', server?.id ?? null, 'quickConnectEnabled'],
    // a busy server answers late: wait as long as for the people list
    queryFn: () => getQuickConnectEnabled(server!, BUSY_SERVER_TIMEOUT_MS),
    enabled: !!server,
    staleTime: 30_000,
  })


  // What /setup/login opens: Quick Connect when asked for and the server has it, else the password panel of the
  // named person, or "Another account" (with the name filled in when the name is not on the list).
  const quickConnectOpen = !!login && !login.password && !login.pin && qcEnabled.data === true
  const panelOpen = !!login && !login.pin && (login.password || (!quickConnectOpen && !qcEnabled.isPending))
  const wanted = login?.username.trim().toLocaleLowerCase() ?? ''
  // the PIN pad of the named saved person (/setup/login?mode=pin), while that person still has a PIN here
  const pinPerson = login?.pin && wanted ? people.find((p) => (p.name ?? '').toLocaleLowerCase() === wanted) : undefined
  const pinUser = pinPerson?.saved && needsPin(pinPerson.saved) ? pinPerson.saved : null
  const panelPerson = panelOpen && wanted ? (people.find((p) => (p.name ?? '').toLocaleLowerCase() === wanted) ?? null) : null
  const visible = filterPeople(people, filter)
  const panelIndex = !panelOpen ? -1 : panelPerson ? visible.indexOf(panelPerson) : visible.length
  const selected = panelIndex >= 0 ? panelIndex : null
  const lastSelected = useRef<string | null>(null)
  useEffect(() => {
    if (panelOpen) lastSelected.current = panelPerson?.id ?? '+'
  }, [panelOpen, panelPerson])

  const loaded = usersQuery.isSuccess
  const listSlow = useStillWaiting(usersQuery.isPending, 3000)
  const didInitialFocus = useRef(false)
  const [focusFirst, setFocusFirst] = useState(0)
  useEffect(() => {
    // Initial focus on the first circle, once, when nothing is open (upstream UserList.kt requests focus only
    // `if (users.isNotEmpty())`): a list without people focuses nothing, the first arrow key then finds "Another account".
    if (!loaded || login || didInitialFocus.current) return
    didInitialFocus.current = true
    if (column.current?.querySelector('[data-testid="user-card"]')) focusInitialCard(column.current)
  }, [loaded, login])
  useEffect(() => {
    // After a delete the focused circle is gone: back to the first one (upstream re-inits the list).
    if (focusFirst) focusInitialCard(column.current)
  }, [focusFirst])
  const wasPanelOpen = useRef(panelOpen)
  useEffect(() => {
    // The panel closed (Back, browser Back, Escape): focus returns to the circle it belonged to.
    if (wasPanelOpen.current && !panelOpen && lastSelected.current) {
      const id = lastSelected.current
      const sel = id === '+' ? '[data-testid="add-user"]' : `[data-user-id="${CSS.escape(id)}"]`
      const active = document.activeElement
      if (!active || active === document.body || !active.isConnected) column.current?.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true })
    }
    wasPanelOpen.current = panelOpen
  }, [panelOpen])

  const wasSoon = useRef(false)
  useEffect(() => {
    // The notice closed: focus goes back to the button it replaced.
    if (wasSoon.current && !soon) createRef.current?.focus({ preventScroll: true })
    wasSoon.current = soon
  }, [soon])

  const dialogOpen = quickConnectOpen || !!pinUser || !!protectUser || menu?.point === null
  const showFilter = loaded && people.length >= FILTER_FROM

  useTypeToFind(showFilter && !login && !dialogOpen && !soon, (ch) => {
    setFilter((q) => q + ch)
    const input = filterRef.current
    input?.focus({ preventScroll: true })
    requestAnimationFrame(() => input?.setSelectionRange(input.value.length, input.value.length))
  })

  if (presetPending) return <LoadingScreen />
  if (presetError) {
    return (
      <div className={setup.errorBlock} style={{ minHeight: '100dvh', justifyContent: 'center' }}>
        <ErrorMessage title={t('web_error_title')} message={t('web_preset_server_unreachable', { p1: getAppConfig().serverUrl })} />
        <Button onClick={retry}>{t('retry')}</Button>
      </div>
    )
  }
  if (!server) return <Navigate to={nav.servers(next)} replace />

  // Upstream clears the back stack at Home after a sign-in. The sign-in screens of this visit (server list, user
  // list, the login route's own entry) sit on entries of their own: step back onto the first of them, then replace
  // it, so Back from Home returns to none of them (web: the server list stayed behind Home).
  const finish = () => {
    const target = next ?? nav.home()
    backThenReplace(currentSetupRun() - 1, {
      go: (delta) => void navigate(delta),
      replace: () => void navigate(target, { replace: true }),
      onPop: (cb) => {
        window.addEventListener('popstate', cb, { once: true })
        return () => window.removeEventListener('popstate', cb)
      },
      later: (cb, ms) => {
        const id = setTimeout(cb, ms)
        return () => clearTimeout(id)
      },
    })
  }

  const openLogin = (username: string, password: boolean, pin = false) => {
    setProtectUser(null)
    setMenu(null)
    setSoon(false)
    const state: FromListState = { fromList: true }
    // The panel opens in place: the router must not scroll a new entry to the top first (it jumped up on phones before
    // the panel's own smooth scroll to the password field, owner)
    void navigate(nav.login({ username, password, pin, next }), { replace: !!login, state: login ? location.state : state, preventScrollReset: true })
  }
  const openPanel = (username: string) => openLogin(username, true)
  const closeLogin = () => {
    if ((location.state as FromListState | null)?.fromList) void navigate(-1)
    else void navigate(nav.users(next), { replace: true, preventScrollReset: true })
  }

  // trySwitchUser (SwitchUserViewModel.kt:131-165, SwitchUserContent.kt:89-105)
  const trySwitchUser = async (user: SavedUser) => {
    setBusy(true)
    try {
      await switchUser(server, user)
      finish()
    } catch (err) {
      const kind = err instanceof SessionError ? err.kind : null
      if (kind === 'forbidden') {
        toast(t('login_not_authorized'), { long: true })
      } else {
        toast(kind === 'expired' ? t('login_credentials_expired') : (errorDetail(t, err) ?? sessionErrorMessage(t, err)), {
          long: true,
        })
        openPanel(user.name ?? '')
      }
    } finally {
      setBusy(false)
    }
  }

  // Web (owner request, O-41): a user the server lists without a password is signed in by the press, with the
  // empty password, instead of being asked (upstream always opens the dialog). Only for the people on this screen:
  // a name typed under "Another account" is asked for its password as before.
  const signInWithoutPassword = async (u: SignInPerson) => {
    setBusy(true)
    try {
      await loginWithPassword(server, u.name ?? '', '')
      finish()
    } catch (err) {
      // a password was set since the list loaded: the panel asks for it. Anything else is shown first.
      if (!(err instanceof SessionError && err.kind === 'invalid-credentials')) {
        toast(errorDetail(t, err) ?? sessionErrorMessage(t, err), { long: true })
      }
      openPanel(u.name ?? '')
    } finally {
      setBusy(false)
    }
  }

  const onPress = (u: SignInPerson) => {
    if (busy) return
    const saved = u.saved
    if (!saved || needsLogin(saved)) {
      if (u.noPassword && u.name) void signInWithoutPassword(u)
      // a second press on the open person closes the panel again
      else if (panelPerson?.id === u.id) closeLogin()
      else openPanel(u.name ?? '')
    } else if (needsPin(saved)) openLogin(saved.name ?? u.name ?? '', false, true)
    else void trySwitchUser(saved)
  }

  const menuItems = (u: SignInPerson): DialogEntry[] => {
    const items: DialogEntry[] = [
      {
        key: 'switch',
        headline: t('switch_user'),
        leading: <FaIcon name="arrow_left_arrow_right" size={20} />,
        onSelect: () => onPress(u),
      },
    ]
    // Web addition (board FP-Entry): "Forgot password?" for anyone the server lists with a password.
    if (!u.noPassword) {
      items.push({
        key: 'forgot',
        headline: t('web_reset_forgot'),
        leading: <SignInIcon name="key" size={20} />,
        onSelect: () => void navigate(nav.reset(u.name ?? '', u.id)),
      })
    }
    const saved = u.saved
    // Web addition: the protection choice upstream keeps in Settings, for saved users that can already be
    // opened without a server login (a PIN must be typed before it can be changed; see ProfileProtectionDialog).
    if (saved?.accessToken && !saved.requireLogin) {
      items.push({
        key: 'protect',
        headline: t('profile_protection'),
        leading: <FaIcon name="user" size={20} />,
        onSelect: () => setProtectUser(saved),
      })
    }
    // Web addition: sign a user with a saved token out (revoke and forget the token) and stay on this list. The
    // drawer's profile entry leaves the current user before showing this list, so any saved token qualifies.
    if (saved?.accessToken) {
      items.push({
        key: 'signout',
        headline: t('web_sign_out'),
        leading: <FaIcon name="circle_xmark" size={20} />,
        onSelect: () => {
          void signOut({ server, user: saved }).then(() => setFocusFirst((n) => n + 1))
        },
      })
    }
    if (saved) {
      // Web (flow test F09): upstream's "Delete" only forgets the profile here, and its token stays a live device on
      // the server; the web signs that token out first, and says what it does: the account itself is untouched.
      items.push({
        key: 'delete',
        headline: t('web_forget_on_device'),
        leading: <MaterialIcon name="delete" />,
        leadingColor: 'var(--fx-delete-red)',
        onSelect: () => {
          const forget = () => {
            removeUser(server.id, saved.id)
            setFocusFirst((n) => n + 1)
          }
          if (saved.accessToken) void signOut({ server, user: saved }).finally(forget)
          else forget()
        },
      })
    }
    return items
  }

  const version = usersQuery.data?.version
  const message = loaded ? serverSupportedMessage(t, classifyServerVersion(version, 'UNKNOWN'), version) : null
  const host = hostOf(server.url)
  const few = people.length + 1 <= FEW_MAX
  const anyoneOpen = selected != null

  const cells: ReactElement[] = visible.map((u, i) => (
    <PersonCircle
      key={u.id}
      id={u.id}
      name={u.name ?? u.id}
      imageSrc={u.imageTag ? getUserImageUrl(server.url, u.id, u.imageTag) : null}
      locked={asksForSecret(u)}
      lockedLabel={u.saved?.accessToken && !u.saved.requireLogin && u.saved.pin?.trim() ? t('web_login_needs_pin') : t('web_login_needs_password')}
      selected={selected === i}
      dimmed={anyoneOpen && selected !== i}
      onClick={() => onPress(u)}
      // Web: the menu (and its "more" button on touch screens) for people saved in this browser, and for anyone with a
      // password ("Forgot password?", board FP-Entry); for the rest it would hold "Switch user" alone, the same as a press.
      onContextMenu={
        u.saved || !u.noPassword
          ? (e) => {
              e.preventDefault()
              setMenu({ user: u, point: contextMenuPoint(e) })
            }
          : undefined
      }
      onMore={u.saved || !u.noPassword ? () => setMenu({ user: u, point: null }) : undefined}
      moreLabel={t('more')}
      surfaceProps={{
        'data-testid': 'user-card',
        'data-user-id': u.id,
        'data-user-name': u.name ?? u.id,
        'data-known': !!u.saved,
        'data-current': (!!current && current.server.id === server.id && current.user.id === u.id) || undefined,
        // the first arrow key with nothing focused lands on the circles, not on "Change server" above them
        'data-focus-default': i === 0 || undefined,
      }}
    />
  ))
  cells.push(
    <PersonCircle
      key="+"
      variant="add"
      name={t('web_login_another')}
      selected={selected === visible.length}
      dimmed={anyoneOpen && selected !== visible.length}
      onClick={() => (selected === visible.length ? closeLogin() : openPanel(''))}
      surfaceProps={{ 'data-testid': 'add-user', 'data-focus-default': visible.length === 0 || undefined }}
    />,
  )

  const panel =
    panelOpen && login ? (
      <PasswordPanel
        key={panelPerson?.id ?? `+${login.username}`}
        server={server}
        name={panelPerson ? (panelPerson.name ?? panelPerson.id) : null}
        personId={panelPerson?.id}
        initialUsername={panelPerson ? undefined : login.username}
        requireLogin={panelPerson?.saved?.requireLogin}
        onBack={closeLogin}
        onSuccess={finish}
      />
    ) : null

  return (
    <>
      <div className={clsx(styles.page, dialogOpen && styles.dimmed)} aria-hidden={dialogOpen || undefined} data-who-is-watching>
        <Wordmark />
        <div ref={column} className={clsx(styles.column, few && styles.few)}>
          <header className={styles.header}>
            <h1 className={styles.title}>{t('web_login_whos_watching')}</h1>
            <p className={styles.serverLine}>
              <SignInIcon name="server" size={16} className={styles.serverIcon} />
              <bdi>{server.name ?? host}</bdi>
              {server.name && (
                <>
                  <span aria-hidden className={styles.address}>
                    ·
                  </span>
                  <bdi dir="ltr" className={styles.address}>
                    {host}
                  </bdi>
                </>
              )}
              {/* phones: one line "server · N people · Change server" (board SI-Phone-28, flow test F15) */}
              {loaded && people.length >= COUNT_FROM && (
                <>
                  <span aria-hidden className={styles.phoneOnly}>
                    ·
                  </span>
                  <span className={styles.phoneOnly}>{t('web_login_people_count', { count: people.length })}</span>
                </>
              )}
              {!preset && (
                <>
                  <span aria-hidden className={styles.phoneOnly}>
                    ·
                  </span>
                  <CalButton
                    variant="link"
                    onClick={() => {
                      clearSelectedServer()
                      void navigate(nav.servers(next))
                    }}
                    data-change-server
                  >
                    {t('web_login_change_server')}
                  </CalButton>
                </>
              )}
            </p>
            {loaded && people.length >= COUNT_FROM && (
              <p className={styles.count}>{t('web_login_people_count', { count: people.length })}</p>
            )}
          </header>
          {/* The server ended someone's sign-in (revoked, or the account disabled): one calm notice that stays until OK or
              the next sign-in, instead of a toast gone before anyone reads it (flow test F05, G03) */}
          {signedOut && signedOut.serverId === server.id && (
            <CalmNotice
              title={t('web_signed_out_title')}
              body={signedOut.name ? t('web_signed_out_body', { name: isolate(signedOut.name) }) : t('web_signed_out_body_anon')}
              onClose={() => useSessionStore.setState({ signedOut: null })}
              data-signed-out
            />
          )}
          {/* Web: a busy Jellyfin (a library scan) can take 20 s for the list. The page waits, says so after a moment, and
              keeps this device's saved people, "Another account" and Quick Connect usable meanwhile. */}
          {usersQuery.isPending ? (
            <div className={styles.listStatus} role="status">
              <CircularProgress size={24} label={t('loading')} />
              {listSlow && <span>{t('web_login_busy')}</span>}
            </div>
          ) : usersQuery.isError ? (
            <div className={setup.errorBlock}>
              <ErrorMessage title={peopleListError(t, usersQuery.error)} />
              <Button onClick={() => void usersQuery.refetch()}>{t('retry')}</Button>
            </div>
          ) : null}
          {!loaded ? (
            <PeopleGrid cells={cells} selected={selected} panel={panel} few={few} />
          ) : (
            <>
              {showFilter && (
                <NameFilter
                  ref={filterRef}
                  value={filter}
                  onChange={(q) => {
                    setFilter(q)
                    // the open panel may belong to someone the new text hides
                    if (login) closeLogin()
                  }}
                />
              )}
              {filter.trim() && !visible.length && (
                <p className={styles.noMatch} role="status">
                  {t('web_login_no_match', { q: isolate(filter.trim()) })}
                </p>
              )}
              <PeopleGrid cells={cells} selected={selected} panel={panel} few={few} />
            </>
          )}
          {/* "Coming soon" takes the buttons' place while it shows (board SI-Desktop-Soon, flow test F08) */}
          <div className={styles.foot} hidden={soon}>
            {/* Without sign-up routes on this server: "Coming soon". With them: the form while open, no button while
                closed (board SU-Closed). */}
            {!requestShows && (signupEntry() === 'soon' || signupInfo.data?.open === true) && (
              <CalButton
                ref={createRef}
                icon={<SignInIcon name="userPlus" size={18} />}
                open={soon}
                onClick={() => {
                  if (signupEntry() === 'soon') setSoon(true)
                  else void navigate(nav.signup())
                }}
                data-create-account
              >
                {t('web_login_create')}
              </CalButton>
            )}
            {qcEnabled.data === true && (
              <CalButton icon={<SignInIcon name="qr" size={18} />} onClick={() => openLogin('', false)} data-quick-connect>
                {t('quick_connect')}
              </CalButton>
            )}
          </div>
          {soon && <SignUpSoonNotice onClose={() => setSoon(false)} />}
          {storedRequest && <RequestCard stored={storedRequest} />}
        </div>
        <p className={styles.message} role={message ? 'alert' : undefined}>
          {message}
        </p>
      </div>
      {menu && (
        <ContextMenu
          open
          title={menu.user.name ?? menu.user.id}
          items={menuItems(menu.user)}
          point={menu.point}
          onClose={() => setMenu(null)}
        />
      )}
      {quickConnectOpen && (
        <QuickConnectDialog
          server={server}
          onClose={closeLogin}
          onSuccess={finish}
          onUsePassword={() => openPanel('')}
          onQuickConnectRejected={() => queryClient.setQueryData(['setup', server.id, 'quickConnectEnabled'], false)}
        />
      )}
      {pinUser && (
        <PinEntryDialog
          pin={pinUser.pin ?? ''}
          onMatch={() => trySwitchUser(pinUser)}
          onServerAuth={() => openPanel(pinUser.name ?? '')}
          onClose={closeLogin}
        />
      )}
      {protectUser && (
        <ProfileProtectionDialog
          user={protectUser}
          verifyPin
          onClose={() => setProtectUser(null)}
          onServerAuth={() => openPanel(protectUser.name ?? '')}
        />
      )}
    </>
  )
}

/** The server's address as people know it: host and port, without the scheme. */
function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}
