import './helfer.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
const { inSaxony, markets, route, distance, roadDistance } = await import('../src/geo.ts')
const { content } = await import('../src/content.ts')

test('Sachsen ist Sachsen', () => {
  for (const [name, lat, lon] of [['Leipzig', 51.34, 12.37], ['Dresden', 51.05, 13.74], ['Görlitz', 51.153, 14.98], ['Plauen', 50.497, 12.138], ['Zittau', 50.897, 14.807]] as const) assert.ok(inSaxony(lat, lon), name)
  for (const [name, lat, lon] of [['Halle', 51.48, 11.97], ['Gera', 50.88, 12.08], ['Altenburg', 50.985, 12.434], ['Cottbus', 51.76, 14.33], ['Ústí', 50.66, 14.03], ['Hof', 50.31, 11.91], ['Berlin', 52.52, 13.4]] as const) assert.ok(!inSaxony(lat, lon), name)
})
test('alle Märkte und Großlager liegen in Sachsen und sind erreichbar', () => {
  assert.ok(markets.size > 1500)
  for (const m of [...markets.values(), ...content.grosslager]) { assert.ok(inSaxony(m.lat, m.lon), m.name); assert.ok(roadDistance(m.lat, m.lon) < 6000, m.name) }
})
test('Wege führen über Straßen', () => {
  const t = route(51.34, 12.373, 51.05, 13.737)
  assert.ok(t.meters > 100_000 && t.meters < 130_000, `${t.meters} m`)
  assert.ok(t.seconds > 4500 && t.seconds < 8000, `${t.seconds} s`)
  let length = 0
  for (let i = 2; i < t.path.length; i += 2) {
    const d = distance(t.path[i + 1]! / 1e5, t.path[i]! / 1e5, t.path[i - 1]! / 1e5, t.path[i - 2]! / 1e5)
    length += d
  }
  assert.ok(Math.abs(length - t.meters) / t.meters < .03, 'gezeichneter Weg und Länge passen zusammen')
})
test('von jedem Großlager kommt man zu jedem anderen', () => {
  for (const a of content.grosslager) for (const b of content.grosslager) if (a !== b) { const d = distance(a.lat, a.lon, b.lat, b.lon), t = route(a.lat, a.lon, b.lat, b.lon); assert.ok(t.path.length > 8 && t.meters < d * 2.2 + 3000, `${a.name} – ${b.name}: ${t.meters}`) }
})
