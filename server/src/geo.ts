import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { config } from './config.ts'
import { all } from './db.ts'

export interface Market { id: string; name: string; kette: string; art: string; strasse: string; ort: string; teil: string; lat: number; lon: number; aus?: boolean; neu?: boolean }
export interface Trip { meters: number; seconds: number; path: number[] }

const load = (file: string) => JSON.parse(readFileSync(join(config.root, 'data', file), 'utf8'))

export const border: [number, number][] = load('sachsen.json').geometry.coordinates[0]
export function inSaxony(lat: number, lon: number) {
  let inside = false
  for (let i = 0, j = border.length - 1; i < border.length; j = i++) {
    const [xi, yi] = border[i]!, [xj, yj] = border[j]!
    if (yi > lat !== yj > lat && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

const KM = 111.32
export function distance(aLat: number, aLon: number, bLat: number, bLon: number) {
  return Math.hypot((aLat - bLat) * KM, (aLon - bLon) * KM * Math.cos((aLat + bLat) / 2 * Math.PI / 180)) * 1000
}

// --- Märkte: Kartendaten plus Änderungen aus dem Admin-Bereich
const original: Market[] = load('maerkte.json')
export const markets = new Map<string, Market>()
export let marketVersion = 0
export function loadMarkets() {
  markets.clear()
  for (const m of original) markets.set(m.id, m)
  for (const e of all('SELECT id, value FROM market_edits')) {
    const base = markets.get(e.id), edit = JSON.parse(e.value)
    if (base || edit.neu) markets.set(e.id, { ...base, ...edit, id: e.id })
  }
  marketVersion++
}
loadMarkets()

// --- Straßennetz
const net = load('strassen.json') as { knoten: [number, number][]; kanten: [number, number, number, number, number, number[]][] }
const N = net.knoten.length
/** Je Knoten: Ziel, Kante, Richtung hintereinander. */
const links: number[][] = Array.from({ length: N }, () => [])
net.kanten.forEach(([a, b, , , both], i) => { links[a]!.push(b, i, 1); if (both) links[b]!.push(a, i, -1) })
const CELL = 5000
const cells = new Map<string, number[]>()
net.knoten.forEach(([x, y], i) => {
  const key = `${Math.floor(x / CELL)}_${Math.floor(y / CELL)}`
  const list = cells.get(key)
  if (list) list.push(i); else cells.set(key, [i])
})

function nearestNode(lat: number, lon: number) {
  const x = Math.floor(lon * 1e5 / CELL), y = Math.floor(lat * 1e5 / CELL)
  let best = -1, bestD = Infinity
  for (let r = 0; r < 12 && (best < 0 || r < 3); r++) {
    for (let i = x - r; i <= x + r; i++) for (let j = y - r; j <= y + r; j++) {
      if (Math.max(Math.abs(i - x), Math.abs(j - y)) !== r) continue
      for (const n of cells.get(`${i}_${j}`) ?? []) {
        const [nx, ny] = net.knoten[n]!, d = distance(lat, lon, ny / 1e5, nx / 1e5)
        if (d < bestD) { bestD = d; best = n }
      }
    }
  }
  return { node: best, meters: bestD }
}
export const roadDistance = (lat: number, lon: number) => nearestNode(lat, lon).meters

const cost = new Float64Array(N), from = new Int32Array(N), via = new Int32Array(N), mark = new Int32Array(N)
let run = 0
/** A*: schnellster Weg. Die Schätzung rechnet mit 80 km/h, schneller ist keine Kante. */
function search(start: number, goal: number) {
  run++
  const [gx, gy] = net.knoten[goal]!
  const rest = (n: number) => { const [x, y] = net.knoten[n]!; return distance(y / 1e5, x / 1e5, gy / 1e5, gx / 1e5) / 80 * 3.6 * .98 }
  const heap: [number, number][] = [[rest(start), start]]
  const push = (e: [number, number]) => {
    let i = heap.push(e) - 1
    while (i) { const p = (i - 1) >> 1; if (heap[p]![0] <= e[0]) break; heap[i] = heap[p]!; i = p }
    heap[i] = e
  }
  const pop = () => {
    const top = heap[0]!, last = heap.pop()!
    if (heap.length) {
      let i = 0
      for (;;) {
        let c = 2 * i + 1
        if (c >= heap.length) break
        if (c + 1 < heap.length && heap[c + 1]![0] < heap[c]![0]) c++
        if (heap[c]![0] >= last[0]) break
        heap[i] = heap[c]!; i = c
      }
      heap[i] = last
    }
    return top
  }
  cost[start] = 0; mark[start] = run; via[start] = -1
  while (heap.length) {
    const [f, n] = pop()
    if (n === goal) return true
    if (f > cost[n]! + rest(n) + 1e-6) continue
    const out = links[n]!
    for (let k = 0; k < out.length; k += 3) {
      const to = out[k]!, c = cost[n]! + net.kanten[out[k + 1]!]![3]
      if (mark[to] === run && cost[to]! <= c) continue
      mark[to] = run; cost[to] = c; from[to] = n; via[to] = out[k + 1]! * out[k + 2]! + (out[k + 2]! < 0 ? -1 : 0)
      push([c + rest(to), to])
    }
  }
  return false
}

const cache = new Map<string, Trip>()
/** Weg über Straßen. Zwischen Tür und nächster größerer Straße geht es geradeaus. path: lon, lat abwechselnd in 1e-5 Grad. */
export function route(aLat: number, aLon: number, bLat: number, bLon: number): Trip {
  const key = [aLat, aLon, bLat, bLon].map(v => v.toFixed(5)).join()
  const known = cache.get(key)
  if (known) return known
  const a = nearestNode(aLat, aLon), b = nearestNode(bLat, bLon)
  const direct = distance(aLat, aLon, bLat, bLon)
  const path = [Math.round(aLon * 1e5), Math.round(aLat * 1e5)]
  let meters = direct * 1.3, seconds = meters / 30 * 3.6
  // Bei sehr kurzen Wegen führte der Umweg über die große Straße nur im Kreis.
  if (a.node !== b.node && direct > 600 && search(a.node, b.node)) {
    const steps: number[] = []
    for (let n = b.node; n !== a.node; n = from[n]!) steps.push(n)
    meters = a.meters * 1.3 + b.meters * 1.3
    seconds = meters / 30 * 3.6 + cost[b.node]!
    path.push(...net.knoten[a.node]!)
    for (const n of steps.reverse()) {
      const v = via[n]!, forward = v >= 0
      const [s, , m, , , flat] = net.kanten[forward ? v : -v - 1]!
      const points: number[] = []
      let [x, y] = net.knoten[s]!
      for (let i = 0; i < flat.length; i += 2) points.push(x += flat[i]!, y += flat[i + 1]!)
      if (forward) path.push(...points); else for (let i = points.length - 2; i >= 0; i -= 2) path.push(points[i]!, points[i + 1]!)
      path.push(...net.knoten[n]!)
      meters += m
    }
  }
  path.push(Math.round(bLon * 1e5), Math.round(bLat * 1e5))
  const trip = { meters: Math.round(meters), seconds: Math.round(seconds), path }
  if (cache.size > 4000) cache.delete(cache.keys().next().value!)
  cache.set(key, trip)
  return trip
}
