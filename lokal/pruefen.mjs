// Prüft die lokale Fassung auf dem jeweiligen System von vorn bis hinten: installieren, spielen, updaten, kaputtes Update.
// Aufruf: node lokal/pruefen.mjs dist
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

const dist = resolve(process.argv[2] ?? 'dist'), windows = process.platform === 'win32', mac = process.platform === 'darwin'
const real = readFileSync(join(dist, 'einzelhandel-live-version.txt'), 'utf8').trim(), platform = `${windows ? 'win' : mac ? 'macos' : 'linux'}-${windows ? 'x64' : process.arch}`
const pack = v => `einzelhandel-live-lokal-${v}-${platform}.${windows ? 'zip' : 'tar.gz'}`
const work = realpathSync(mkdtempSync(join(tmpdir(), 'eh-'))), root = join(work, "Müllers Spiel's"), tar = windows ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar'

// Nachgestellte Releases: das echte, ein neueres und ein kaputtes.
const where = { [real]: dist }
function make(version, change) {
  const dir = where[version] = join(work, version)
  mkdirSync(dir)
  execFileSync(tar, ['-xf', join(dist, pack(real))], { cwd: dir })
  writeFileSync(join(dir, 'einzelhandel-live', 'VERSION'), `${version}\n`)
  change?.(join(dir, 'einzelhandel-live'))
  execFileSync(tar, [...(windows ? ['-a'] : ['-z']), '-cf', pack(version), 'einzelhandel-live'], { cwd: dir })
  writeFileSync(join(dir, `${pack(version)}.sha256`), `${createHash('sha256').update(readFileSync(join(dir, pack(version)))).digest('hex')}  ${pack(version)}\n`)
  writeFileSync(join(dir, 'einzelhandel-live-version.txt'), `${version}\n`)
}
make('99.0.0')
make('99.1.0', dir => writeFileSync(join(dir, 'server', 'src', 'main.ts'), 'throw new Error("absichtlich kaputt")\n'))
let latest = real
const releases = createServer((req, res) => {
  const m = /^\/latest\/download\/([\w.-]+)$/.exec(req.url), d = /^\/download\/v([\d.]+)\/([\w.-]+)$/.exec(req.url)
  if (m) return res.writeHead(302, { Location: `/download/v${latest}/${m[1]}` }).end()
  const file = d && where[d[1]] && join(where[d[1]], d[2])
  if (!file || !existsSync(file)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Length': statSync(file).size, 'Content-Type': 'application/octet-stream' })
  createReadStream(file).pipe(res)
})
await new Promise(r => releases.listen(0, '127.0.0.1', r))
const home = join(work, 'home')
mkdirSync(home)
const env = { ...process.env, EH_UPDATE_URL: `http://127.0.0.1:${releases.address().port}`, EH_ORDNER: root, EH_NICHT_STARTEN: '1', EH_KEIN_BROWSER: '1', EH_PORT: '8195', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost', ...(windows ? {} : { HOME: home }) }
const run = (cmd, args) => new Promise(done => { const c = spawn(cmd, args, { env, stdio: 'inherit' }); c.on('exit', done) })

const installer = windows ? join(work, 'Einzelhandel-Live-installieren.cmd') : join(dist, 'einzelhandel-live-installieren.sh')
if (windows) copyFileSync(join(dist, 'Einzelhandel-Live-installieren.cmd'), installer)
const install = () => windows ? run('cmd.exe', ['/d', '/c', installer]) : run('bash', [installer])
let game
const base = 'http://localhost:8195'
const start = () => { game = windows ? spawn('cmd.exe', ['/d', '/c', 'Einzelhandel-Live.cmd'], { env, cwd: root, stdio: ['ignore', 'inherit', 'inherit'] }) : spawn(join(root, mac ? 'Einzelhandel-Live.command' : 'einzelhandel-live.sh'), { env, stdio: 'inherit' }) }
const stop = async () => { const gone = new Promise(r => game.once('exit', r)); if (windows) spawnSync('taskkill', ['/pid', String(game.pid), '/t', '/f']); else game.kill('SIGTERM'); await gone; await wait(1000) }
let cookie = ''
async function api(method, path, body) {
  const r = await fetch(`${base}/api/v1${path}`, { method, headers: { 'X-Einzelhandel': '1', 'Content-Type': 'application/json', Origin: base, Cookie: cookie }, body: body ? JSON.stringify(body) : undefined })
  if (r.headers.getSetCookie()[0]) cookie = r.headers.getSetCookie()[0].split(';')[0]
  const data = await r.json()
  if (!r.ok) throw new Error(`${path}: ${r.status} ${data.message}`)
  return data
}
async function until(what, test) {
  for (let i = 0; i < 240; i++) { if (await Promise.resolve().then(test).catch(() => false)) return console.log(`ok  ${what}`); await wait(500) }
  throw new Error(`Zu lange gewartet: ${what}`)
}
try {
  assert.equal(await install(), 0)
  start()
  await until(`Version ${real} läuft`, async () => (await api('GET', '/health')).version === real)
  assert.match(await (await fetch(base)).text(), /<title>/)
  await assert.rejects(fetch(`${base}/api/v1/auth/lokal`, { method: 'POST', headers: { 'X-Einzelhandel': '1', Origin: 'http://boese.test' }, body: '{"name":"Dieb"}' }).then(r => { if (!r.ok) throw new Error() }))
  await api('POST', '/auth/lokal', { name: 'Käufer' })
  assert.equal((await api('GET', '/state')).me.role, 'admin')
  await api('POST', '/warehouses', { lat: 51.34, lon: 12.37, name: 'Testlager' })
  const again = spawnSync(windows ? 'cmd.exe' : join(root, mac ? 'Einzelhandel-Live.command' : 'einzelhandel-live.sh'), windows ? ['/d', '/c', 'Einzelhandel-Live.cmd'] : [], { env, cwd: root, encoding: 'utf8' })
  assert.equal(again.status, 0)
  assert.match(again.stdout, /läuft schon/)
  console.log('ok  zweiter Start öffnet nur den Browser')

  latest = '99.0.0'
  await api('POST', '/admin/updates/suchen')
  await until('Update gefunden', async () => (await api('GET', '/update')).neu === '99.0.0')
  await api('POST', '/admin/updates')
  await until('Update läuft', async () => (await api('GET', '/health')).version === '99.0.0')
  assert.equal((await api('GET', '/state')).warehouses.length, 1)
  await until('Startdatei zeigt auf das Update', () => readFileSync(join(root, 'aktuell.txt'), 'utf8').trim() === '99.0.0')
  await wait(3000)

  latest = '99.1.0'
  await api('POST', '/admin/updates/suchen')
  await until('Kaputtes Update gefunden', async () => (await api('GET', '/update')).neu === '99.1.0')
  await api('POST', '/admin/updates')
  await until('Zurück zur alten Version', async () => /startet auf diesem Rechner nicht/.test((await api('GET', '/update')).fehler))
  assert.equal((await api('GET', '/health')).version, '99.0.0')
  assert.equal((await api('GET', '/state')).warehouses.length, 1)

  await stop()
  latest = '99.0.0'
  assert.equal(await install(), 0)
  start()
  await until('Neustart mit Spielstand', async () => (await api('GET', '/state')).warehouses.length === 1)
  assert.ok(!existsSync(join(root, 'app', real)), 'alte Version aufgeräumt')
  console.log('Alles bestanden.')
} finally {
  if (game && game.exitCode === null) await stop()
  releases.close()
  try { rmSync(work, { recursive: true, force: true }) } catch { /* Windows gibt Dateien manchmal erst später frei */ }
}
