// Startet Einzelhandel-Live auf dem eigenen Rechner und kümmert sich um Updates. Braucht nur das mitgelieferte Node.js.
//   start.mjs               spielen
//   start.mjs einrichten    Startdatei und Verknüpfungen anlegen (macht der Installer)
//   start.mjs entfernen     Verknüpfungen und Programm entfernen, Spielstände bleiben
import { execFileSync, fork, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

const VERSION_DIR = resolve(import.meta.dirname, '..'), APP = resolve(VERSION_DIR, '..'), ROOT = resolve(APP, '..'), DATA = join(ROOT, 'daten')
const RELEASES = process.env.EH_UPDATE_URL ?? 'https://github.com/elamodding/Einzelhander-Browser-Simulator/releases'
const windows = process.platform === 'win32', mac = process.platform === 'darwin'
const platform = `${windows ? 'win' : mac ? 'macos' : 'linux'}-${windows ? 'x64' : process.arch}`
const nodeOf = version => join(APP, version, 'bin', windows ? 'node.exe' : 'node')
const CURRENT = join(ROOT, 'aktuell.txt'), DB = ['einzelhandel.db', 'einzelhandel.db-wal', 'einzelhandel.db-shm']
const isVersion = v => /^\d+\.\d+\.\d+$/.test(v)
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number), i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i] }

// --- Einrichten und entfernen
const starter = join(ROOT, windows ? 'Einzelhandel-Live.cmd' : mac ? 'Einzelhandel-Live.command' : 'einzelhandel-live.sh')
const links = windows ? [] : mac ? [join(homedir(), 'Applications', 'Einzelhandel-Live.command')] : [join(homedir(), '.local', 'bin', 'einzelhandel-live'), join(homedir(), '.local', 'share', 'applications', 'einzelhandel-live.desktop')]
const powershell = script => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], { env: { ...process.env, EH_STARTER: starter, EH_ROOT: ROOT }, stdio: ['ignore', 'ignore', 'inherit'] })
const FOLDERS = `foreach ($o in 'Desktop','Programs') { $l = Join-Path ([Environment]::GetFolderPath($o)) 'Einzelhandel-Live.lnk'; `
const quote = s => `'${s.replaceAll("'", `'\\''`)}'`
function setUp() {
  copyFileSync(join(VERSION_DIR, 'lokal', windows ? 'symbol.ico' : 'symbol.png'), join(ROOT, windows ? 'symbol.ico' : 'symbol.png'))
  if (windows) {
    writeFileSync(starter, ['@echo off', 'chcp 65001 >nul', 'title Einzelhandel-Live', 'set /p EH_V=<"%~dp0aktuell.txt"', '"%~dp0app\\%EH_V%\\bin\\node.exe" "%~dp0app\\%EH_V%\\lokal\\start.mjs" %*', 'if errorlevel 1 pause', ''].join('\r\n'))
    powershell(`${FOLDERS}$s = (New-Object -ComObject WScript.Shell).CreateShortcut($l); $s.TargetPath = $env:EH_STARTER; $s.WorkingDirectory = $env:EH_ROOT; $s.IconLocation = Join-Path $env:EH_ROOT 'symbol.ico'; $s.WindowStyle = 7; $s.Save() }`)
    return
  }
  writeFileSync(starter, `#!/bin/sh\nR=${quote(ROOT)}\nV=$(cat "$R/aktuell.txt")\nexec "$R/app/$V/bin/node" "$R/app/$V/lokal/start.mjs" "$@"\n`)
  chmodSync(starter, 0o755)
  for (const link of links) {
    mkdirSync(resolve(link, '..'), { recursive: true })
    rmSync(link, { force: true })
    if (link.endsWith('.desktop')) writeFileSync(link, `[Desktop Entry]\nType=Application\nName=Einzelhandel-Live\nComment=Supermarkt-Simulator für Sachsen\nExec=sh "${join(homedir(), '.local', 'bin', 'einzelhandel-live')}"\nIcon=${join(ROOT, 'symbol.png')}\nTerminal=true\nCategories=Game;Simulation;\n`)
    else { writeFileSync(link, `#!/bin/sh\nexec ${quote(starter)} "$@"\n`); chmodSync(link, 0o755) }
  }
}
function removeAll() {
  if (windows) powershell(`${FOLDERS}if (Test-Path $l) { Remove-Item $l } }`)
  else { for (const link of links) rmSync(link, { force: true }); rmSync(APP, { recursive: true, force: true }); rmSync(starter, { force: true }) }
  console.log(windows ? `Die Verknüpfungen sind weg. Lösche jetzt noch diesen Ordner: ${ROOT}\nDarin liegen im Ordner „daten“ deine Spielstände.` : `Entfernt. Deine Spielstände liegen weiter in ${DATA}.`)
}

