// Tests for counting the devices a person used: the device list cut to their sign-ins, not the devices they may use.
import { describe, expect, it } from 'vitest'
import { devicesUsedBy } from './users'

describe('devicesUsedBy', () => {
  it('keeps the rows whose last sign-in is the person, whatever the id spelling', () => {
    const list = [
      { Id: 'tv', LastUserId: 'A1B2C3D4-0000-0000-0000-000000000001' },
      { Id: 'phone', LastUserId: 'a1b2c3d4000000000000000000000001' },
      { Id: 'laptop', LastUserId: 'ffffffff000000000000000000000002' },
      { Id: 'old', LastUserId: null },
    ]
    expect(devicesUsedBy(list, 'a1b2c3d4000000000000000000000001').map((d) => d.Id)).toEqual(['tv', 'phone'])
    expect(devicesUsedBy(list, 'nobody')).toEqual([])
  })
})
