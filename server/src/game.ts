import { ACHIEVEMENTS, DAILY, DEPARTMENTS, ROLES, STORE_KINDS, content, depotPrice, goodsById, hash, rankOf, RANKS, seasonNow, templatesById, today, typesById, type Goal, type Klasse, type Template, type TruckType } from './content.ts'
import { all, get, insert, run, tx, type Row } from './db.ts'
import { need } from './errors.ts'
import { distance, inSaxony, markets, roadDistance, route, type Trip } from './geo.ts'
import { active, changed, toast } from './live.ts'

export const MAX_LEVEL = 10
const now = () => Date.now()
const S = () => content.einstellungen
const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!
const between = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1))
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)
const euro = (v: number) => `${Math.round(v).toLocaleString('de-DE')} €`
const int = (v: unknown, min: number, max: number, message: string) => { need(typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max, message); return v }

type Amounts = Record<string, number>
/** Was ein Auftrag braucht oder schon bekommen hat. */
interface Need { waren?: Amounts; abholung?: number; rolle?: string; anzahl?: number }

// --- Geld, Erfahrung, Meldungen
export function book(userId: number, amount: number, text: string) {
  const value = Math.round(amount)
  if (value < 0) need(run('UPDATE users SET credits = credits + ? WHERE id = ? AND credits >= ?', value, userId, -value).changes, `Dafür fehlt dir Geld. Du brauchst ${euro(-value)}.`)
  else run('UPDATE users SET credits = credits + ? WHERE id = ?', value, userId)
  if (value) run('INSERT INTO ledger(user_id, at, amount, text) VALUES (?, ?, ?, ?)', userId, now(), value, text)
  changed(userId)
}
export function message(userId: number, kind: 'gut' | 'schlecht' | 'info', text: string) {
  run('INSERT INTO messages(user_id, at, kind, text) VALUES (?, ?, ?, ?)', userId, now(), kind, text)
  toast(userId, kind, text)
  changed(userId)
}
function gainXp(userId: number, xp: number) {
  const before = get('SELECT xp FROM users WHERE id = ?', userId)!.xp, plus = Math.round(xp * S().epfaktor)
  run('UPDATE users SET xp = xp + ? WHERE id = ?', plus, userId)
  const rank = rankOf(before + plus)
  if (rank > rankOf(before)) {
    book(userId, rank * 10000, `Prämie Rang ${rank}`)
    message(userId, 'gut', `Neuer Rang: ${RANKS[rank - 1]!.name}. Prämie ${euro(rank * 10000)}.`)
  }
}
function count(userId: number, key: string, value: number) {
  for (const day of [today(), 'gesamt']) run('INSERT INTO counters(user_id, day, key, value) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET value = value + excluded.value', userId, day, key, value)
}

// --- Personal
const FIRST = ['Anna', 'Ben', 'Clara', 'Dirk', 'Emil', 'Frieda', 'Georg', 'Heike', 'Ines', 'Jens', 'Katrin', 'Lars', 'Mandy', 'Nico', 'Olga', 'Peggy', 'Ronny', 'Silke', 'Thomas', 'Uta', 'Viktor', 'Wiebke', 'Yasmin', 'Karim', 'Linh', 'Marek', 'Jana', 'Holger', 'Doreen', 'Falk']
const LAST = ['Müller', 'Schmidt', 'Richter', 'Lehmann', 'Zschoche', 'Fritzsche', 'Noack', 'Böhme', 'Krause', 'Naumann', 'Winkler', 'Hofmann', 'Uhlig', 'Seidel', 'Schubert', 'Kretschmar', 'Nguyen', 'Kowalski', 'Hempel', 'Dietze', 'Reichelt', 'Opitz', 'Mehnert', 'Jentzsch', 'Weigel', 'Haase']
/** Nachnamen wiederholen sich erst, wenn alle vergeben sind. */
function newName(userId: number) {
  const used = new Set(all('SELECT name FROM staff WHERE user_id = ?', userId).map(s => String(s.name).split(' ').at(-1)))
  const free = LAST.filter(n => !used.has(n))
  return `${pick(FIRST)} ${pick(free.length ? free : LAST)}`
}
const addStaff = (userId: number, role: string, place: { store?: number; warehouse?: number }, level = 1) =>
  insert('INSERT INTO staff(user_id, role, name, level, store_id, warehouse_id) VALUES (?, ?, ?, ?, ?, ?)', userId, role, newName(userId), level, place.store ?? null, place.warehouse ?? null)
export const staffXpFor = (level: number) => Math.round(60 * level ** 1.6)
function staffXp(id: number, xp: number) {
  const s = get('SELECT * FROM staff WHERE id = ?', id)
  if (!s || s.level >= MAX_LEVEL) return
  let { level } = s, left = s.xp + xp
  while (level < MAX_LEVEL && left >= staffXpFor(level)) { left -= staffXpFor(level); level++ }
  run('UPDATE staff SET level = ?, xp = ? WHERE id = ?', level, level >= MAX_LEVEL ? 0 : left, id)
  if (level > s.level) message(s.user_id, 'gut', `${s.name} (${ROLES[s.role]!.name}) ist jetzt Stufe ${level}.`)
}
/** Zusammengezählte Leistung freier Mitarbeiter. Der zehnte hilft weniger als der erste. */
const crew = (warehouseId: number, role: string) => all('SELECT level FROM staff WHERE warehouse_id = ? AND role = ? AND busy_until IS NULL', warehouseId, role).reduce((a, s) => a + 1 + s.level * .15, 0)
const speedup = (power: number, department: number) => (1 / (1 + Math.sqrt(power) * .35)) * .92 ** department

// --- Eigene Objekte laden
const own = (table: 'stores' | 'warehouses' | 'trucks' | 'staff' | 'orders', userId: number, id: unknown): Row => {
  need(typeof id === 'number' && Number.isInteger(id), 'Ungültige Anfrage.')
  const row = get(`SELECT * FROM ${table} WHERE id = ? AND user_id = ?`, id, userId)
  need(row, 'Das gibt es nicht mehr.', 404)
  return row
}
const parse = <T>(text: string) => JSON.parse(text) as T
export const capacity = (departments: Record<string, number>, klasse: Klasse) => { const d = DEPARTMENTS[klasse]!; return (departments[klasse] ?? 0) * d.je! }
const upgradePrice = (base: number, level: number) => Math.round(base * 1.45 ** level / 100) * 100
const staffLimit = (kind: string, level: number) => Math.ceil(STORE_KINDS[kind]!.verkaeufer * (1 + (level - 1) * .25)) + 4
const freeStaffSpot = (userId: number, role: string, storeId: number | null, warehouseId: number | null) => {
  if (ROLES[role]!.ort === 'markt') {
    need(storeId, 'Wähle einen Markt.')
    const s = own('stores', userId, storeId)
    const used = all('SELECT role FROM staff WHERE store_id = ?', storeId)
    if (role !== 'verkaeufer') need(!used.some(u => u.role === role), `Der Markt hat schon eine Stelle „${ROLES[role]!.name}“ besetzt.`)
    need(used.length < staffLimit(marketOf(s).art, s.level), 'Im Markt ist keine Stelle mehr frei. Baue ihn aus.')
  } else {
    need(warehouseId, 'Wähle ein Lager.')
    const w = own('warehouses', userId, warehouseId)
    need(get('SELECT count(*) AS n FROM staff WHERE warehouse_id = ?', warehouseId)!.n < parse<Amounts>(w.departments).sozial! * 8, 'Die Sozialräume sind voll. Baue sie aus.')
  }
}
const UNKNOWN = { id: '', name: 'Geschlossener Markt', kette: '', art: 'nahversorger', strasse: '', ort: '', teil: '', lat: 51.05, lon: 13.74 }
const marketOf = (store: Row) => markets.get(store.market_id) ?? UNKNOWN
const storeName = (store: Row) => { const m = marketOf(store); return `${m.name}, ${m.ort}` }

