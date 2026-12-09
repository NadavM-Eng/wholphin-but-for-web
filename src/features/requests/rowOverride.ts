// How a row looks right after a press, before Seerr's own answer is read again: just sent ("Requested"), just failed, or just cancelled.
import type { RowState } from './requestStatus'
import type { Override } from './useRequestFlow'

export function applyOverride(row: RowState, o: Override | undefined, type: 'movie' | 'tv'): { row: RowState; sent: boolean } {
  if (!o) return { row, sent: false }
  if (o.kind === 'sent') return { row: { ...row, status: o.status, by: 'you', askedAt: o.at, cancelId: null }, sent: true }
  if (o.kind === 'failed') return { row: { ...row, status: 'failed', by: null, askedAt: null }, sent: false }
  return {
    row: { ...row, status: 'none', action: type === 'tv' ? 'chooseSeasons' : 'request', by: null, askedAt: null, cancelId: null },
    sent: false,
  }
}
