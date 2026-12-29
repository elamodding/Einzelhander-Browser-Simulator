import L from 'leaflet'

/**
 * Zeichnet die mitgelieferte Karte (server/src/tiles.ts). Jede Kachel enthält Formen je Art als Abstände auf einem Raster,
 * die Farben und Breiten stehen hier.
 */
interface Data { namen?: [number, number, string | number, string, number?][]; [kind: string]: any }
const grid = (z: number) => z >= 14 ? 1024 : 512
const LEVELS = [14, 12, 11, 10, 9, 8, 7, 6]
const cache = new Map<string, Promise<Data | null>>()
function load(key: string) {
  let hit = cache.get(key)
  if (!hit) {
    if (cache.size > 400) for (const k of [...cache.keys()].slice(0, 150)) cache.delete(k)
    hit = fetch(`/karte/${key}`).then(r => r.ok ? r.json() : null)
    hit.catch(() => cache.delete(key))
    cache.set(key, hit)
  }
  return hit
}

const FILLS: [string, string][] = [['ort', '#e3dfd8'], ['gewerbe', '#dcd6df'], ['wiese', '#dbe8c9'], ['wald', '#bfd8ae'], ['wasser', '#a5cbe3']]
/** Breite einer Straße in Pixeln je Zoomstufe. 0 heißt: hier noch nicht zeigen. */
const width = (kind: string, z: number) => {
  const [from, base, grow] = ({ r1: [6, 1.6, 1.24], r2: [6, 1.3, 1.25], r3: [8, 1, 1.28], r4: [9, .8, 1.3], r5: [11, .9, 1.34], r6: [13, 1, 1.45] } as Record<string, [number, number, number]>)[kind]!
  return z < from ? 0 : base * grow ** (z - from)
}
const ROADS: [string, string, string][] = [['r6', '#ffffff', '#cfc9c0'], ['r5', '#ffffff', '#c2bbb0'], ['r4', '#fdf3b8', '#cdbd72'], ['r3', '#fbdc93', '#cda24e'], ['r2', '#f8bd83', '#c98445'], ['r1', '#ee9a9a', '#b85c63']]
const FONT = 'Barlow, sans-serif'