// --- Bauen
export const warehousePrice = (owned: number) => owned ? 180000 + 90000 * (owned - 1) : 110000
export function buildWarehouse(userId: number, body: any) {
  const { lat, lon } = body, name = cleanName(body.name, 'Regionallager')
  need(typeof lat === 'number' && typeof lon === 'number' && inSaxony(lat, lon), 'Gebaut wird nur in Sachsen.')
  need(roadDistance(lat, lon) < 2500, 'Hier führt keine größere Straße hin. Ein LKW käme nicht durch.')
  return tx(() => {
    const list = all('SELECT id FROM warehouses WHERE user_id = ?', userId)
    need(list.length < 20, 'Mehr als 20 Lager gehen nicht.')
    book(userId, -warehousePrice(list.length), `Lager ${name} gebaut`)
    const departments = Object.fromEntries(Object.entries(DEPARTMENTS).map(([k, d]) => [k, d.start]))
    const stock = list.length ? {} : { trocken: 10, getraenke: 8, back: 6, drogerie: 4, obst: 6, molkerei: 5 }
    const id = insert('INSERT INTO warehouses(user_id, name, lat, lon, departments, stock, counted_at) VALUES (?, ?, ?, ?, ?, ?, ?)', userId, name, lat, lon, JSON.stringify(departments), JSON.stringify(stock), now())
    for (const role of ['fahrer', 'fahrer', 'wareneingang', 'logistik']) addStaff(userId, role, { warehouse: id })
    message(userId, 'gut', `${name} steht. Zwei Fahrer und zwei Lagermitarbeiter fangen gleich an.`)
    return { id }
  })
}
function cleanName(value: unknown, fallback: string) {
  need(value === undefined || typeof value === 'string', 'Ungültiger Name.')
  const name = (value ?? '').replace(/\s+/g, ' ').trim()
  need(name.length <= 40 && !/[<>\p{Cc}]/u.test(name), 'Der Name darf höchstens 40 Zeichen haben.')
  return name || fallback
}
export function renameWarehouse(userId: number, id: number, body: any) {
  const w = own('warehouses', userId, id)
  run('UPDATE warehouses SET name = ? WHERE id = ?', cleanName(body.name, w.name), id)
  changed(userId)
}
export function upgradeDepartment(userId: number, id: number, body: any) {
  need(typeof body.department === 'string' && Object.hasOwn(DEPARTMENTS, body.department), 'Diese Abteilung gibt es nicht.')
  const d = DEPARTMENTS[body.department]!
  tx(() => {
    const w = own('warehouses', userId, id), level = parse<Amounts>(w.departments)[body.department] ?? 0
    need(!w.building, 'Hier wird schon gebaut.')
    need(level < 12, 'Diese Abteilung ist voll ausgebaut.')
    book(userId, -upgradePrice(d.preis, level), `${w.name}: ${d.name} Stufe ${level + 1}`)
    run('UPDATE warehouses SET building = ?, build_until = ? WHERE id = ?', body.department, now() + d.sekunden * (level + 1) * S().baufaktor * 1000, id)
  })
}
/** Zählen bringt den Bestand wieder in Ordnung. Ohne Inventur dauert das Beladen nach und nach länger. */
export const accuracy = (countedAt: number) => Math.max(60, 100 - (now() - countedAt) / 3_600_000)
export function countStock(userId: number, id: number) {
  tx(() => {
    const w = own('warehouses', userId, id)
    const s = get(`SELECT * FROM staff WHERE warehouse_id = ? AND role = 'inventur' AND busy_until IS NULL ORDER BY level DESC LIMIT 1`, id)
    need(s, 'Dafür brauchst du hier einen freien Inventurhelfer.')
    need(accuracy(w.counted_at) < 98, 'Hier wurde gerade erst gezählt.')
    run(`UPDATE staff SET task = 'inventur', busy_until = ? WHERE id = ?`, now() + Math.round(600_000 / (1 + s.level * .1)), s.id)
    changed(userId)
  })
}
export function setAuto(userId: number, id: number, body: any) {
  need(typeof body.on === 'boolean', 'Ungültige Anfrage.')
  own('warehouses', userId, id)
  need(!body.on || hasManager(id), 'Dafür braucht das Lager einen Bezirksleiter ab Stufe 3.')
  run('UPDATE warehouses SET auto = ? WHERE id = ?', body.on ? 1 : 0, id)
  changed(userId)
}
const hasManager = (warehouseId: number) => !!get(`SELECT 1 AS x FROM staff WHERE warehouse_id = ? AND role = 'bezirksleiter' AND level >= 3`, warehouseId)

export function buildStore(userId: number, body: any) {
  const m = markets.get(body.marketId)
  need(m && !m.aus, 'Diesen Markt gibt es nicht.', 404)
  const kind = STORE_KINDS[m.art]!
  return tx(() => {
    need(get('SELECT 1 AS x FROM warehouses WHERE user_id = ?', userId), 'Baue zuerst ein Lager. Von dort kommt die Ware.')
    need(!get('SELECT 1 AS x FROM stores WHERE user_id = ? AND market_id = ?', userId, m.id), 'Dieser Markt gehört dir schon.')
    book(userId, -kind.preis, `${m.name}, ${m.ort} gebaut`)
    const id = insert('INSERT INTO stores(user_id, market_id, shelf, paid) VALUES (?, ?, ?, ?)', userId, m.id, Math.round(kind.regal * .4), kind.preis)
    for (let i = 0; i < Math.ceil(kind.verkaeufer / 2); i++) addStaff(userId, 'verkaeufer', { store: id })
    count(userId, 'maerkte', 1)
    gainXp(userId, 40)
    run('UPDATE users SET next_order_at = min(next_order_at, ?) WHERE id = ?', now() + 5000, userId)
    message(userId, 'gut', `${m.name} in ${m.ort} öffnet die Türen.`)
    return { id }
  })
}
export function upgradeStore(userId: number, id: number) {
  tx(() => {
    const s = own('stores', userId, id), kind = STORE_KINDS[marketOf(s).art]!
    need(!s.build_until, 'Hier wird schon umgebaut.')
    need(s.level < 8, 'Der Markt ist voll ausgebaut.')
    const price = Math.round(kind.preis * .35 * s.level)
    book(userId, -price, `${storeName(s)}: Ausbau auf Stufe ${s.level + 1}`)
    run('UPDATE stores SET build_until = ?, paid = paid + ? WHERE id = ?', now() + 300_000 * s.level * S().baufaktor, price, id)
  })
}
export function closeStore(userId: number, id: number) {
  tx(() => {
    const s = own('stores', userId, id)
    need(!get('SELECT 1 AS x FROM trucks WHERE store_id = ?', id), 'Zu diesem Markt sind noch Fahrzeuge unterwegs.')
    book(userId, Math.round(s.paid / 2 + s.till), `${storeName(s)} verkauft`)
    // Personal und offene Aufträge gehen mit dem Markt.
    run('DELETE FROM stores WHERE id = ?', id)
    run(`UPDATE counters SET value = value - 1 WHERE user_id = ? AND day = 'gesamt' AND key = 'maerkte'`, userId)
  })
}

