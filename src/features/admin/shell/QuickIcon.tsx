// The icon of a quick-action button: the same thin line icon the action has on its own page ("+ Add user", "Scan all libraries"), so one action looks the same everywhere (audit F07).
import { LineIcon, type LineIconName } from '../ui/LineIcon'
import type { QuickIconName } from './quickActions'

const LINE: Record<QuickIconName, LineIconName> = {
  scan: 'refresh',
  restart: 'restart',
  power: 'power',
  personAdd: 'plus',
}

export function QuickIcon({ name }: { name: QuickIconName }) {
  return <LineIcon name={LINE[name]} />
}
