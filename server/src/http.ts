import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { gzipSync } from 'node:zlib'
import * as admin from './admin.ts'
import * as auth from './auth.ts'
import { config } from './config.ts'
import { DEPARTMENTS, RANKS, ROLES, STORE_KINDS, content, contentVersion, depotPrice, goodsById, today } from './content.ts'
import { get, type Row } from './db.ts'
import { ApiError, need } from './errors.ts'
import * as game from './game.ts'
import { border, marketVersion, markets } from './geo.ts'
import * as live from './live.ts'
import * as updates from './updates.ts'
import { tile } from './tiles.ts'

interface Context { req: IncomingMessage; res: ServerResponse; url: URL; body: any; user: Row; token: string; ip: string; id: number; key: string }
type Handler = (c: Context) => unknown
interface Endpoint { method: string; pattern: RegExp; access: 'offen' | 'spieler' | 'team' | 'admin'; run: Handler }
const endpoints: Endpoint[] = []
function on(method: string, path: string, access: Endpoint['access'], run: Handler) {
  endpoints.push({ method, access, run, pattern: new RegExp(`^/api/v1${path.replace(':id', '(?<id>\\d{1,12})').replace(':key', '(?<key>[\\w-]{1,40})')}$`) })
}

// --- Offen
on('GET', '/config', 'offen', () => ({
  version: config.version, game: config.leitstelleApi ? config.leitstelleUrl : null, gameUrl: config.leitstelleUrl, registration: content.einstellungen.registrierungOffen, maintenance: content.einstellungen.wartung ? content.einstellungen.wartungText : null,
  imprint: content.einstellungen.impressumUrl, privacy: content.einstellungen.datenschutzUrl, lokal: config.lokal ? { name: get('SELECT name FROM users ORDER BY seen_at DESC LIMIT 1')?.name ?? '' } : null, numbers: { markets: markets.size, players: get('SELECT count(*) AS n FROM users')!.n },
}))
on('GET', '/health', 'offen', () => ({ ok: get('SELECT 1 AS ok')!.ok === 1, version: config.version }))
const cookie = (c: Context, token: string, age: number) => c.res.setHeader('Set-Cookie', `${auth.COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${config.baseUrl.startsWith('https:') ? '; Secure' : ''}`)
const enter = async (c: Context, token: Promise<string>) => { cookie(c, await token, 30 * 86400); return {} }
on('POST', '/auth/register', 'offen', c => enter(c, auth.register(c.body, c.ip)))
on('POST', '/auth/login', 'offen', c => enter(c, auth.login(c.body, c.ip)))
on('POST', '/auth/leitstelle', 'offen', c => enter(c, auth.loginWithGame(c.body, c.ip)))
on('POST', '/auth/lokal', 'offen', c => { need(c.req.headers.origin === origin, 'Diese Anfrage kommt von einer fremden Seite.', 403); return enter(c, auth.loginLocal(c.body)) })
on('POST', '/auth/logout', 'offen', c => { if (c.token) auth.endSession(c.token); cookie(c, '', 0); return {} })