// --- Personal
export function hire(userId: number, body: any) {
  need(typeof body.role === 'string' && Object.hasOwn(ROLES, body.role), 'Diese Stelle gibt es nicht.')
  const role = ROLES[body.role]!
  return tx(() => {
    freeStaffSpot(userId, body.role, body.storeId ?? null, body.warehouseId ?? null)
    book(userId, -role.preis, `${role.name} eingestellt`)
    return { id: addStaff(userId, body.role, role.ort === 'markt' ? { store: body.storeId } : { warehouse: body.warehouseId }) }
  })
}
const idle = (s: Row) => need(!s.busy_until && !s.truck_id, `${s.name} ist gerade beschäftigt.`)
export function fire(userId: number, id: number) {
  const s = own('staff', userId, id)
  idle(s)
  run('DELETE FROM staff WHERE id = ?', id)
  changed(userId)
}
export const trainingPrice = (level: number) => 1200 * level
export function train(userId: number, id: number) {
  tx(() => {
    const s = own('staff', userId, id)
    idle(s)
    need(s.level < MAX_LEVEL, 'Höher geht es nicht.')
    book(userId, -trainingPrice(s.level), `Schulung für ${s.name}`)
    run(`UPDATE staff SET task = 'schulung', busy_until = ? WHERE id = ?`, now() + 240_000 * s.level * S().baufaktor, id)
  })
}
export function promote(userId: number, id: number, body: any) {
  tx(() => {
    const s = own('staff', userId, id), step = ROLES[s.role]!.aufstieg.find(a => a.zu === body.role)
    need(step, 'Dieser Aufstieg ist nicht möglich.')
    idle(s)
    need(s.level >= step.stufe, `Dafür braucht es Stufe ${step.stufe}.`)
    const target = ROLES[step.zu]!
    // Auf der neuen Stelle zählt die Hälfte der Erfahrung.
    const level = Math.max(1, Math.floor(s.level / 2) - 1)
    let store = s.store_id, warehouse = s.warehouse_id
    if (target.ort !== ROLES[s.role]!.ort) { warehouse = body.warehouseId ?? null; store = null }
    freeStaffSpot(userId, step.zu, store, warehouse)
    run('UPDATE staff SET role = ?, level = ?, xp = 0, store_id = ?, warehouse_id = ? WHERE id = ?', step.zu, level, store, warehouse, id)
    count(userId, 'befoerderung', 1)
    message(userId, 'gut', `${s.name} ist jetzt ${target.name}.`)
  })
}

// --- Fuhrpark
export function buyTruck(userId: number, body: any) {
  const type = typesById.get(body.type)
  need(type, 'Dieses Fahrzeug gibt es nicht.', 404)
  return tx(() => {
    const w = own('warehouses', userId, body.warehouseId)
    need(rankOf(get('SELECT xp FROM users WHERE id = ?', userId)!.xp) >= type.rang, `${type.name} gibt es ab Rang ${type.rang}.`)
    need(get('SELECT count(*) AS n FROM trucks WHERE warehouse_id = ?', w.id)!.n < parse<Amounts>(w.departments).fuhrpark! * 4, 'Der Fuhrpark ist voll. Baue Stellplätze an.')
    book(userId, -type.preis, `${type.name} gekauft`)
    const id = insert(`INSERT INTO trucks(user_id, warehouse_id, type, name) VALUES (?, ?, ?, '')`, userId, w.id, type.id)
    run('UPDATE trucks SET name = ? WHERE id = ?', `EH-${String.fromCharCode(65 + id % 26)} ${100 + id}`, id)
    return { id }
  })
}
const parked = (t: Row) => need(t.status === 'frei', `${t.name} ist unterwegs.`)
export function sellTruck(userId: number, id: number) {
  tx(() => {
    const t = own('trucks', userId, id), type = typesById.get(t.type)!
    parked(t)
    book(userId, Math.round(type.preis * .5 * (1 - t.wear / 200)), `${type.name} verkauft`)
    run('DELETE FROM trucks WHERE id = ?', id)
  })
}
export const repairPrice = (wear: number, type: TruckType) => Math.round(wear * type.preis / 2500)
export function repairTruck(userId: number, id: number) {
  tx(() => {
    const t = own('trucks', userId, id)
    parked(t)
    need(t.wear >= 5, 'Das Fahrzeug ist in Ordnung.')
    book(userId, -repairPrice(t.wear, typesById.get(t.type)!), `Werkstatt für ${t.name}`)
    run(`UPDATE trucks SET status = 'werkstatt', started_at = ?, until = ? WHERE id = ?`, now(), now() + Math.round(t.wear * 4000), id)
  })
}
/** Setzt ein Fahrzeug in Bewegung oder startet seinen nächsten Abschnitt. */
function step(id: number, status: string, seconds: number, trip?: Trip) {
  const at = now()
  run('UPDATE trucks SET status = ?, started_at = ?, until = ?, path = ?, trip_meters = ? WHERE id = ?', status, at, at + Math.max(1, Math.round(seconds * 1000)), trip ? JSON.stringify(trip.path) : null, trip?.meters ?? null, id)
}
function driveSeconds(truck: Row, trip: Trip) {
  const driver = get('SELECT max(level) AS l FROM staff WHERE truck_id = ?', truck.id)!.l ?? 1
  return trip.seconds / typesById.get(truck.type)!.tempo / (1 + driver * .015) / S().fahrtfaktor
}
function driven(t: Row, meters: number) {
  const type = typesById.get(t.type)!, km = meters / 1000
  run('UPDATE trucks SET meters = meters + ?, wear = min(100, wear + ?) WHERE id = ?', Math.round(meters), km * .04, t.id)
  run('UPDATE users SET credits = max(0, credits - ?) WHERE id = ?', Math.round(km * type.kmKosten), t.user_id)
  count(t.user_id, 'kilometer', Math.round(km))
}
function crewUp(t: Row, type: TruckType, need_: { role: string; count: number }) {
  const found = all('SELECT id FROM staff WHERE warehouse_id = ? AND role = ? AND busy_until IS NULL AND truck_id IS NULL ORDER BY level DESC LIMIT ?', t.warehouse_id, need_.role, need_.count)
  need(found.length, `Für ${type.name} ist kein Mitarbeiter „${ROLES[need_.role]!.name}“ frei.`)
  for (const s of found) run('UPDATE staff SET truck_id = ? WHERE id = ?', t.id, s.id)
  return found.length
}
const SEATS = { pkw: 4, service: 2, lkw: 0 }

// --- Einkauf im Großlager
function room(w: Row) {
  const departments = parse<Amounts>(w.departments), used: Record<Klasse, number> = { trocken: 0, kuehl: 0, tk: 0 }
  const add = (goods: Amounts) => { for (const [g, n] of Object.entries(goods)) used[goodsById.get(g)!.klasse] += n }
  add(parse(w.stock))
  // Was unterwegs ist, braucht nachher auch Platz, dazu gehört Ware auf dem Weg zu einem Markt nicht.
  for (const t of all('SELECT cargo FROM trucks WHERE warehouse_id = ? AND depot_id IS NOT NULL AND cargo IS NOT NULL', w.id)) add(parse<Need>(t.cargo).waren ?? {})
  return (Object.keys(used) as Klasse[]).reduce((o, k) => ({ ...o, [k]: capacity(departments, k) - used[k] }), {} as Record<Klasse, number>)
}
export function supply(userId: number, id: number, body: any) {
  const depot = content.grosslager.find(d => d.id === body.depotId)
  need(depot, 'Dieses Großlager gibt es nicht.', 404)
  need(body.goods && typeof body.goods === 'object', 'Wähle Ware aus.')
  tx(() => {
    const t = own('trucks', userId, id), type = typesById.get(t.type)!, w = own('warehouses', userId, t.warehouse_id)
    parked(t)
    need(type.art === 'lkw', 'Dieses Fahrzeug lädt keine Paletten.')
    need(t.wear < 100, `${t.name} muss zuerst in die Werkstatt.`)
    const free = room(w), goods: Amounts = {}
    let price = 0
    for (const [g, n] of Object.entries(body.goods as Amounts)) {
      if (n === 0) continue
      int(n, 1, 100, 'Ungültige Menge.')
      const good = goodsById.get(g)
      need(good && depot.waren.includes(g), 'Diese Ware führt das Großlager nicht.')
      need(type.klassen.includes(good.klasse), `${type.name} kann ${good.name} nicht kühlen.`)
      need((free[good.klasse] -= n) >= 0, `Für ${good.name} fehlt Platz im ${DEPARTMENTS[good.klasse]!.name}.`)
      goods[g] = n
      price += n * depotPrice(depot, good)
    }
    need(sum(goods), 'Wähle Ware aus.')
    need(sum(goods) <= type.paletten, `${type.name} lädt höchstens ${type.paletten} Paletten.`)
    book(userId, -price, `${sum(goods)} Paletten von ${depot.name}`)
    crewUp(t, type, { role: 'fahrer', count: 1 })
    const trip = route(w.lat, w.lon, depot.lat, depot.lon)
    run('UPDATE trucks SET depot_id = ?, cargo = ? WHERE id = ?', depot.id, JSON.stringify({ waren: goods } satisfies Need), id)
    step(id, 'anfahrt', driveSeconds(t, trip), trip)
    changed(userId)
  })
}

