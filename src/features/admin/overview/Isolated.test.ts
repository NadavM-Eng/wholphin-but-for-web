// Tests of the address splitting that keeps IPs left-to-right inside a server text.
import { describe, expect, it } from 'vitest'
import { splitAddresses } from './Isolated'

describe('splitAddresses', () => {
  it('puts every IPv4 and IPv6 address at an odd position', () => {
    expect(splitAddresses('IP address: 192.168.0.1 ok')).toEqual(['IP address: ', '192.168.0.1', ' ok'])
    expect(splitAddresses('from 2001:db8:0:1:2:3 now')[1]).toBe('2001:db8:0:1:2:3')
  })
  it('leaves text without an address whole', () => {
    expect(splitAddresses('no address here')).toEqual(['no address here'])
  })
})
