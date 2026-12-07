// Tests for the Playback pages' logic: settings shown per hardware acceleration, decodable codecs, widths and the summary line.
import { describe, expect, it } from 'vitest'
import { codecsFor, hwType, parseWidths, shown, summaryParts } from './playbackModel'

describe('playback model', () => {
  it('shows each setting only for the accelerations it applies to, as the stock page does', () => {
    expect(shown('none')).toMatchObject({ decoding: false, hwEncoding: false, tonemapSwitch: false, tonemapValues: true, tonemapMode: false })
    expect(shown('nvenc')).toMatchObject({ decoding: true, nvdec: true, rext: true, depth10: true, vpp: false, tonemapSwitch: true })
    expect(shown('v4l2m2m')).toMatchObject({ decoding: true, depth10: false, tonemapSwitch: false, tonemapValues: false })
    expect(shown('qsv')).toMatchObject({ qsvDevice: true, systemNative: true, lowPower: true, vpp: true })
  })
  it('lists the codecs an acceleration decodes; an unknown type counts as none', () => {
    expect(codecsFor('v4l2m2m').map((c) => c.id)).toEqual(['h264'])
    expect(codecsFor('nvenc').map((c) => c.id)).toEqual(['h264', 'hevc', 'mpeg2video', 'mpeg4', 'vc1', 'vp8', 'vp9', 'av1'])
    expect(hwType({ HardwareAccelerationType: 'something' as never })).toBe('none')
  })
  it('reads a width list leniently', () => {
    expect(parseWidths('320, 480,,640 x 480')).toEqual([320, 480, 640])
    expect(parseWidths('')).toEqual([])
  })
  it('sums up the transcoding settings', () => {
    expect(summaryParts({ HardwareAccelerationType: 'nvenc', AllowHevcEncoding: true, EnableThrottling: true, EnableSegmentDeletion: true, SegmentKeepSeconds: 30 }).map((p) => p.key)).toEqual([
      'web_admin_playback_sum_hw',
      'web_admin_playback_sum_hevc',
      'web_admin_playback_sum_throttle_on',
      'web_admin_playback_sum_segments',
    ])
  })
})
