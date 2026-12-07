// Tests of the admin Live TV rules: the server's MD5 channel-id start, tuner and provider figures, the mapping draft, categories and Schedules Direct countries.
import { describe, expect, it } from 'vitest'
import type { ChannelMappingOptionsDto, ListingsProviderInfo, TunerHostInfo } from '@jellyfin/sdk/lib/generated-client/models'
import {
  channelIdPrefix,
  chooseMapping,
  fileChoices,
  isRecordingField,
  providerName,
  filterMappingRows,
  joinCategories,
  lastPart,
  mappedValue,
  mappingModel,
  mappingsToSave,
  matchedByName,
  sameMappings,
  sdCountries,
  splitCategories,
  splitChannelName,
  summarize,
  tunerAddress,
  unguidedIsWarning,
  type MappingReading,
} from './liveTvModel'
import { jellyfinMd5Guid, md5Hex } from './md5'

describe('md5', () => {
  it('matches the RFC 1321 test vectors', () => {
    expect(md5Hex('')).toBe('d41d8cd98f00b204e9800998ecf8427e')
    expect(md5Hex('abc')).toBe('900150983cd24fb0d6963f7d28e17f72')
    expect(md5Hex('message digest')).toBe('f96b697d7cb7938d525a2f31aaf161d0')
    expect(md5Hex('12345678901234567890123456789012345678901234567890123456789012345678901234567890')).toBe('57edf4a22be3c955ac49da2e2107b67a')
  })

  it("prints a string's MD5 as the server's Guid of its UTF-16 bytes", () => {
    // values from Node's crypto with the same byte order as .NET's Guid
    expect(jellyfinMd5Guid('https://iptv.example.com/basic.m3u')).toBe('ea47663185f524bbc9820c9308012bf3')
    expect(jellyfinMd5Guid('/config/test.m3u')).toBe('1aa9bd0dabede18e0e85d2e44006ae6b')
    expect(jellyfinMd5Guid('')).toBe('d98c1dd4008f04b2e9800998ecf8427e')
  })
})

const m3u = (id: string, url: string): TunerHostInfo => ({ Id: id, Type: 'm3u', Url: url, FriendlyName: id })
const hdhr = (id: string, ip: string): TunerHostInfo => ({ Id: id, Type: 'hdhomerun', Url: `http://${ip}`, FriendlyName: id })
const chId = (t: TunerHostInfo, n: number) => `${channelIdPrefix(t)}${String(n).padStart(64, '0')}`

describe('names and addresses', () => {
  it('splits the number off a tuner channel name', () => {
    expect(splitChannelName('101 Test News 24')).toEqual({ number: '101', name: 'Test News 24' })
    expect(splitChannelName('4.1 Local')).toEqual({ number: '4.1', name: 'Local' })
    expect(splitChannelName('Nature HD')).toEqual({ number: '', name: 'Nature HD' })
  })

  it('shows an HDHomeRun as its IP and a playlist as its address', () => {
    expect(tunerAddress(hdhr('a', '192.0.2.31'))).toBe('192.0.2.31')
    expect(tunerAddress(m3u('b', 'https://iptv.example.com/basic.m3u'))).toBe('https://iptv.example.com/basic.m3u')
    expect(lastPart('https://epg.example.com/epg/guide.xml?key=1')).toBe('guide.xml')
    expect(lastPart(String.raw`C:\tv\guide.xml`)).toBe('guide.xml')
  })

  it('reads and writes categories as the server page does', () => {
    expect(splitCategories(' movie | film ||')).toEqual(['movie', 'film'])
    expect(joinCategories(['movie', 'film'])).toBe('movie|film')
    expect(joinCategories(null)).toBe('')
  })
})

