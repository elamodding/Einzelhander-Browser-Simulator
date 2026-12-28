import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { config } from './config.ts'
import { content } from './content.ts'
import { get, insert, run, tx, type Row } from './db.ts'
import { ApiError, need } from './errors.ts'
import { disconnect } from './live.ts'

const derive = promisify(scrypt) as (p: string, salt: Buffer, len: number) => Promise<Buffer>
const SESSION_MS = 30 * 86_400_000
export const COOKIE = 'EHSESSION'
export type RoleName = 'player' | 'moderator' | 'admin'

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  return `${salt.toString('base64')}:${(await derive(password.normalize('NFKC'), salt, 32)).toString('base64')}`
}
async function matches(password: string, stored: string | null | undefined) {
  // Auch bei unbekannten Namen rechnen, damit die Antwortzeit nichts verrät.
  const [salt, hash] = (stored ?? `${Buffer.alloc(16).toString('base64')}:${Buffer.alloc(32).toString('base64')}`).split(':')
  const ok = timingSafeEqual(await derive(password.normalize('NFKC'), Buffer.from(salt!, 'base64'), 32), Buffer.from(hash!, 'base64'))
  return ok && !!stored
}

// --- Bremse gegen Ausprobieren
const tries = new Map<string, { n: number; until: number }>()
export function limit(key: string, max: number, seconds: number) {
  const t = tries.get(key), at = Date.now()
  if (!t || t.until < at) { if (tries.size > 50_000) tries.clear(); tries.set(key, { n: 1, until: at + seconds * 1000 }); return }
  if (++t.n > max) throw new ApiError(429, 'Zu viele Versuche. Bitte warte ein paar Minuten.')
}
/** Ein Anschluss: bei IPv6 das ganze /64-Netz. */
const network = (ip: string) => ip.includes(':') && !ip.startsWith('::ffff:') ? ip.split(':').slice(0, 4).join(':') : ip

export function checkName(name: unknown): string {
  need(typeof name === 'string' && /^[\p{L}\p{N}_.-]{3,24}$/u.test(name), 'Der Name braucht 3 bis 24 Zeichen: Buchstaben, Ziffern, Punkt, Binde- oder Unterstrich.')
  return name
}
export function checkPassword(password: unknown): string {
  need(typeof password === 'string' && password.length >= 10 && password.length <= 200, 'Das Passwort braucht mindestens 10 Zeichen.')
  return password
}
export function createUser(name: string, password: string | null, role: RoleName = 'player', leitstelleId: number | null = null) {
  need(!get('SELECT 1 AS x FROM users WHERE name = ?', name), 'Diesen Namen gibt es schon.', 409)
  const at = Date.now()
  return insert('INSERT INTO users(name, password, role, leitstelle_id, credits, created_at, seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)', name, password, role, leitstelleId, content.einstellungen.startguthaben, at, at)
}

const digest = (token: string) => createHash('sha256').update(token).digest('hex')
export function startSession(userId: number) {
  const token = randomBytes(32).toString('base64url')
  run('INSERT INTO sessions(hash, user_id, expires_at) VALUES (?, ?, ?)', digest(token), userId, Date.now() + SESSION_MS)
  return token
}
export const endSession = (token: string) => run('DELETE FROM sessions WHERE hash = ?', digest(token))
export function endAllSessions(userId: number) { run('DELETE FROM sessions WHERE user_id = ?', userId); disconnect(userId) }

function requireAllowed(user: Row) {
  if (user.banned_until && user.banned_until > Date.now()) {
    const until = user.banned_until > Date.now() + 50 * 365 * 86_400_000 ? 'dauerhaft' : `bis ${new Date(user.banned_until).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' })} Uhr`
    throw new ApiError(403, `Dein Konto ist ${until} gesperrt.${user.ban_reason ? ` Grund: ${user.ban_reason}` : ''}`)
  }
  if (content.einstellungen.wartung && user.role === 'player') throw new ApiError(503, content.einstellungen.wartungText || 'Das Spiel wird gerade gewartet.')
}
export function sessionUser(token: string | undefined): Row | undefined {
  if (!token) return undefined
  const user = get('SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ? AND s.expires_at > ?', digest(token), Date.now())
  if (!user) return undefined
  requireAllowed(user)
  if (user.seen_at < Date.now() - 60_000) run('UPDATE users SET seen_at = ? WHERE id = ?', Date.now(), user.id)
  if (user.expires_at < Date.now() + SESSION_MS / 2) run('UPDATE sessions SET expires_at = ? WHERE hash = ?', Date.now() + SESSION_MS, digest(token))
  return user
}

export async function register(body: any, ip: string) {
  need(content.einstellungen.registrierungOffen && !content.einstellungen.wartung, 'Die Registrierung ist zurzeit geschlossen.', 403)
  const name = checkName(body.name), password = checkPassword(body.password)
  limit(`register:${network(ip)}`, 10, 3600)
  return startSession(createUser(name, await hashPassword(password)))
}
/** Auf dem eigenen Rechner reicht der Name, und wer dort spielt, darf auch in die Verwaltung. */
export async function loginLocal(body: any) {
  need(config.lokal, 'Diese Adresse gibt es nicht.', 404)
  const name = checkName(body.name), user = get('SELECT * FROM users WHERE name = ?', name)
  if (user) requireAllowed(user)
  return startSession(user ? user.id : createUser(name, null, 'admin'))
}
export async function login(body: any, ip: string) {
  need(typeof body.name === 'string' && body.name.length <= 200 && typeof body.password === 'string' && body.password.length <= 200, 'Bitte gib Name und Passwort ein.')
  limit(`login:${network(ip)}`, 30, 900)
  limit(`login:${network(ip)}:${body.name.trim().toLowerCase()}`, 8, 900)
  const user = get('SELECT * FROM users WHERE name = ?', body.name.trim())
  if (!await matches(body.password, user?.password)) throw new ApiError(401, 'Name oder Passwort ist falsch.')
  requireAllowed(user!)
  return startSession(user!.id)
}

