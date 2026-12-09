// For heap snapshots: lists every closure registered as a window/document event listener whose scope holds a detached DOM node, with its script position and the names in its scope (to find it in the minified bundle).
//   node tools/perf/heapclosure.mjs <file.heapsnapshot>
import { readFileSync } from 'node:fs'
const j = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const m = j.snapshot.meta, nf = m.node_fields, ef = m.edge_fields, NF = nf.length, EF = ef.length
const nt = m.node_types[0], et = m.edge_types[0]
const [iT, iN, iE, iD] = ['type', 'name', 'edge_count', 'detachedness'].map((f) => nf.indexOf(f))
const [eT, eN, eTo] = ['type', 'name_or_index', 'to_node'].map((f) => ef.indexOf(f))
const N = j.nodes.length / NF, S = j.strings, nodes = j.nodes, edges = j.edges
const first = new Uint32Array(N + 1)
for (let i = 0, e = 0; i < N; i++) {
  first[i] = e
  e += nodes[i * NF + iE] * EF
}
first[N] = edges.length
const type = (i) => nt[nodes[i * NF + iT]], name = (i) => S[nodes[i * NF + iN]], det = (i) => nodes[i * NF + iD]
const out = (i) => {
  const r = []
  for (let e = first[i]; e < first[i + 1]; e += EF) {
    const t = et[edges[e + eT]]
    r.push({ t, name: t === 'element' || t === 'hidden' ? edges[e + eN] : S[edges[e + eN]], to: edges[e + eTo] / NF })
  }
  return r
}
const loc = new Map()
const L = j.locations ?? []
const LF = m.location_fields?.length ?? 4
for (let k = 0; k < L.length; k += LF) loc.set(L[k] / NF, { script: L[k + 1], line: L[k + 2], col: L[k + 3] })
// closures whose context (or an outer context) holds a detached node directly
for (let i = 0; i < N; i++) {
  if (type(i) !== 'closure') continue
  const ctx = out(i).find((e) => e.name === 'context')
  if (!ctx) continue
  let c = ctx.to, depth = 0
  while (c != null && depth < 4) {
    const vars = out(c).filter((e) => e.t === 'context')
    const hit = vars.find((v) => det(v.to) === 2)
    if (hit) {
      console.log(`closure "${name(i)}" at`, JSON.stringify(loc.get(i)), `scope depth ${depth}: var ${hit.name} = ${name(hit.to).slice(0, 70)}`)
      console.log('   scope vars:', vars.map((v) => v.name).join(','))
      break
    }
    c = out(c).find((e) => e.name === 'previous')?.to
    depth++
  }
}
