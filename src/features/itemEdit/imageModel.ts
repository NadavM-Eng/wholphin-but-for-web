// Which kinds of picture the editor offers for each kind of title, which kinds keep an order, and how pictures are grouped and moved.
import type { ImageInfo, ImageType } from '@jellyfin/sdk/lib/generated-client/models'

const ALL: readonly ImageType[] = ['Primary', 'Backdrop', 'Logo', 'Thumb', 'Banner', 'Art', 'Disc', 'Box', 'BoxRear', 'Menu', 'Screenshot']

const BY_KIND: Record<string, readonly ImageType[]> = {
  Person: ['Primary'],
  Genre: ['Primary', 'Backdrop', 'Thumb'],
  MusicGenre: ['Primary', 'Backdrop', 'Thumb'],
  Studio: ['Primary', 'Backdrop', 'Thumb', 'Logo'],
  Episode: ['Primary', 'Thumb', 'Logo'],
  Season: ['Primary', 'Backdrop', 'Logo', 'Thumb', 'Banner', 'Art'],
  Photo: ['Primary'],
  Audio: ['Primary', 'Backdrop'],
  MusicAlbum: ['Primary', 'Backdrop', 'Logo', 'Thumb', 'Banner', 'Art', 'Disc'],
  MusicArtist: ['Primary', 'Backdrop', 'Logo', 'Thumb', 'Banner', 'Art'],
  Series: ['Primary', 'Backdrop', 'Logo', 'Thumb', 'Banner', 'Art'],
  BoxSet: ['Primary', 'Backdrop', 'Logo', 'Thumb', 'Banner', 'Art', 'Disc'],
  Movie: ALL,
  MusicVideo: ALL,
  Video: ALL,
  Trailer: ALL,
}

/** The kinds of picture to show for a title: the usual ones for its kind, plus any kind it already has. */
export function imageTypesFor(itemType: string | null | undefined, present: readonly ImageInfo[]): ImageType[] {
  const base = BY_KIND[itemType ?? ''] ?? ALL.slice(0, 7)
  const out: ImageType[] = [...base]
  for (const p of present) if (p.ImageType && !out.includes(p.ImageType)) out.push(p.ImageType)
  return out
}

/** Kinds that can hold several pictures in an order the person can change. */
export function keepsOrder(type: ImageType): boolean {
  return type === 'Backdrop' || type === 'Screenshot'
}

export function imagesOfType(infos: readonly ImageInfo[], type: ImageType): ImageInfo[] {
  return infos.filter((i) => i.ImageType === type).sort((a, b) => (a.ImageIndex ?? 0) - (b.ImageIndex ?? 0))
}

/** Where a picture goes when moved one place earlier (-1) or later (1) among `count`; null at the ends. */
export function movedIndex(index: number, step: -1 | 1, count: number): number | null {
  const next = index + step
  return next < 0 || next >= count ? null : next
}

export function sizeLabel(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
