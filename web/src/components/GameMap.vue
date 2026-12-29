<script setup lang="ts">
import L from 'leaflet'
import { Karte, Orte } from '../karte'
import { onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { act, catalog, distance, focusMap, phase, placing, selectedTruck, serverNow, state, STATUS, truckType, windowOpen, type Truck } from '../game'

const box = ref<HTMLElement>(), shown = reactive<Record<string, boolean>>(Object.fromEntries(Object.keys(catalog.value!.marktarten).map(k => [k, true]))), legend = ref(false)
let map: L.Map, frame = 0, last = 0
const dots = L.layerGroup(), icons = L.layerGroup(), cars = L.layerGroup(), line = L.polyline([], { color: '#e3121b', weight: 4, opacity: .8 })
const css = getComputedStyle(document.documentElement)

// Zeichnungen für die Schilder auf der Karte
const SHAPES: Record<string, string> = {
  store: '<path d="M4 6h2.500l2 9h8l2-6.500H8"/><circle cx="10" cy="18.500" r="1.300"/><circle cx="15.500" cy="18.500" r="1.300"/>',
  warehouse: '<path d="M4 20V10l8-5 8 5v10M8 20v-7h8v7M8 16.500h8"/>',
  depot: '<path d="M5 20V8h6V5h8v15M8.500 11.500v0M8.500 15.500v0M15 9v0M15 13v0M15 17v0M3 20h18"/>',
}
const sign = (kind: string, color: string, extra = '', label = '') => L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15], html: `<div class="sign ${kind} ${extra}" style="--c:${color}"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${SHAPES[kind]}</svg>${label ? `<b>${label}</b>` : ''}</div>` })
const text = (value: string) => { const d = document.createElement('div'); d.textContent = value; return d }

function drawMarkets() {
  dots.clearLayers()
  const own = new Set(state.value?.stores.map(s => s.marketId)), radius = map.getZoom() < 10 ? 3.5 : map.getZoom() < 13 ? 5.5 : 9
  for (const m of catalog.value!.maerkte) {
    if (own.has(m.id) || !shown[m.art]) continue
    L.circleMarker([m.lat, m.lon], { radius, color: '#fff', weight: 1, fillColor: css.getPropertyValue(`--${m.art}`), fillOpacity: .9 })
      .bindTooltip(text(`${m.name}, ${m.strasse ? `${m.strasse}, ` : ''}${m.ort}`)).on('click', () => { if (!placing.value) windowOpen.value = { kind: 'market', id: m.id } }).addTo(dots)
  }
}
function drawSigns() {
  icons.clearLayers()
  const s = state.value
  if (!s) return
  for (const d of catalog.value!.grosslager) L.marker([d.lat, d.lon], { icon: sign('depot', '#1864ab'), title: d.name }).on('click', () => { windowOpen.value = { kind: 'depot', id: d.id } }).addTo(icons)
  for (const m of s.stores) {
    const orders = s.orders.filter(o => o.storeId === m.id), worst = (['open', 'part', 'way', 'work'] as const).find(p => orders.some(o => phase(o) === p))
    L.marker([m.lat, m.lon], { icon: sign('store', worst ? `var(--${worst})` : '#444', worst ?? '', orders.length > 1 ? String(orders.length) : ''), title: `${m.name}, ${m.ort}`, zIndexOffset: worst ? 500 : 200 })
      .on('click', () => { windowOpen.value = orders.length === 1 ? { kind: 'order', id: orders[0]!.id } : { kind: 'store', id: m.id } }).addTo(icons)
  }
  for (const w of s.warehouses) L.marker([w.lat, w.lon], { icon: sign('warehouse', '#0b7285'), title: w.name, zIndexOffset: 300 }).on('click', () => { windowOpen.value = { kind: 'warehouse', id: w.id } }).addTo(icons)
}

