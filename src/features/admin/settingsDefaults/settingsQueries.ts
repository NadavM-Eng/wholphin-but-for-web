// The admin panel's reads and writes for default settings: the catalog on our server, one person's two documents and Jellyfin settings; every write runs only on the owner's click, with the owner's own token.
import type { UserConfiguration } from '@jellyfin/sdk/lib/generated-client/models'
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { getAppConfig } from '../../../api/config'
import { useApi } from '../../../api/session'
import { settingsApi } from '../../../api/settingsCatalog'
import { readSettingsDoc, updateSettingsDoc } from '../../../api/settingsCatalog/displayDocs'
import { parseManagedDoc, parseMineDoc } from '../../../api/settingsCatalog/layers'
import { MANAGED_DOC_ID, MINE_DOC_ID, type Catalog, type JellyfinFields, type Preset } from '../../../api/settingsCatalog/types'
import { cleanJellyfinFields, cleanPortablePrefs } from '../../../api/settingsCatalog/values'
import { adminKey } from '../api/keys'
import { usersKeys } from '../api/users'
import { useAdminMutation } from '../api/useAdminMutation'
import { applyPersonDraft, applyPresetJellyfin, applyPresetManaged, type DraftEntry, type PersonDocs } from './settingsModel'

export const settingsKeys = {
  catalog: () => adminKey('settings', 'catalog'),
  person: (userId: string) => adminKey('settings', 'person', userId),
}

/** Whether settings follow the person on this server (SETTINGS_SYNC_ENABLED): without it, app settings stay on each device. */
export function syncAvailable(): boolean {
  return getAppConfig().settingsSync === true
}

/** Whether our server keeps a catalog here (SETTINGS_DEFAULTS_ENABLED). Without it the panel can still set one person's settings. */
export function catalogAvailable(): boolean {
  return getAppConfig().settingsDefaults === true
}

/** The catalog of defaults and presets, or null when this deployment has none. */
export function useCatalog(): UseQueryResult<Catalog | null> {
  return useQuery({
    queryKey: settingsKeys.catalog(),
    staleTime: 10_000,
    retry: false,
    queryFn: async () => (catalogAvailable() ? settingsApi.catalog() : null),
  })
}

/**
 * The person's own choices and the values set for them. Reading a document that does not exist makes Jellyfin create
 * an empty one (DisplayPreferencesManager): harmless, and the only trace an administrator's look leaves.
 */
export function usePersonDocs(userId: string, enabled = true): UseQueryResult<PersonDocs> {
  const api = useApi()
  return useQuery({
    queryKey: settingsKeys.person(userId),
    enabled,
    staleTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const [mine, managed] = await Promise.all([readSettingsDoc(api, userId, MINE_DOC_ID, signal), readSettingsDoc(api, userId, MANAGED_DOC_ID, signal)])
      return { mine: parseMineDoc(mine.json), managed: parseManagedDoc(managed.json) }
    },
  })
}

// ---- the catalog ----

export function usePutDefault() {
  return useAdminMutation({
    mutationFn: (v: { key: string; value: unknown; everyone: boolean }) => settingsApi.putDefault(v.key, v.value, v.everyone),
    invalidate: [settingsKeys.catalog()],
  })
}

export function useRemoveDefault() {
  return useAdminMutation({ mutationFn: (key: string) => settingsApi.removeDefault(key), invalidate: [settingsKeys.catalog()] })
}

// ---- one person ----

/** Everything back to the defaults: their own choices and what was set for them (this device-only settings stay on their devices). */
export function useResetPerson(userId: string) {
  const api = useApi()
  return useAdminMutation({
    mutationFn: async () => {
      await updateSettingsDoc(api, userId, MINE_DOC_ID, () => JSON.stringify({ v: 1, values: {} }))
      await updateSettingsDoc(api, userId, MANAGED_DOC_ID, () => JSON.stringify({ v: 1, values: {}, presets: [] }))
    },
    invalidate: [settingsKeys.person(userId)],
  })
}

/**
 * Jellyfin's own settings for the person: read fresh, change only the seven fields a preset may set (checked again
 * here: the catalog's answer is data), write the whole object back (security review C2).
 */
async function writeJellyfin(api: ReturnType<typeof useApi>, userId: string, fields: JellyfinFields) {
  const fresh = (await getUserApi(api).getUserById({ userId })).data
  const userConfiguration: UserConfiguration = applyPresetJellyfin(fresh.Configuration ?? {}, cleanJellyfinFields(fields))
  await getUserApi(api).updateUserConfiguration({ userId, userConfiguration })
}

export type ApplyStep = 'jellyfin' | 'app'

/**
 * Saves the person page's waiting changes on the owner's click: Jellyfin's settings first (if any), then every app
 * change in one write of the administrator document. A failure says which part.
 */
export function useSavePerson(userId: string) {
  const api = useApi()
  return useAdminMutation({
    mutationFn: async (v: { app: Readonly<Record<string, DraftEntry>>; jellyfin: JellyfinFields }) => {
      if (Object.keys(v.jellyfin).length) {
        try {
          await writeJellyfin(api, userId, v.jellyfin)
        } catch (e) {
          throw new ApplyError('jellyfin', e)
        }
      }
      if (Object.keys(v.app).length) {
        try {
          await updateSettingsDoc(api, userId, MANAGED_DOC_ID, (json) => applyPersonDraft(json, v.app, Date.now()))
        } catch (e) {
          throw new ApplyError('app', e)
        }
      }
    },
    invalidate: [settingsKeys.person(userId), usersKeys.one(userId)],
    silent: true,
  })
}

export class ApplyError extends Error {
  readonly step: ApplyStep
  readonly cause: unknown
  constructor(step: ApplyStep, cause: unknown) {
    super(`apply failed at ${step}`)
    this.step = step
    this.cause = cause
  }
}

/** Applies a preset to one person: Jellyfin's settings first (all their apps), then the app settings. */
export function useApplyPreset(userId: string) {
  const api = useApi()
  return useAdminMutation({
    mutationFn: async (given: Pick<Preset, 'id' | 'prefs' | 'jellyfin'>) => {
      const preset = { id: given.id, prefs: cleanPortablePrefs(given.prefs), jellyfin: cleanJellyfinFields(given.jellyfin) }
      if (Object.keys(preset.jellyfin).length) {
        try {
          await writeJellyfin(api, userId, preset.jellyfin)
        } catch (e) {
          throw new ApplyError('jellyfin', e)
        }
      }
      try {
        await updateSettingsDoc(api, userId, MANAGED_DOC_ID, (json) => applyPresetManaged(json, preset, Date.now()))
      } catch (e) {
        throw new ApplyError('app', e)
      }
    },
    invalidate: [settingsKeys.person(userId), usersKeys.one(userId)],
    silent: true,
  })
}
