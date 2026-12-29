// Macht aus Vektorkacheln (OpenMapTiles-Schema) die Offline-Karte des Spiels: data/karte.bin
// Aufruf: node karte.mjs GROB FEIN ../../data/karte.bin
//   GROB: Ordner mit z_x_y.pbf für Zoom 6 bis 12, FEIN: Ordner mit x_y.pbf für Zoom 14 (siehe kacheln.py)
// Aufbau der Datei: 4 Byte Länge, Verzeichnis (JSON, gzip), danach die Kacheln (JSON, gzip) hintereinander.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { VectorTile } from '@mapbox/vector-tile'
import Pbf from 'pbf'

const [coarse, fine, target] = process.argv.slice(2)
const gridOf = z => z >= 14 ? 1024 : 512 // Raster je Kachel, die Karte kennt dieselbe Regel
const border = JSON.parse(readFileSync(new URL('../../data/sachsen.json', import.meta.url), 'utf8'))
const pts = border.geometry.coordinates[0].map(([lon, lat]) => [lat, lon])
const col = (lon, z) => (lon + 180) / 360 * 2 ** z, row = (lat, z) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z
const poly = pts.map(([lat, lon]) => [col(lon, 14), row(lat, 14)])
const inside = (x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [d, e] = poly[j]; if (b > y !== e > y && x < (d - a) * (y - b) / (e - b) + a) c = !c } return c }
const rim = new Set(poly.flatMap(([x, y]) => [-1, 0, 1].flatMap(i => [-1, 0, 1].map(j => `${Math.floor(x) + i}_${Math.floor(y) + j}`))))
const wanted = (x, y) => rim.has(`${x}_${y}`) || inside(x + .5, y + .5)

const ROADS = { motorway: 'r1', trunk: 'r2', primary: 'r3', secondary: 'r4', tertiary: 'r5', minor: 'r6' }
const LAND = { residential: 'ort', suburb: 'ort', quarter: 'ort', neighbourhood: 'ort', industrial: 'gewerbe', commercial: 'gewerbe', retail: 'gewerbe', railway: 'gewerbe', cemetery: 'wiese' }
const COVER = { wood: 'wald', grass: 'wiese', wetland: 'wiese' }
const PLACES = { city: 0, town: 1, village: 2, suburb: 3, quarter: 4, hamlet: 4, neighbourhood: 5 }
const places = new Map()

