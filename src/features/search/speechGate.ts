// Decides from microphone loudness when the viewer starts and stops talking, for the on-device voice search
// (the browser's own recognizer does this itself).

export type GateEvent = 'speech-start' | 'speech-end' | 'no-speech' | 'max-length' | null

export const GATE = {
  /** Loudness (RMS of samples in -1..1) that counts as voice even in a quiet room. */
  minThreshold: 0.012,
  /** Voice is this many times louder than the room's noise, measured over the first frames. */
  overNoise: 3,
  /** Upper bound of the threshold, for a viewer who starts talking at once (their voice is then the "noise"). */
  maxThreshold: 0.04,
  /** Frames over the threshold in a row before it counts as speech (keeps clicks and bumps out). */
  startFrames: 3,
  /** Quiet after speech that ends the phrase. */
  endSilenceMs: 1000,
  /** No speech by then: nothing was heard. */
  noSpeechMs: 6000,
  /** Longest phrase: recording stops here and what was said is transcribed (under the 8 s listening timeout). */
  maxMs: 7500,
} as const

/** Feed it one loudness value per audio frame; it reports the moment speech starts and ends. */
export class SpeechGate {
  private noise = 0
  private noiseFrames = 0
  private loud = 0
  private speaking = false
  private heard = false
  private quietSince = -1
  private done = false

  get speechHeard(): boolean {
    return this.heard
  }

  /** `rms` of the frame, `t` milliseconds since listening started. */
  feed(rms: number, t: number): GateEvent {
    if (this.done) return null
    // the room's noise level: the first 300 ms, before anyone could have started talking
    if (t < 300) {
      this.noise = (this.noise * this.noiseFrames + rms) / (this.noiseFrames + 1)
      this.noiseFrames++
    }
    const threshold = Math.min(GATE.maxThreshold, Math.max(GATE.minThreshold, this.noise * GATE.overNoise))
    if (t >= GATE.maxMs) {
      this.done = true
      return this.heard ? 'max-length' : 'no-speech'
    }
    if (!this.speaking) {
      this.loud = rms >= threshold ? this.loud + 1 : 0
      if (this.loud >= GATE.startFrames) {
        this.speaking = true
        this.heard = true
        this.quietSince = -1
        return 'speech-start'
      }
      if (!this.heard && t >= GATE.noSpeechMs) {
        this.done = true
        return 'no-speech'
      }
      return null
    }
    if (rms >= threshold) {
      this.quietSince = -1
      return null
    }
    if (this.quietSince < 0) this.quietSince = t
    if (t - this.quietSince >= GATE.endSilenceMs) {
      this.done = true
      return 'speech-end'
    }
    return null
  }
}
