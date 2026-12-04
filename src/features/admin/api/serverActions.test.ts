// Tests of how Restart and Shut down treat a connection the server drops before answering.
import { AxiosError, type AxiosResponse } from 'axios'
import { describe, expect, it } from 'vitest'
import { connectionDropped } from './serverActions'

describe('connectionDropped', () => {
  it('is true for a network error with no response', () => {
    expect(connectionDropped(new AxiosError('Network Error', 'ERR_NETWORK'))).toBe(true)
  })
  it('is false when the server answered, and for anything else', () => {
    const res = { status: 500 } as AxiosResponse
    expect(connectionDropped(new AxiosError('x', 'ERR_BAD_RESPONSE', undefined, undefined, res))).toBe(false)
    expect(connectionDropped(new Error('x'))).toBe(false)
    expect(connectionDropped(null)).toBe(false)
  })
})
