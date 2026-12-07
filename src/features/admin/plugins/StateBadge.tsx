// A plugin's state as a badge (PL-Installed): Active, Waits for restart, Disabled, Failed to load, Not for this server.
import { useTranslation } from 'react-i18next'
import { Badge, type BadgeTone } from '../ui/Badge'
import type { PluginState } from './pluginsModel'

const TONE: Record<PluginState, BadgeTone> = { active: 'ok', restart: 'warn', disabled: 'neutral', failed: 'err', notSupported: 'err', superseded: 'neutral', deleted: 'neutral', available: 'neutral' }

export function StateBadge({ state }: { state: PluginState }) {
  const { t } = useTranslation()
  return (
    <span data-admin-plugin-state={state}>
      <Badge tone={TONE[state]}>{t(`web_admin_plugins_state_${state}`)}</Badge>
    </span>
  )
}