// --- Aufträge
const emptyDone = (): Need => ({ waren: {}, abholung: 0, anzahl: 0 })
function add(a: Need, b: Need) {
  for (const [g, n] of Object.entries(b.waren ?? {})) (a.waren ??= {})[g] = (a.waren[g] ?? 0) + n
  a.abholung = (a.abholung ?? 0) + (b.abholung ?? 0)
  a.anzahl = (a.anzahl ?? 0) + (b.anzahl ?? 0)
  return a
}
/** Was noch fehlt, wenn alles Erledigte und alles auf dem Hinweg abgezogen ist. */
function missing(order: Row) {
  const wanted = parse<Need>(order.need), have = parse<Need>(order.done)
  for (const t of all(`SELECT cargo FROM trucks WHERE order_id = ? AND cargo IS NOT NULL AND status IN ('laden', 'anfahrt', 'arbeit')`, order.id)) add(have, parse(t.cargo))
  const waren: Amounts = {}
  for (const [g, n] of Object.entries(wanted.waren ?? {})) { const left = n - (have.waren?.[g] ?? 0); if (left > 0) waren[g] = left }
  return { waren, abholung: Math.max(0, (wanted.abholung ?? 0) - (have.abholung ?? 0)), rolle: wanted.rolle ?? '', anzahl: Math.max(0, (wanted.anzahl ?? 0) - (have.anzahl ?? 0)) }
}
const covered = (m: ReturnType<typeof missing>) => !sum(m.waren) && !m.abholung && !m.anzahl
const templateOf = (o: Row): Template => templatesById.get(o.template) ?? { ...content.auftraege[0]!, name: 'Auftrag', text: '', arbeit: 60 }

/** Was dieses Fahrzeug zu dem Auftrag beitragen könnte, ohne etwas zu ändern. */
function load(t: Row, m: ReturnType<typeof missing>, stock: Amounts, taken = 0): Need | null {
  const type = typesById.get(t.type)!
  if (m.anzahl) {
    if (type.art !== (m.rolle === 'techniker' ? 'service' : 'pkw')) return null
    const people = get('SELECT count(*) AS n FROM staff WHERE warehouse_id = ? AND role = ? AND busy_until IS NULL AND truck_id IS NULL', t.warehouse_id, m.rolle)!.n - taken
    const n = Math.min(m.anzahl, SEATS[type.art], people)
    return n > 0 ? { rolle: m.rolle, anzahl: n } : null
  }
  if (type.art !== 'lkw') return null
  if (m.abholung) return { abholung: Math.min(m.abholung, type.paletten) }
  let left = type.paletten
  const waren: Amounts = {}
  for (const [g, n] of Object.entries(m.waren)) {
    if (!type.klassen.includes(goodsById.get(g)!.klasse)) continue
    const take = Math.min(n, left, stock[g] ?? 0)
    if (take) { waren[g] = take; left -= take }
  }
  return sum(waren) ? { waren } : null
}
export function dispatch(userId: number, orderId: number, body: any) {
  need(Array.isArray(body.trucks) && body.trucks.length && body.trucks.length <= 30 && new Set(body.trucks).size === body.trucks.length, 'Wähle Fahrzeuge aus.')
  return tx(() => {
    const order = own('orders', userId, orderId), store = own('stores', userId, order.store_id), m = marketOf(store)
    for (const id of body.trucks) {
      const t = own('trucks', userId, id), type = typesById.get(t.type)!, w = own('warehouses', userId, t.warehouse_id)
      parked(t)
      need(t.wear < 100, `${t.name} muss zuerst in die Werkstatt.`)
      const open = missing(order), stock = parse<Amounts>(w.stock)
      need(!covered(open), 'Es ist schon genug unterwegs.')
      const cargo = load(t, open, stock)
      need(cargo, cargoProblem(type, open, w.name))
      crewUp(t, type, cargo.rolle ? { role: cargo.rolle, count: cargo.anzahl! } : { role: 'fahrer', count: 1 })
      for (const [g, n] of Object.entries(cargo.waren ?? {})) stock[g]! -= n
      run('UPDATE warehouses SET stock = ? WHERE id = ?', JSON.stringify(stock), w.id)
      run('UPDATE trucks SET order_id = ?, store_id = ?, cargo = ? WHERE id = ?', order.id, store.id, JSON.stringify(cargo), id)
      const pallets = sum(cargo.waren ?? {})
      if (pallets) step(id, 'laden', (15 + pallets * 5) * speedup(crew(w.id, 'logistik'), parse<Amounts>(w.departments).kommission ?? 0) * (2 - accuracy(w.counted_at) / 100))
      else { const trip = route(w.lat, w.lon, m.lat, m.lon); step(id, 'anfahrt', driveSeconds(t, trip), trip) }
    }
    changed(userId)
    return { missing: missing(order) }
  })
}
function cargoProblem(type: TruckType, open: ReturnType<typeof missing>, warehouse: string) {
  if (open.anzahl) return open.rolle === 'techniker' ? 'Dafür brauchst du einen Servicewagen und einen freien Servicetechniker.' : `Dafür brauchst du einen Dienstwagen und einen freien Mitarbeiter „${ROLES[open.rolle]!.name}“.`
  if (type.art !== 'lkw') return 'Dafür brauchst du einen LKW.'
  const fits = Object.keys(open.waren).filter(g => type.klassen.includes(goodsById.get(g)!.klasse))
  if (!fits.length) return `${type.name} kann die fehlende Ware nicht kühlen.`
  return `In ${warehouse} fehlt: ${fits.map(g => goodsById.get(g)!.name).join(', ')}. Hole Nachschub aus einem Großlager.`
}
/** Sucht die nächsten freien Fahrzeuge aus, die zusammen am meisten erledigen. */
export function suggest(userId: number, orderId: number, onlyAuto = false): number[] {
  const order = own('orders', userId, orderId), m = marketOf(own('stores', userId, order.store_id)), open = missing(order)
  const houses = new Map(all('SELECT * FROM warehouses WHERE user_id = ?', userId).filter(w => !onlyAuto || (w.auto && hasManager(w.id)))
    .map(w => [w.id, { stock: parse<Amounts>(w.stock), meters: distance(w.lat, w.lon, m.lat, m.lon), drivers: get(`SELECT count(*) AS n FROM staff WHERE warehouse_id = ? AND role = 'fahrer' AND busy_until IS NULL AND truck_id IS NULL`, w.id)!.n as number, taken: 0 }]))
  let free = all(`SELECT * FROM trucks WHERE user_id = ? AND status = 'frei' AND wear < 100`, userId).filter(t => houses.has(t.warehouse_id))
  const chosen: number[] = []
  while (!covered(open) && free.length && chosen.length < 30) {
    let best: { t: Row; cargo: Need; score: number } | undefined
    for (const t of free) {
      const house = houses.get(t.warehouse_id)!, type = typesById.get(t.type)!
      if (type.art === 'lkw' && !house.drivers) continue
      const cargo = load(t, open, house.stock, house.taken)
      if (!cargo) continue
      const amount = sum(cargo.waren ?? {}) + (cargo.abholung ?? 0) + (cargo.anzahl ?? 0)
      // Viel auf einmal ist gut, leerer Laderaum und weite Wege sind schlecht.
      const score = amount * 10 - Math.max(0, type.paletten - amount) - house.meters / 4000
      if (!best || score > best.score) best = { t, cargo, score }
    }
    if (!best) break
    const { t, cargo } = best, house = houses.get(t.warehouse_id)!
    chosen.push(t.id)
    free = free.filter(f => f !== t)
    house.taken += cargo.anzahl ?? 0
    for (const [g, n] of Object.entries(cargo.waren ?? {})) { house.stock[g]! -= n; open.waren[g]! -= n; if (!open.waren[g]) delete open.waren[g] }
    open.abholung -= cargo.abholung ?? 0
    open.anzahl -= cargo.anzahl ?? 0
    if (typesById.get(t.type)!.art === 'lkw') house.drivers--
  }
  return chosen
}
export function declineOrder(userId: number, id: number) {
  tx(() => {
    const o = own('orders', userId, id)
    need(!get('SELECT 1 AS x FROM trucks WHERE order_id = ?', id), 'Es sind schon Fahrzeuge dafür unterwegs.')
    run('UPDATE stores SET mood = max(0, mood - 3) WHERE id = ?', o.store_id)
    run('DELETE FROM orders WHERE id = ?', id)
    changed(userId)
  })
}
/** Ruft ein Fahrzeug auf dem Hinweg zurück. Geladene Ware kommt wieder ins Lager. */
export function recall(userId: number, id: number) {
  tx(() => {
    const t = own('trucks', userId, id)
    need(t.order_id && (t.status === 'laden' || t.status === 'anfahrt'), 'Dieses Fahrzeug lässt sich nicht zurückrufen.')
    run('UPDATE trucks SET order_id = NULL WHERE id = ?', id)
    if (t.status === 'laden') return arrive({ ...t, order_id: null, status: 'rueckfahrt', trip_meters: 0 })
    const part = Math.min(1, Math.max(.01, (now() - t.started_at) / (t.until - t.started_at)))
    step(id, 'rueckfahrt', (now() - t.started_at) / 1000, { meters: Math.round(t.trip_meters * part), seconds: 0, path: firstPart(parse(t.path), part) })
    driven(t, t.trip_meters * part)
    changed(userId)
  })
}
function firstPart(path: number[], part: number) {
  const long: number[] = [0]
  for (let i = 2; i < path.length; i += 2) long.push(long.at(-1)! + distance(path[i + 1]! / 1e5, path[i]! / 1e5, path[i - 1]! / 1e5, path[i - 2]! / 1e5))
  const goal = long.at(-1)! * part, k = Math.max(1, long.findIndex(l => l >= goal)), f = (goal - long[k - 1]!) / (long[k]! - long[k - 1]! || 1)
  const back = [Math.round(path[2 * k - 2]! + (path[2 * k]! - path[2 * k - 2]!) * f), Math.round(path[2 * k - 1]! + (path[2 * k + 1]! - path[2 * k - 1]!) * f)]
  for (let i = k - 1; i >= 0; i--) back.push(path[2 * i]!, path[2 * i + 1]!)
  return back
}

