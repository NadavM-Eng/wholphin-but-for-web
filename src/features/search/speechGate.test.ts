import { describe, expect, it } from 'vitest'
import { GATE, SpeechGate, type GateEvent } from './speechGate'

const FRAME_MS = 40

/** Feeds a loudness per frame; returns the events with their times. */
function run(levels: number[], gate = new SpeechGate()): Array<[number, GateEvent]> {
  const out: Array<[number, GateEvent]> = []
  levels.forEach((rms, i) => {
    const t = (i + 1) * FRAME_MS
    const e = gate.feed(rms, t)
    if (e) out.push([t, e])
  })
  return out
}
const frames = (ms: number, rms: number) => Array<number>(Math.round(ms / FRAME_MS)).fill(rms)

describe('SpeechGate', () => {
  it('finds a phrase between quiet stretches and ends it after a second of quiet', () => {
    const events = run([...frames(600, 0.002), ...frames(900, 0.08), ...frames(1200, 0.002)])
    expect(events.map(([, e]) => e)).toEqual(['speech-start', 'speech-end'])
    const [[start], [end]] = events
    expect(start).toBeGreaterThan(600)
    expect(end - 1500).toBeGreaterThanOrEqual(GATE.endSilenceMs - FRAME_MS)
  })
  it('ignores a single click', () => {
    expect(run([...frames(400, 0.002), 0.5, ...frames(400, 0.002)])).toEqual([])
  })
  it('reports nothing heard after the no-speech time', () => {
    const events = run(frames(GATE.noSpeechMs + 200, 0.003))
    expect(events).toEqual([[GATE.noSpeechMs, 'no-speech']])
  })
  it('cuts a phrase that never stops at the maximum length', () => {
    const events = run([...frames(400, 0.002), ...frames(GATE.maxMs, 0.08)])
    expect(events.map(([, e]) => e)).toEqual(['speech-start', 'max-length'])
  })
  it('raises the threshold in a noisy room, but not above a speaking voice', () => {
    // steady noise at 0.02 is not speech
    expect(run([...frames(1000, 0.02)])).toEqual([])
    // a viewer already talking during the first frames is still heard
    const events = run([...frames(1500, 0.06), ...frames(1100, 0.001)])
    expect(events.map(([, e]) => e)).toEqual(['speech-start', 'speech-end'])
  })
})