// --- Spiel
let catalogCache: { key: string; value: unknown } | undefined
on('GET', '/catalog', 'spieler', () => {
  const key = `${contentVersion}|${marketVersion}|${today()}`
  if (catalogCache?.key !== key) catalogCache = { key, value: {
    waren: content.waren, fahrzeuge: content.fahrzeuge, rollen: ROLES, abteilungen: DEPARTMENTS, marktarten: STORE_KINDS, raenge: RANKS, border,
    grosslager: content.grosslager.map(d => ({ ...d, preise: Object.fromEntries(d.waren.map(w => [w, depotPrice(d, goodsById.get(w)!)])) })),
    maerkte: [...markets.values()].filter(m => !m.aus),
  } }
  return catalogCache.value
})
on('GET', '/state', 'spieler', c => game.state(c.user.id))
on('GET', '/live', 'spieler', c => {
  c.res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' })
  c.res.write('retry: 3000\n\nevent: change\ndata: {}\n\n')
  live.connect(c.user.id, c.res)
  return c.res
})
on('GET', '/update', 'spieler', updates.localStatus)
on('GET', '/admin/updates', 'admin', updates.overview)
on('POST', '/admin/updates', 'admin', c => updates.start(c.user))
on('POST', '/admin/updates/suchen', 'admin', updates.search)
on('POST', '/admin/updates/auto', 'admin', c => updates.setAuto(c.user, c.body))
on('GET', '/ranking', 'spieler', () => game.ranking())
on('GET', '/finances', 'spieler', c => game.finances(c.user.id))
on('POST', '/goals/claim', 'spieler', c => game.claim(c.user.id, c.body))
on('POST', '/warehouses', 'spieler', c => game.buildWarehouse(c.user.id, c.body))
on('POST', '/warehouses/:id/name', 'spieler', c => game.renameWarehouse(c.user.id, c.id, c.body))
on('POST', '/warehouses/:id/upgrade', 'spieler', c => game.upgradeDepartment(c.user.id, c.id, c.body))
on('POST', '/warehouses/:id/count', 'spieler', c => game.countStock(c.user.id, c.id))
on('POST', '/warehouses/:id/auto', 'spieler', c => game.setAuto(c.user.id, c.id, c.body))
on('POST', '/stores', 'spieler', c => game.buildStore(c.user.id, c.body))
on('POST', '/stores/:id/upgrade', 'spieler', c => game.upgradeStore(c.user.id, c.id))
on('DELETE', '/stores/:id', 'spieler', c => game.closeStore(c.user.id, c.id))
on('POST', '/staff', 'spieler', c => game.hire(c.user.id, c.body))
on('DELETE', '/staff/:id', 'spieler', c => game.fire(c.user.id, c.id))
on('POST', '/staff/:id/train', 'spieler', c => game.train(c.user.id, c.id))
on('POST', '/staff/:id/promote', 'spieler', c => game.promote(c.user.id, c.id, c.body))
on('POST', '/trucks', 'spieler', c => game.buyTruck(c.user.id, c.body))
on('DELETE', '/trucks/:id', 'spieler', c => game.sellTruck(c.user.id, c.id))
on('POST', '/trucks/:id/repair', 'spieler', c => game.repairTruck(c.user.id, c.id))
on('POST', '/trucks/:id/supply', 'spieler', c => game.supply(c.user.id, c.id, c.body))
on('POST', '/trucks/:id/recall', 'spieler', c => game.recall(c.user.id, c.id))
on('GET', '/orders/:id/suggestion', 'spieler', c => ({ trucks: game.suggest(c.user.id, c.id) }))
on('POST', '/orders/:id/dispatch', 'spieler', c => game.dispatch(c.user.id, c.id, c.body))
on('DELETE', '/orders/:id', 'spieler', c => game.declineOrder(c.user.id, c.id))
on('POST', '/me/password', 'spieler', c => auth.changePassword(c.user, c.body, c.token))
on('POST', '/me/delete', 'spieler', async c => { await auth.deleteAccount(c.user, c.body); cookie(c, '', 0); return {} })

// --- Verwaltung
on('GET', '/admin/dashboard', 'team', () => admin.dashboard())
on('GET', '/admin/players', 'team', c => admin.players(c.url.searchParams))
on('GET', '/admin/players/:id', 'team', c => admin.playerDetail(c.id))
on('POST', '/admin/players/:id', 'team', c => admin.changePlayer(c.user, c.id, c.body))
on('POST', '/admin/announce', 'team', c => admin.announce(c.user, c.body))
on('GET', '/admin/content', 'admin', () => admin.contents())
on('PUT', '/admin/content/:key', 'admin', c => admin.changeContent(c.user, c.key, c.body))
on('DELETE', '/admin/content/:key', 'admin', c => admin.restoreContent(c.user, c.key))
on('GET', '/admin/markets', 'admin', () => ({ markets: [...markets.values()], edited: admin.marketEdits(), kinds: STORE_KINDS }))
on('POST', '/admin/markets', 'admin', c => admin.changeMarket(c.user, null, c.body))
on('PUT', '/admin/markets/:key', 'admin', c => admin.changeMarket(c.user, c.key, c.body))
on('DELETE', '/admin/markets/:key', 'admin', c => admin.restoreMarket(c.user, c.key))
on('GET', '/admin/events', 'admin', () => admin.events())
on('POST', '/admin/events', 'admin', c => admin.addEvent(c.user, c.body))
on('DELETE', '/admin/events/:id', 'admin', c => admin.removeEvent(c.user, c.id))
on('GET', '/admin/audit', 'admin', c => admin.auditLog(Number.parseInt(c.url.searchParams.get('page') ?? '0') || 0))
on('GET', '/admin/backups', 'admin', () => admin.backups())
on('POST', '/admin/backups', 'admin', c => admin.backup(c.user))

