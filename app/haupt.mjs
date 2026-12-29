// Einzelhandel-Live als App: eigenes Fenster, Spielserver im Hintergrund, Updates. Aufgerufen von der Hülle (huelle/start.cjs).
// Im Ordner der App liegen teile/{huelle,karte,spiel}-…, aktuell.txt mit den gültigen Teilen und daten/ mit dem Spielstand.
import { execFileSync, fork } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { basename, join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { app, BrowserWindow, dialog, Menu, screen, session, shell } from 'electron'
import { programOf, setUp, sign } from './einrichten.mjs'

const RELEASES = (process.env.EH_UPDATE_URL ?? 'https://github.com/elamodding/Einzelhander-Browser-Simulator/releases').replace(/\/$/, '')
const windows = process.platform === 'win32', mac = process.platform === 'darwin', platform = `${windows ? 'win' : mac ? 'macos' : 'linux'}-${process.arch}`
const GAME = resolve(import.meta.dirname, '..'), ICON = join(import.meta.dirname, windows ? 'symbol.ico' : 'symbol.png')
const DB = ['einzelhandel.db', 'einzelhandel.db-wal', 'einzelhandel.db-shm']
/** Nur dieses Fenster kennt den Schlüssel. Andere Programme und Browser auf dem Rechner bekommen vom Spielserver nichts. */
const KEY = randomBytes(24).toString('hex'), HEADER = { 'X-Einzelhandel-App': KEY }
const isVersion = v => /^\d+\.\d+\.\d+$/.test(v), isPart = p => /^(huelle|karte|spiel)-[\w.-]+$/.test(p)
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number), i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i] }

let ROOT, PARTS, DATA, window, child, port = 0, found = null, switching = false, quitting = false
const version = readFileSync(join(GAME, 'VERSION'), 'utf8').trim()
const readParts = file => Object.fromEntries(readFileSync(file, 'utf8').split(/\s+/).filter(isPart).map(p => [p.split('-')[0], p]))

// --- Spielserver
function launch(parts) {
  const game = join(PARTS, parts.spiel)
  child = fork(join(game, 'server', 'src', 'main.ts'), [], {
    execPath: programOf(join(PARTS, parts.huelle)), execArgv: ['--disable-warning=ExperimentalWarning'], cwd: DATA, stdio: ['ignore', 'inherit', 'inherit', 'ipc'], windowsHide: true,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', LOKAL: KEY, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: DATA, BASE_URL: `http://localhost:${port}`, LEITSTELLE_API: '', KARTE: join(PARTS, parts.karte, 'karte.bin'), WEB_DIR: join(game, 'web', 'dist'), UPDATE_URL: RELEASES, TZ: 'Europe/Berlin' },
  })
  child.on('message', m => { if (m.tu === 'suchen') void look(true); if (m.tu === 'update') void update() })
  child.on('exit', () => { if (!switching && !quitting) { dialog.showErrorBox('Einzelhandel-Live', 'Das Spiel wurde unerwartet beendet. Starte es noch einmal, dein Stand ist gespeichert.'); app.exit(1) } })
}
const tell = message => { if (child?.connected) child.send(message) }
async function healthy(wanted) {
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) return false
    const h = await fetch(`http://localhost:${port}/api/v1/health`, { headers: HEADER, signal: AbortSignal.timeout(2000) }).then(r => r.json(), () => null)
    if (h?.version === wanted) return true
    await wait(250)
  }
  return false
}
async function stop() {
  if (!child || child.exitCode !== null) return
  const gone = new Promise(done => child.once('exit', done))
  tell({ ende: true })
  const force = setTimeout(() => child.kill('SIGKILL'), 8000)
  await gone
  clearTimeout(force)
}
const isFree = p => new Promise(done => { const s = createServer().once('error', () => done(false)).listen(p, '127.0.0.1', () => s.close(() => done(true))) })

