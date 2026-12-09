// The All / Films / Shows switch applied to a list: a title or request of the chosen kind passes.
import type { RequestKind } from './KindSwitch'

export const ofKind = (kind: RequestKind) => (type: string | undefined) => kind === 'all' || type === kind