/** Punkte weglassen, die weniger als tol neben der Linie liegen (Douglas-Peucker). */
function simplify(p, tol) {
  const keep = new Uint8Array(p.length), todo = [[0, p.length - 1]]
  keep[0] = keep[p.length - 1] = 1
  while (todo.length) {
    const [a, b] = todo.pop(), dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1], l = Math.hypot(dx, dy)
    let far = tol, at = 0
    for (let i = a + 1; i < b; i++) { const d = l ? Math.abs(dy * (p[i][0] - p[a][0]) - dx * (p[i][1] - p[a][1])) / l : Math.hypot(p[i][0] - p[a][0], p[i][1] - p[a][1]); if (d > far) { far = d; at = i } }
    if (at) { keep[at] = 1; todo.push([a, at], [at, b]) }
  }
  return p.filter((_, i) => keep[i])
}
/** Auf das Raster runden, vereinfachen, danach nur die Abstände speichern. */
function pack(line, k, area, z) {
  const p = simplify(line.map(q => [Math.round(q.x * k), Math.round(q.y * k)]), 1.2)
  let sum = 0
  for (let i = 1; i < p.length; i++) sum += p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1]
  if (area ? p.length < 4 || Math.abs(sum) / 2 < (z >= 14 ? 60 : 25) : p.length < 2 || p.length === 2 && Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) < 2) return null
  return p.flatMap((q, i) => i ? [q[0] - p[i - 1][0], q[1] - p[i - 1][1]] : q)
}
function convert(file, z, tx, ty) {
  let raw = readFileSync(file)
  if (raw[0] === 0x1f) raw = gunzipSync(raw)
  const t = new VectorTile(new Pbf(raw)), out = {}, GRID = gridOf(z)
  const add = (kind, f, area) => { for (const l of f.loadGeometry()) { const p = pack(l, GRID / f.extent, area, z); if (p) (out[kind] ??= []).push(p) } }
  const each = (name, fn) => { const l = t.layers[name]; if (l) for (let i = 0; i < l.length; i++) fn(l.feature(i)) }
  each('landcover', f => { const k = COVER[f.properties.class]; if (k && f.type === 3 && (k === 'wald' || z >= 14)) add(k, f, true) })
  each('landuse', f => { const k = LAND[f.properties.class]; if (k && f.type === 3) add(k, f, true) })
  each('park', f => { if (f.type === 3 && z >= 14) add('wiese', f, true) })
  each('water', f => { if (f.type === 3) add('wasser', f, true) })
  each('waterway', f => { if (['river', 'canal'].includes(f.properties.class) || z >= 14 && f.properties.class !== 'ditch' && f.properties.class !== 'drain') add(f.properties.class === 'river' ? 'fluss' : 'bach', f) })
  each('transportation', f => {
    const p = f.properties
    if (p.class === 'rail' && !p.service) add('bahn', f)
    else if (f.type === 2 && ROADS[p.class] && !(p.class === 'service' && p.service)) add(ROADS[p.class], f)
  })
  each('boundary', f => { if (!p2(f.properties.maritime) && f.properties.admin_level <= 4) add(f.properties.admin_level <= 2 ? 'staat' : 'land', f) })
  // Straßennamen und Nummern: ein Punkt mit Richtung, gezeichnet wird nur, was in die Kachel passt.
  const names = []
  each('transportation_name', f => {
    const p = f.properties, number = ['motorway', 'trunk', 'primary'].includes(p.class) || p.class === 'secondary' && z >= 12 ? p.ref : null
    for (const l of f.loadGeometry()) {
      const k = GRID / f.extent, mid = Math.floor(l.length / 2), a = l[Math.max(0, mid - 1)], b = l[mid]
      if (!a || !b || a === b) continue
      const x = Math.round((a.x + b.x) / 2 * k), y = Math.round((a.y + b.y) / 2 * k)
      if (x < 0 || y < 0 || x > GRID || y > GRID) continue
      if (number) names.push([x, y, 'nr', number.split(';')[0]])
      if (z >= 14 && p.name && p.class !== 'service' && p.class !== 'path') {
        let long = 0; for (let i = 1; i < l.length; i++) long += Math.hypot(l[i].x - l[i - 1].x, l[i].y - l[i - 1].y)
        names.push([x, y, Math.round(Math.atan2(b.y - a.y, b.x - a.x) * 100) / 100, p.name, Math.round(long * k)])
      }
    }
  })
  if (names.length) out.namen = names
  each('place', f => {
    const p = f.properties, rank = PLACES[p.class]
    if (rank === undefined || !p.name || f.type !== 1) return
    const g = f.loadGeometry()[0][0], n = 2 ** z, lon = (tx + g.x / f.extent) / n * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (ty + g.y / f.extent) / n))) * 180 / Math.PI
    const key = `${p['name:de'] ?? p.name}|${lat.toFixed(1)}|${lon.toFixed(1)}`, old = places.get(key)
    if (!old || z > old[5]) places.set(key, [Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4, p['name:de'] ?? p.name, rank, p.rank ?? 20, z])
  })
  return out
}
const p2 = v => v === 1 || v === true

const index = {}, blobs = []
let at = 0
const size = {}
function store(z, x, y, file) {
  const data = gzipSync(JSON.stringify(convert(file, z, x, y)), { level: 9 })
  index[`${z}/${x}/${y}`] = [at, data.length]
  blobs.push(data); at += data.length; size[z] = (size[z] ?? 0) + data.length
}
for (const f of readdirSync(coarse).sort()) { const m = /^(\d+)_(\d+)_(\d+)\.pbf$/.exec(f); if (m) store(+m[1], +m[2], +m[3], join(coarse, f)) }
for (const f of readdirSync(fine).sort()) { const m = /^(\d+)_(\d+)\.pbf$/.exec(f); if (m && wanted(+m[1], +m[2])) store(14, +m[1], +m[2], join(fine, f)) }
index.orte = [at, 0]
const list = gzipSync(JSON.stringify([...places.values()].map(p => p.slice(0, 5)).sort((a, b) => a[3] - b[3] || a[4] - b[4])), { level: 9 })
index.orte[1] = list.length
blobs.push(list)
const head = gzipSync(JSON.stringify(index), { level: 9 }), len = Buffer.alloc(4)
len.writeUInt32LE(head.length)
writeFileSync(target, Buffer.concat([len, head, ...blobs]))
console.log(Object.keys(index).length, 'Kacheln', places.size, 'Orte', size, head.length)