/**
 * Anmeldung mit dem Konto von Leitstelle-Live. Dieser Server fragt die vorhandene Anmeldung des Spiels auf demselben Rechner und meldet sich dort
 * gleich wieder ab. Am Spiel ändert sich dadurch nichts, das Passwort wird hier nicht gespeichert.
 */
export async function loginWithGame(body: any, ip: string) {
  need(config.leitstelleApi, 'Die Anmeldung mit Leitstelle-Live ist hier nicht eingerichtet.', 404)
  need(typeof body.name === 'string' && body.name.length <= 200 && typeof body.password === 'string' && body.password.length <= 200, 'Bitte gib Name und Passwort ein.')
  limit(`game:${network(ip)}`, 20, 900)
  const cookies = new Map<string, string>()
  const call = async (method: string, path: string, data?: unknown) => {
    const headers: Record<string, string> = { 'X-Forwarded-For': ip, Accept: 'application/json' }
    if (cookies.size) headers.Cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ')
    if (cookies.has('XSRF-TOKEN')) headers['X-XSRF-TOKEN'] = cookies.get('XSRF-TOKEN')!
    if (data) headers['Content-Type'] = 'application/json'
    const res = await fetch(config.leitstelleApi + path, { method, headers, body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(10_000), redirect: 'error' })
    for (const c of res.headers.getSetCookie()) { const [, k, v] = /^([^=]+)=([^;]*)/.exec(c) ?? []; if (k && v) cookies.set(k, v); else if (k) cookies.delete(k) }
    return res
  }
  let profile: any
  try {
    // Spring legt das CSRF-Token erst an, wenn eine Anfrage es braucht. Ein erster Versuch ohne Token holt es ab.
    await call('GET', '/api/v1/config').then(r => r.arrayBuffer())
    if (!cookies.has('XSRF-TOKEN')) await call('POST', '/api/v1/auth/login', { login: '', password: '' }).then(r => r.arrayBuffer())
    const res = await call('POST', '/api/v1/auth/login', { login: body.name, password: body.password }), data: any = await res.json().catch(() => null)
    if (!res.ok) throw new ApiError([401, 403, 429].includes(res.status) ? res.status : 502, typeof data?.message === 'string' ? data.message : 'Leitstelle-Live hat die Anmeldung abgelehnt.')
    profile = data
    await call('POST', '/api/v1/auth/logout').then(r => r.arrayBuffer()).catch(() => undefined)
  } catch (e) {
    if (e instanceof ApiError) throw e
    console.error('Leitstelle-Live nicht erreichbar:', e)
    throw new ApiError(502, 'Leitstelle-Live ist gerade nicht erreichbar. Bitte versuche es später noch einmal.')
  }
  need(Number.isSafeInteger(profile?.id) && typeof profile.name === 'string', 'Leitstelle-Live hat unerwartet geantwortet.', 502)
  const user = tx(() => {
    const known = get('SELECT * FROM users WHERE leitstelle_id = ?', profile.id)
    if (known) return known
    need(content.einstellungen.registrierungOffen && !content.einstellungen.wartung, 'Neue Konten sind zurzeit nicht möglich.', 403)
    // Hat hier schon jemand anderes diesen Namen, bekommt der Neue eine Zahl dahinter.
    let name = profile.name.slice(0, 24)
    for (let i = 2; get('SELECT 1 AS x FROM users WHERE name = ?', name); i++) name = `${profile.name.slice(0, 20)}-${i}`
    return get('SELECT * FROM users WHERE id = ?', createUser(name, null, 'player', profile.id))!
  })
  requireAllowed(user)
  return startSession(user.id)
}

export async function changePassword(user: Row, body: any, token: string) {
  need(user.password, 'Du meldest dich mit Leitstelle-Live an. Dein Passwort änderst du dort.')
  limit(`password:${user.id}`, 8, 900)
  need(typeof body.old === 'string' && await matches(body.old.slice(0, 200), user.password), 'Das bisherige Passwort ist falsch.')
  run('UPDATE users SET password = ? WHERE id = ?', await hashPassword(checkPassword(body.password)), user.id)
  run('DELETE FROM sessions WHERE user_id = ? AND hash <> ?', user.id, digest(token))
}
export async function deleteAccount(user: Row, body: any) {
  need(body.name === user.name, 'Gib zur Bestätigung deinen Spielernamen ein.')
  if (user.password) { limit(`password:${user.id}`, 8, 900); need(typeof body.password === 'string' && await matches(body.password.slice(0, 200), user.password), 'Das Passwort ist falsch.') }
  need(user.role !== 'admin' || get(`SELECT count(*) AS n FROM users WHERE role = 'admin'`)!.n > 1, 'Der letzte Admin kann sein Konto nicht löschen.')
  disconnect(user.id)
  run('DELETE FROM users WHERE id = ?', user.id)
}