describe('summarize', () => {
  const basic = m3u('t1', 'https://iptv.example.com/basic.m3u')
  const sport = m3u('t2', 'https://iptv.example.com/sport.m3u')
  const old = m3u('t3', '/config/test.m3u')
  const all: ListingsProviderInfo = { Id: 'p1', Type: 'xmltv', EnableAllTuners: true }
  const reading = (channels: { id: string; guide?: string }[]): MappingReading => ({
    TunerChannels: channels.map((c) => ({ Id: c.id, Name: c.id, ProviderChannelId: c.guide ?? null })),
    ProviderChannels: [],
  })

  it('counts channels per tuner by their id start, and calls a read tuner without channels silent', () => {
    const r = reading([
      { id: chId(basic, 1), guide: 'a' },
      { id: chId(basic, 2) },
      { id: chId(sport, 1), guide: 'b' },
    ])
    const s = summarize([basic, sport, old], [all], new Map([['p1', r]]))
    expect(s.tuners.map((t) => [t.channels, t.state])).toEqual([
      [2, 'online'],
      [1, 'online'],
      [0, 'silent'],
    ])
    expect(s.offline).toBe(1)
    expect(s.providers[0]).toMatchObject({ mapped: 2, channels: 3 })
    expect(s).toMatchObject({ readChannels: 3, withGuide: 2, withoutGuide: 1, mapIn: 'p1', loading: false })
  })

  it('knows nothing of a tuner no provider reads, and waits for one being read', () => {
    const only: ListingsProviderInfo = { Id: 'p2', Type: 'xmltv', EnableAllTuners: false, EnabledTuners: ['t2'] }
    expect(summarize([basic, sport], [only], new Map([['p2', null]])).tuners.map((t) => t.state)).toEqual(['unknown', 'checking'])
    expect(summarize([basic, sport], [only], new Map<string, MappingReading>([['p2', 'failed']])).tuners.map((t) => t.state)).toEqual(['unknown', 'unknown'])
  })

  it('cannot split channels between two HDHomeRuns (their ids carry no tuner)', () => {
    const a = hdhr('h1', '192.0.2.31')
    const b = hdhr('h2', '192.0.2.32')
    const s = summarize([a, b], [all], new Map([['p1', reading([{ id: 'hdhr_101', guide: 'x' }])]]))
    expect(s.tuners.map((t) => [t.channels, t.state])).toEqual([
      [null, 'online'],
      [null, 'online'],
    ])
    const one = summarize([a], [all], new Map([['p1', reading([{ id: 'hdhr_101' }, { id: 'hdhr_102' }])]]))
    expect(one.tuners[0]).toMatchObject({ channels: 2, state: 'online' })
  })

  it('counts a channel with a guide in any provider once', () => {
    const second: ListingsProviderInfo = { Id: 'p2', Type: 'xmltv', EnableAllTuners: true }
    const s = summarize(
      [basic],
      [all, second],
      new Map([
        ['p1', reading([{ id: chId(basic, 1), guide: 'a' }, { id: chId(basic, 2) }])],
        ['p2', reading([{ id: chId(basic, 1) }, { id: chId(basic, 2) }])],
      ]),
    )
    expect(s).toMatchObject({ readChannels: 2, withGuide: 1, withoutGuide: 1 })
  })

  it('warns from a tenth of the channels without a guide', () => {
    expect(unguidedIsWarning(5, 84)).toBe(false)
    expect(unguidedIsWarning(72, 612)).toBe(true)
    expect(unguidedIsWarning(0, 0)).toBe(false)
  })
})