function finishOrder(order: Row) {
  const late = now() > order.due_at, reward = Math.round(order.reward * (late ? .6 : 1)), store = get('SELECT * FROM stores WHERE id = ?', order.store_id)!
  run('DELETE FROM orders WHERE id = ?', order.id)
  // Fahrzeuge auf dem Weg hierher kehren um, sobald sie ankommen.
  run('UPDATE trucks SET order_id = NULL WHERE order_id = ?', order.id)
  run('UPDATE stores SET mood = min(100, mood + ?) WHERE id = ?', late ? 1 : 4, order.store_id)
  book(order.user_id, reward, `${templateOf(order).name}, ${storeName(store)}`)
  gainXp(order.user_id, late ? order.xp / 2 : order.xp)
  count(order.user_id, 'auftraege', 1)
  if (!late) count(order.user_id, 'puenktlich', 1)
  message(order.user_id, 'gut', `${templateOf(order).name} in ${storeName(store)} erledigt${late ? ', aber zu spät' : ''}: ${euro(reward)}`)
}
const shelfMax = (store: Row) => STORE_KINDS[marketOf(store).art]!.regal * (1 + (store.level - 1) * .3)

/** Ein Abschnitt eines Fahrzeugs ist zu Ende. */
function arrive(t: Row) {
  const w = get('SELECT * FROM warehouses WHERE id = ?', t.warehouse_id)!, departments = parse<Amounts>(w.departments)
  const cargo: Need = t.cargo ? parse(t.cargo) : {}, pallets = sum(cargo.waren ?? {})
  const depot = t.depot_id ? content.grosslager.find(d => d.id === t.depot_id) : undefined
  const store = t.store_id ? get('SELECT * FROM stores WHERE id = ?', t.store_id) : undefined
  const order = t.order_id ? get('SELECT * FROM orders WHERE id = ?', t.order_id) : undefined
  const target = depot ?? (store ? marketOf(store) : { lat: w.lat, lon: w.lon })
  const home = () => {
    run('UPDATE trucks SET order_id = NULL WHERE id = ?', t.id)
    const trip = route(target.lat, target.lon, w.lat, w.lon)
    step(t.id, 'rueckfahrt', driveSeconds(t, trip), trip)
  }
  const free = () => {
    run(`UPDATE trucks SET status = 'frei', order_id = NULL, store_id = NULL, depot_id = NULL, cargo = NULL, path = NULL, trip_meters = NULL, started_at = NULL, until = NULL WHERE id = ?`, t.id)
    const xp = Math.max(4, Math.round((t.trip_meters ?? 0) / 4000))
    for (const s of all('SELECT id FROM staff WHERE truck_id = ?', t.id)) { run('UPDATE staff SET truck_id = NULL WHERE id = ?', s.id); if (t.status !== 'werkstatt') staffXp(s.id, xp) }
  }
  switch (t.status) {
    case 'laden': {
      for (const s of all(`SELECT id FROM staff WHERE warehouse_id = ? AND role = 'logistik' AND busy_until IS NULL`, w.id)) staffXp(s.id, 2)
      const trip = route(w.lat, w.lon, target.lat, target.lon)
      step(t.id, 'anfahrt', driveSeconds(t, trip), trip)
      break
    }
    case 'anfahrt':
      driven(t, t.trip_meters)
      if (t.depot_id) step(t.id, 'arbeit', 20 + pallets * 3)
      else if (!order) home()
      else {
        const level = get('SELECT max(level) AS l FROM staff WHERE truck_id = ?', t.id)!.l ?? 1
        step(t.id, 'arbeit', templateOf(order).arbeit / (1 + level * .06))
      }
      break
    case 'arbeit':
      if (order && store) {
        const done = add(parse<Need>(order.done), cargo)
        run('UPDATE orders SET done = ? WHERE id = ?', JSON.stringify(done), order.id)
        if (pallets) {
          run('UPDATE stores SET shelf = min(?, shelf + ?) WHERE id = ?', shelfMax(store), pallets, store.id)
          count(t.user_id, 'paletten', pallets)
        }
        if (cargo.rolle) { count(t.user_id, 'personal', 1); for (const s of all('SELECT id FROM staff WHERE truck_id = ?', t.id)) staffXp(s.id, 15) }
        run('UPDATE trucks SET cargo = NULL WHERE id = ?', t.id)
        const wanted = parse<Need>(order.need)
        if (Object.entries(wanted.waren ?? {}).every(([g, n]) => (done.waren?.[g] ?? 0) >= n) && (done.abholung ?? 0) >= (wanted.abholung ?? 0) && (done.anzahl ?? 0) >= (wanted.anzahl ?? 0)) finishOrder(order)
      }
      home()
      break
    case 'rueckfahrt':
      driven(t, t.trip_meters)
      if (pallets) {
        if (depot) count(t.user_id, 'grosslager', 1)
        step(t.id, 'einlagern', (10 + pallets * 5) * speedup(crew(w.id, 'wareneingang'), departments.wareneingang ?? 0))
      } else free()
      break
    case 'einlagern': {
      const stock = add({ waren: parse(w.stock) }, cargo).waren!
      run('UPDATE warehouses SET stock = ? WHERE id = ?', JSON.stringify(stock), w.id)
      for (const s of all(`SELECT id FROM staff WHERE warehouse_id = ? AND role = 'wareneingang' AND busy_until IS NULL`, w.id)) staffXp(s.id, 3)
      if (t.depot_id) message(t.user_id, 'info', `${t.name} hat ${pallets} Paletten in ${w.name} eingelagert.`)
      free()
      break
    }
    case 'werkstatt':
      run('UPDATE trucks SET wear = 0 WHERE id = ?', t.id)
      free()
  }
  changed(t.user_id)
}

