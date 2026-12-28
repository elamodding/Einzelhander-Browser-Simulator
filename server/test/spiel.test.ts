import { forward } from './helfer.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
const { createUser } = await import('../src/auth.ts')
const { content, templatesById, today } = await import('../src/content.ts')
const { all, get, run } = await import('../src/db.ts')
const { markets, border } = await import('../src/geo.ts')
const { touch } = await import('../src/live.ts')
const game = await import('../src/game.ts')

let n = 0
const market = [...markets.values()].find(m => m.ort === 'Leipzig' && m.art === 'discounter')!
/** Spieler mit Lager in Leipzig und einem Markt. */
function founder(credits = 5_000_000) {
  const id = createUser(`Spieler${++n}`, null)
  run('UPDATE users SET credits = ? WHERE id = ?', credits, id)
  const warehouse: number = game.buildWarehouse(id, { lat: 51.36, lon: 12.42, name: 'Lager Ost' }).id, store = game.buildStore(id, { marketId: market.id }).id
  return { id, warehouse, store }
}
const truck = (p: { id: number; warehouse: number }, type: string) => game.buyTruck(p.id, { type, warehouseId: p.warehouse }).id
const order = (p: { id: number; store: number }, template: string, need?: object): number => {
  const id = game.createOrder(p.id, get('SELECT * FROM stores WHERE id = ?', p.store)!, templatesById.get(template)!)!
  if (need) run('UPDATE orders SET need = ? WHERE id = ?', JSON.stringify(need), id)
  return id
}
const truckRow = (id: number) => get('SELECT * FROM trucks WHERE id = ?', id)!
const stock = (id: number) => JSON.parse(get('SELECT stock FROM warehouses WHERE id = ?', id)!.stock)
/** Lässt die Zeit laufen, bis alle Fahrzeuge wieder frei sind. */
function untilHome(p: { id: number }) {
  for (let i = 0; i < 40; i++) {
    game.tick()
    const next = get('SELECT min(until) AS u FROM trucks WHERE user_id = ?', p.id)!.u
    if (!next) return
    forward(Math.max(0, (next - Date.now()) / 1000) + .01)
  }
  assert.fail('Fahrzeug kommt nicht zurück')
}
const credits = (id: number) => get('SELECT credits FROM users WHERE id = ?', id)!.credits as number