type Part = { data: Data; k: number; dx: number; dy: number; size: number }
function trace(c: CanvasRenderingContext2D, lines: number[][], close: boolean) {
  c.beginPath()
  for (const l of lines) {
    let x = l[0]!, y = l[1]!
    c.moveTo(x, y)
    for (let i = 2; i < l.length; i += 2) c.lineTo(x += l[i]!, y += l[i + 1]!)
    if (close) c.closePath()
  }
}
function paint(c: CanvasRenderingContext2D, parts: Part[], z: number, size: number, ratio: number) {
  c.fillStyle = '#f3f0e8'
  c.fillRect(0, 0, size * ratio, size * ratio)
  /** k: Pixel je Rasterschritt */
  const every = (fn: (d: Data, px: number) => void) => { for (const p of parts) { c.setTransform(p.k * ratio, 0, 0, p.k * ratio, p.dx * ratio, p.dy * ratio); c.save(); c.beginPath(); c.rect(-1, -1, p.size + 2, p.size + 2); c.clip(); fn(p.data, 1 / p.k); c.restore() } }
  c.lineJoin = c.lineCap = 'round'
  every(d => { for (const [kind, color] of FILLS) if (d[kind]) { trace(c, d[kind], true); c.fillStyle = color; c.fill('evenodd') } })
  const stroke = (kind: string, color: string, w: number, dash: number[] = []) => every((d, px) => { if (!d[kind]) return; trace(c, d[kind], false); c.strokeStyle = color; c.lineWidth = w * px; c.setLineDash(dash.map(n => n * px)); c.stroke(); c.setLineDash([]) })
  stroke('fluss', '#a5cbe3', z < 11 ? 1.2 : 2.4)
  stroke('bach', '#a5cbe3', z < 15 ? .8 : 1.4)
  if (z >= 9) { stroke('bahn', '#9b9b9b', z < 13 ? .9 : 1.6); if (z >= 13) stroke('bahn', '#ffffff', .8, [5, 5]) }
  if (z >= 10) for (const [kind, , edge] of ROADS) { const w = width(kind, z); if (w > 1.4) stroke(kind, edge, w + 1.4) }
  for (const [kind, color, edge] of ROADS) { const w = width(kind, z); if (w) stroke(kind, z >= 10 && w > 1.4 ? color : edge, w) }
  stroke('land', '#8d7f97', 1, [6, 4])
  stroke('staat', '#7a6888', 1.8)

  // Nummern und Straßennamen nur, wenn sie ganz in die Kachel passen und sich nicht überdecken.
  const taken: [number, number, number, number][] = [], seen = new Map<string, [number, number][]>()
  const free = (x: number, y: number, w: number, h: number) => {
    if (x - w < 2 || y - h < 2 || x + w > size - 2 || y + h > size - 2 || taken.some(t => Math.abs(t[0] - x) < t[2] + w + 4 && Math.abs(t[1] - y) < t[3] + h + 4)) return false
    taken.push([x, y, w, h])
    return true
  }
  c.setTransform(ratio, 0, 0, ratio, 0, 0)
  c.textAlign = 'center'; c.textBaseline = 'middle'
  for (const names of [true, false]) for (const p of parts) for (const [gx, gy, kind, name, long] of p.data.namen ?? []) {
    if (gx > p.size || gy > p.size || (kind === 'nr') !== names) continue
    const x = gx * p.k + p.dx, y = gy * p.k + p.dy
    if (seen.get(name)?.some(q => Math.hypot(q[0] - x, q[1] - y) < 230)) continue
    if (kind === 'nr') {
      if (z < (/^A/.test(name) ? 8 : /^B/.test(name) ? 10 : 12)) continue
      c.font = `600 11px ${FONT}`
      const w = c.measureText(name).width / 2 + 4
      if (!free(x, y, w, 8)) continue
      c.fillStyle = /^A/.test(name) ? '#2f63a8' : /^B/.test(name) ? '#f2c230' : '#ffffff'
      c.strokeStyle = /^A/.test(name) ? '#ffffff' : '#6b6b6b'; c.lineWidth = 1
      c.beginPath(); c.roundRect(x - w, y - 7.5, w * 2, 15, 3); c.fill(); c.stroke()
      c.fillStyle = /^A/.test(name) ? '#ffffff' : '#222222'
      c.fillText(name, x, y + .5)
    } else if (z >= 15) {
      c.font = `500 ${z >= 17 ? 13 : 11.5}px ${FONT}`
      const w = c.measureText(name).width / 2, angle = Number(kind), turn = Math.abs(angle) > Math.PI / 2 ? angle + Math.PI : angle
      if (long! * p.k < w * 1.7 || !free(x, y, Math.abs(Math.cos(turn)) * w + 6, Math.abs(Math.sin(turn)) * w + 6)) continue
      c.save(); c.translate(x, y); c.rotate(turn)
      c.strokeStyle = 'rgb(255 255 255 / 85%)'; c.lineWidth = 3; c.strokeText(name, 0, 0)
      c.fillStyle = '#4a4540'; c.fillText(name, 0, 0); c.restore()
    }
    seen.set(name, [...seen.get(name) ?? [], [x, y]])
  }
}