// --- Fahrzeuge
interface Car { marker: L.Marker; path: number[]; steps: number[]; truck: Truck }
const moving = new Map<number, Car>()
function drawCars() {
  const alive = new Set<number>()
  for (const t of state.value?.trucks ?? []) {
    if (!t.path || !t.until) continue
    alive.add(t.id)
    const known = moving.get(t.id)
    if (known && known.truck.startedAt === t.startedAt) { known.truck = t; continue }
    const steps = [0]
    for (let i = 2; i < t.path.length; i += 2) steps.push(steps.at(-1)! + distance({ lon: t.path[i]! / 1e5, lat: t.path[i + 1]! / 1e5 }, { lon: t.path[i - 2]! / 1e5, lat: t.path[i - 1]! / 1e5 }))
    known?.marker.remove()
    const back = t.status === 'rueckfahrt', type = truckType(t)
    const marker = L.marker([0, 0], { icon: L.divIcon({ className: '', iconSize: [26, 16], iconAnchor: [13, 8], html: `<div class="car ${type.art} ${back ? 'back' : ''}"><i></i></div>` }), zIndexOffset: 1000 })
      .bindTooltip(text(`${t.name} · ${type.name} · ${STATUS[t.status]}`)).on('click', () => { selectedTruck.value = selectedTruck.value === t.id ? null : t.id }).addTo(cars)
    moving.set(t.id, { marker, path: t.path, steps, truck: t })
  }
  for (const [id, c] of moving) if (!alive.has(id)) { c.marker.remove(); moving.delete(id) }
  drawLine()
  move()
}
function position(c: Car): [number, number, boolean] {
  const { truck, steps, path } = c, part = Math.min(1, Math.max(0, (serverNow() - truck.startedAt!) / (truck.until! - truck.startedAt!))), goal = steps.at(-1)! * part
  let a = 0, b = steps.length - 1
  while (b - a > 1) { const m = (a + b) >> 1; if (steps[m]! <= goal) a = m; else b = m }
  const f = (goal - steps[a]!) / (steps[b]! - steps[a]! || 1), x = path[2 * a]!, y = path[2 * a + 1]!, dx = path[2 * b]! - x, dy = path[2 * b + 1]! - y
  return [(y + dy * f) / 1e5, (x + dx * f) / 1e5, dx < 0]
}
function move() {
  for (const c of moving.values()) { const [lat, lon, left] = position(c); c.marker.setLatLng([lat, lon]); c.marker.getElement()?.firstElementChild?.classList.toggle('left', left) }
}
function drawLine() {
  const c = selectedTruck.value ? moving.get(selectedTruck.value) : undefined, points: [number, number][] = []
  if (c) for (let i = 0; i < c.path.length; i += 2) points.push([c.path[i + 1]! / 1e5, c.path[i]! / 1e5])
  line.setLatLngs(points)
}
function animate(at: number) { if (at - last > 80) { last = at; move() } frame = requestAnimationFrame(animate) }

