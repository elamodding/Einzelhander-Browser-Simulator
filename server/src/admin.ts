import { randomBytes } from 'node:crypto'
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { checkPassword, endAllSessions, hashPassword } from './auth.ts'
import { config } from './config.ts'
import { FIELDS, RANKS, STORE_KINDS, content, defaults, isEdited, rankOf, resetContent, saveContent, today } from './content.ts'
import { all, db, get, insert, run, tx, type Row } from './db.ts'
import { need } from './errors.ts'
import * as game from './game.ts'
import { inSaxony, loadMarkets, markets, roadDistance, type Market } from './geo.ts'
import { broadcast, changed, disconnect, online } from './live.ts'

export const audit = (admin: Row, action: string, detail = '') => run('INSERT INTO audit(at, user_name, action, detail) VALUES (?, ?, ?, ?)', Date.now(), admin.name, action, detail.slice(0, 500))
const text = (v: unknown, max: number, message: string) => { need(typeof v === 'string' && v.trim() && v.length <= max, message); return v.trim() }

export function dashboard() {
  const day = Date.now() - 86_400_000, n = (sql: string, ...p: any[]) => get(sql, ...p)!.n as number
  return {
    version: config.version, uptime: Math.round(process.uptime()), memory: Math.round(process.memoryUsage().rss / 1e6), database: statSync(join(config.dataDir, 'einzelhandel.db')).size, now: Date.now(),
    leitstelle: !!config.leitstelleApi,
    numbers: {
      players: n('SELECT count(*) AS n FROM users'), newToday: n('SELECT count(*) AS n FROM users WHERE created_at > ?', day), activeToday: n('SELECT count(*) AS n FROM users WHERE seen_at > ?', day), online: online().length,
      stores: n('SELECT count(*) AS n FROM stores'), warehouses: n('SELECT count(*) AS n FROM warehouses'), trucks: n('SELECT count(*) AS n FROM trucks'), driving: n(`SELECT count(*) AS n FROM trucks WHERE status NOT IN ('frei', 'werkstatt')`),
      orders: n('SELECT count(*) AS n FROM orders'), staff: n('SELECT count(*) AS n FROM staff'), credits: n('SELECT coalesce(sum(credits), 0) AS n FROM users'), markets: markets.size,
    },
    done: all(`SELECT day, sum(value) AS value FROM counters WHERE key = 'auftraege' AND day <> 'gesamt' GROUP BY day ORDER BY day`),
    popular: all('SELECT market_id, count(*) AS value FROM stores GROUP BY market_id ORDER BY value DESC, market_id LIMIT 10').map(r => { const m = markets.get(r.market_id); return { name: m ? `${m.name}, ${m.strasse}, ${m.ort}` : r.market_id, value: r.value } }),
    online: online().map(id => get('SELECT id, name FROM users WHERE id = ?', id)).filter(Boolean),
  }
}

