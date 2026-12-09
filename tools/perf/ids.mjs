// Lists the test server's library and item ids the perf scripts use (Movies, Big Buck Bunny, Orbital Drift, the Codec Zoo) into shots/out/perf/ids.json.
import { signIn, jf, save } from './lib.mjs'
const s = await signIn('user')
const uid = s.user.Id
const views = await jf(s, `/UserViews?userId=${uid}`)
const byName = (n) => views.Items.find((v) => v.Name === n)
const find = async (q, type) => (await jf(s, `/Items?userId=${uid}&recursive=true&searchTerm=${encodeURIComponent(q)}&includeItemTypes=${type}&fields=MediaSources`)).Items
const out = { views: views.Items.map((v) => ({ id: v.Id, name: v.Name, type: v.CollectionType })) }
out.bbb = (await find('Big Buck Bunny', 'Movie')).map((i) => ({ id: i.Id, name: i.Name }))
out.orbital = (await find('Orbital Drift', 'Series')).map((i) => ({ id: i.Id, name: i.Name }))
const zoo = byName('Codec Zoo')
const zi = await jf(s, `/Items?userId=${uid}&parentId=${zoo.Id}&recursive=true&includeItemTypes=Movie&fields=MediaSources,Path`)
out.zoo = zi.Items.map((i) => ({ id: i.Id, name: i.Name, container: i.MediaSources?.[0]?.Container, streams: i.MediaSources?.[0]?.MediaStreams?.map((m) => `${m.Type}:${m.Codec}${m.IsExternal ? '(ext)' : ''}`).join(' ') }))
for (const v of views.Items) { const r = await jf(s, `/Items?userId=${uid}&parentId=${v.Id}&recursive=true&limit=0&includeItemTypes=Movie,Series,Episode,MusicAlbum,Audio,Photo,Video`); out[`count_${v.Name}`] = r.TotalRecordCount }
console.log(JSON.stringify(out, null, 1))
save('ids.json', out)
