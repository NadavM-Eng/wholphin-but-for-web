// The Playback pages' pure logic: which encoding settings apply to which hardware acceleration (as the stock dashboard decides), the codecs each one can decode, the transcoding summary line, and the width list of trickplay pictures.
import type { EncodingOptions } from '@jellyfin/sdk/lib/generated-client/models'

export const HW_TYPES = ['none', 'amf', 'qsv', 'nvenc', 'vaapi', 'rkmpp', 'videotoolbox', 'v4l2m2m'] as const
export type HwType = (typeof HW_TYPES)[number]

/** The names the server's own pages give them (not translated upstream either). */
export const HW_NAMES: Record<HwType, string | null> = {
  none: null,
  amf: 'AMD AMF',
  qsv: 'Intel Quick Sync (QSV)',
  nvenc: 'Nvidia NVENC',
  vaapi: 'VA-API',
  rkmpp: 'Rockchip MPP',
  videotoolbox: 'Apple VideoToolbox',
  v4l2m2m: 'Video4Linux2',
}

/** jellyfin-web features/playback/constants/codecs.ts: which acceleration can decode which codec. */
export const CODECS: readonly { id: string; name: string; on: readonly HwType[] }[] = [
  { id: 'h264', name: 'H.264', on: ['amf', 'nvenc', 'qsv', 'vaapi', 'rkmpp', 'videotoolbox', 'v4l2m2m'] },
  { id: 'hevc', name: 'HEVC', on: ['amf', 'nvenc', 'qsv', 'vaapi', 'rkmpp', 'videotoolbox'] },
  { id: 'mpeg1video', name: 'MPEG1', on: ['rkmpp'] },
  { id: 'mpeg2video', name: 'MPEG2', on: ['amf', 'nvenc', 'qsv', 'vaapi', 'rkmpp'] },
  { id: 'mpeg4', name: 'MPEG4', on: ['nvenc', 'rkmpp'] },
  { id: 'vc1', name: 'VC1', on: ['amf', 'nvenc', 'qsv', 'vaapi'] },
  { id: 'vp8', name: 'VP8', on: ['nvenc', 'qsv', 'vaapi', 'rkmpp', 'videotoolbox'] },
  { id: 'vp9', name: 'VP9', on: ['amf', 'nvenc', 'qsv', 'vaapi', 'rkmpp', 'videotoolbox'] },
  { id: 'av1', name: 'AV1', on: ['amf', 'nvenc', 'qsv', 'vaapi', 'rkmpp', 'videotoolbox'] },
]

export const hwType = (enc: Pick<EncodingOptions, 'HardwareAccelerationType'>): HwType =>
  (HW_TYPES as readonly string[]).includes(enc.HardwareAccelerationType ?? '') ? (enc.HardwareAccelerationType as HwType) : 'none'

export const codecsFor = (type: HwType) => CODECS.filter((c) => c.on.includes(type))

const among = (type: HwType, list: readonly HwType[]) => list.includes(type)
const SELECTED: readonly HwType[] = ['amf', 'nvenc', 'qsv', 'vaapi', 'rkmpp', 'videotoolbox']

/** Which settings the stock transcoding page shows for this acceleration (routes/playback/transcoding.tsx). */
export function shown(type: HwType) {
  const hwa = type !== 'none'
  const sel = among(type, SELECTED)
  return {
    vaapiDevice: type === 'vaapi',
    qsvDevice: type === 'qsv',
    decoding: hwa,
    depth10: among(type, ['amf', 'nvenc', 'qsv', 'vaapi', 'rkmpp']),
    rext: among(type, ['nvenc', 'qsv', 'vaapi']),
    nvdec: type === 'nvenc',
    systemNative: type === 'qsv',
    hwEncoding: hwa,
    lowPower: among(type, ['qsv', 'vaapi']),
    vpp: among(type, ['qsv', 'vaapi']),
    videoToolboxTonemap: type === 'videotoolbox',
    tonemapSwitch: sel,
    /** The algorithm, range, desaturation, peak and parameter: software tone mapping too. */
    tonemapValues: type === 'none' || sel,
    tonemapMode: sel,
  }
}

/** The thread choices: Auto (-1), 1 to 16, Maximum (0). */
export const THREAD_CHOICES: readonly number[] = [-1, ...Array.from({ length: 16 }, (_, i) => i + 1), 0]

/** "320,480 , 640" → [320, 480, 640]; anything that is not a positive whole number is dropped, repeats too. */
export function parseWidths(text: string): number[] {
  const out: number[] = []
  for (const part of text.split(/[\s,]+/)) {
    if (!/^\d+$/.test(part)) continue
    const n = Number(part)
    if (n > 0 && !out.includes(n)) out.push(n)
  }
  return out
}

export const formatWidths = (list: readonly number[] | null | undefined) => (list ?? []).join(', ')

/** Parts of the transcoding summary on the Playback page, as text keys and values. */
export function summaryParts(enc: EncodingOptions): { key: string; p1?: string | number }[] {
  const type = hwType(enc)
  const out: { key: string; p1?: string | number }[] = [type === 'none' ? { key: 'web_admin_playback_sum_software' } : { key: 'web_admin_playback_sum_hw', p1: HW_NAMES[type] ?? type }]
  if (enc.AllowHevcEncoding) out.push({ key: 'web_admin_playback_sum_hevc' })
  if (enc.AllowAv1Encoding) out.push({ key: 'web_admin_playback_sum_av1' })
  out.push({ key: enc.EnableThrottling ? 'web_admin_playback_sum_throttle_on' : 'web_admin_playback_sum_throttle_off' })
  if (enc.EnableSegmentDeletion) out.push({ key: 'web_admin_playback_sum_segments', p1: enc.SegmentKeepSeconds ?? 0 })
  return out
}
