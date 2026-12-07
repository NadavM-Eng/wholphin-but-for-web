// Which people an admin filter keeps: everyone, only some, or everyone except some (whichever is shorter to say), toggled person by person, read from and written to the address, and summed up for the drop-down.
export type PeopleChoice = { kind: 'all' } | { kind: 'only'; ids: string[] } | { kind: 'except'; ids: string[] }

export const ALL_PEOPLE: PeopleChoice = { kind: 'all' }

const ID = /^[0-9a-f]{32}$/

/** Whether a person (or an event without one: null) passes; events without a person pass only when everyone is chosen. */
export function includesPerson(c: PeopleChoice, id: string | null): boolean {
  if (c.kind === 'all') return true
  if (!id) return false
  return c.kind === 'only' ? c.ids.includes(id) : !c.ids.includes(id)
}

export const isAllPeople = (c: PeopleChoice) => c.kind === 'all'

/** The one person chosen, when exactly one is. */
export const singlePerson = (c: PeopleChoice): string | null => (c.kind === 'only' && c.ids.length === 1 ? (c.ids[0] ?? null) : null)

/** The same choice in its simplest form for these people: everyone, or the shorter of "only" and "except". */
export function normalizeChoice(c: PeopleChoice, all: readonly string[]): PeopleChoice {
  if (c.kind === 'all' || all.length === 0) return c
  const chosen = c.kind === 'only' ? all.filter((id) => c.ids.includes(id)) : all.filter((id) => !c.ids.includes(id))
  if (chosen.length === all.length) return ALL_PEOPLE
  const left = all.filter((id) => !chosen.includes(id))
  return chosen.length <= left.length ? { kind: 'only', ids: chosen } : { kind: 'except', ids: left }
}

/** Ticks or unticks one person. */
export function togglePerson(c: PeopleChoice, id: string, all: readonly string[]): PeopleChoice {
  const on = includesPerson(c, id)
  const chosen = all.filter((x) => (x === id ? !on : includesPerson(c, x)))
  return normalizeChoice({ kind: 'only', ids: chosen }, all)
}

const list = (v: string | null) => (v ?? '').split(',').filter((x) => ID.test(x))

/** Nobody chosen, in the address (so Clear survives a reload). */
const NOBODY = 'none'

/** From the address: `person=a,b` keeps only those (`none`: nobody), `except=a,b` everyone but them. */
export function parsePeople(only: string | null, except: string | null): PeopleChoice {
  if (only === NOBODY) return { kind: 'only', ids: [] }
  const o = list(only)
  if (o.length) return { kind: 'only', ids: o }
  const e = list(except)
  if (e.length) return { kind: 'except', ids: e }
  return ALL_PEOPLE
}

export function peopleParams(c: PeopleChoice): { only: string | null; except: string | null } {
  if (c.kind === 'only') return { only: c.ids.join(',') || NOBODY, except: null }
  if (c.kind === 'except') return { only: null, except: c.ids.join(',') || null }
  return { only: null, except: null }
}

/** The trigger's words: a text key and its values ("All people", "Sam", "Everyone except Test", "3 people", "Nobody"). */
export function peopleSummary(c: PeopleChoice, name: (id: string) => string | undefined): { key: string; p1?: string; count?: number } {
  if (c.kind === 'all') return { key: 'web_admin_kit_people_all' }
  if (c.kind === 'only') {
    if (c.ids.length === 0) return { key: 'web_admin_kit_people_none' }
    if (c.ids.length === 1) return { key: 'web_admin_kit_people_one', p1: name(c.ids[0]!) ?? '…' }
    return { key: 'web_admin_kit_people_some', count: c.ids.length }
  }
  if (c.ids.length === 1) return { key: 'web_admin_kit_people_except_one', p1: name(c.ids[0]!) ?? '…' }
  return { key: 'web_admin_kit_people_except_some', count: c.ids.length }
}