/** Klassen, für die der Spieler Lager und LKW hat. Andere Aufträge könnte er nicht schaffen. */
function abilities(userId: number) {
  const classes = new Set<Klasse>(), arts = new Set<string>()
  const departments = all('SELECT departments FROM warehouses WHERE user_id = ?', userId).map(w => parse<Amounts>(w.departments))
  let pallets = 0
  for (const r of all('SELECT type, count(*) AS n FROM trucks WHERE user_id = ? GROUP BY type', userId)) {
    const type = typesById.get(r.type)!
    arts.add(type.art)
    pallets += type.paletten * r.n
    for (const k of type.klassen) if (departments.some(d => d[k])) classes.add(k)
  }
  const roles = new Map(all('SELECT role, count(*) AS n FROM staff WHERE user_id = ? GROUP BY role', userId).map(r => [r.role as string, r.n as number]))
  return { classes, arts, pallets, roles }
}
export function createOrder(userId: number, store: Row, t: Template, can = abilities(userId)) {
  const wanted: Need = {}
  let value = 0
  if (t.art === 'personal') Object.assign(wanted, { rolle: t.rolle, anzahl: t.anzahl })
  else {
    const size = STORE_KINDS[marketOf(store).art]!.regal / 24
    let n = Math.max(1, Math.min(t.max, Math.round(between(t.min, t.max) * Math.min(1.5, size))))
    if (t.art === 'abholung') wanted.abholung = n
    else {
      if (t.art === 'nachschub') n = Math.max(1, Math.min(t.max, Math.floor((shelfMax(store) - store.shelf) * .9)))
      const options = content.waren.filter(g => (!t.waren.length || t.waren.includes(g.id)) && can.classes.has(g.klasse))
      if (!options.length) return null
      const kinds = Math.min(n, options.length, t.waren.length ? 2 : 1 + Math.ceil(n / 4)), chosen = options.sort(() => Math.random() - .5).slice(0, kinds)
      wanted.waren = Object.fromEntries(chosen.map(g => [g.id, 1]))
      for (let i = kinds; i < n; i++) wanted.waren[pick(chosen).id]!++
      value = Object.entries(wanted.waren).reduce((a, [g, c]) => a + goodsById.get(g)!.verkauf * c, 0)
    }
  }
  const at = now()
  const id = insert('INSERT INTO orders(user_id, store_id, template, need, done, reward, xp, created_at, due_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', userId, store.id, t.id, JSON.stringify(wanted), JSON.stringify(emptyDone()),
    Math.round((t.lohn + value) * S().lohnfaktor), t.xp + 2 * sum(wanted.waren ?? {}), at, at + t.frist * 60_000, at + t.frist * 180_000)
  toast(userId, 'auftrag', `${t.name}: ${storeName(store)}`)
  changed(userId)
  return id
}
function generate(userId: number) {
  const user = get('SELECT next_order_at, xp FROM users WHERE id = ?', userId)
  if (!user || user.next_order_at > now()) return
  tx(() => {
    run('UPDATE users SET next_order_at = ? WHERE id = ?', now() + S().auftragSekunden * 1000 * (.6 + Math.random() * .8), userId)
    const stores = all('SELECT * FROM stores WHERE user_id = ?', userId)
    if (!stores.length) return
    const orders = all('SELECT store_id, template FROM orders WHERE user_id = ?', userId)
    if (orders.length >= Math.min(S().auftraegeMax, S().auftraegeGrund + stores.length)) return
    const can = abilities(userId), rank = rankOf(user.xp), refill = content.auftraege.filter(t => t.art === 'nachschub')
    const empty = stores.filter(s => s.shelf < shelfMax(s) * .5 && !orders.some(o => o.store_id === s.id && templatesById.get(o.template)?.art === 'nachschub')).sort((a, b) => a.shelf / shelfMax(a) - b.shelf / shelfMax(b))
    if (empty.length && can.classes.size && (Math.random() < .65 || empty[0]!.shelf < 2)) { createOrder(userId, empty[0]!, pick(refill), can); return }
    const options = content.auftraege.filter(t => t.art !== 'nachschub' && t.rang <= rank && (t.art === 'personal'
      ? (can.roles.get(t.rolle) ?? 0) >= t.anzahl && can.arts.has(t.rolle === 'techniker' ? 'service' : 'pkw')
      : can.pallets >= t.min && (t.art === 'abholung' || content.waren.some(g => (!t.waren.length || t.waren.includes(g.id)) && can.classes.has(g.klasse)))))
    let dice = Math.random() * options.reduce((a, t) => a + t.gewicht, 0)
    const t = options.find(o => (dice -= o.gewicht) < 0)
    if (t) createOrder(userId, pick(stores), t, can)
  })
}

// --- Verkauf in den Märkten
export const eventNow = () => get('SELECT * FROM events WHERE starts_at <= ? AND ends_at > ? ORDER BY factor DESC LIMIT 1', now(), now())
const CLOSED_FACTOR = .25
const berlinHour = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: 'numeric', hourCycle: 'h23' })
export const isOpenHour = (at = now()) => { const h = parseInt(berlinHour.format(at)); return h >= 7 && h < 22 }
export const demand = () => (seasonNow()?.faktor ?? 1) * (eventNow()?.factor ?? 1) * S().verkaufsfaktor
function averageMargin() { return content.waren.reduce((a, g) => a + g.verkauf - g.einkauf * .35, 0) / content.waren.length }

