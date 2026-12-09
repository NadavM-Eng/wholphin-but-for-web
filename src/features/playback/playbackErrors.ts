import type { TFunction } from 'i18next'
import type { PlaybackError } from './engine'

/** User-facing message for an engine error. */
export function playbackErrorText(t: TFunction, e: PlaybackError): string {
  switch (e.kind) {
    case 'server-error':
      return t('web_playback_error_server', { p1: e.code })
    case 'no-media-sources':
      return t('web_playback_error_no_sources')
    case 'no-url':
      return t('web_playback_error_no_url')
    case 'no-method':
      return t('web_playback_error_no_method')
    case 'unsupported-browser':
      return t('web_playback_error_browser')
    case 'load-failed':
      return t('web_playback_error_load', { p1: e.detail ?? '' })
    case 'unavailable':
      return t('web_playback_unavailable')
    case 'timeout':
      return t('web_playback_error_timeout')
    default:
      return t('web_playback_error_failed')
  }
}

/** The detail line under the message, left out when the message already quotes it ('load-failed'). */
export function playbackErrorDetail(message: string, e: PlaybackError): string | undefined {
  return e.detail && !message.includes(e.detail) ? e.detail : undefined
}

/**
 * The title is not on the server any more (the item or its file is gone) or the server has no source for it: a calm
 * notice with Back instead of the red error screen, since retrying cannot help.
 */
export function isUnavailable(e: PlaybackError): boolean {
  return e.kind === 'unavailable' || e.kind === 'no-media-sources'
}

/** `?req=movie:123` / `?req=tv:456` from `nav.play(id, { req })`: where "Request it" leads (the Seerr page). */
export function requestHintFrom(value: string | null): { type: 'movie' | 'tv'; tmdbId: number } | null {
  const m = /^(movie|tv):(\d{1,10})$/.exec(value ?? '')
  if (!m) return null
  const tmdbId = Number(m[2])
  return tmdbId > 0 ? { type: m[1] as 'movie' | 'tv', tmdbId } : null
}

/**
 * "Play with transcoding" on the error screen: only while a lighter play method is still allowed, the browser can
 * play HLS at all, and the entry itself loaded (a failed GET /Items never reached a play method).
 */
export function canRetryWithTranscoding(e: PlaybackError, itemLoaded: boolean, allowDirectPlay: boolean, allowDirectStream: boolean): boolean {
  return itemLoaded && (allowDirectPlay || allowDirectStream) && e.kind !== 'unsupported-browser'
}