// --- Spieler
export function players(query: URLSearchParams) {
  const q = (query.get('q') ?? '').slice(0, 50), page = Math.max(0, Number.parseInt(query.get('page') ?? '0') || 0), like = `%${q.replace(/[\\%_]/g, '\\$&')}%`
  const sort = ({ xp: 'xp DESC', credits: 'credits DESC', seen: 'seen_at DESC', new: 'created_at DESC' } as Record<string, string>)[query.get('sort') ?? ''] ?? 'seen_at DESC'
  return {
    total: get(`SELECT count(*) AS n FROM users WHERE name LIKE ? ESCAPE '\\'`, like)!.n,
    rows: all(`SELECT id, name, role, credits, xp, banned_until, created_at, seen_at, leitstelle_id, (SELECT count(*) FROM stores WHERE user_id = users.id) AS stores FROM users WHERE name LIKE ? ESCAPE '\\' ORDER BY ${sort}, id LIMIT 50 OFFSET ?`, like, page * 50)
      .map(r => ({ ...r, rank: rankOf(r.xp), online: online().includes(r.id) })),
  }
}
const player = (id: number) => { const p = get('SELECT * FROM users WHERE id = ?', id); need(p, 'Diesen Spieler gibt es nicht.', 404); return p }
export function playerDetail(id: number) {
  const { password, ...p } = player(id)
  return { player: { ...p, rank: rankOf(p.xp), hasPassword: !!password }, state: game.state(id), ledger: game.finances(id).ledger.slice(0, 30) }
}
export async function changePlayer(admin: Row, id: number, body: any) {
  const p = player(id), isAdmin = admin.role === 'admin'
  need(isAdmin || p.role === 'player', 'Teammitglieder kann nur ein Admin ändern.', 403)
  switch (body.action) {
    case 'credits':
      need(isAdmin, 'Das darf nur ein Admin.', 403)
      need(Number.isInteger(body.amount) && Math.abs(body.amount) <= 1e10 && body.amount, 'Bitte einen Betrag eingeben.')
      tx(() => { game.book(id, body.amount, 'Korrektur durch das Team'); audit(admin, 'Guthaben geändert', `${p.name}: ${body.amount} €`) })
      break
    case 'xp':
      need(isAdmin, 'Das darf nur ein Admin.', 403)
      need(Number.isInteger(body.amount) && body.amount >= 0 && body.amount <= 1e9, 'Bitte eine Zahl ab 0 eingeben.')
      run('UPDATE users SET xp = ? WHERE id = ?', body.amount, id)
      audit(admin, 'Erfahrung geändert', `${p.name}: ${p.xp} → ${body.amount}`)
      break
    case 'ban': {
      need(admin.id !== id, 'Dich selbst kannst du nicht sperren.')
      need(Number.isInteger(body.hours) && body.hours >= 0 && body.hours <= 1e6, 'Bitte eine Dauer wählen.')
      const reason = body.hours ? text(body.reason, 200, 'Bitte einen Grund angeben.') : null
      run('UPDATE users SET banned_until = ?, ban_reason = ? WHERE id = ?', body.hours ? Date.now() + body.hours * 3_600_000 : null, reason, id)
      if (body.hours) disconnect(id)
      audit(admin, body.hours ? 'Spieler gesperrt' : 'Sperre aufgehoben', `${p.name}${reason ? `, ${body.hours} Stunden: ${reason}` : ''}`)
      break
    }
    case 'message':
      tx(() => { game.message(id, 'info', `Nachricht vom Team: ${text(body.text, 300, 'Bitte einen Text eingeben.')}`); audit(admin, 'Nachricht gesendet', `${p.name}: ${body.text}`) })
      break
    case 'role':
      need(isAdmin, 'Das darf nur ein Admin.', 403)
      need(admin.id !== id, 'Deine eigene Rolle kannst du nicht ändern.')
      need(['player', 'moderator', 'admin'].includes(body.role), 'Diese Rolle gibt es nicht.')
      run('UPDATE users SET role = ? WHERE id = ?', body.role, id)
      audit(admin, 'Rolle geändert', `${p.name}: ${p.role} → ${body.role}`)
      break
    case 'password': {
      need(isAdmin, 'Das darf nur ein Admin.', 403)
      need(p.password, 'Dieses Konto meldet sich mit Leitstelle-Live an.')
      const password = randomBytes(9).toString('base64url')
      run('UPDATE users SET password = ? WHERE id = ?', await hashPassword(checkPassword(password)), id)
      endAllSessions(id)
      audit(admin, 'Passwort zurückgesetzt', p.name)
      return { password }
    }
    case 'delete':
      need(isAdmin, 'Das darf nur ein Admin.', 403)
      need(admin.id !== id, 'Dein eigenes Konto löschst du im Spiel.')
      need(body.name === p.name, 'Zur Bestätigung den Spielernamen eingeben.')
      disconnect(id)
      run('DELETE FROM users WHERE id = ?', id)
      audit(admin, 'Konto gelöscht', p.name)
      return {}
    default: need(false, 'Unbekannte Aktion.')
  }
  changed(id)
  return {}
}

// --- Inhalte
export const contents = () => ({ fields: FIELDS, content, defaults, ranks: RANKS.length, edited: Object.keys(FIELDS).filter(isEdited) })
export function changeContent(admin: Row, key: string, body: any) { saveContent(key, body.value); audit(admin, 'Inhalt geändert', key); broadcast('content', {}) }
export function restoreContent(admin: Row, key: string) { need(Object.hasOwn(FIELDS, key), 'Diesen Inhalt gibt es nicht.', 404); resetContent(key); audit(admin, 'Inhalt auf Vorgabe gesetzt', key); broadcast('content', {}) }

