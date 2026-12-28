import './helfer.ts'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { after, test } from 'node:test'

const VERSION = '99.0.0'
const github = createServer((req, res) => res.end(req.url!.endsWith('version.txt') ? `${VERSION}\n` : '# Änderungen\n\n## 99.0.0\n\n- Neu: `alles`\n\n## 0.0.1\n\n- alt\n'))
await new Promise<void>(r => github.listen(0, '127.0.0.1', r))
after(() => github.close())
const reports = join(process.env.DATA_DIR!, 'meldungen'), orderFile = join(process.env.DATA_DIR!, 'update-auftrag')
mkdirSync(reports)
process.env.UPDATE_DIR = reports
process.env.UPDATE_URL = `http://127.0.0.1:${(github.address() as AddressInfo).port}`
writeFileSync(orderFile, '')
const updates = await import('../src/updates.ts')
const { createUser } = await import('../src/auth.ts')
const { get } = await import('../src/db.ts')
const admin = get('SELECT * FROM users WHERE id = ?', createUser('Chefin', null, 'admin'))!
const report = (r: object) => writeFileSync(join(reports, 'stand.json'), JSON.stringify({ zeit: Date.now(), ziel: VERSION, schritt: 'einspielen', ...r }))
const night = new Date('2026-12-28T03:20:00Z'), day = new Date('2026-12-28T12:20:00Z')

test('Versionen werden als Zahlen verglichen', () => {
  assert.ok(updates.newer('0.10.0', '0.9.9'))
  assert.ok(!updates.newer('0.3.0', '0.3.0'))
  assert.ok(!updates.newer('0.2.9', '0.3.0'))
})
test('Alte Aufträge verfallen beim Start, ein neuer entsteht nur mit Update', async () => {
  assert.ok(!existsSync(orderFile))
  assert.throws(() => updates.start(admin), /kein Update/)
  const found = await updates.search()
  assert.equal(found.neu, VERSION)
  assert.deepEqual(found.neuerungen, [{ version: '99.0.0', punkte: ['Neu: alles'] }])
  assert.equal(updates.start(admin).laeuft, true)
  assert.ok(existsSync(orderFile))
  assert.throws(() => updates.start(admin), /läuft schon/)
  rmSync(orderFile)
})
test('Meldungen des Updatedienstes', () => {
  report({ stand: 'laeuft', schritt: 'laden' })
  assert.match(updates.overview().stand, /geladen/)
  report({ stand: 'laeuft', zeit: Date.now() - 3_600_000 })
  assert.match(updates.overview().fehler, /nicht fertig/)
  report({ stand: 'fehler' })
  assert.match(updates.overview().fehler, /99\.0\.0 ließ sich nicht einspielen/)
})
test('Nachts nur, wenn es eingeschaltet ist, und nie zweimal dieselbe kaputte Version', async () => {
  rmSync(join(reports, 'stand.json'))
  await updates.hourly(night)
  assert.ok(!existsSync(orderFile), 'ausgeschaltet')
  updates.setAuto(admin, { auto: true })
  await updates.hourly(day)
  assert.ok(!existsSync(orderFile), 'tagsüber')
  report({ stand: 'fehler' })
  await updates.hourly(night)
  assert.ok(!existsSync(orderFile), 'schon gescheitert')
  report({ stand: 'fehler', schritt: 'laden' })
  await updates.hourly(night)
  assert.ok(existsSync(orderFile), 'nur der Download ging nicht')
})
