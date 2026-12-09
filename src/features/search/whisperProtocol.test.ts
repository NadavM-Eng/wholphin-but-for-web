import { describe, expect, it } from 'vitest'
import { cleanTranscript } from './whisperProtocol'

describe('cleanTranscript', () => {
  it('drops the closing punctuation Whisper adds, keeping the words', () => {
    expect(cleanTranscript(' Spring.')).toBe('Spring')
    expect(cleanTranscript('Big Buck Bunny!? ')).toBe('Big Buck Bunny')
    expect(cleanTranscript('מלחמת הכוכבים?')).toBe('מלחמת הכוכבים')
    expect(cleanTranscript('Mr. Robot')).toBe('Mr. Robot')
    expect(cleanTranscript('...')).toBe('')
  })
})