test('Lieferung: laden, fahren, abladen, bezahlt werden, zurückkommen', () => {
  const p = founder(), t = truck(p, 'koffer75'), before = stock(p.warehouse)
  run('UPDATE stores SET shelf = 2 WHERE id = ?', p.store)
  const o = order(p, 'nachschub', { waren: { trocken: 3, getraenke: 2 } }), money = credits(p.id), reward = get('SELECT reward FROM orders WHERE id = ?', o)!.reward
  assert.deepEqual(game.suggest(p.id, o), [t])
  game.dispatch(p.id, o, { trucks: [t] })
  assert.equal(truckRow(t).status, 'laden')
  assert.equal(stock(p.warehouse).trocken, before.trocken - 3)
  assert.equal(get('SELECT count(*) AS n FROM staff WHERE truck_id = ?', t)!.n, 1)
  assert.throws(() => game.dispatch(p.id, o, { trucks: [t] }), /unterwegs/)
  untilHome(p)
  assert.equal(get('SELECT * FROM orders WHERE id = ?', o), undefined)
  assert.equal(get('SELECT shelf FROM stores WHERE id = ?', p.store)!.shelf, 7)
  assert.ok(credits(p.id) > money + reward - 200)
  assert.equal(truckRow(t).status, 'frei')
  assert.ok(truckRow(t).meters > 1000 && truckRow(t).wear > 0)
  assert.equal(get('SELECT count(*) AS n FROM staff WHERE truck_id IS NOT NULL AND user_id = ?', p.id)!.n, 0)
})
test('zwei kleine Fahrzeuge erledigen einen großen Auftrag gemeinsam', () => {
  const p = founder(), a = truck(p, 'transporter'), b = truck(p, 'transporter'), o = order(p, 'aktionsware', { waren: { trocken: 6 } })
  assert.deepEqual(new Set(game.suggest(p.id, o)), new Set([a, b]))
  const left = game.dispatch(p.id, o, { trucks: [a, b] }).missing
  assert.deepEqual(left.waren, {})
  assert.deepEqual([a, b].map(t => JSON.parse(truckRow(t).cargo).waren.trocken).sort(), [2, 4])
  untilHome(p)
  assert.equal(get('SELECT 1 AS x FROM orders WHERE id = ?', o), undefined)
  assert.equal(stock(p.warehouse).trocken, 4)
})
test('Kühlware braucht ein Kühlfahrzeug, und Ware muss im Lager sein', () => {
  const p = founder(), dry = truck(p, 'transporter'), cool = truck(p, 'kuehltransporter'), o = order(p, 'frische', { waren: { obst: 2 } })
  assert.throws(() => game.dispatch(p.id, o, { trucks: [dry] }), /nicht kühlen/)
  assert.deepEqual(game.suggest(p.id, o), [cool])
  const meat = order(p, 'frische', { waren: { fleisch: 1 } })
  assert.throws(() => game.dispatch(p.id, meat, { trucks: [cool] }), /Fleisch & Wurst.*Großlager/)
  assert.equal(truckRow(cool).status, 'frei')
})
test('Einkauf im Großlager füllt das Lager, Platz und Kühlung werden geprüft', () => {
  const p = founder(), t = truck(p, 'koffer75'), cool = truck(p, 'kuehltransporter'), before = stock(p.warehouse)
  assert.throws(() => game.supply(p.id, t, { depotId: 'frische-leipzig', goods: { obst: 2 } }), /nicht kühlen/)
  assert.throws(() => game.supply(p.id, t, { depotId: 'gvz-leipzig', goods: { trocken: 13 } }), /höchstens 12/)
  assert.throws(() => game.supply(p.id, t, { depotId: 'radeberg', goods: { trocken: 1 } }), /führt das Großlager nicht/)
  assert.throws(() => game.supply(p.id, t, { depotId: 'gvz-leipzig', goods: { trocken: -5 } }), /Ungültige Menge/)
  assert.throws(() => game.supply(p.id, t, { depotId: 'gvz-leipzig', goods: { trocken: 1.5 } }), /Ungültige Menge/)
  assert.throws(() => game.supply(p.id, cool, { depotId: 'tk-riesa', goods: { tiefkuehl: 1 } }), /nicht kühlen/)
  const money = credits(p.id)
  game.supply(p.id, t, { depotId: 'gvz-leipzig', goods: { trocken: 7, drogerie: 5 } })
  assert.ok(credits(p.id) < money - 4000)
  // Was unterwegs ist, belegt schon Platz: 50 Plätze, 28 belegt, 12 unterwegs.
  assert.equal(game.state(p.id).warehouses[0]!.room.trocken, 50 - 28 - 12)
  untilHome(p)
  assert.equal(stock(p.warehouse).trocken, before.trocken + 7)
  assert.equal(stock(p.warehouse).drogerie, before.drogerie + 5)
})
test('Personaleinsatz: Vertretung fährt im Dienstwagen', () => {
  const p = founder(), car = truck(p, 'dienstwagen'), o = order(p, 'krank')
  assert.throws(() => game.dispatch(p.id, o, { trucks: [car] }), /Vertretungskraft/)
  const s = game.hire(p.id, { role: 'vertretung', warehouseId: p.warehouse }).id
  assert.deepEqual(game.suggest(p.id, o), [car])
  game.dispatch(p.id, o, { trucks: [car] })
  assert.throws(() => game.train(p.id, s), /beschäftigt/)
  untilHome(p)
  assert.equal(get('SELECT 1 AS x FROM orders WHERE id = ?', o), undefined)
  assert.ok(get('SELECT xp FROM staff WHERE id = ?', s)!.xp >= 15)
})
test('große Personaleinsätze teilen sich auf mehrere Wagen auf', () => {
  const p = founder()
  run('UPDATE users SET xp = 1000000 WHERE id = ?', p.id)
  const vans = [truck(p, 'servicewagen'), truck(p, 'servicewagen')]
  for (let i = 0; i < 3; i++) game.hire(p.id, { role: 'techniker', warehouseId: p.warehouse })
  const o = order(p, 'stromausfall'), chosen = game.suggest(p.id, o)
  assert.deepEqual(new Set(chosen), new Set(vans))
  game.dispatch(p.id, o, { trucks: chosen })
  untilHome(p)
  assert.equal(get('SELECT 1 AS x FROM orders WHERE id = ?', o), undefined)
})
test('Zurückrufen bringt die Ware wieder ins Lager', () => {
  for (const wait of [0, 200]) {
    const p = founder(), t = truck(p, 'transporter'), o = order(p, 'aktionsware', { waren: { trocken: 3 } }), before = stock(p.warehouse)
    game.dispatch(p.id, o, { trucks: [t] })
    if (wait) { forward(60); game.tick(); assert.equal(truckRow(t).status, 'anfahrt'); forward(2) }
    game.recall(p.id, t)
    assert.equal(game.state(p.id).orders[0]!.missing.waren.trocken, 3)
    untilHome(p)
    assert.deepEqual(stock(p.warehouse), before)
    assert.throws(() => game.recall(p.id, t), /nicht zurückrufen/)
  }
})
test('Fahrzeuge zu einem erledigten Auftrag kehren mit ihrer Ware um', () => {
  const p = founder(), a = truck(p, 'transporter'), b = truck(p, 'transporter'), o = order(p, 'aktionsware', { waren: { trocken: 4 } })
  game.dispatch(p.id, o, { trucks: [a] })
  run('UPDATE orders SET need = ? WHERE id = ?', JSON.stringify({ waren: { trocken: 8 } }), o)
  forward(30)
  game.dispatch(p.id, o, { trucks: [b] })
  run('UPDATE orders SET need = ? WHERE id = ?', JSON.stringify({ waren: { trocken: 4 } }), o)
  untilHome(p)
  assert.equal(stock(p.warehouse).trocken, 6)
})
test('zu spät gibt weniger Geld, unbeachtet verfällt der Auftrag', () => {
  const p = founder(), t = truck(p, 'transporter'), o = order(p, 'eillieferung', { waren: { trocken: 1 } }), reward = get('SELECT reward FROM orders WHERE id = ?', o)!.reward
  forward(21 * 60)
  game.dispatch(p.id, o, { trucks: [t] })
  untilHome(p)
  assert.equal(get(`SELECT amount FROM ledger WHERE user_id = ? AND text LIKE 'Eillieferung%'`, p.id)!.amount, Math.round(reward * .6))
  const lost = order(p, 'eillieferung'), mood = get('SELECT mood FROM stores WHERE id = ?', p.store)!.mood
  touch(p.id)
  forward(61 * 60)
  touch(p.id)
  game.tick()
  assert.equal(get('SELECT 1 AS x FROM orders WHERE id = ?', lost), undefined)
  assert.equal(get('SELECT mood FROM stores WHERE id = ?', p.store)!.mood, mood - 8)
})
test('Personal: einstellen, schulen, aufsteigen', () => {
  const p = founder(), s = game.hire(p.id, { role: 'verkaeufer', storeId: p.store }).id
  game.train(p.id, s)
  assert.throws(() => game.train(p.id, s), /beschäftigt/)
  forward(241); game.tick()
  assert.equal(get('SELECT level FROM staff WHERE id = ?', s)!.level, 2)
  assert.throws(() => game.promote(p.id, s, { role: 'stellvertreter' }), /Stufe 5/)
  assert.throws(() => game.promote(p.id, s, { role: 'bezirksleiter' }), /nicht möglich/)
  run('UPDATE staff SET level = 10 WHERE id = ?', s)
  game.promote(p.id, s, { role: 'stellvertreter' })
  run('UPDATE staff SET level = 10 WHERE id = ?', s)
  game.promote(p.id, s, { role: 'filialleiter' })
  assert.throws(() => game.hire(p.id, { role: 'filialleiter', storeId: p.store }), /schon eine Stelle/)
  run('UPDATE staff SET level = 10 WHERE id = ?', s)
  game.promote(p.id, s, { role: 'bezirksleiter', warehouseId: p.warehouse })
  const row = get('SELECT * FROM staff WHERE id = ?', s)!
  assert.deepEqual([row.role, row.level, row.store_id, row.warehouse_id], ['bezirksleiter', 4, null, p.warehouse])
})
test('automatische Disposition braucht einen Bezirksleiter ab Stufe 3 und fährt dann allein', () => {
  const p = founder(), t = truck(p, 'transporter'), o = order(p, 'aktionsware', { waren: { trocken: 2 } })
  assert.throws(() => game.setAuto(p.id, p.warehouse, { on: true }), /Bezirksleiter/)
  const s = game.hire(p.id, { role: 'bezirksleiter', warehouseId: p.warehouse }).id
  run('UPDATE staff SET level = 3 WHERE id = ?', s)
  game.setAuto(p.id, p.warehouse, { on: true })
  touch(p.id)
  run('UPDATE users SET next_order_at = ?', Date.now() + 1e9)
  game.director()
  assert.equal(truckRow(t).order_id, o)
})
test('Abteilungen und Märkte ausbauen, Werkstatt, Inventur', () => {
  const p = founder(), t = truck(p, 'transporter')
  game.upgradeDepartment(p.id, p.warehouse, { department: 'tk' })
  assert.throws(() => game.upgradeDepartment(p.id, p.warehouse, { department: 'kuehl' }), /schon gebaut/)
  assert.throws(() => game.upgradeDepartment(p.id, p.warehouse, { department: 'constructor' }), /gibt es nicht/)
  game.upgradeStore(p.id, p.store)
  run('UPDATE trucks SET wear = 100 WHERE id = ?', t)
  assert.throws(() => game.dispatch(p.id, order(p, 'eillieferung'), { trucks: [t] }), /Werkstatt/)
  game.repairTruck(p.id, t)
  game.hire(p.id, { role: 'inventur', warehouseId: p.warehouse })
  forward(20 * 3600)
  assert.equal(Math.round(game.state(p.id).warehouses[0]!.accuracy), 80)
  game.countStock(p.id, p.warehouse)
  forward(700); game.tick()
  const s = game.state(p.id)
  assert.equal(s.warehouses[0]!.departments.tk, 1)
  assert.equal(s.stores[0]!.level, 2)
  assert.equal(s.trucks[0]!.wear, 0)
  assert.equal(s.trucks[0]!.status, 'frei')
  assert.equal(s.warehouses[0]!.accuracy, 100)
})
test('Märkte verkaufen auch ohne Spieler, aber nie mehr als im Regal liegt', () => {
  const p = founder()
  run('UPDATE stores SET shelf = 1, till = 0 WHERE id = ?', p.store)
  game.sell(600)
  const s = get('SELECT * FROM stores WHERE id = ?', p.store)!
  assert.ok(s.shelf < 1 && s.shelf > 0 && s.till > 0)
  game.sell(1e6)
  assert.equal(get('SELECT shelf FROM stores WHERE id = ?', p.store)!.shelf, 0)
  const till = get('SELECT till FROM stores WHERE id = ?', p.store)!.till
  game.sell(600)
  assert.equal(get('SELECT till FROM stores WHERE id = ?', p.store)!.till, till)
  const money = credits(p.id)
  game.settle(0)
  assert.equal(credits(p.id), money + Math.floor(till))
})
test('Geld: nichts ohne Deckung, fremde Sachen sind tabu', () => {
  const a = founder(), b = founder(), t = truck(a, 'transporter')
  run('UPDATE users SET credits = 100 WHERE id = ?', a.id)
  assert.throws(() => game.buyTruck(a.id, { type: 'transporter', warehouseId: a.warehouse }), /fehlt dir Geld/)
  assert.equal(credits(a.id), 100)
  assert.throws(() => game.sellTruck(b.id, t), /gibt es nicht mehr/)
  assert.throws(() => game.buyTruck(b.id, { type: 'transporter', warehouseId: a.warehouse }), /gibt es nicht mehr/)
  assert.throws(() => game.buyTruck(b.id, { type: 'kuehlsattel', warehouseId: b.warehouse }), /ab Rang 8/)
  assert.throws(() => game.buildStore(b.id, { marketId: market.id }), /gehört dir schon/)
  assert.throws(() => game.buildWarehouse(b.id, { lat: 52.52, lon: 13.4 }), /nur in Sachsen/)
})
test('es entstehen nur Aufträge, die der Spieler schaffen kann', () => {
  const p = founder()
  truck(p, 'transporter')
  for (let i = 0; i < 200; i++) {
    run('UPDATE users SET next_order_at = 0 WHERE id = ?', p.id)
    run('DELETE FROM orders WHERE user_id = ?', p.id)
    touch(p.id)
    game.director()
    for (const o of all('SELECT * FROM orders WHERE user_id = ?', p.id)) {
      const t = templatesById.get(o.template)!, need = JSON.parse(o.need)
      assert.ok(t.rang <= 2 && t.art !== 'personal', t.name)
      for (const g of Object.keys(need.waren ?? {})) assert.equal(content.waren.find(w => w.id === g)!.klasse, 'trocken')
    }
  }
  assert.ok(border.length > 100)
})
test('Tagesziele und Erfolge gibt es einmal', () => {
  const p = founder(), [goal] = game.dailyGoals(p.id)
  assert.throws(() => game.claim(p.id, { id: goal!.id }), /noch nicht erreicht/)
  run('INSERT OR REPLACE INTO counters(user_id, day, key, value) VALUES (?, ?, ?, ?)', p.id, today(), goal!.zaehler, goal!.ziel)
  game.claim(p.id, { id: goal!.id })
  assert.throws(() => game.claim(p.id, { id: goal!.id }), /schon/)
})
test('Markt schließen nimmt Personal und Aufträge mit', () => {
  const p = founder()
  order(p, 'krank')
  game.closeStore(p.id, p.store)
  const s = game.state(p.id)
  assert.equal(s.orders.length + s.stores.length, 0)
  assert.equal(s.staff.filter(x => x.role === 'verkaeufer').length, 0)
})
