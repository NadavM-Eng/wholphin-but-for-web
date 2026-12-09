// The admin panel's reads and writes of sign-up requests: the open list (read again on every change the live channel reports, and every minute while that channel is down), the settings, the open/closed switch, and the Jellyfin calls approval makes with the owner's token.
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api'
import { getDeviceApi } from '@jellyfin/sdk/lib/utils/api/device-api'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { isSignupError, SignupError, signupApi, signupMockEnabled, type SignupRow, type SignupSettings, type SignupState } from '../../../api/signup'
import i18next from 'i18next'
import { getAppConfig } from '../../../api/config'
import { useApi } from '../../../api/session'
import { adminKey } from '../api/keys'
import { usersKeys } from '../api/users'
import { describeAdminError, useAdminMutation } from '../api/useAdminMutation'
import { normaliseId } from '../overview/statsModel'
import type { ApprovalDeps, JellyfinAccounts } from './approval'
import { useSignupLive, useSignupLiveUp } from './signupLive'

/** The requests the Users page shows: waiting, being approved, half-made, and approved but not finished by the person. */
export const OPEN_STATES: readonly SignupState[] = ['pending', 'approving', 'unfinished', 'approved']
/** The plan's badge cadence (registration-plan 6.4): once a minute, only while the tab is visible; now only while the live channel is down. */
const POLL_MS = 60_000

/**
 * Whether this deployment has sign-up at all: the development mock, or `signup: true` in /config.json (set by our
 * server when SIGNUP_ENABLED). Without it the panel asks nothing, so a server without sign-up sees no 404s.
 */
export function signupAvailable(): boolean {
  return signupMockEnabled() || getAppConfig().signup === true
}

export const signupKeys = {
  all: () => adminKey('signups'),
  list: () => adminKey('signups', 'open'),
  settings: () => adminKey('signups', 'settings'),
}

/**
 * The open requests, or null when sign-up is not there: the server answers 404 with SIGNUP_ENABLED off, and where
 * the routes do not exist at all the app's own page comes back instead of JSON (the client then resolves to null).
 */
export function useSignupRows() {
  const live = useSignupLiveUp()
  return useQuery({
    queryKey: signupKeys.list(),
    queryFn: async (): Promise<SignupRow[] | null> => {
      try {
        const rows: unknown = await signupApi.admin.list(OPEN_STATES)
        return Array.isArray(rows) ? (rows as SignupRow[]) : null
      } catch (e) {
        if (isSignupError(e, 'not_found', 'unknown')) return null
        throw e
      }
    },
    enabled: signupAvailable(),
    refetchInterval: live ? false : POLL_MS,
    refetchIntervalInBackground: false,
    staleTime: 10_000,
  })
}

/** What a change on the live channel reads again: the open list (the badge comes from it) and the settings, where on screen. */
function refetchSignups(qc: QueryClient): void {
  void qc.invalidateQueries({ queryKey: signupKeys.list() })
  void qc.invalidateQueries({ queryKey: signupKeys.settings() })
}

/** Keeps the waiting list's live channel open while the calling page shows the list or the sign-up settings. */
export function useSignupsLive(): void {
  useSignupLive(signupAvailable(), signupApi.admin.events, refetchSignups)
}

export function useSignupSettings(enabled: boolean) {
  return useQuery({
    queryKey: signupKeys.settings(),
    // null where sign-up is not there (404, or the app's own page instead of JSON), like the list
    queryFn: async (): Promise<SignupSettings | null> => {
      try {
        const s: unknown = await signupApi.admin.getSettings()
        return s && typeof s === 'object' && typeof (s as SignupSettings).version === 'number' ? (s as SignupSettings) : null
      } catch (e) {
        if (isSignupError(e, 'not_found', 'unknown')) return null
        throw e
      }
    },
    enabled: enabled && signupAvailable(),
    staleTime: 30_000,
  })
}

/** Saves the settings with one key changed; when someone else saved meanwhile (412), reads them again and retries once. */
async function putChanged(qc: QueryClient, change: (s: SignupSettings) => SignupSettings): Promise<SignupSettings> {
  const cur = qc.getQueryData<SignupSettings | null>(signupKeys.settings()) ?? (await signupApi.admin.getSettings())
  try {
    return await signupApi.admin.putSettings(change(cur))
  } catch (e) {
    if (!isSignupError(e, 'stale')) throw e
    return signupApi.admin.putSettings(change(await signupApi.admin.getSettings()))
  }
}

