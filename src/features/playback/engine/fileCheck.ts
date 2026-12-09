// Asks the server for the first byte of a title's file, to tell "the file is gone from the server" from any other playback failure.
//
// A title whose file was deleted stays listed until the library is scanned again: the item and PlaybackInfo still
// answer normally (Jellyfin 10.11), and only the file itself fails (the direct stream 404, every HLS segment 500).
// One ranged GET of the file settles it in milliseconds.
import type { MediaSourceInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { directStreamUrl } from '../../../api/playback/urls'

export type FileState = 'present' | 'missing' | 'unknown'

const CHECK_TIMEOUT_MS = 8_000

/** 404/410 = the file is gone; 200/206 = it is there; anything else (401, 403, 5xx) says nothing about the file. */
export function fileStateOf(status: number): FileState {
  if (status === 404 || status === 410) return 'missing'
  if (status === 200 || status === 206) return 'present'
  return 'unknown'
}

/** Only a file on the server's own disk can be checked this way (not a remote URL, a live stream or a channel). */
export function canCheckFile(source: MediaSourceInfo | null | undefined): source is MediaSourceInfo {
  return !!source && !source.IsRemote && !source.LiveStreamId && (source.Protocol ?? 'File') === 'File'
}

export async function checkFile(baseUrl: string, token: string | null, itemId: string, source: MediaSourceInfo): Promise<FileState> {
  if (!canCheckFile(source)) return 'unknown'
  const url = directStreamUrl(baseUrl, { itemId, mediaSourceId: source.Id, liveStreamId: null, eTag: null, playSessionId: null }, token)
  try {
    const res = await fetch(url, { headers: { Range: 'bytes=0-0' }, cache: 'no-store', signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) })
    void res.body?.cancel().catch(() => undefined)
    return fileStateOf(res.status)
  } catch {
    return 'unknown'
  }
}
