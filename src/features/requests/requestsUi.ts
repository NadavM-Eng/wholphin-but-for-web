// What every row of the Request content page shares: the actions, the person's own requests, why Request is disabled, the 4K choice, the seasons dialog and Play.
import { createContext, useContext } from 'react'
import type { MediaRequest } from '../../api/seerr'
import type { RequestFlow } from './useRequestFlow'

/** The show the seasons dialog opens for. */
export interface SeasonsTarget {
  id: number
  title: string
  posterUrl: string | null
  year: number | null
}

export interface RequestsUi {
  flow: RequestFlow
  locale: string
  userId: number | null
  /** The person's own requests (merged into the search rows: who asked, when, and Cancel). */
  myRequests: readonly MediaRequest[]
  /** Why Request is disabled for films / shows (no rights, limit used up), or null when it is offered. */
  blocked: { movie: string | null; tv: string | null }
  /** Server mode, an account that may browse but not request: Request becomes "Ask for access" and opens the ask. */
  askAccess: (() => void) | null
  /** Which film requests the account may send: normal, 4K (both: the button opens a two-item menu). */
  film: { normal: boolean; fourK: boolean }
  openSeasons: (t: SeasonsTarget) => void
  play: (type: 'movie' | 'tv', jellyfinId: string, tmdbId: number) => void
}

export const RequestsUiContext = createContext<RequestsUi | null>(null)

export function useRequestsUi(): RequestsUi {
  const ui = useContext(RequestsUiContext)
  if (!ui) throw new Error('useRequestsUi outside the Request content page')
  return ui
}
