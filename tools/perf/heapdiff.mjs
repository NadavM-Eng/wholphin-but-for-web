// Compares two V8 heap snapshots (.heapsnapshot): which kinds of objects grew in count and size, which DOM nodes are detached, and the chain of references (retainers) that keeps a chosen kind alive.
//   node tools/perf/heapdiff.mjs <before.heapsnapshot> <after.heapsnapshot> [top=30] [retainersOf=<name substring>]
import { readFileSync } from 'node:fs'

function load(file) {
  const j = JSON.parse(readFileSync(file, 'utf8'))
  const m = j.snapshot.meta
  const nf = m.node_fields
  const ef = m.edge_fields
  const NF = nf.length
  const EF = ef.length
  const nodeTypes = m.node_types[0]
  const edgeTypes = m.edge_types[0]
  const iType = nf.indexOf('type'), iName = nf.indexOf('name'), iId = nf.indexOf('id'), iSize = nf.indexOf('self_size'), iEc = nf.indexOf('edge_count'), iDet = nf.indexOf('detachedness')
  const eType = ef.indexOf('type'), eName = ef.indexOf('name_or_index'), eTo = ef.indexOf('to_node')
  const nodes = j.nodes, edges = j.edges, strings = j.strings
  const n = nodes.length / NF
  const firstEdge = new Uint32Array(n + 1)
  for (let i = 0, e = 0; i < n; i++) {
    firstEdge[i] = e
    e += nodes[i * NF + iEc] * EF
  }
  firstEdge[n] = edges.length
  const node = (i) => ({ i, type: nodeTypes[nodes[i * NF + iType]], name: strings[nodes[i * NF + iName]], id: nodes[i * NF + iId], size: nodes[i * NF + iSize], det: iDet >= 0 ? nodes[i * NF + iDet] : 0 })
  // reverse edges for retainer paths (weak edges skipped)
  const retainers = Array.from({ length: n }, () => [])
  for (let i = 0; i < n; i++) {
    for (let e = firstEdge[i]; e < firstEdge[i + 1]; e += EF) {
      const t = edgeTypes[edges[e + eType]]
      if (t === 'weak') continue
      const to = edges[e + eTo] / NF
      const nm = t === 'element' || t === 'hidden' ? `[${edges[e + eName]}]` : strings[edges[e + eName]]
      retainers[to].push({ from: i, edge: `${t}:${nm}` })
    }
  }
  return { n, node, retainers }
}

const key = (x) => (x.type === 'object' || x.type === 'native' || x.type === 'closure' ? `${x.type} ${x.name.slice(0, 80)}` : x.type)
function aggregate(s) {
  const agg = new Map()
  for (let i = 0; i < s.n; i++) {
    const x = s.node(i)
    const k = key(x)
    const a = agg.get(k) ?? { count: 0, size: 0 }
    a.count++
    a.size += x.size
    agg.set(k, a)
  }
  return agg
}

const [fa, fb, topArg, retOf] = process.argv.slice(2)
const TOP = Number(topArg ?? 30)
const A = load(fa)
const B = load(fb)
const aa = aggregate(A), bb = aggregate(B)
const diff = [...bb].map(([k, v]) => ({ k, dc: v.count - (aa.get(k)?.count ?? 0), ds: v.size - (aa.get(k)?.size ?? 0), count: v.count })).filter((d) => d.dc || d.ds)
console.log('== grew most in size (bytes, objects)')
for (const d of diff.sort((p, q) => q.ds - p.ds).slice(0, TOP)) console.log(String(d.ds).padStart(9), String(d.dc).padStart(6), d.k)
console.log('== grew most in count')
for (const d of diff.sort((p, q) => q.dc - p.dc).slice(0, TOP)) console.log(String(d.dc).padStart(6), String(d.ds).padStart(9), d.k)
// detached DOM nodes in the second snapshot
const det = new Map()
for (let i = 0; i < B.n; i++) {
  const x = B.node(i)
  if (x.det === 2) det.set(x.name, (det.get(x.name) ?? 0) + 1)
}
console.log('== detached DOM nodes in the second snapshot:', [...det.values()].reduce((a, b) => a + b, 0))
for (const [k, v] of [...det].sort((p, q) => q[1] - p[1]).slice(0, 15)) console.log(String(v).padStart(6), k)

function pathToRoot(S, start, maxDepth = 14) {
  // BFS over retainers to the synthetic root (node 0), preferring non-internal edges
  const prev = new Map([[start, null]])
  const q = [start]
  while (q.length) {
    const cur = q.shift()
    if (cur === 0) break
    for (const r of S.retainers[cur]) {
      if (prev.has(r.from)) continue
      if (/^internal:|^hidden:\[/.test(r.edge) && S.node(r.from).type === 'hidden') continue
      prev.set(r.from, { to: cur, edge: r.edge })
      q.push(r.from)
    }
  }
  if (!prev.has(0)) return null
  const out = []
  let at = 0
  while (at !== start && out.length < 40) {
    const p = prev.get(at)
    if (!p) break
    const x = S.node(at)
    out.push(`${x.type} ${x.name.slice(0, 60)} --${p.edge}-->`)
    at = p.to
  }
  out.push(`${S.node(start).type} ${S.node(start).name.slice(0, 80)}`)
  return out.slice(-maxDepth)
}
if (retOf) {
  // one example per distinct name; for "detached", every detached DOM node is a candidate
  const hits = []
  const seen = new Set()
  for (let i = 0; i < B.n && hits.length < 8; i++) {
    const x = B.node(i)
    const ok = retOf === 'detached' ? x.det === 2 : key(x).includes(retOf)
    if (ok && !seen.has(x.name)) {
      seen.add(x.name)
      hits.push(i)
    }
  }
  for (const h of hits) {
    console.log(`== retainers of #${h}`)
    const p = pathToRoot(B, h, Number(process.env.DEPTH ?? 14))
    console.log(p ? p.join('\n   ') : '(no path to root)')
  }
}
