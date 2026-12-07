// The name people know a tuner type by ("HDHomeRun", "M3U playlist"); a plugin's type keeps the server's own name.
import type { NameIdPair } from '@jellyfin/sdk/lib/generated-client/models'
import { useTranslation } from 'react-i18next'
import { sameType, TUNER_HDHOMERUN, TUNER_M3U } from './liveTvModel'

export function useTunerKind() {
  const { t } = useTranslation()
  return (type: string | null | undefined, types: readonly NameIdPair[] = []) =>
    sameType(type, TUNER_HDHOMERUN) ? t('web_admin_livetv_kind_hdhomerun') : sameType(type, TUNER_M3U) ? t('web_admin_livetv_kind_m3u') : (types.find((x) => sameType(x.Id, type ?? ''))?.Name ?? type ?? '')
}
