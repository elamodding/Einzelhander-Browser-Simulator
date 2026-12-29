// Die Hülle: öffnet nur das Spiel, das in aktuell.txt steht. Alles Weitere liegt im Spiel selbst (app/haupt.mjs) und kommt mit jedem Update neu.
const { app, dialog } = require('electron')
const { copyFileSync, existsSync, readFileSync, realpathSync, rmSync } = require('node:fs')
const { dirname, join } = require('node:path')
const { pathToFileURL } = require('node:url')

let root = realpathSync(__dirname)
while (!existsSync(join(root, 'aktuell.txt')) && dirname(root) !== root) root = dirname(root)
const list = join(root, 'aktuell.txt'), before = join(root, 'vorher.txt'), safe = join(root, 'vor-dem-update')
app.setPath('userData', join(root, 'daten', 'fenster'))
// Die App spricht nur mit ihrem eigenen Spielserver und sucht Updates bei GitHub, Chromium selbst soll nichts nachladen.
app.commandLine.appendSwitch('disable-component-update')
app.commandLine.appendSwitch('disable-background-networking')
if (process.platform === 'win32') app.setAppUserModelId('de.leitstelle-live.einzelhandel')

async function start() {
  const parts = readFileSync(list, 'utf8').split(/\s+/).filter(Boolean), game = parts.find(p => p.startsWith('spiel-'))
  await import(pathToFileURL(join(root, 'teile', game, 'app', 'haupt.mjs')).href).then(m => m.start(root))
}
start().catch(async e => {
  console.error(e)
  if (existsSync(before)) {
    // Das Update startet nicht: alte Teile und Spielstand von davor zurück.
    copyFileSync(before, list)
    rmSync(before)
    for (const f of ['einzelhandel.db', 'einzelhandel.db-wal', 'einzelhandel.db-shm']) if (existsSync(join(safe, 'einzelhandel.db'))) { rmSync(join(root, 'daten', f), { force: true }); if (existsSync(join(safe, f))) copyFileSync(join(safe, f), join(root, 'daten', f)) }
    app.relaunch()
    app.exit(0)
    return
  }
  await app.whenReady()
  dialog.showErrorBox('Einzelhandel-Live startet nicht', `${e.message}\n\nInstalliere das Spiel noch einmal. Dein Spielstand bleibt erhalten.`)
  app.exit(1)
})