describe('mapping draft', () => {
  const basic = m3u('t1', 'https://iptv.example.com/basic.m3u')
  const options: ChannelMappingOptionsDto = {
    TunerChannels: [
      { Id: chId(basic, 1), Name: '104 Nature HD', ProviderChannelId: null },
      { Id: chId(basic, 2), Name: '211 Kids Zone', ProviderChannelId: 'kz' },
      { Id: chId(basic, 3), Name: '305 News 24 Int', ProviderChannelId: 'n24' },
    ],
    ProviderChannels: [
      { Name: 'Kids Zone', Id: 'kz' },
      { Name: 'News 24 International', Id: 'n24i' },
      { Name: 'News-24 Int', Id: 'n24' },
    ],
    // 305 was mapped by hand
    Mappings: [
      { Name: chId(basic, 3), Value: 'n24' },
      { Name: 'gone-channel', Value: 'x' },
    ],
    ProviderName: 'XmlTV',
  }
  const model = mappingModel(options, [basic])

  it('reads rows, the automatic match and the hand-made mappings', () => {
    expect(model.rows.map((r) => [r.number, r.name, r.auto, r.tunerId])).toEqual([
      ['104', 'Nature HD', null, 't1'],
      ['211', 'Kids Zone', 'kz', 't1'],
      // mapped by hand: the automatic match is the name match the server would make ("News-24 Int")
      ['305', 'News 24 Int', 'n24', 't1'],
    ])
    expect([...model.initial]).toEqual([[chId(basic, 3), 'n24']])
    expect(model.guide.map((g) => g.Id)).toEqual(['kz', 'n24i', 'n24'])
  })

  it('choosing the automatic match removes a hand-made mapping; others are kept', () => {
    const [nature, kids, news] = model.rows
    let d = chooseMapping(model.initial, news, 'n24')
    expect(d.has(news.id)).toBe(false)
    d = chooseMapping(d, nature, 'n24i')
    d = chooseMapping(d, kids, 'kz')
    expect([...d]).toEqual([[nature.id, 'n24i']])
    expect(mappedValue(nature, d)).toBe('n24i')
    expect(mappedValue(kids, d)).toBe('kz')
    expect(matchedByName(model.rows, d)).toBe(2)
    expect(sameMappings(d, model.initial)).toBe(false)
    expect(mappingsToSave(options.Mappings, model.rows, d)).toEqual([
      { Name: 'gone-channel', Value: 'x' },
      { Name: nature.id, Value: 'n24i' },
    ])
    // choosing "No guide" back on a row without a match
    expect(chooseMapping(d, nature, '').has(nature.id)).toBe(false)
  })

  it('filters by search, by "without a guide" as opened, and by tuner', () => {
    expect(filterMappingRows(model.rows, model.initial, '', 'none').map((r) => r.number)).toEqual(['104'])
    expect(filterMappingRows(model.rows, model.initial, 'news', 'all').map((r) => r.number)).toEqual(['305'])
    expect(filterMappingRows(model.rows, model.initial, '21', 'all').map((r) => r.number)).toEqual(['211'])
    expect(filterMappingRows(model.rows, model.initial, '', 'tuner:t9')).toEqual([])
  })
})

describe('Schedules Direct countries', () => {
  it('flattens regions, drops ZZZ and sorts by name', () => {
    const data = {
      Europe: [
        { fullName: 'United Kingdom', shortName: 'GBR', postalCodeExample: 'SW1A 1AA' },
        { fullName: 'Germany', shortName: 'DEU' },
      ],
      ZZZ: [{ fullName: 'Satellite', shortName: 'ZZZ' }],
    }
    expect(sdCountries(data).map((c) => c.value)).toEqual(['DEU', 'GBR'])
    expect(sdCountries(null)).toEqual([])
  })
})

describe('small helpers', () => {
  it('names a provider by its file or its lineup', () => {
    expect(providerName({ Type: 'xmltv', Path: '/config/epg/guide.xml' })).toBe('guide.xml')
    expect(providerName({ Type: 'SchedulesDirect', ListingsId: 'GBR-1000014-DEFAULT', Username: 'someone' })).toBe('GBR-1000014-DEFAULT')
    expect(providerName({ Type: 'schedulesdirect', Username: 'someone' })).toBe('someone')
  })

  it('lists folders before files in the file picker', () => {
    const list = fileChoices([
      { Name: 'b.m3u', Path: '/tv/b.m3u', Type: 'File' },
      { Name: 'Zed', Path: '/tv/Zed', Type: 'Directory' },
      { Name: 'a.m3u', Path: '/tv/a.m3u', Type: 'File' },
      { Name: 'no path', Type: 'File' },
    ])
    expect(list.map((e) => [e.name, e.folder])).toEqual([
      ['Zed', true],
      ['a.m3u', false],
      ['b.m3u', false],
    ])
  })

  it('saves only the recording fields of the page draft', () => {
    expect(isRecordingField('GuideDays')).toBe(true)
    expect(isRecordingField('TunerHosts')).toBe(false)
  })
})