function districtBonus(userId: number) {
  return 1 + all(`SELECT level FROM staff WHERE user_id = ? AND role = 'bezirksleiter' ORDER BY level DESC LIMIT 3`, userId).reduce((a, s) => a + s.level * .01, 0)
}
/** Umsatzfaktor aus Personal, Leitung und Zufriedenheit. */
export function performance(store: Row, staff: Row[], district: number) {
  const working = staff.filter(s => !s.busy_until), best = (role: string) => Math.max(0, ...working.filter(s => s.role === role).map(s => s.level))
  const needed = STORE_KINDS[marketOf(store).art]!.verkaeufer * (1 + (store.level - 1) * .25)
  const cover = Math.min(1.25, working.filter(s => s.role === 'verkaeufer').reduce((a, s) => a + .9 + s.level * .06, 0) / needed)
  const lead = 1 + (best('filialleiter') && .05 + best('filialleiter') * .015) + (best('stellvertreter') && .02 + best('stellvertreter') * .01)
  return (.35 + .65 * cover) * lead * (.6 + store.mood / 250) * district * (store.build_until ? .5 : 1)
}
/** Verkauft in allen Märkten, auch wenn der Spieler nicht da ist. Ohne Ware gibt es keinen Umsatz. */
export function sell(seconds: number) {
  tx(() => {
    const factor = demand() * (isOpenHour() ? 1 : CLOSED_FACTOR), margin = averageMargin()
    const staff = Map.groupBy(all('SELECT store_id, role, level, busy_until FROM staff WHERE store_id IS NOT NULL'), s => s.store_id as number), districts = new Map<number, number>()
    for (const s of all('SELECT * FROM stores')) {
      if (!districts.has(s.user_id)) districts.set(s.user_id, districtBonus(s.user_id))
      const crew = staff.get(s.id) ?? [], kind = STORE_KINDS[marketOf(s).art]!
      const sold = Math.min(s.shelf, kind.absatz * (1 + (s.level - 1) * .3) * performance(s, crew, districts.get(s.user_id)!) * factor * seconds / 3600)
      const leader = crew.some(c => c.role === 'filialleiter') ? .02 : 0
      // Leere Regale verärgern, volle beruhigen. Ohne Ereignisse pendelt sich die Stimmung bei 60 ein.
      const mood = s.shelf < .5 ? -.08 : s.mood < 60 + (leader ? 15 : 0) ? .05 + leader : -.01
      run('UPDATE stores SET shelf = shelf - ?, till = till + ?, earned = earned + ?, mood = max(0, min(100, mood + ?)) WHERE id = ?', sold, sold * margin, sold * margin, mood * seconds / 60, s.id)
    }
  })
}
/** Bucht die Kassen und zieht Löhne ab. Löhne laufen nur, solange der Spieler aktiv ist. */
export function settle(seconds: number) {
  tx(() => {
    for (const r of all('SELECT user_id, sum(till) AS till FROM stores GROUP BY user_id HAVING sum(till) >= 1')) {
      book(r.user_id, Math.floor(r.till), 'Einnahmen der Märkte')
      run('UPDATE stores SET till = 0 WHERE user_id = ?', r.user_id)
    }
    for (const id of active()) {
      const wages = all('SELECT role, level FROM staff WHERE user_id = ?', id).reduce((a, s) => a + ROLES[s.role]!.lohn * (1 + s.level * .05), 0) * seconds / 3600
      const credits = get('SELECT credits FROM users WHERE id = ?', id)?.credits ?? 0, pay = Math.min(credits, Math.round(wages))
      if (pay) book(id, -pay, 'Löhne')
    }
  })
}

// --- Ziele
export function dailyGoals(userId: number, day = today()) {
  const list = [...DAILY]
  return Array.from({ length: 3 }, (_, i) => list.splice(hash(`${day}|${userId}|${i}`) % list.length, 1)[0]!)
}
export function claim(userId: number, body: any) {
  tx(() => {
    const day = today(), daily = dailyGoals(userId).find(g => g.id === body.id), goal: Goal | undefined = daily ?? ACHIEVEMENTS.find(g => g.id === body.id), key = daily ? day : 'gesamt'
    need(goal, 'Dieses Ziel gibt es nicht.', 404)
    need((get('SELECT value FROM counters WHERE user_id = ? AND day = ? AND key = ?', userId, key, goal.zaehler)?.value ?? 0) >= goal.ziel, 'Das Ziel ist noch nicht erreicht.')
    need(run('INSERT OR IGNORE INTO claims(user_id, day, key) VALUES (?, ?, ?)', userId, key, goal.id).changes, 'Diese Belohnung hast du schon.')
    book(userId, goal.geld, `Belohnung: ${goal.name}`)
    gainXp(userId, goal.xp)
  })
}

// --- Uhr des Spiels
function due(name: string, fn: () => void) { try { fn() } catch (e) { console.error(`Fehler bei ${name}:`, e) } }
export function tick() {
  const at = now()
  for (const t of all('SELECT * FROM trucks WHERE until <= ? ORDER BY until LIMIT 500', at)) due(`Fahrzeug ${t.id}`, () => tx(() => arrive(t)))
  for (const s of all('SELECT * FROM staff WHERE busy_until <= ?', at)) due(`Mitarbeiter ${s.id}`, () => tx(() => {
    run('UPDATE staff SET task = NULL, busy_until = NULL WHERE id = ?', s.id)
    if (s.task === 'inventur') {
      const w = get('SELECT * FROM warehouses WHERE id = ?', s.warehouse_id)!, found = Math.round((100 - accuracy(w.counted_at)) * (40 + s.level * 8))
      run('UPDATE warehouses SET counted_at = ? WHERE id = ?', now(), w.id)
      book(s.user_id, found, `Inventur in ${w.name}`)
      staffXp(s.id, 30)
      message(s.user_id, 'gut', `Inventur in ${w.name} fertig. Gefundene Ware im Wert von ${euro(found)}.`)
    } else {
      run('UPDATE staff SET level = min(?, level + 1) WHERE id = ?', MAX_LEVEL, s.id)
      count(s.user_id, 'schulung', 1)
      message(s.user_id, 'gut', `${s.name} hat die Schulung bestanden und ist jetzt Stufe ${Math.min(MAX_LEVEL, s.level + 1)}.`)
    }
  }))
  for (const w of all('SELECT * FROM warehouses WHERE build_until <= ?', at)) due(`Lager ${w.id}`, () => tx(() => {
    const d = parse<Amounts>(w.departments)
    d[w.building] = (d[w.building] ?? 0) + 1
    run('UPDATE warehouses SET departments = ?, building = NULL, build_until = NULL WHERE id = ?', JSON.stringify(d), w.id)
    message(w.user_id, 'gut', `${w.name}: ${DEPARTMENTS[w.building]!.name} ist jetzt Stufe ${d[w.building]}.`)
  }))
  for (const s of all('SELECT * FROM stores WHERE build_until <= ?', at)) due(`Markt ${s.id}`, () => tx(() => {
    run('UPDATE stores SET level = level + 1, build_until = NULL WHERE id = ?', s.id)
    message(s.user_id, 'gut', `${storeName(s)} ist jetzt Stufe ${s.level + 1}.`)
  }))
  for (const o of all('SELECT * FROM orders WHERE expires_at <= ? AND NOT EXISTS (SELECT 1 FROM trucks WHERE order_id = orders.id)', at)) due(`Auftrag ${o.id}`, () => tx(() => {
    const store = get('SELECT * FROM stores WHERE id = ?', o.store_id)!
    run('DELETE FROM orders WHERE id = ?', o.id)
    // Wer nicht da ist, wird nicht bestraft.
    if (active().includes(o.user_id)) { run('UPDATE stores SET mood = max(0, mood - 8) WHERE id = ?', o.store_id); message(o.user_id, 'schlecht', `${templateOf(o).name} in ${storeName(store)} ist verfallen. Die Kunden sind enttäuscht.`) }
    changed(o.user_id)
  }))
}
export function director() {
  for (const id of active()) due(`Aufträge für Spieler ${id}`, () => generate(id))
  for (const r of all('SELECT DISTINCT user_id FROM warehouses WHERE auto = 1')) {
    if (!active().includes(r.user_id)) continue
    for (const o of all('SELECT * FROM orders WHERE user_id = ? ORDER BY due_at', r.user_id)) due(`Disposition ${o.id}`, () => {
      if (covered(missing(o))) return
      const trucks = suggest(r.user_id, o.id, true)
      if (trucks.length) dispatch(r.user_id, o.id, { trucks })
    })
  }
}
let timers: NodeJS.Timeout[] = []
export function start() {
  timers = [setInterval(() => due('Uhr', tick), 500), setInterval(() => due('Leitung', director), 5000), setInterval(() => { due('Verkauf', () => sell(30)); for (const id of active()) changed(id) }, 30_000), setInterval(() => due('Kasse', () => settle(600)), 600_000)]
}
export const stop = () => timers.forEach(clearInterval)

