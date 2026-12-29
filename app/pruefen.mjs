// Prüft die App auf dem jeweiligen System von vorn bis hinten: installieren, im Fenster spielen, Update, kaputtes Update, entfernen.
// Aufruf: node app/pruefen.mjs dist   Unter Linux ohne Bildschirm: xvfb-run -a node app/pruefen.mjs dist
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import { programOf } from './einrichten.mjs'

const dist = resolve(process.argv[2] ?? 'dist'), pictures = process.argv[3] && resolve(process.argv[3])
const windows = process.platform === 'win32', mac = process.platform === 'darwin', list = `einzelhandel-live-app-${windows ? 'win' : mac ? 'macos' : 'linux'}-${process.arch}.txt`
const [real, ...lines] = readFileSync(join(dist, list), 'utf8').trim().split('\n'), gamePack = lines.find(l => l.startsWith('spiel-')).split(' ')[1]
const work = realpathSync(mkdtempSync(join(tmpdir(), 'eh-'))), first = join(work, windows ? 'Müllers Spiel' : "Müllers Spiel's"), tar = windows ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar'
const full = join(work, 'Meine Spiele'), moved = join(full, 'Einzelhandel-Live')
let root = first
if (pictures) mkdirSync(pictures, { recursive: true })

// Nachgestellte Releases: das echte, ein neueres mit neuer Hülle und zwei kaputte.
const where = { [real]: dist }, asked = []
function make(version, { change, shell } = {}) {
  const dir = where[version] = join(work, version), name = `spiel-${version}`, file = `einzelhandel-live-${name}.tar.gz`, entry = (n, f) => `${n} ${f} ${createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')} ${statSync(join(dir, f)).size}`
  mkdirSync(dir)
  execFileSync(tar, ['-xzf', join(dist, gamePack)], { cwd: dir })
  cpSync(join(dir, `spiel-${real}`), join(dir, name), { recursive: true })
  writeFileSync(join(dir, name, 'VERSION'), `${version}\n`)
  change?.(join(dir, name))
  execFileSync(tar, ['-czf', file, name], { cwd: dir })
  const own = lines.map(l => l.startsWith('spiel-') ? entry(name, file) : l)
  if (shell) {
    const old = lines.find(l => l.startsWith('huelle-')).split(' '), next = 'huelle-99-neu'
    execFileSync(tar, ['-xzf', join(dist, old[1])], { cwd: dir })
    execFileSync(process.execPath, ['-e', 'require("fs").renameSync(process.argv[1], process.argv[2])', join(dir, old[0]), join(dir, next)])
    execFileSync(tar, ['-czf', 'huelle.tar.gz', next], { cwd: dir })
    own[own.findIndex(l => l.startsWith('huelle-'))] = entry(next, 'huelle.tar.gz')
  }
  writeFileSync(join(dir, list), `${[version, ...own].join('\n')}\n`)
  writeFileSync(join(dir, 'einzelhandel-live-aenderungen.md'), `# Änderungen\n\n## ${version}\n\n- Prüfung\n`)
}
make('99.0.0')
make('99.1.0', { shell: true })
make('99.2.0', { change: dir => writeFileSync(join(dir, 'server', 'src', 'main.ts'), 'throw new Error("absichtlich kaputt")\n') })
make('99.3.0', { change: dir => writeFileSync(join(dir, 'app', 'haupt.mjs'), 'throw new Error("absichtlich kaputt")\n') })
let latest = real
const releases = createServer((req, res) => {
  const m = /^\/latest\/download\/([\w.-]+)$/.exec(req.url), d = /^\/download\/v([\d.]+)\/([\w.-]+)$/.exec(req.url)
  if (m) return res.writeHead(302, { Location: `/download/v${latest}/${m[1]}` }).end()
  const file = d && where[d[1]] && [join(where[d[1]], d[2]), join(dist, d[2])].find(existsSync)
  if (!file) return res.writeHead(404).end()
  asked.push(d[2])
  res.writeHead(200, { 'Content-Length': statSync(file).size, 'Content-Type': 'application/octet-stream' })
  createReadStream(file).pipe(res)
})
await new Promise(r => releases.listen(0, '127.0.0.1', r))
const home = join(work, 'home')
mkdirSync(home)
const env = { ...process.env, EH_UPDATE_URL: `http://127.0.0.1:${releases.address().port}`, EH_NICHT_STARTEN: '1', EH_PORT: '8195', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost', ...(windows ? {} : { HOME: home }) }
const run = (cmd, args, more = {}) => new Promise(done => { const c = spawn(cmd, args, { env, stdio: 'inherit', ...more }); c.on('exit', done) })
const install = () => windows ? run(join(dist, 'Einzelhandel-Live-Setup.exe'), ['/S', `/D=${root}`], { windowsVerbatimArguments: true }) : run('bash', [join(dist, 'einzelhandel-live-installieren.sh'), '--ordner', root])
const byHand = (folder, pictures) => run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(import.meta.dirname, 'setup-bedienen.ps1'), '-Setup', join(dist, 'Einzelhandel-Live-Setup.exe'), ...(folder ? ['-Folder', folder] : []), ...(pictures ? ['-Picture', pictures] : [])])