onMounted(() => {
  const ring = catalog.value!.border.map(([lon, lat]) => [lat, lon] as [number, number]), area = L.latLngBounds(ring)
  map = L.map(box.value!, { preferCanvas: true, maxBounds: area.pad(.25), maxBoundsViscosity: 1, minZoom: 7, maxZoom: 18, zoomControl: false }).fitBounds(area)
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>')
  L.control.zoom({ position: 'bottomright' }).addTo(map)
  new Karte({ tileSize: 512, maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende' }).addTo(map)
  // Alles außerhalb von Sachsen tritt zurück.
  L.polygon([[[60, -10], [60, 35], [40, 35], [40, -10]], ring], { stroke: false, fillColor: '#131313', fillOpacity: .5, interactive: false }).addTo(map)
  L.polyline(ring, { color: '#e3121b', weight: 2, interactive: false }).addTo(map)
  new Orte().addTo(map)
  for (const l of [dots, line, icons, cars]) l.addTo(map)
  map.on('zoomend', drawMarkets)
  map.on('click', async e => {
    if (!placing.value) { selectedTruck.value = null; return }
    if (await act('POST', '/warehouses', { lat: e.latlng.lat, lon: e.latlng.lng })) { placing.value = false; map.setView(e.latlng, 12) }
  })
  const houses = state.value!.warehouses
  if (houses.length) map.setView([houses[0]!.lat, houses[0]!.lon], 11)
  drawMarkets(); drawSigns(); drawCars()
  new ResizeObserver(() => map.invalidateSize()).observe(box.value!)
  frame = requestAnimationFrame(animate)
})
onBeforeUnmount(() => { cancelAnimationFrame(frame); map.remove() })
watch(state, (next, old) => { if (!next) return; drawSigns(); drawCars(); if (next.stores.length !== old?.stores.length) drawMarkets() })
watch([catalog, shown], () => { drawMarkets(); drawSigns() })
watch(selectedTruck, id => { drawLine(); if (id && moving.has(id)) map.fitBounds(line.getBounds().pad(.15), { maxZoom: 15 }) })
watch(focusMap, f => { if (f) map.setView([f.lat, f.lon], f.zoom ?? 14) })
</script>

<template>
  <!-- Leaflet setzt eigene Klassen am inneren Element, Vue darf sie nicht überschreiben. -->
  <div class="frame" :class="{ placing }"><div ref="box" class="leaflet" /></div>
  <div class="legend">
    <button class="btn small" :aria-expanded="legend" @click="legend = !legend">Märkte auf der Karte</button>
    <div v-if="legend" class="box">
      <label v-for="(k, id) in catalog!.marktarten" :key="id" class="check"><input v-model="shown[id]" type="checkbox"><i :style="{ background: `var(--${id})` }" />{{ k.name }}</label>
    </div>
  </div>
</template>

<style scoped>
.frame, .leaflet { position: absolute; inset: 0; } .leaflet { background: #2a2a2b; z-index: 0; }
.legend { position: absolute; z-index: 700; top: 10px; right: 10px; display: grid; justify-items: end; gap: 6px; } .legend .box { display: grid; gap: 4px; } .legend i { width: 12px; height: 12px; border-radius: 50%; border: 1px solid #fff; }
</style>
<style>
.leaflet-container { font: inherit; } .placing :is(.leaflet-container, .leaflet-interactive) { cursor: crosshair; }
.sign { position: relative; width: 30px; height: 30px; padding: 3px; background: var(--c); border: 2px solid #fff; border-radius: 6px; box-shadow: 0 2px 6px rgb(0 0 0 / 50%); } .sign.warehouse { border-radius: 15px 15px 5px 5px; } .sign.depot { border-radius: 50%; } .sign svg { display: block; width: 100%; } .sign.way svg, .sign.part svg { stroke: #111; }
.sign b { position: absolute; top: -9px; right: -9px; min-width: 18px; padding: 0 4px; border-radius: 9px; background: #fff; color: #111; font-size: 12px; line-height: 18px; text-align: center; }
.sign.open { animation: ring 1.6s ease-out infinite; } @keyframes ring { from { box-shadow: 0 0 0 0 rgb(227 18 27 / 70%); } to { box-shadow: 0 0 0 14px rgb(227 18 27 / 0%); } }
/* Führerhaus vorn, Koffer hinten; „left“ dreht das Fahrzeug um. */
.car { position: relative; width: 26px; height: 14px; border: 1.5px solid #111; border-radius: 2px 4px 3px 2px; background: linear-gradient(90deg, #fff 66%, #111 66% 70%, var(--red) 70%); box-shadow: 0 1px 4px rgb(0 0 0 / 60%); } .car.left { transform: scaleX(-1); } .car.back { background: linear-gradient(90deg, #bbb 66%, #111 66% 70%, #555 70%); }
.car.pkw, .car.service { width: 19px; height: 11px; margin: 2px 3px; border-radius: 5px; background: #f2c80f; } .car.service { background: #f07a13; } .car.pkw.back, .car.service.back { background: #999; }
.car i { position: absolute; bottom: -4px; left: 3px; right: 3px; height: 4px; background: radial-gradient(circle at 2px 2px, #111 2px, transparent 2.4px) left / 4px 4px no-repeat, radial-gradient(circle at 2px 2px, #111 2px, transparent 2.4px) right / 4px 4px no-repeat; }
</style>