/** The "Sign-ups open" switch: takes effect at once on the server. */
export function useSetSignupsOpen() {
  return useChangeSignupSettings<boolean>((open, s) => ({ ...s, open }))
}

/** Saves one change to the sign-up settings (the waiting list limit…), on top of the latest copy. */
export function useChangeSignupSettings<V>(change: (value: V, s: SignupSettings) => SignupSettings) {
  const qc = useQueryClient()
  return useAdminMutation<V, SignupSettings>({
    mutationFn: (value) => putChanged(qc, (s) => change(value, s)),
    onSuccess: (saved) => qc.setQueryData(signupKeys.settings(), saved),
  })
}

/** The calls approval needs: our sign-up server, and Jellyfin with the owner's own token. */
export function useApprovalDeps(): ApprovalDeps {
  const api = useApi()
  return useMemo(() => {
    const users = getUserApi(api)
    const jellyfin: JellyfinAccounts = {
      create: async (name, password) => {
        const id = normaliseId((await users.createUserByName({ createUserByName: { Name: name, Password: password } })).data.Id)
        if (!id) throw new Error('Jellyfin returned no user id')
        return id
      },
      setPassword: async (userId, password) => {
        await users.updateUserPassword({ userId, updateUserPassword: { NewPw: password } })
      },
      getPolicy: async (userId) => (await users.getUserById({ userId })).data.Policy ?? null,
      setPolicy: async (userId, userPolicy) => {
        await users.updateUserPolicy({ userId, userPolicy })
      },
      unlock: async (userId) => {
        const policy = (await users.getUserById({ userId })).data.Policy
        if (!policy?.IsDisabled) return false
        await users.updateUserPolicy({ userId, userPolicy: { ...policy, IsDisabled: false, InvalidLoginAttemptCount: 0 } })
        return true
      },
      remove: async (userId) => {
        try {
          await users.deleteUser({ userId })
          return 'removed'
        } catch (e) {
          // 404: no such account any more; 400: not an account id at all (Jellyfin cannot parse it), so nothing to delete either
          const status = (e as { response?: { status?: number } }).response?.status
          if (status === 404 || status === 400) return 'gone'
          throw e
        }
      },
    }
    return { signup: signupApi.admin, jellyfin }
  }, [api])
}

/** After any decision: the open list and Jellyfin's user list (an account may have been made or removed). */
export function useRefreshAfterDecision() {
  const qc = useQueryClient()
  return () => Promise.all([qc.invalidateQueries({ queryKey: signupKeys.list() }), qc.invalidateQueries({ queryKey: usersKeys.list() })])
}

/** Human text of a failed sign-up or Jellyfin call (an ApprovalError names its cause). */
export function describeSignupFailure(e: unknown): string {
  const cause = e instanceof Error && 'step' in e && 'account' in e ? (e as Error & { cause: unknown }).cause : e
  // 'unavailable' (503): our server could not ask Jellyfin who is an administrator; like no answer at all, try again later
  if (isSignupError(cause, 'unavailable', 'network')) return i18next.t('web_admin_signups_err_unavailable')
  return cause instanceof SignupError ? cause.message : describeAdminError(cause)
}

/** The devices Jellyfin lists for one person (administrators only), for "used this device before". */
export function useDevicesOf(userId: string | null) {
  const api = useApi()
  return useQuery({
    queryKey: adminKey('signups', 'devices', userId ?? ''),
    queryFn: async () => (await getDeviceApi(api).getDevices({ userId: userId ?? undefined })).data.Items ?? [],
    enabled: !!userId,
    staleTime: 60_000,
  })
}

/**
 * Wrong passwords before a new account is locked: the Sign-up settings' `lockoutAfter` when sign-up is there, else
 * never (-1). The owner's default is never (O-95). Jellyfin maps -1 to "no limit" and 0 to 3 (UserManager.cs:815-830).
 */
export function useNewAccountLockout(): number {
  const settings = useSignupSettings(true)
  const v = settings.data?.lockoutAfter
  return typeof v === 'number' && (v === -1 || v >= 1) ? v : -1
}