const parts = () => Object.fromEntries(readFileSync(join(root, 'aktuell.txt'), 'utf8').trim().split('\n').map(p => [p.split('-')[0], p]))
const args = [...(process.platform === 'linux' ? ['--no-sandbox'] : []), '--remote-debugging-port=9333'], base = 'http://localhost:8195'
const program = () => programOf(join(root, 'teile', parts().huelle))
let browser, page
const launch = () => spawn(program(), args, { env, stdio: 'inherit' })
async function until(what, test, seconds = 120) {
  let last
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(400)) { try { if (await test()) return console.log(`ok  ${what}`) } catch (e) { last = e } }
  throw new Error(`Zu lange gewartet: ${what}`, { cause: last })
}
/** An das Fenster der App andocken. Nach einem Update ist es ein neues Programm. */
const attach = version => until(`Fenster mit Version ${version}`, async () => {
  // Beim Update probiert die alte App die neue Version kurz aus. Erst die neue App trägt sich hier ein.
  if (!readFileSync(join(root, 'eingerichtet.txt'), 'utf8').endsWith(` ${version}`)) return false
  await browser?.close().catch(() => {})
  browser = await chromium.connectOverCDP('http://127.0.0.1:9333', { timeout: 5000 })
  page = browser.contexts()[0].pages().find(p => p.url().startsWith(base))
  return page && (await api('GET', '/health')).version === version
})
const api = (method, path, body) => page.evaluate(async ([method, path, body]) => {
  const r = await fetch(`/api/v1${path}`, { method, headers: { 'X-Einzelhandel': '1', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }), data = await r.json()
  if (!r.ok) throw new Error(`${path}: ${r.status} ${data.message}`)
  return data
}, [method, path, body])
const picture = name => pictures ? page.screenshot({ path: join(pictures, `${name}.png`), timeout: 15_000 }).catch(e => console.log(`Kein Bild ${name}: ${e.message}`)) : undefined
const close = async () => { await page.evaluate(() => window.close()).catch(() => {}); await until('App ist beendet', async () => !(await fetch(base).then(() => true, () => false)), 20); await browser.close().catch(() => {}); await wait(1500) }

let passed = false
try {
  assert.equal(await install(), 0)
  launch()
  await attach(real)
  assert.equal((await fetch(base)).status, 403)
  assert.equal((await fetch(`${base}/api/v1/health`)).status, 403)
  console.log('ok  Ein Browser kommt nicht an das Spiel')
  const outside = []
  page.on('request', r => { if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) outside.push(r.url()) })
  await page.fill('input', 'Käufer')
  await page.click('text=Losspielen')
  await page.waitForSelector('.leaflet-tile-loaded')
  await wait(2500)
  await picture('karte')
  assert.deepEqual(outside, [], 'Das Spiel lädt etwas aus dem Internet')
  console.log('ok  Spielen im Fenster, Karte ohne Internet')
  assert.equal((await api('GET', '/state')).me.role, 'admin')
  await api('POST', '/warehouses', { lat: 51.34, lon: 12.37, name: 'Testlager' })
  await page.goto(`${base}/admin`)
  await page.click('text=Updates')
  await wait(1500)
  await picture('verwaltung')
  await page.goto(base)
  const second = await Promise.race([new Promise(done => launch().on('exit', done)), wait(20_000, 'läuft')])
  assert.notEqual(second, 'läuft', 'Ein zweiter Start öffnet kein zweites Spiel')
  console.log('ok  Kein zweites Spiel nebeneinander')
  const kept = async () => assert.equal((await api('GET', '/state')).warehouses.length, 1, 'Spielstand')

  asked.length = 0
  latest = '99.0.0'
  await api('POST', '/admin/updates/suchen')
  await page.click('text=Jetzt aktualisieren')
  await attach('99.0.0')
  await kept()
  assert.deepEqual(asked.filter(f => f.endsWith('.gz')), ['einzelhandel-live-spiel-99.0.0.tar.gz'], 'Ein Update lädt nur, was sich geändert hat')
  await until('Alte Version aufgeräumt', () => !existsSync(join(root, 'teile', `spiel-${real}`)), 30)

  latest = '99.1.0'
  await api('POST', '/admin/updates/suchen')
  await page.click('text=Jetzt aktualisieren')
  await attach('99.1.0')
  await kept()
  assert.equal(parts().huelle, 'huelle-99-neu')
  await until('Alte Hülle aufgeräumt', () => readdirSync(join(root, 'teile')).filter(p => p.startsWith('huelle-')).length === 1, 30)

  latest = '99.2.0'
  await api('POST', '/admin/updates/suchen')
  await page.click('text=Jetzt aktualisieren')
  await until('Kaputter Spielserver: zurück', async () => /startet auf diesem Rechner nicht/.test((await api('GET', '/update')).fehler))
  assert.equal((await api('GET', '/health')).version, '99.1.0')
  await kept()

  latest = '99.3.0'
  await api('POST', '/admin/updates/suchen')
  await page.waitForSelector('text=99.3.0')
  await page.click('text=Jetzt aktualisieren')
  await until('Kaputtes Fenster: Update eingespielt', () => existsSync(join(root, 'teile', 'spiel-99.3.0', 'VERSION')))
  await until('Alter Prozess ist weg', async () => !(await fetch(base).then(() => true, () => false)), 40)
  await attach('99.1.0')
  await kept()

  await close()
  latest = real
  assert.equal(await install(), 0)
  launch()
  await attach(real)
  await kept()
  await close()

  // Fremde Dateien im alten Ordner müssen den Umzug überleben.
  writeFileSync(join(first, 'teile', 'fremd.txt'), 'x')
  // Der neue Ordner ist nicht leer, also bekommt das Spiel darin einen eigenen. Unter Windows läuft das über die Fenster des Setups.
  mkdirSync(full)
  writeFileSync(join(full, 'fremd.txt'), 'x')
  root = full
  if (windows) assert.equal(await byHand(full, pictures), 0)
  else assert.equal(await install(), 0)
  root = moved
  assert.deepEqual([readdirSync(first), readdirSync(join(first, 'teile'))], [['teile'], ['fremd.txt']])
  launch()
  await attach(real)
  await kept()
  await close()
  assert.deepEqual(readdirSync(root).filter(f => f !== 'Entfernen.exe').sort(), ['aktuell.txt', 'daten', 'eingerichtet.txt', 'teile'])
  if (windows) {
    // Mit dem vorgeschlagenen Ordner ist es eine Reparatur, kein Umzug.
    assert.equal(await byHand(), 0)
    assert.ok(existsSync(program()) && existsSync(join(root, 'daten', 'einzelhandel.db')))
    launch()
    await attach(real)
    await kept()
    await close()
  }
  // Außerhalb des gewählten Ordners liegt nichts vom Spiel, nur die Verknüpfungen.
  const strays = []
  const search = (dir, depth) => { for (const f of existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []) { if (/einzelhandel|electron/i.test(f.name)) strays.push(f.name); else if (f.isDirectory() && depth) search(join(dir, f.name), depth - 1) } }
  if (windows) for (const d of [process.env.APPDATA, process.env.LOCALAPPDATA]) search(d, 0)
  else for (const d of ['.config', '.cache', '.local/share', 'Library', 'Library/Application Support', 'Library/Caches', 'Library/Preferences']) search(join(home, d), 0)
  assert.deepEqual(strays, [])
  console.log('ok  Umzug in einen anderen Ordner, alles liegt darin')
  if (windows) { spawnSync(join(root, 'Entfernen.exe'), ['/S', `_?=${root}`], { windowsVerbatimArguments: true }); assert.ok(!existsSync(join(homedir(), 'AppData', 'Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Einzelhandel-Live.lnk'))) }
  else assert.equal(await run('bash', [join(dist, 'einzelhandel-live-installieren.sh'), 'entfernen'], { env: { ...env, EH_ORDNER: '' } }), 0)
  assert.ok(!existsSync(join(root, 'teile')) && existsSync(join(root, 'daten', 'einzelhandel.db')))
  console.log('ok  Entfernt, Spielstand liegt noch da\nAlles bestanden.')
  passed = true
} catch (e) { console.error('FEHLGESCHLAGEN:', e); await (page && picture('fehler')) } finally {
  if (!passed && existsSync(join(root, 'aktuell.txt'))) windows ? spawnSync('taskkill', ['/im', 'Einzelhandel-Live.exe', '/t', '/f']) : spawnSync('pkill', ['-f', join(root, 'teile')])
  releases.close()
  await wait(1000)
  try { rmSync(work, { recursive: true, force: true }) } catch { /* Windows gibt Dateien manchmal erst später frei */ }
  process.exit(passed ? 0 : 1)
}