// --- Anfragen annehmen
const HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
}
function json(c: { req: IncomingMessage; res: ServerResponse }, status: number, value: unknown) {
  let data: Buffer = Buffer.from(JSON.stringify(value ?? {}))
  const headers: Record<string, string | number> = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  if (data.length > 1400 && /\bgzip\b/.test(String(c.req.headers['accept-encoding']))) { data = gzipSync(data, { level: 4 }); headers['Content-Encoding'] = 'gzip' }
  c.res.writeHead(status, { ...headers, 'Content-Length': data.length }).end(data)
}
async function read(req: IncomingMessage) {
  const parts: Buffer[] = []
  let size = 0
  for await (const part of req) { if ((size += part.length) > 1_000_000) throw new ApiError(413, 'Die Anfrage ist zu groß.'); parts.push(part) }
  if (!size) return {}
  try {
    const body = JSON.parse(Buffer.concat(parts).toString('utf8'))
    need(body && typeof body === 'object' && !Array.isArray(body), 'Ungültige Anfrage.')
    return body
  } catch { throw new ApiError(400, 'Ungültige Anfrage.') }
}
/** Hinter Nginx steht die Adresse des Besuchers im Kopf der Anfrage. Von außen direkt zählt nur die Verbindung. */
function address(req: IncomingMessage) {
  const direct = req.socket.remoteAddress ?? '', real = req.headers['x-real-ip']
  return typeof real === 'string' && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(direct) ? real : direct
}
const origin = new URL(config.baseUrl).origin
async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
  const matching = endpoints.map(e => ({ e, m: e.pattern.exec(url.pathname) })).filter(x => x.m), hit = matching.find(x => x.e.method === req.method)
  need(hit, matching.length ? 'Diese Anfrage ist so nicht möglich.' : 'Diese Adresse gibt es nicht.', matching.length ? 405 : 404)
  const { e, m } = hit
  if (req.method !== 'GET') {
    // Schutz gegen Anfragen, die eine fremde Seite im Namen des Spielers stellt.
    need(!req.headers.origin || req.headers.origin === origin || (config.devOrigin && req.headers.origin === config.devOrigin), 'Diese Anfrage kommt von einer fremden Seite.', 403)
    need(req.headers['x-einzelhandel'] === '1', 'Ungültige Anfrage.', 403)
  }
  const ip = address(req), token = /(?:^|;\s*)EHSESSION=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1] ?? ''
  const user = e.access === 'offen' ? undefined : auth.sessionUser(token)
  if (e.access !== 'offen') {
    need(user, 'Bitte melde dich an.', 401)
    need(e.access === 'spieler' || user.role === 'admin' || (e.access === 'team' && user.role === 'moderator'), 'Dafür fehlt dir das Recht.', 403)
    auth.limit(`api:${user.id}`, 600, 60)
    if (url.pathname.startsWith('/api/v1/state')) live.touch(user.id)
  }
  const body = req.method === 'GET' ? {} : await read(req)
  const result = await e.run({ req, res, url, body, user: user!, token, ip, id: Number(m!.groups?.id), key: m!.groups?.key ?? '' })
  if (result !== res) json({ req, res }, 200, result)
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' }
function files(req: IncomingMessage, res: ServerResponse, url: URL) {
  need(req.method === 'GET' || req.method === 'HEAD', 'Diese Anfrage ist so nicht möglich.', 405)
  let path: string
  try { path = normalize(join(config.webDir, decodeURIComponent(url.pathname))) } catch { throw new ApiError(400, 'Ungültige Adresse.') }
  need(path === config.webDir || path === config.webDir + sep || path.startsWith(config.webDir + sep), 'Diese Adresse gibt es nicht.', 404)
  const asset = url.pathname.startsWith('/assets/')
  if (!existsSync(path) || !statSync(path).isFile()) {
    need(!asset && !extname(path), 'Diese Datei gibt es nicht.', 404)
    path = join(config.webDir, url.pathname === '/admin' || url.pathname.startsWith('/admin/') ? 'admin.html' : 'index.html')
    need(existsSync(path), 'Die Oberfläche fehlt. Baue sie mit „npm run build“ im Ordner web.', 404)
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream', 'Content-Length': statSync(path).size, 'Cache-Control': asset ? 'public, max-age=31536000, immutable' : 'no-cache' })
  if (req.method === 'HEAD') res.end(); else createReadStream(path).on('error', () => res.destroy()).pipe(res)
}

export const server = createServer(async (req, res) => {
  for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v)
  try {
    const url = new URL(req.url ?? '/', 'http://intern')
    need(!config.lokal || req.headers['x-einzelhandel-app'] === config.lokal, 'Dieses Spiel läuft nur in der App.', 403)
    if (url.pathname.startsWith('/api/')) await api(req, res, url)
    else if (url.pathname.startsWith('/karte/')) {
      const data = req.method === 'GET' ? tile(url.pathname.slice(7)) : null
      need(data, 'Diese Kachel gibt es nicht.', 404)
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip', 'Content-Length': data.length, 'Cache-Control': 'public, max-age=86400' }).end(data)
    } else files(req, res, url)
  } catch (e) {
    if (res.headersSent) { res.destroy(); return }
    if (!(e instanceof ApiError)) console.error(`${req.method} ${req.url}:`, e)
    json({ req, res }, e instanceof ApiError ? e.status : 500, { message: e instanceof ApiError ? e.message : 'Da ist etwas schiefgegangen. Bitte versuche es noch einmal.' })
  }
})
