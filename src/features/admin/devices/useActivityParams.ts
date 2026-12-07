// The activity log's filters and page in the address (?days=7&user=a,b or &except=a,b, &device=…&kind=play&page=2&per=60), so Back, links from Users and reloads keep them.
import { useSearchParams } from 'react-router'
import { nav } from '../../../app/nav'
import { ALL_PEOPLE, parsePeople, peopleParams, singlePerson, type PeopleChoice } from '../ui/peopleChoice'
import { ACTIVITY_KINDS, type ActivityKind } from './activityModel'
import { LOG_PAGE_SIZES } from './LogPager'

export const ACTIVITY_PERIODS = [1, 7, 30, 90] as const
export const DEFAULT_DAYS = 7

export interface ActivityParams {
  days: number
  people: PeopleChoice
  /** The one person chosen, when exactly one is (their own view). */
  userId: string | null
  /** A device id from the device list. */
  deviceId: string | null
  kind: ActivityKind | null
  /** 0-based. */
  page: number
  perPage: number
}

export function readActivityParams(p: URLSearchParams): ActivityParams {
  const days = Number(p.get('days'))
  const per = Number(p.get('per'))
  const page = Number(p.get('page'))
  const kind = p.get('kind')
  const people = parsePeople(p.get('user'), p.get('except'))
  return {
    days: (ACTIVITY_PERIODS as readonly number[]).includes(days) ? days : DEFAULT_DAYS,
    people,
    userId: singlePerson(people),
    deviceId: p.get('device') || null,
    kind: (ACTIVITY_KINDS as readonly string[]).includes(kind ?? '') ? (kind as ActivityKind) : null,
    page: Number.isInteger(page) && page > 1 ? page - 1 : 0,
    perPage: (LOG_PAGE_SIZES as readonly number[]).includes(per) ? per : LOG_PAGE_SIZES[0],
  }
}

/** The address of the log with these filters (defaults left out). */
export function activitySearch(a: Partial<ActivityParams>): string {
  const out = new URLSearchParams()
  if (a.days && a.days !== DEFAULT_DAYS) out.set('days', String(a.days))
  const people = a.people ?? (a.userId ? { kind: 'only' as const, ids: [a.userId] } : ALL_PEOPLE)
  const pp = peopleParams(people)
  if (pp.only) out.set('user', pp.only)
  if (pp.except) out.set('except', pp.except)
  if (a.deviceId) out.set('device', a.deviceId)
  if (a.kind) out.set('kind', a.kind)
  if (a.page) out.set('page', String(a.page + 1))
  if (a.perPage && a.perPage !== LOG_PAGE_SIZES[0]) out.set('per', String(a.perPage))
  const s = out.toString()
  return s ? `?${s}` : ''
}

export function useActivityParams(): [ActivityParams, (next: Partial<Omit<ActivityParams, 'userId'>>) => void] {
  const [search, setSearch] = useSearchParams()
  const params = readActivityParams(search)
  // a new filter starts again at page 1
  const set = (next: Partial<Omit<ActivityParams, 'userId'>>) =>
    setSearch(new URLSearchParams(activitySearch({ ...params, userId: null, page: 'page' in next ? params.page : 0, ...next }).slice(1)), { replace: true })
  return [params, set]
}

/** What one person watched (the log with their plays), linked from the Users pages. */
export const personActivity = (userId: string, days?: number): string => `${nav.admin.activity()}${activitySearch({ userId, kind: 'play', days })}`
