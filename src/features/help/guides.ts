// The Help guides (guides.json: order, icons, steps with their picture, sentence and tap spot) and their pictures per language (shots.gen.json, made by tools/help/shots.mjs).
import data from './guides.json'
import manifest from './shots.gen.json'
import type { HelpIconName } from './HelpIcon'

export interface GuideStep {
  /** The picture: a key of shots.gen.json. */
  shot: string
  /** The sentence (a `web_help_` key in texts/<lang>.json; may hold <bdi>…</bdi>). */
  text: string
  /** Guide 3 says where each step happens. */
  device?: 'tv' | 'phone'
  /** The designer's "Show me where" applies (the real screen exists for this person now). */
  showMe?: boolean
  /** An extra card shown only when it applies, with its own label instead of the step counter. */
  when?: 'fromSignIn' | 'noRequestAccess'
  label?: string
}

export interface Guide {
  id: string
  icon: HelpIconName
  title: string
  steps: readonly GuideStep[]
  /** Listed as "coming soon" until this feature lands. */
  waitsFor?: string
  /** The person still sees the app in the other language: the pictures show it (guide 6). */
  otherLanguage?: boolean
}

export const GUIDES: readonly Guide[] = data.guides as Guide[]

export const guideById = (id: string | undefined): Guide | undefined => GUIDES.find((g) => g.id === id)

/** What decides whether an extra card shows. */
export interface StepContext {
  fromSignIn: boolean
  /** Unknown until the request feature tells; the card shows then (it says "if you see…"). */
  noRequestAccess?: boolean
}

/** The steps a person sees: extra cards only when they apply. */
export function visibleSteps(guide: Guide, ctx: StepContext): GuideStep[] {
  return guide.steps.filter((s) => !s.when || (s.when === 'fromSignIn' ? ctx.fromSignIn : ctx.noRequestAccess !== false))
}

/** A rectangle as fractions of the picture (0..1), measured from the picture's left edge in every language. */
export interface Spot {
  x: number
  y: number
  w: number
  h: number
}

export interface ShotInfo {
  /** file name inside shots/<lang>/ */
  file: string
  /** picture size in pixels */
  width: number
  height: number
  /** where to tap, or null for a step that only shows the screen */
  spot: Spot | null
}

type Manifest = Record<string, Record<string, ShotInfo>>
const MANIFEST = manifest as Manifest

// the pictures as built asset URLs, keyed "<lang>/<file>"
const FILES = import.meta.glob<string>('./shots/*/*.{jpg,png}', { query: '?url', import: 'default', eager: true })
const URLS = new Map(Object.entries(FILES).map(([path, url]) => [path.replace(/^\.\/shots\//, ''), url]))

const baseOf = (language: string) => language.split('-')[0]!.toLowerCase()

/** The language a guide's pictures are in: the page's, or for guide 6 the other one (Hebrew <-> English). */
export function pictureLanguage(guide: Guide, language: string): string {
  const base = baseOf(language)
  if (!guide.otherLanguage) return base
  return base === 'he' ? 'en' : 'he'
}

/** The picture of a step in `lang` (else English), with its URL, or null when none was made yet. */
export function shotFor(shot: string, lang: string): (ShotInfo & { url: string; lang: string }) | null {
  for (const l of [...new Set([baseOf(lang), 'en'])]) {
    const info = MANIFEST[l]?.[shot]
    const url = info ? URLS.get(`${l}/${info.file}`) : undefined
    if (info && url) return { ...info, url, lang: l }
  }
  return null
}

/** A guide opens when it waits for nothing and every step it can show has its picture. */
export function guideReady(guide: Guide, language: string): boolean {
  if (guide.waitsFor) return false
  const lang = pictureLanguage(guide, language)
  return guide.steps.every((s) => shotFor(s.shot, lang) != null)
}
