// Liest Supermärkte, Orte, Straßen und Landesgrenze aus Vektorkacheln (Zoom 14, OpenMapTiles-Schema).
// Aufruf: node auslesen.mjs KACHELORDNER ZIELDATEI.ndjson
// Koordinaten im Ergebnis: ganze Zahlen im Raster x = Kachel * 4096 + Position (rund 0,4 m).
import { readdirSync, readFileSync, createWriteStream } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { VectorTile } from '@mapbox/vector-tile'
import Pbf from 'pbf'

const [dir, target] = process.argv.slice(2)
const out = createWriteStream(target)
const ROADS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary'])
const NAMED = new Set([...ROADS, 'minor', 'service'])

/** Schneidet eine Linie am Kachelrand ab, damit Nachbarkacheln genau aneinanderstoßen. */
function clip(line, size) {
  const parts = []; let cur = null
  const inside = p => p.x >= 0 && p.x <= size && p.y >= 0 && p.y <= size
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i]
    let t0 = 0, t1 = 1, ok = true
    const dx = b.x - a.x, dy = b.y - a.y
    for (const [p, q] of [[-dx, a.x], [dx, size - a.x], [-dy, a.y], [dy, size - a.y]]) {
      if (p === 0) { if (q < 0) ok = false } else {
        const r = q / p
        if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r)
      }
    }
    if (!ok || t0 >= t1) { cur = null; continue }
    const s = [a.x + dx * t0, a.y + dy * t0], e = [a.x + dx * t1, a.y + dy * t1]
    if (!cur) { cur = [s]; parts.push(cur) }
    cur.push(e)
    if (!inside(b)) cur = null
  }
  return parts
}

let n = 0
for (const file of readdirSync(dir)) {
  const m = /^(\d+)_(\d+)\.pbf$/.exec(file)
  if (!m) continue
  let buf = readFileSync(`${dir}/${file}`)
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf)
  const tile = new VectorTile(new Pbf(buf))
  const [tx, ty] = [Number(m[1]) * 4096, Number(m[2]) * 4096]
  const at = (p, s) => [Math.round(tx + p[0] * s), Math.round(ty + p[1] * s)]
  const each = (name, fn) => { const l = tile.layers[name]; if (l) for (let i = 0; i < l.length; i++) fn(l.feature(i), l.extent) }
  const write = o => out.write(JSON.stringify(o) + '\n')
  const point = (f, ext) => { const p = f.loadGeometry()[0][0]; return p.x >= 0 && p.x < ext && p.y >= 0 && p.y < ext ? at([p.x, p.y], 4096 / ext) : null }
  each('poi', (f, ext) => {
    if (f.properties.subclass !== 'supermarket') return
    const p = point(f, ext); if (p) write({ t: 'markt', name: f.properties.name ?? '', p })
  })
  each('place', (f, ext) => {
    const p = point(f, ext); if (p && f.properties.name) write({ t: 'ort', name: f.properties['name:de'] ?? f.properties.name, c: f.properties.class, p })
  })
  const lines = (f, ext, extra) => { for (const line of f.loadGeometry()) for (const part of clip(line, ext)) write({ ...extra, l: part.map(p => at(p, 4096 / ext)) }) }
  each('transportation', (f, ext) => {
    const q = f.properties
    if (f.type === 2 && ROADS.has(q.class)) lines(f, ext, { t: 'weg', c: q.class, r: q.ramp ? 1 : 0, o: q.oneway ?? 0, b: q.brunnel ? 1 : 0 })
  })
  each('transportation_name', (f, ext) => { if (f.type === 2 && f.properties.name && NAMED.has(f.properties.class)) lines(f, ext, { t: 'name', name: f.properties.name }) })
  each('boundary', (f, ext) => { if (f.type === 2 && f.properties.admin_level <= 4 && !f.properties.maritime) lines(f, ext, { t: 'grenze' }) })
  n++
}
out.end(() => console.log(`${n} Kacheln gelesen`))
