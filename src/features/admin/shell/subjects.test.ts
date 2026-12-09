// Tests for the admin subject list: shipped flags, path matching and the nav.admin builders.
import { describe, expect, it } from 'vitest'
import { nav } from '../../../app/nav'
import { isShipped, shippedSubjects, SUBJECTS, subjectForPath, type Subject } from './subjects'

describe('subjects', () => {
  it('ships the subjects whose pages are built', () => {
    expect(shippedSubjects().map((s) => s.id)).toEqual(['overview', 'server', 'users', 'libraries', 'playback', 'devices', 'statistics', 'plugins', 'maintenance', 'livetv', 'network'])
    expect(isShipped('overview')).toBe(true)
    expect(isShipped('plugins')).toBe(true)
  })

  it('has Overview and ten subjects, each with a distinct path and label', () => {
    expect(SUBJECTS).toHaveLength(11)
    expect(new Set(SUBJECTS.map((s) => s.path)).size).toBe(11)
    expect(new Set(SUBJECTS.map((s) => s.labelKey)).size).toBe(11)
  })

  it('maps every admin path to its subject', () => {
    const id = (p: string) => subjectForPath(p)?.id
    expect(id('/admin')).toBe('overview')
    expect(id('/admin/')).toBe('overview')
    expect(id(nav.admin.user('abc'))).toBe('users')
    expect(id(nav.admin.libraryDefaults())).toBe('libraries')
    expect(id(nav.admin.transcoding())).toBe('playback')
    expect(id(nav.admin.activity())).toBe('devices')
    expect(id(nav.admin.devices())).toBe('devices')
    expect(id(nav.admin.pluginSettings('p'))).toBe('plugins')
    expect(id(nav.admin.logViewer('a.log'))).toBe('maintenance')
    expect(id(nav.admin.tasks())).toBe('maintenance')
    expect(id('/admin/networking')).toBeUndefined()
    expect(id('/settings')).toBeUndefined()
  })

  it('works on a custom list', () => {
    const list: Subject[] = [{ id: 'server', path: '/admin/server', labelKey: 'k', shipped: true }]
    expect(shippedSubjects(list)).toHaveLength(1)
    expect(isShipped('server', list)).toBe(true)
    expect(subjectForPath('/admin/server', list)?.id).toBe('server')
  })
})

describe('nav.admin', () => {
  it('encodes ids', () => {
    expect(nav.admin.user('a b')).toBe('/admin/users/a%20b')
    expect(nav.admin.pluginInstall('guid')).toBe('/admin/plugins/catalog/guid')
    expect(nav.admin.plugin('x')).toBe('/admin/plugins/x')
    expect(nav.admin.logViewer('log 1.txt')).toBe('/admin/maintenance/logs/log%201.txt')
  })
})
