// Unit tests for the folder picker's path helpers.
import { describe, expect, it } from 'vitest'
import { folderChoices, parentOf } from './folderPath'

describe('parentOf', () => {
  it('walks up POSIX paths', () => {
    expect(parentOf('/media/movies')).toBe('/media')
    expect(parentOf('/media/movies/')).toBe('/media')
    expect(parentOf('/media')).toBe('/')
    expect(parentOf('/')).toBeNull()
  })
  it('walks up Windows paths', () => {
    expect(parentOf('C:\\Media\\Movies')).toBe('C:\\Media')
    expect(parentOf('C:\\Media')).toBe('C:\\')
    expect(parentOf('C:\\')).toBeNull()
  })
  it('has no parent for empty input', () => {
    expect(parentOf('')).toBeNull()
  })
})

describe('folderChoices', () => {
  it('keeps folders and sorts them', () => {
    const out = folderChoices([
      { Name: 'b', Path: '/b', Type: 'Directory' },
      { Name: 'f.txt', Path: '/f.txt', Type: 'File' },
      { Name: 'A', Path: '/A', Type: 'Directory' },
    ])
    expect(out.map((e) => e.path)).toEqual(['/A', '/b'])
  })
})
