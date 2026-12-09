// Reads and writes our two per-person documents in Jellyfin's display preferences (client "Wholphin Web"): one read-change-write at a time per person and document, since a write replaces the whole document.
import type { Api } from '@jellyfin/sdk'
import type { DisplayPreferencesDto } from '@jellyfin/sdk/lib/generated-client/models'
import { getDisplayPreferenceApi } from '@jellyfin/sdk/lib/utils/api/display-preference-api'
import { DOC_PREF_KEY, SETTINGS_CLIENT } from './types'

export interface RawDoc {
  dto: DisplayPreferencesDto
  /** our JSON, or null when the document has none yet */
  json: string | null
}

/**
 * Jellyfin answers another person's documents to administrators only (RequestHelpers.GetUserId) and creates an empty
 * document on the first read of one that does not exist (DisplayPreferencesManager).
 */
export async function readSettingsDoc(api: Api, userId: string, docId: string, signal?: AbortSignal): Promise<RawDoc> {
  const res = await getDisplayPreferenceApi(api).getDisplayPreferences({ displayPreferencesId: docId, userId, client: SETTINGS_CLIENT }, { signal })
  const json = res.data.CustomPrefs?.[DOC_PREF_KEY]
  return { dto: res.data, json: typeof json === 'string' ? json : null }
}

async function writeSettingsDoc(api: Api, userId: string, docId: string, dto: DisplayPreferencesDto, json: string) {
  // keep any other key a future version may add beside ours
  const CustomPrefs: Record<string, string | null> = { ...(dto.CustomPrefs ?? {}), [DOC_PREF_KEY]: json }
  await getDisplayPreferenceApi(api).updateDisplayPreferences({
    displayPreferencesId: docId,
    userId,
    client: SETTINGS_CLIENT,
    displayPreferencesDto: { ...dto, CustomPrefs },
  })
}

const locks = new Map<string, Promise<unknown>>()

/** Read, change and write back one document; calls for the same person and document wait for each other. */
export function updateSettingsDoc(api: Api, userId: string, docId: string, change: (json: string | null) => string): Promise<string> {
  const lockKey = `${userId}:${docId}`
  const prev = locks.get(lockKey) ?? Promise.resolve()
  const run = prev.then(async () => {
    const cur = await readSettingsDoc(api, userId, docId)
    const next = change(cur.json)
    if (next !== cur.json) await writeSettingsDoc(api, userId, docId, cur.dto, next)
    return next
  })
  const settled = run.catch(() => undefined)
  locks.set(lockKey, settled)
  void settled.then(() => {
    if (locks.get(lockKey) === settled) locks.delete(lockKey)
  })
  return run
}
