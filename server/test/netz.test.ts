import './helfer.ts'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'

/** Verhält sich wie die Anmeldung von Leitstelle-Live (Spring Security): CSRF-Token im Cookie, Sitzung in LLSESSION. */
const log: string[] = []
const gameServer = createServer(async (req, res) => {
  let body = ''
  for await (const p of req) body += p
  log.push(`${req.method} ${req.url} ${req.headers['x-forwarded-for']}`)
  const answer = (status: number, data: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data)) }
  if (req.method === 'GET') return answer(200, {})
  if (req.headers['x-xsrf-token'] !== 'abc' || !req.headers.cookie?.includes('XSRF-TOKEN=abc')) { res.setHeader('Set-Cookie', 'XSRF-TOKEN=abc; Path=/'); return answer(403, { message: 'Zugriff verweigert.' }) }
  if (req.url === '/api/v1/auth/login') {
    const { login, password } = JSON.parse(body)
    if (password !== 'richtiges-passwort') return answer(401, { message: 'Name oder Passwort ist falsch.' })
    res.setHeader('Set-Cookie', 'LLSESSION=s1; Path=/; HttpOnly')
    return answer(200, { id: 77, name: login, role: 'OWNER' })
  }
  if (req.url === '/api/v1/auth/logout') { assert.match(req.headers.cookie, /LLSESSION=s1/); res.writeHead(204).end(); return }
  answer(404, {})
})
await new Promise<void>(r => gameServer.listen(0, '127.0.0.1', r))
process.env.LEITSTELLE_API = `http://127.0.0.1:${(gameServer.address() as AddressInfo).port}`
const { server } = await import('../src/http.ts')
const { createUser, hashPassword } = await import('../src/auth.ts')
const { get, run } = await import('../src/db.ts')
let base = ''
before(async () => { await new Promise<void>(r => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}` })
after(() => { server.closeAllConnections(); server.close(); gameServer.closeAllConnections(); gameServer.close() })

let visitor = 0
function client(ip = `198.51.100.${++visitor}`) {
  let cookie = ''
  return async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(`${base}/api/v1${path}`, { method, headers: { 'X-Einzelhandel': '1', 'X-Real-IP': ip, 'Content-Type': 'application/json', Cookie: cookie, ...headers }, body: body ? JSON.stringify(body) : undefined })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0]!
    return { status: res.status, data: await res.json() as any, set }
  }
}

test('registrieren, spielen, abmelden', async () => {
  const c = client()
  assert.equal((await c('GET', '/state')).status, 401)
  assert.equal((await c('POST', '/auth/register', { name: 'x', password: 'langes-passwort' })).status, 400)
  assert.equal((await c('POST', '/auth/register', { name: 'Kaufmann', password: 'kurz' })).status, 400)
  const joined = await c('POST', '/auth/register', { name: 'Kaufmann', password: 'langes-passwort' })
  assert.equal(joined.status, 200)
  assert.match(joined.set!, /HttpOnly; SameSite=Lax/)
  assert.equal((await client()('POST', '/auth/register', { name: 'kaufmann', password: 'langes-passwort' })).status, 409)
  const catalog = await c('GET', '/catalog')
  assert.ok(catalog.data.maerkte.length > 1500)
  assert.equal((await c('POST', '/warehouses', { lat: 51.05, lon: 13.74 })).status, 200)
  const state = (await c('GET', '/state')).data
  assert.equal(state.warehouses.length, 1)
  assert.equal(state.me.password, undefined)
  await c('POST', '/auth/logout')
  assert.equal((await c('GET', '/state')).status, 401)
  assert.equal((await c('POST', '/auth/login', { name: 'Kaufmann', password: 'falsches-passwort' })).status, 401)
  assert.equal((await c('POST', '/auth/login', { name: 'Kaufmann', password: 'langes-passwort' })).status, 200)
})
test('fremde Seiten können nichts auslösen', async () => {
  const c = client()
  await c('POST', '/auth/register', { name: 'Opfer', password: 'langes-passwort' })
  assert.equal((await c('POST', '/warehouses', { lat: 51.05, lon: 13.74 }, { Origin: 'https://boese.test' })).status, 403)
  assert.equal((await c('POST', '/warehouses', { lat: 51.05, lon: 13.74 }, { 'X-Einzelhandel': '' })).status, 403)
  assert.equal((await c('POST', '/warehouses', { lat: 51.05, lon: 13.74 }, { Origin: 'http://spiel.test' })).status, 200)
})
test('zu viele Anmeldeversuche werden gebremst', async () => {
  const c = client()
  const codes: number[] = []
  for (let i = 0; i < 10; i++) codes.push((await c('POST', '/auth/login', { name: 'Kaufmann', password: `falsch-${i}-falsch` })).status)
  assert.equal(codes[0], 401)
  assert.equal(codes.at(-1), 429)
})
test('Anmeldung mit Leitstelle-Live legt ein verbundenes Konto an', async () => {
  const ip = '203.0.113.9', c = client(ip)
  assert.equal((await c('POST', '/auth/leitstelle', { name: 'Kaufmann', password: 'falsch-falsch' })).status, 401)
  assert.equal((await c('POST', '/auth/leitstelle', { name: 'Kaufmann', password: 'richtiges-passwort' })).status, 200)
  const me = (await c('GET', '/state')).data.me
  // Der Name war hier schon vergeben, und die Rolle aus dem Hauptspiel gilt hier nicht.
  assert.deepEqual([me.name, me.role, me.linked], ['Kaufmann-2', 'player', true])
  assert.ok(log.some(l => l === `POST /api/v1/auth/logout ${ip}`))
  const again = client(ip)
  await again('POST', '/auth/leitstelle', { name: 'Kaufmann', password: 'richtiges-passwort' })
  assert.equal((await again('GET', '/state')).data.me.id, me.id)
  assert.equal(get('SELECT password FROM users WHERE id = ?', me.id)!.password, null)
  assert.equal((await client()('POST', '/auth/login', { name: 'Kaufmann-2', password: 'richtiges-passwort' })).status, 401)
})
test('Verwaltung: Rechte, Inhalte, Sperren, Märkte', async () => {
  for (const role of ['admin', 'moderator'] as const) createUser(`Test-${role}`, await hashPassword('langes-passwort'), role)
  const admin = client(), mod = client(), player = client()
  await admin('POST', '/auth/login', { name: 'Test-admin', password: 'langes-passwort' })
  await mod('POST', '/auth/login', { name: 'Test-moderator', password: 'langes-passwort' })
  await player('POST', '/auth/register', { name: 'Neugierig', password: 'langes-passwort' })
  const id = (await player('GET', '/state')).data.me.id
  assert.equal((await player('GET', '/admin/dashboard')).status, 403)
  assert.equal((await mod('GET', '/admin/dashboard')).status, 200)
  assert.equal((await mod('GET', '/admin/content')).status, 403)
  assert.equal((await mod('POST', `/admin/players/${id}`, { action: 'credits', amount: 100 })).status, 403)
  const before = (await player('GET', '/state')).data.me.credits
  assert.equal((await admin('POST', `/admin/players/${id}`, { action: 'credits', amount: 100 })).status, 200)
  assert.equal((await player('GET', '/state')).data.me.credits, before + 100)

  const c = (await admin('GET', '/admin/content')).data.content
  assert.equal((await admin('PUT', '/admin/content/einstellungen', { value: { ...c.einstellungen, fahrtfaktor: 'schnell' } })).status, 400)
  assert.equal((await admin('PUT', '/admin/content/waren', { value: c.waren.slice(1) })).status, 400)
  assert.equal((await admin('PUT', '/admin/content/constructor', { value: [] })).status, 404)
  c.waren[0].verkauf = 777
  assert.equal((await admin('PUT', '/admin/content/waren', { value: c.waren })).status, 200)
  assert.equal((await player('GET', '/catalog')).data.waren[0].verkauf, 777)
  await admin('DELETE', '/admin/content/waren')
  assert.notEqual((await player('GET', '/catalog')).data.waren[0].verkauf, 777)

  assert.equal((await admin('POST', '/admin/markets', { name: 'Hofladen', ort: 'Berlin', art: 'bio', lat: 52.52, lon: 13.4 })).status, 400)
  const made = await admin('POST', '/admin/markets', { name: 'Hofladen', ort: 'Meißen', art: 'bio', lat: 51.163, lon: 13.473 })
  assert.equal(made.status, 200)
  assert.ok((await player('GET', '/catalog')).data.maerkte.some((m: any) => m.id === made.data.id))
  assert.equal((await admin('DELETE', `/admin/markets/${made.data.id}`)).status, 200)

  assert.equal((await mod('POST', `/admin/players/${id}`, { action: 'ban', hours: 24, reason: 'Test' })).status, 200)
  const banned = await player('GET', '/state')
  assert.equal(banned.status, 403)
  assert.match(banned.data.message, /gesperrt.*Test/)
  await admin('PUT', '/admin/content/einstellungen', { value: { ...c.einstellungen, wartung: true } })
  assert.equal((await client()('POST', '/auth/register', { name: 'Spaeter', password: 'langes-passwort' })).status, 403)
  assert.equal((await mod('GET', '/state')).status, 200)
  await admin('DELETE', '/admin/content/einstellungen')
  assert.equal((await admin('POST', '/admin/backups')).status, 200)
  assert.equal((await admin('GET', '/admin/backups')).data.length, 1)
  assert.ok((await admin('GET', '/admin/audit')).data.length >= 6)
})
test('Konto löschen entfernt alles', async () => {
  const c = client()
  await c('POST', '/auth/register', { name: 'Abschied', password: 'langes-passwort' })
  await c('POST', '/warehouses', { lat: 51.05, lon: 13.74 })
  const id = (await c('GET', '/state')).data.me.id
  assert.equal((await c('POST', '/me/delete', { name: 'Abschied', password: 'falsch-falsch' })).status, 400)
  assert.equal((await c('POST', '/me/delete', { name: 'Abschied', password: 'langes-passwort' })).status, 200)
  for (const t of ['warehouses', 'staff', 'ledger', 'sessions']) assert.equal(get(`SELECT count(*) AS n FROM ${t} WHERE user_id = ?`, id)!.n, 0)
  run('SELECT 1')
})
test('Dateien außerhalb der Oberfläche bleiben verborgen', async () => {
  for (const path of ['/..%2f..%2fpackage.json', '/%2e%2e%2f%2e%2e%2fVERSION', '/assets/nichts.js', '/api/v1/nichts', '/tiles/5/1/1.png', '/tiles/12/1/1.png']) assert.equal((await fetch(base + path)).status, 404, path)
  // Diese Adresse kürzt schon der URL-Parser auf /VERSION. Dann darf höchstens die Startseite kommen, nie die Datei.
  const answer = await fetch(base + '/%2e%2e/%2e%2e/VERSION'), text = await answer.text()
  assert.ok(answer.status === 404 || text.startsWith('<!doctype html>'), text.slice(0, 80))
})
test('Die Fassung für den eigenen Rechner ist auf einem Server aus', async () => {
  const headers = { 'X-Einzelhandel': '1', Origin: 'http://spiel.test', 'Content-Type': 'application/json' }
  assert.equal((await fetch(`${base}/api/v1/auth/lokal`, { method: 'POST', headers, body: '{"name":"Dieb"}' })).status, 404)
  assert.equal(get('SELECT 1 AS x FROM users WHERE name = ?', 'Dieb'), undefined)
  assert.equal((await (await fetch(`${base}/api/v1/config`)).json() as any).lokal, null)
})
test('Die Karte kommt aus dem Spiel selbst', async () => {
  const orte = await (await fetch(`${base}/karte/orte`)).json() as any[]
  assert.ok(orte.some(o => o[2] === 'Dresden'))
  const leipzig = await (await fetch(`${base}/karte/14/8755/5470`)).json() as any
  assert.ok(leipzig.r6.length > 10)
  for (const bad of ['14/1/1', '../karte.bin', 'constructor', '__proto__']) assert.equal((await fetch(`${base}/karte/${bad}`)).status, 404, bad)
})