// --- Stand für den Browser
export function state(userId: number) {
  const user = get('SELECT id, name, role, credits, xp, leitstelle_id FROM users WHERE id = ?', userId)!, rank = rankOf(user.xp), day = today(), district = districtBonus(userId)
  const staff = all('SELECT id, role, name, level, xp, store_id, warehouse_id, truck_id, task, busy_until FROM staff WHERE user_id = ?', userId), byStore = Map.groupBy(staff, s => s.store_id as number | null)
  const counters = Object.fromEntries(all(`SELECT day, key, value FROM counters WHERE user_id = ? AND day IN (?, 'gesamt')`, userId, day).map(c => [`${c.day === day ? 'heute' : 'gesamt'}.${c.key}`, c.value]))
  const claims = new Set(all(`SELECT day, key FROM claims WHERE user_id = ? AND day IN (?, 'gesamt')`, userId, day).map(c => c.key))
  const goal = (g: Goal, when: string) => ({ ...g, stand: Math.min(g.ziel, counters[`${when}.${g.zaehler}`] ?? 0), abgeholt: claims.has(g.id) })
  const event = eventNow(), season = seasonNow()
  return {
    now: now(),
    me: { id: user.id, name: user.name, role: user.role, credits: user.credits, xp: user.xp, rank, rankName: RANKS[rank - 1]!.name, xpFrom: RANKS[rank - 1]!.xp, xpTo: RANKS[rank]?.xp ?? null, linked: user.leitstelle_id !== null },
    warehouses: all('SELECT * FROM warehouses WHERE user_id = ?', userId).map(w => ({ id: w.id, name: w.name, lat: w.lat, lon: w.lon, departments: parse<Amounts>(w.departments), stock: parse<Amounts>(w.stock), room: room(w), prices: Object.fromEntries(Object.entries(DEPARTMENTS).map(([k, d]) => [k, upgradePrice(d.preis, parse<Amounts>(w.departments)[k] ?? 0)])), building: w.building, buildUntil: w.build_until, accuracy: Math.round(accuracy(w.counted_at)), auto: !!w.auto, canAuto: hasManager(w.id) })),
    stores: all('SELECT * FROM stores WHERE user_id = ?', userId).map(s => {
      const m = marketOf(s), kind = STORE_KINDS[m.art]!, perf = performance(s, byStore.get(s.id) ?? [], district)
      return { id: s.id, marketId: s.market_id, name: m.name, ort: m.ort, teil: m.teil, strasse: m.strasse, art: m.art, lat: m.lat, lon: m.lon, level: s.level, shelf: s.shelf, shelfMax: shelfMax(s), mood: Math.round(s.mood), till: Math.round(s.till), earned: Math.round(s.earned), buildUntil: s.build_until,
        performance: perf, perHour: s.shelf < .01 ? 0 : Math.round(kind.absatz * (1 + (s.level - 1) * .3) * perf * demand() * (isOpenHour() ? 1 : CLOSED_FACTOR) * averageMargin()), upgradePrice: Math.round(kind.preis * .35 * s.level), staffLimit: staffLimit(m.art, s.level), sellersNeeded: Math.ceil(kind.verkaeufer * (1 + (s.level - 1) * .25)), refund: Math.round(s.paid / 2) }
    }),
    staff: staff.map(s => ({ id: s.id, role: s.role, name: s.name, level: s.level, xp: s.xp, xpNext: s.level < MAX_LEVEL ? staffXpFor(s.level) : null, storeId: s.store_id, warehouseId: s.warehouse_id, truckId: s.truck_id, task: s.task, busyUntil: s.busy_until, trainingPrice: trainingPrice(s.level) })),
    trucks: all('SELECT * FROM trucks WHERE user_id = ? ORDER BY id', userId).map(t => ({ id: t.id, warehouseId: t.warehouse_id, type: t.type, name: t.name, wear: Math.round(t.wear), km: Math.round(t.meters / 1000), status: t.status, orderId: t.order_id, storeId: t.store_id, depotId: t.depot_id, cargo: t.cargo ? parse(t.cargo) : null, startedAt: t.started_at, until: t.until, path: t.path ? parse(t.path) : null, tripMeters: t.trip_meters, repairPrice: repairPrice(t.wear, typesById.get(t.type)!) })),
    orders: all('SELECT * FROM orders WHERE user_id = ? ORDER BY id', userId).map(o => { const t = templateOf(o); return { id: o.id, storeId: o.store_id, name: t.name, text: t.text, art: t.art, need: parse(o.need), done: parse(o.done), missing: missing(o), reward: o.reward, xp: o.xp, createdAt: o.created_at, dueAt: o.due_at, expiresAt: o.expires_at } }),
    messages: all('SELECT id, at, kind, text FROM messages WHERE user_id = ? ORDER BY id DESC LIMIT 40', userId),
    goals: { heute: dailyGoals(userId).map(g => goal(g, 'heute')), erfolge: ACHIEVEMENTS.map(g => goal(g, 'gesamt')) },
    world: { season: season ? { name: season.name, faktor: season.faktor } : null, event: event ? { name: event.name, text: event.text, factor: event.factor, endsAt: event.ends_at } : null, open: isOpenHour(), warehousePrice: warehousePrice(get('SELECT count(*) AS n FROM warehouses WHERE user_id = ?', userId)!.n) },
  }
}
export const ranking = () => ({
  xp: all(`SELECT u.name, u.xp AS value, (SELECT count(*) FROM stores WHERE user_id = u.id) AS stores FROM users u WHERE u.xp > 0 ORDER BY u.xp DESC LIMIT 50`).map(r => ({ ...r, rank: rankOf(r.xp ?? r.value) })),
  stores: all('SELECT u.name, count(*) AS value FROM stores s JOIN users u ON u.id = s.user_id GROUP BY u.id ORDER BY value DESC, u.id LIMIT 50'),
  pallets: all(`SELECT u.name, c.value FROM counters c JOIN users u ON u.id = c.user_id WHERE c.day = 'gesamt' AND c.key = 'paletten' ORDER BY c.value DESC LIMIT 50`),
})
export function finances(userId: number) {
  return {
    ledger: all('SELECT id, at, amount, text FROM ledger WHERE user_id = ? ORDER BY id DESC LIMIT 100', userId),
    days: all(`SELECT date(at / 1000, 'unixepoch', 'localtime') AS day, sum(CASE WHEN amount > 0 THEN amount ELSE 0 END) AS income, -sum(CASE WHEN amount < 0 THEN amount ELSE 0 END) AS costs FROM ledger WHERE user_id = ? GROUP BY day ORDER BY day DESC LIMIT 14`, userId),
  }
}
/** Räumt alte Zeilen weg, einmal in der Stunde. */
export function cleanup() {
  const at = now()
  run('DELETE FROM sessions WHERE expires_at < ?', at)
  run('DELETE FROM messages WHERE at < ?', at - 7 * 86_400_000)
  run('DELETE FROM ledger WHERE at < ?', at - 60 * 86_400_000)
  run(`DELETE FROM counters WHERE day <> 'gesamt' AND day < ?`, today(at - 3 * 86_400_000))
  run(`DELETE FROM claims WHERE day <> 'gesamt' AND day < ?`, today(at - 3 * 86_400_000))
}
