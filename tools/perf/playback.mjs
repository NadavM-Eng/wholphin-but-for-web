// Playback benchmark on the throwaway server: a few seconds each of direct play, a server transcode and styled (ASS) subtitles, measuring browser CPU/GPU/memory, frames, network rate and the server's cost; every session is stopped afterwards.
//   node tools/perf/playback.mjs [seconds=15]
import { APP, launchEdgeWithPid, signIn, signedInContext, startSampler, trafficRecorder, jf, save, stats, sleep, OUT } from './lib.mjs'
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const SECONDS = Number(process.argv[2] ?? 15)
const CONTAINER = 'wholphin-web-test-jellyfin'
const ids = JSON.parse(readFileSync(path.join(OUT, 'ids.json'), 'utf8'))
const zoo = (name) => ids.zoo.find((z) => z.name === name).id
const norm = (id) => id.replace(/-/g, '').toLowerCase()

const sess = await signIn('user')
const admin = await signIn('admin')

// styled subtitles: the ASS track of "Multi Track Showcase"
const showcase = zoo('Multi Track Showcase')
const scItem = await jf(sess, `/Users/${sess.user.Id}/Items/${showcase}`)
const assIndex = scItem.MediaSources[0].MediaStreams.find((s) => s.Type === 'Subtitle' && s.Codec === 'ass').Index

const CASES = [
  { key: 'direct', title: 'Direct play (H.264/AAC MP4)', id: zoo('H.264 AAC Baseline') },
  { key: 'transcode', title: 'Server transcode (MPEG-4 ASP AVI)', id: zoo('MPEG-4 ASP AVI') },
  { key: 'ass', title: 'Styled ASS subtitles (MKV, H.264)', id: showcase, subtitle: assIndex },
]

/** docker stats of the test server's container every ~2 s (CPU % where 100 = one core, memory, network I/O). */
function dockerSampler() {
  const rows = []
  let on = true
  const t0 = Date.now()
  const loop = async () => {
    while (on) {
      const line = await new Promise((r) =>
        execFile('docker', ['stats', '--no-stream', '--format', '{{.CPUPerc}};{{.MemUsage}};{{.NetIO}}', CONTAINER], { windowsHide: true }, (e, out) => r(e ? '' : out.trim())),
      )
      if (line) {
        const [cpu, mem] = line.split(';')
        const used = mem.split('/')[0]
        rows.push({ t: (Date.now() - t0) / 1000, cpu: parseFloat(cpu), memMB: parseFloat(used) * (/GiB/.test(used) ? 1024 : 1) })
      }
    }
  }
  const p = loop()
  return { rows, stop: async () => ((on = false), await p, rows) }
}

async function serverSessions() {
  const all = await jf(admin, '/Sessions?activeWithinSeconds=60')
  return all
    .filter((s) => s.DeviceId?.startsWith('wholphin-perf') && s.NowPlayingItem)
    .map((s) => ({ device: s.DeviceId, item: s.NowPlayingItem?.Name, playMethod: s.PlayState?.PlayMethod, transcoding: s.TranscodingInfo ?? null, playSessionId: s.PlayState?.PlaySessionId }))
}

const results = []
// server at rest first
{
  const d = dockerSampler()
  await sleep(12000)
  const rows = await d.stop()
  results.push({ key: 'server-idle', docker: { cpu: stats(rows.map((r) => r.cpu)), memMB: stats(rows.map((r) => r.memMB)) } })
}