// --- Server
const fingerprint = createHash('sha256').update(DATA).digest('hex').slice(0, 16)
const health = port => fetch(`http://localhost:${port}/api/v1/health`, { signal: AbortSignal.timeout(2000) }).then(r => r.json(), () => null)
const isFree = port => new Promise(done => { const s = createServer().once('error', () => done(false)).listen(port, '127.0.0.1', () => s.close(() => done(true))) })
let child, port = 0, switching = false
function launch(version) {
  child = fork(join(APP, version, 'server', 'src', 'main.ts'), [], {
    execPath: nodeOf(version), execArgv: ['--disable-warning=ExperimentalWarning'], cwd: DATA, stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    env: { ...process.env, LOKAL: fingerprint, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: DATA, BASE_URL: `http://localhost:${port}`, LEITSTELLE_API: '', WEB_DIR: join(APP, version, 'web', 'dist'), TZ: 'Europe/Berlin' },
  })
  child.on('message', m => { if (m.tu === 'suchen') void look(true); if (m.tu === 'update') void update() })
  child.on('exit', code => { if (!switching) { console.error(code ? 'Das Spiel wurde unerwartet beendet.' : 'Beendet.'); process.exit(code ? 1 : 0) } })
}
const tell = message => { if (child?.connected) child.send(message) }
async function healthy(version) {
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) return false
    if ((await health(port))?.version === version) return true
    await wait(500)
  }
  return false
}
async function stop() {
  if (child.exitCode !== null) return
  const gone = new Promise(done => child.once('exit', done))
  tell({ ende: true })
  const force = setTimeout(() => child.kill('SIGKILL'), 10_000)
  await gone
  clearTimeout(force)
}