// --- Updates: eine Liste je System nennt die Teile einer Version. Geladen wird nur, was hier noch fehlt.
const get = async (path, ms) => { const r = await fetch(`${RELEASES}/${path}`, { signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(`Der Download ging nicht (${r.status}).`); return r }
async function look(asked = false) {
  if (switching) return
  try {
    const [head, ...lines] = (await (await get(`latest/download/einzelhandel-live-app-${platform}.txt`, 15_000)).text()).trim().split(/\r?\n/)
    const parts = lines.map(l => l.split(' ')).map(([name, file, sum, size]) => ({ name, file, sum, size: Number(size) }))
    if (!isVersion(head) || parts.length !== 3 || !parts.every(p => isPart(p.name) && /^[\w.-]+$/.test(p.file) && /^[0-9a-f]{64}$/.test(p.sum))) throw new Error('Unerwartete Antwort')
    found = newer(head, version) ? { version: head, parts } : null
    tell({ neu: found?.version ?? '', stand: '', fehler: '', geprueft: Date.now() })
  } catch (e) { console.error('Updates:', e.message); if (asked) tell({ fehler: 'Ich kann gerade nicht nach Updates suchen. Prüfe deine Internetverbindung.' }) }
}
async function download(next, parts) {
  const tmp = join(PARTS, '.laden'), total = parts.reduce((a, p) => a + p.size, 0)
  let loaded = 0, shown = -1
  for (const part of parts) {
    rmSync(tmp, { recursive: true, force: true })
    mkdirSync(tmp, { recursive: true })
    const res = await get(`download/v${next}/${part.file}`, 1_800_000), hash = createHash('sha256'), out = createWriteStream(join(tmp, part.file))
    for await (const piece of res.body) {
      hash.update(piece)
      loaded += piece.length
      if (!out.write(piece)) await new Promise(done => out.once('drain', done))
      const percent = Math.min(100, Math.floor(loaded / total * 100))
      if (percent !== shown) tell({ stand: `Version ${next} wird geladen: ${shown = percent} % von ${Math.max(1, Math.round(total / 1e6))} MB` })
    }
    await new Promise((done, bad) => { out.once('error', bad); out.end(done) })
    if (hash.digest('hex') !== part.sum) throw new Error('Der Download ist beschädigt. Versuche es noch einmal.')
    // Windows bringt tar mit, aber im Pfad kann ein anderes stehen.
    execFileSync(windows ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar', ['-xzf', part.file], { cwd: tmp, windowsHide: true })
    if (part.name.startsWith('huelle-')) sign(join(tmp, part.name))
    // Ein Virenscanner hält frisch entpackte Dateien manchmal kurz fest.
    for (let i = 0; ; i++) try { renameSync(join(tmp, part.name), join(PARTS, part.name)); break } catch (e) { if (i > 20) throw e; await wait(500) }
  }
  rmSync(tmp, { recursive: true, force: true })
}
const copyDb = (from, to) => { for (const f of DB) { rmSync(join(to, f), { force: true }); if (existsSync(join(from, f))) copyFileSync(join(from, f), join(to, f)) } }
async function update() {
  if (switching || !found) return
  switching = true
  const next = found, now = readParts(join(ROOT, 'aktuell.txt')), wanted = Object.fromEntries(next.parts.map(p => [p.name.split('-')[0], p.name])), safe = join(ROOT, 'vor-dem-update')
  try {
    await download(next.version, next.parts.filter(p => !existsSync(join(PARTS, p.name))))
    tell({ stand: 'Das Spiel startet neu …' })
    await wait(1200)
    await stop()
    mkdirSync(safe, { recursive: true })
    copyDb(DATA, safe)
    // Erst probieren, dann umschalten.
    launch(wanted)
    if (await healthy(next.version)) {
      await stop()
      copyFileSync(join(ROOT, 'aktuell.txt'), join(ROOT, 'vorher.txt'))
      writeFileSync(join(ROOT, 'aktuell.txt'), `${Object.values(wanted).join('\n')}\n`)
      quitting = true
      app.relaunch({ execPath: programOf(join(PARTS, wanted.huelle)), args: process.argv.slice(1) })
      app.exit(0)
      return
    }
    await stop()
    copyDb(safe, DATA)
    launch(now)
    await healthy(version)
    for (const p of Object.values(wanted)) if (!Object.values(now).includes(p)) rmSync(join(PARTS, p), { recursive: true, force: true })
    throw new Error(`Version ${next.version} startet auf diesem Rechner nicht. Es läuft wieder Version ${version} mit deinem Spielstand.`)
  } catch (e) {
    console.error('Update:', e.message)
    tell({ stand: '', neu: next.version, fehler: e.message })
  }
  switching = false
}

/** Reste von 0.2.0, der einzigen Fassung für den Browser auf dem eigenen Rechner */
const oldGame = () => join(ROOT, 'app', '0.2.0', 'lokal', 'start.mjs')
/** Nach dem ersten guten Start: alte Teile und Reste früherer Versionen weg, Verknüpfungen auf die richtige Hülle. */
function tidy(parts) {
  const quiet = fn => { try { fn() } catch (e) { console.error('Aufräumen:', e.message) } }
  // Den Ordner wählt der Spieler, deshalb fällt hier nur weg, was sicher vom Spiel ist.
  for (const p of readdirSync(PARTS)) if ((isPart(p) || p.startsWith('.laden')) && !Object.values(parts).includes(p)) quiet(() => rmSync(join(PARTS, p), { recursive: true, force: true }))
  for (const p of ['vorher.txt', 'vor-dem-update', ...(existsSync(oldGame()) ? ['app', 'Einzelhandel-Live.cmd', 'Einzelhandel-Live.command', 'einzelhandel-live.sh', 'symbol.ico', 'symbol.png'] : [])]) quiet(() => rmSync(join(ROOT, p), { recursive: true, force: true }))
  const mark = join(ROOT, 'eingerichtet.txt'), done = `${parts.huelle} ${version}`
  if (existsSync(mark) && readFileSync(mark, 'utf8') === done) return
  quiet(() => {
    if (windows) {
      const target = programOf(join(PARTS, parts.huelle)), link = { target, cwd: ROOT, icon: target, iconIndex: 0, description: 'Supermarkt-Simulator für Sachsen', appUserModelId: 'de.leitstelle-live.einzelhandel' }
      const menu = join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Einzelhandel-Live.lnk'), desk = join(app.getPath('desktop'), 'Einzelhandel-Live.lnk')
      shell.writeShortcutLink(menu, link)
      // Wer das Symbol vom Desktop gelöscht hat, bekommt es nicht zurück.
      if (existsSync(desk)) shell.writeShortcutLink(desk, link)
      execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe'), ['add', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Einzelhandel-Live', '/v', 'DisplayVersion', '/d', version, '/f'], { windowsHide: true, stdio: 'ignore' })
    } else setUp(ROOT, join(PARTS, parts.huelle), join(PARTS, parts.spiel, 'app', 'symbol.png'))
    writeFileSync(mark, done)
  })
}

// --- Fenster
function open() {
  const file = join(DATA, 'fenster.json'), base = `http://localhost:${port}`
  let size = { width: 1360, height: 860 }
  try {
    const old = JSON.parse(readFileSync(file, 'utf8')), area = screen.getDisplayMatching(old).workArea
    // Nur übernehmen, wenn das Fenster noch auf einem Bildschirm liegt.
    if (old.x < area.x + area.width - 100 && old.x + old.width > area.x + 100 && old.y >= area.y - 10 && old.y < area.y + area.height - 60) size = old
  } catch { /* erster Start */ }
  window = new BrowserWindow({ ...size, minWidth: 380, minHeight: 560, show: false, title: 'Einzelhandel-Live', icon: ICON, backgroundColor: '#161616', autoHideMenuBar: true, webPreferences: { spellcheck: false } })
  if (size.maximized) window.maximize()
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: [`${base}/*`] }, (d, done) => done({ requestHeaders: { ...d.requestHeaders, ...HEADER } }))
  session.defaultSession.setPermissionRequestHandler((_, __, done) => done(false))
  // Links nach außen (etwa zu OpenStreetMap) öffnet das System, im Fenster bleibt nur das Spiel.
  const outside = url => { if (url.startsWith('https://')) void shell.openExternal(url) }
  window.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith(`${base}/`)) void window.loadURL(url); else outside(url); return { action: 'deny' } })
  window.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(`${base}/`)) { e.preventDefault(); outside(url) } })
  window.webContents.on('before-input-event', (_, k) => { if (k.type === 'keyDown' && k.key === 'F11') window.setFullScreen(!window.isFullScreen()) })
  window.once('ready-to-show', () => window.show())
  window.on('close', () => { try { writeFileSync(file, JSON.stringify({ ...window.getNormalBounds(), maximized: window.isMaximized() })) } catch { /* nicht so wichtig */ } })
  return window.loadURL(base)
}
export async function start(root) {
  ROOT = root
  PARTS = join(ROOT, 'teile')
  DATA = join(ROOT, 'daten')
  // Auch der Grafiktreiber unter Linux soll seine Dateien im Ordner des Spiels ablegen.
  process.env.MESA_SHADER_CACHE_DIR ??= join(DATA, 'fenster')
  if (!app.requestSingleInstanceLock()) { app.exit(0); return }
  let again = false
  // Kommt der nächste Start, während das Spiel noch speichert, geht es danach gleich wieder auf.
  app.on('second-instance', () => { if (quitting) again = true; else if (window) { if (window.isMinimized()) window.restore(); window.focus() } })
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', e => { if (quitting) return; e.preventDefault(); quitting = true; void stop().finally(() => { if (again) app.relaunch(); app.exit(0) }) })
  mkdirSync(DATA, { recursive: true })
  const first = Number(process.env.EH_PORT ?? 8095), parts = readParts(join(ROOT, 'aktuell.txt'))
  if (basename(GAME) !== parts.spiel) throw new Error('Die Teile der App passen nicht zusammen.')
  await app.whenReady()
  // Sonst holt Chromium Wörterbücher aus dem Netz.
  session.defaultSession.setSpellCheckerLanguages([])
  session.defaultSession.setSpellCheckerEnabled(false)
  // Version 0.2.0 lief im Browser. Zwei Spielserver dürfen nicht denselben Spielstand benutzen.
  const old = () => Promise.all(Array.from({ length: 20 }, (_, i) => fetch(`http://localhost:${first + i}/api/v1/health`, { signal: AbortSignal.timeout(1500) }).then(r => r.json()).then(h => !!h.lokal, () => false))).then(all => all.includes(true))
  // Gerade geschlossen braucht sie noch ein paar Sekunden zum Speichern.
  for (let i = 0; existsSync(oldGame()) && await old(); i++) {
    if (i < 10) { await wait(1000); continue }
    dialog.showErrorBox('Einzelhandel-Live', 'Die alte Fassung läuft noch. Schließe ihr Fenster und starte das Spiel dann noch einmal.')
    quitting = true
    app.exit(0)
    return
  }
  Menu.setApplicationMenu(mac ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null)
  for (let p = first; p < first + 20 && !port; p++) if (await isFree(p)) port = p
  if (!port) throw new Error('Es ist kein Anschluss für den Spielserver frei.')
  switching = true
  launch(parts)
  const fine = await healthy(version)
  switching = false
  if (!fine) { await stop(); throw new Error('Der Spielserver startet nicht.') }
  await open()
  tidy(parts)
  void look()
  setInterval(() => void look(), 6 * 3_600_000)
}