for (const c of CASES) {
  const { browser, pid } = await launchEdgeWithPid()
  const ctx = await signedInContext(browser, sess)
  if (c.subtitle != null) {
    const key = `wholphin.playbackChoices.v1.${norm(sess.serverInfo.Id)}:${norm(sess.user.Id)}`
    const row = { itemId: norm(c.id), sourceId: norm(c.id), audioIndex: -1, subtitleIndex: c.subtitle, updated: Date.now() }
    await ctx.addInitScript(({ key, row }) => {
      try {
        const doc = JSON.parse(localStorage.getItem(key) ?? 'null') ?? { items: {}, stc: {}, delays: {} }
        doc.items = { ...doc.items, [row.itemId]: row }
        localStorage.setItem(key, JSON.stringify(doc))
      } catch {}
    }, { key, row })
  }
  const page = await ctx.newPage()
  const rec = await trafficRecorder(page)
  await rec.cdp.send('Performance.enable')
  const out = { key: c.key, title: c.title }
  try {
    const t0 = Date.now()
    await page.goto(`${APP}/play/${c.id}`, { waitUntil: 'commit' })
    await page.waitForFunction(() => {
      const v = document.querySelector('video')
      return v && v.currentTime > 0.5 && !v.paused
    }, null, { timeout: 30000 })
    out.startMs = Date.now() - t0
    out.hwDecodeHint = await page.evaluate(async () => {
      const q = await navigator.mediaCapabilities.decodingInfo({ type: 'media-source', video: { contentType: 'video/mp4; codecs="avc1.640028"', width: 1920, height: 1080, bitrate: 8e6, framerate: 30 } })
      return { smooth: q.smooth, powerEfficient: q.powerEfficient }
    })
    const v0 = await page.evaluate(() => {
      const v = document.querySelector('video')
      const q = v.getVideoPlaybackQuality()
      return { t: v.currentTime, total: q.totalVideoFrames, dropped: q.droppedVideoFrames, w: v.videoWidth, h: v.videoHeight, src: v.currentSrc.startsWith('blob:') ? 'MSE (hls.js)' : 'file URL' }
    })
    const bytes0 = rec.rx.bytes
    const sampler = startSampler(pid, `play-${c.key}`)
    const docker = dockerSampler()
    await sleep(3000)
    out.server = await serverSessions()
    await sleep(SECONDS * 1000 - 3000)
    const rows = await sampler.stop()
    const drows = await docker.stop()
    const bytes1 = rec.rx.bytes
    const v1 = await page.evaluate(() => {
      const v = document.querySelector('video')
      const q = v.getVideoPlaybackQuality()
      return { t: v.currentTime, total: q.totalVideoFrames, dropped: q.droppedVideoFrames }
    })
    const m = Object.fromEntries((await rec.cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]))
    out.subtitleLayer = await page.evaluate(() => ({ canvas: document.querySelectorAll('canvas').length, workers: performance.getEntriesByType('resource').filter((e) => /jassub|worker|wasm/i.test(e.name)).map((e) => e.name.split('/').pop()) }))
    Object.assign(out, {
      video: { ...v0, played: +(v1.t - v0.t).toFixed(2), frames: v1.total - v0.total, dropped: v1.dropped - v0.dropped },
      netMbit: +(((bytes1 - bytes0) * 8) / 1e6 / ((v1.t - v0.t) || SECONDS)).toFixed(2),
      heapMB: +(m.JSHeapUsedSize / 1048576).toFixed(1),
      browser: Object.fromEntries(['cpu_cores', 'ws_mb', 'priv_mb', 'gpu_3d', 'gpu_vdec', 'gpu_vproc', 'gpu_copy', 'gpu_ded_mb'].map((k) => [k, stats(rows.slice(1).map((r) => r[k]))])),
      docker: { cpu: stats(drows.map((r) => r.cpu)), memMB: stats(drows.map((r) => r.memMB)) },
    })
    await page.screenshot({ path: path.join(OUT, 'shots', `play-${c.key}.png`) })
  } catch (e) {
    out.error = String(e)
    await page.screenshot({ path: path.join(OUT, 'shots', `play-${c.key}-error.png`) }).catch(() => {})
  } finally {
    // leave the player the way a person does (Back), so the app reports "stopped" and the server ends any transcode
    await page.goBack().catch(() => {})
    await sleep(2500)
    await browser.close()
    await sleep(1500)
    // belt and braces: no session of ours may keep transcoding
    for (const s of await serverSessions().catch(() => [])) {
      if (s.transcoding) await jf(admin, `/Videos/ActiveEncodings?deviceId=${encodeURIComponent(s.device)}&playSessionId=${s.playSessionId}`, { method: 'DELETE' }).catch(() => {})
    }
    out.afterStop = await serverSessions().catch((e) => String(e))
  }
  results.push(out)
  console.log(JSON.stringify(out, null, 1).slice(0, 3000))
}
save('playback.json', { when: new Date().toISOString(), seconds: SECONDS, results })