const SIZE = 512
/** Kacheln mit 512 Pixeln: Leaflet-Zoom z zeigt die Daten der Stufe z − 1. Fehlt eine Stufe, helfen die nächstgröbere oder die vier feineren aus. */
export const Karte = L.GridLayer.extend({
  createTile(this: L.GridLayer, at: L.Coords, done: L.DoneCallback) {
    const canvas = document.createElement('canvas'), ratio = Math.min(2, window.devicePixelRatio || 1), z = at.z - 1
    canvas.width = canvas.height = SIZE * ratio
    void (async () => {
      const parts: Part[] = []
      if (z === 13) {
        const found = await Promise.all([0, 1, 2, 3].map(async i => ({ i, data: await load(`14/${at.x * 2 + i % 2}/${at.y * 2 + (i >> 1)}`) })))
        if (found.every(f => f.data)) for (const { i, data } of found) parts.push({ data: data!, k: SIZE / 2 / grid(14), dx: i % 2 * SIZE / 2, dy: (i >> 1) * SIZE / 2, size: grid(14) })
      }
      if (!parts.length) for (const level of LEVELS) {
        if (level > z) continue
        const f = 2 ** (z - level), x = Math.floor(at.x / f), y = Math.floor(at.y / f), data = await load(`${level}/${x}/${y}`)
        if (data) { parts.push({ data, k: SIZE * f / grid(level), dx: (x * f - at.x) * SIZE, dy: (y * f - at.y) * SIZE, size: grid(level) }); break }
      }
      await document.fonts.load(`600 11px ${FONT}`).catch(() => undefined)
      paint(canvas.getContext('2d')!, parts, at.z, SIZE, ratio)
      done(undefined, canvas)
    })().catch(e => done(e, canvas))
    return canvas
  },
}) as unknown as new (options?: L.GridLayerOptions) => L.GridLayer

type Place = [lat: number, lon: number, name: string, kind: number, rank: number]
const MIN_ZOOM = [6, 8, 11, 12, 13, 14], FONT_SIZE = [16, 14, 12.5, 12, 11.5, 11]
/** Ortsnamen liegen in einer eigenen Ebene über den Kacheln, sonst würden sie an deren Rändern abgeschnitten. */
export const Orte = L.Layer.extend({
  onAdd(this: any, map: L.Map) {
    this.canvas = L.DomUtil.create('canvas', 'orte leaflet-zoom-hide', map.getPane('overlayPane'))
    this.canvas.style.pointerEvents = 'none'
    map.on('moveend zoomend resize', this.draw, this)
    void fetch('/karte/orte').then(r => r.json()).then(async (list: Place[]) => { this.list = list; await document.fonts.load(`600 14px ${FONT}`).catch(() => undefined); this.draw() })
    return this
  },
  onRemove(this: any, map: L.Map) { map.off('moveend zoomend resize', this.draw, this); this.canvas.remove() },
  draw(this: any) {
    const map: L.Map = this._map
    if (!map || !this.list) return
    const size = map.getSize(), pad = 200, ratio = Math.min(2, window.devicePixelRatio || 1), z = map.getZoom(), canvas: HTMLCanvasElement = this.canvas
    canvas.width = (size.x + 2 * pad) * ratio; canvas.height = (size.y + 2 * pad) * ratio
    canvas.style.width = `${size.x + 2 * pad}px`; canvas.style.height = `${size.y + 2 * pad}px`
    L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([-pad, -pad]))
    const c = canvas.getContext('2d')!, view = map.getBounds().pad(.4), taken: [number, number, number, number][] = []
    c.scale(ratio, ratio); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'
    for (const [lat, lon, name, kind, rank] of this.list as Place[]) {
      if (z < MIN_ZOOM[kind]! || z < 8 && rank > 8 || kind === 1 && z < 10 && rank > 11 || kind <= 1 && z > 15 || !view.contains([lat, lon])) continue
      const p = map.latLngToContainerPoint([lat, lon]), font = FONT_SIZE[kind]! + Math.max(0, Math.min(4, z - MIN_ZOOM[kind]! - 2))
      c.font = `${kind <= 1 ? 600 : 500} ${font}px ${FONT}`
      const x = p.x + pad, y = p.y + pad, w = c.measureText(name).width / 2 + 5, h = font / 2 + 4
      if (taken.some(t => Math.abs(t[0] - x) < t[2] + w && Math.abs(t[1] - y) < t[3] + h)) continue
      taken.push([x, y, w, h])
      c.strokeStyle = 'rgb(255 255 255 / 85%)'; c.lineWidth = 3.5; c.strokeText(name, x, y)
      c.fillStyle = kind >= 3 ? '#5d5750' : '#26231f'; c.fillText(name, x, y)
    }
  },
}) as unknown as new () => L.Layer