// --- Märkte
export function changeMarket(admin: Row, id: string | null, body: any) {
  const old = id ? markets.get(id) : undefined
  need(!id || old, 'Diesen Markt gibt es nicht.', 404)
  need(typeof body.lat === 'number' && typeof body.lon === 'number' && inSaxony(body.lat, body.lon), 'Der Markt muss in Sachsen liegen.')
  need(roadDistance(body.lat, body.lon) < 6000, 'Hier führt keine Straße hin.')
  need(Object.hasOwn(STORE_KINDS, body.art), 'Bitte eine Art wählen.')
  const value: Omit<Market, 'id'> = {
    name: text(body.name, 60, 'Bitte einen Namen eingeben.'), ort: text(body.ort, 60, 'Bitte einen Ort eingeben.'), kette: old?.kette ?? '', teil: typeof body.teil === 'string' ? body.teil.trim().slice(0, 60) : '',
    strasse: typeof body.strasse === 'string' ? body.strasse.trim().slice(0, 80) : '', art: body.art, lat: body.lat, lon: body.lon, aus: body.aus === true, ...(!old || old.neu ? { neu: true } : {}),
  }
  const key = id ?? `n${randomBytes(5).toString('hex')}`
  run('INSERT INTO market_edits(id, value) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET value = excluded.value', key, JSON.stringify(value))
  loadMarkets()
  audit(admin, id ? 'Markt geändert' : 'Markt angelegt', `${value.name}, ${value.ort}${value.aus ? ' (ausgeblendet)' : ''}`)
  broadcast('content', {})
  return { id: key }
}
export function restoreMarket(admin: Row, id: string) {
  const m = markets.get(id)
  need(m && get('SELECT 1 AS x FROM market_edits WHERE id = ?', id), 'An diesem Markt wurde nichts geändert.', 404)
  need(!m.neu || !get('SELECT 1 AS x FROM stores WHERE market_id = ?', id), 'Spieler besitzen diesen Markt. Blende ihn stattdessen aus.')
  run('DELETE FROM market_edits WHERE id = ?', id)
  loadMarkets()
  audit(admin, m.neu ? 'Markt gelöscht' : 'Markt auf Kartendaten zurückgesetzt', `${m.name}, ${m.ort}`)
  broadcast('content', {})
}
export const marketEdits = () => all('SELECT id FROM market_edits').map(r => r.id)

// --- Events, Durchsagen, Protokoll, Sicherungen
export const events = () => all('SELECT * FROM events ORDER BY starts_at DESC LIMIT 100')
export function addEvent(admin: Row, body: any) {
  const name = text(body.name, 60, 'Bitte einen Namen eingeben.')
  need(typeof body.factor === 'number' && body.factor >= .1 && body.factor <= 10, 'Der Faktor liegt zwischen 0,1 und 10.')
  need(Number.isInteger(body.startsAt) && Number.isInteger(body.endsAt) && body.endsAt > body.startsAt && body.endsAt > Date.now(), 'Das Ende muss nach dem Beginn und in der Zukunft liegen.')
  const id = insert('INSERT INTO events(name, text, factor, starts_at, ends_at) VALUES (?, ?, ?, ?, ?)', name, typeof body.text === 'string' ? body.text.trim().slice(0, 300) : '', body.factor, body.startsAt, body.endsAt)
  audit(admin, 'Event angelegt', name)
  return { id }
}
export function removeEvent(admin: Row, id: number) {
  const e = get('SELECT * FROM events WHERE id = ?', id)
  need(e, 'Dieses Event gibt es nicht.', 404)
  run('DELETE FROM events WHERE id = ?', id)
  audit(admin, 'Event gelöscht', e.name)
}
export function announce(admin: Row, body: any) {
  const message = text(body.text, 300, 'Bitte einen Text eingeben.')
  broadcast('toast', { kind: 'durchsage', text: message })
  audit(admin, 'Durchsage', message)
  return { reached: online().length }
}
export const auditLog = (page: number) => all('SELECT * FROM audit ORDER BY id DESC LIMIT 100 OFFSET ?', Math.max(0, page) * 100)

const backupDir = join(config.dataDir, 'sicherungen')
export const backups = () => { mkdirSync(backupDir, { recursive: true }); return readdirSync(backupDir).filter(f => f.endsWith('.db')).sort().reverse().map(name => ({ name, size: statSync(join(backupDir, name)).size })) }
/** Vollständige Kopie der Datenbank im laufenden Betrieb. Die letzten 14 bleiben. */
export function backup(admin?: Row) {
  mkdirSync(backupDir, { recursive: true })
  const name = `einzelhandel-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.db`
  db.prepare('VACUUM INTO ?').run(join(backupDir, name))
  for (const old of backups().slice(14)) rmSync(join(backupDir, old.name))
  if (admin) audit(admin, 'Sicherung angelegt', name)
  return { name }
}
/** Einmal am Tag eine Sicherung, geprüft beim Start und stündlich. */
export function dailyBackup() { if (!backups().some(b => b.name.startsWith(`einzelhandel-${new Date().toISOString().slice(0, 10)}`))) { backup(); console.log(`Sicherung für ${today()} angelegt`) } }