// --- Updates
let version = basename(VERSION_DIR), found = ''
const get = async (path, ms) => { const r = await fetch(`${RELEASES}/${path}`, { signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(`Der Download ging nicht (${r.status}).`); return r }
async function look(asked = false) {
  try {
    const latest = (await (await get('latest/download/einzelhandel-live-version.txt', 15_000)).text()).trim()
    found = isVersion(latest) && newer(latest, version) ? latest : ''
    tell({ neu: found, stand: '', fehler: '', geprueft: Date.now() })
    if (found) console.log(`Version ${found} ist da. Du kannst sie im Spiel mit einem Klick laden.`)
  } catch { if (asked) tell({ fehler: 'Ich kann gerade nicht nach Updates suchen. Prüfe deine Internetverbindung.' }) }
}
async function download(next) {
  const file = `einzelhandel-live-lokal-${next}-${platform}.${windows ? 'zip' : 'tar.gz'}`, tmp = join(APP, '.laden')
  rmSync(tmp, { recursive: true, force: true })
  mkdirSync(tmp, { recursive: true })
  const sum = (await (await get(`download/v${next}/${file}.sha256`, 15_000)).text()).slice(0, 64), res = await get(`download/v${next}/${file}`, 1_800_000)
  const size = Number(res.headers.get('content-length')) || 0, hash = createHash('sha256'), out = createWriteStream(join(tmp, file))
  let loaded = 0, shown = -1
  for await (const part of res.body) {
    hash.update(part)
    loaded += part.length
    if (!out.write(part)) await new Promise(done => out.once('drain', done))
    const percent = size ? Math.floor(loaded / size * 100) : 0
    if (percent !== shown) tell({ stand: `Version ${next} wird geladen: ${shown = percent} %` })
  }
  await new Promise((done, bad) => { out.once('error', bad); out.end(done) })
  if (hash.digest('hex') !== sum) throw new Error('Der Download ist beschädigt. Versuche es noch einmal.')
  tell({ stand: 'Wird entpackt …' })
  // Windows bringt tar mit, aber im Pfad kann ein anderes stehen, das kein ZIP kennt.
  execFileSync(windows ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar', ['-xf', file], { cwd: tmp, stdio: 'inherit' })
  rmSync(join(APP, next), { recursive: true, force: true })
  // Ein Virenscanner hält frisch entpackte Dateien manchmal kurz fest.
  for (let i = 0; ; i++) try { renameSync(join(tmp, 'einzelhandel-live'), join(APP, next)); break } catch (e) { if (i > 20) throw e; await wait(500) }
  rmSync(tmp, { recursive: true, force: true })
}
const safe = join(ROOT, 'vor-dem-update')
const copyDb = (from, to) => { for (const f of DB) { rmSync(join(to, f), { force: true }); if (existsSync(join(from, f))) copyFileSync(join(from, f), join(to, f)) } }
async function update() {
  if (switching || !found) return
  switching = true
  const next = found, old = version
  try {
    await download(next)
    tell({ stand: 'Das Spiel startet neu …' })
    await stop()
    mkdirSync(safe, { recursive: true })
    copyDb(DATA, safe)
    launch(next)
    if (await healthy(next)) {
      version = next
      found = ''
      writeFileSync(CURRENT, `${next}\n`)
      rmSync(safe, { recursive: true, force: true })
      try { execFileSync(nodeOf(next), [join(APP, next, 'lokal', 'start.mjs'), 'einrichten'], { stdio: 'inherit' }) } catch (e) { console.error('Die Verknüpfungen ließen sich nicht erneuern:', e.message) }
      console.log(`Version ${next} läuft.`)
    } else {
      await stop()
      copyDb(safe, DATA)
      launch(old)
      await healthy(old)
      rmSync(join(APP, next), { recursive: true, force: true })
      throw new Error(`Version ${next} startet auf diesem Rechner nicht. Es läuft wieder Version ${old} mit deinem Spielstand.`)
    }
  } catch (e) {
    console.error('Update:', e.message)
    tell({ stand: '', neu: found, fehler: e.message })
  }
  switching = false
}

function openBrowser() {
  const url = `http://localhost:${port}`
  if (process.env.EH_KEIN_BROWSER) return
  const [cmd, args] = windows ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]] : [mac ? 'open' : 'xdg-open', [url]]
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => undefined).unref()
}
async function play() {
  mkdirSync(DATA, { recursive: true })
  const first = Number(process.env.EH_PORT ?? 8095)
  for (let p = first; p < first + 10 && !port; p++) {
    const h = await health(p)
    if (h?.lokal === fingerprint) { port = p; console.log('Das Spiel läuft schon. Ich öffne es im Browser.'); openBrowser(); return }
    if (!h && await isFree(p)) port = p
  }
  if (!port) throw new Error(`Die Ports ${first} bis ${first + 9} sind alle belegt.`)
  // Wurde ein Update mittendrin abgebrochen, gilt der Spielstand von davor.
  if (DB.some(f => existsSync(join(safe, f)))) copyDb(safe, DATA)
  rmSync(safe, { recursive: true, force: true })
  for (const dir of readdirSync(APP)) if (dir !== version && (!isVersion(dir) || newer(version, dir))) try { rmSync(join(APP, dir), { recursive: true, force: true }) } catch { /* noch in Benutzung, dann beim nächsten Start */ }
  launch(version)
  if (!await healthy(version)) throw new Error('Das Spiel startet nicht. Die Meldung steht darüber.')
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, async () => { switching = true; await stop(); process.exit(0) })
  console.log(`\nEinzelhandel-Live ${version} läuft auf http://localhost:${port}\nLass dieses Fenster offen, solange du spielst. Schließen beendet das Spiel, dein Stand ist gespeichert.\n`)
  openBrowser()
  void look()
  setInterval(() => { if (!switching) void look() }, 6 * 3_600_000)
}

try {
  const command = process.argv[2]
  if (command === 'einrichten') setUp()
  else if (command === 'entfernen') removeAll()
  else if (command) throw new Error(`Unbekannt: ${command}. Es gibt einrichten und entfernen, ohne Angabe startet das Spiel.`)
  else await play()
} catch (e) {
  console.error(`FEHLER: ${e.message}`)
  process.exit(1)
}
