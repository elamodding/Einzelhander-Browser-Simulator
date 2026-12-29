// Baut die Teile der App nach dist/. Aufruf nach dem Bau der Oberfläche: node app/bauen.mjs [SYSTEM …], ohne Angabe alle.
// Teile: huelle (Electron, ändert sich selten), karte (ändert sich fast nie), spiel (jede Version). So bleibt ein Update klein.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { packager } from '@electron/packager'

const ELECTRON = '45.8.2'
const SYSTEMS = { 'win-x64': 'win32', 'macos-arm64': 'darwin', 'macos-x64': 'darwin', 'linux-x64': 'linux', 'linux-arm64': 'linux' }
const here = import.meta.dirname, root = resolve(here, '..'), dist = join(root, 'dist'), wanted = process.argv.slice(2)
const version = readFileSync(join(root, 'VERSION'), 'utf8').trim(), work = mkdtempSync(join(tmpdir(), 'eh-app-'))
const digest = (...files) => { const h = createHash('sha256'); for (const f of files) h.update(readFileSync(f)); return h.digest('hex') }
const names = {
  huelle: `huelle-${ELECTRON}-${digest(...readdirSync(join(here, 'huelle')).sort().map(f => join(here, 'huelle', f)), join(here, 'symbol.ico'), join(here, 'symbol.icns')).slice(0, 8)}`,
  karte: `karte-${digest(join(root, 'data', 'karte.bin')).slice(0, 12)}`,
  spiel: `spiel-${version}`,
}
mkdirSync(dist, { recursive: true })
function pack(dir, name, file) {
  execFileSync('tar', ['-C', dir, '--owner=0', '--group=0', '-czf', join(dist, file), name])
  return `${name} ${file} ${digest(join(dist, file))} ${statSync(join(dist, file)).size}`
}
try {
  const shared = join(work, 'alle'), game = join(shared, names.spiel), map = join(shared, names.karte)
  mkdirSync(map, { recursive: true })
  cpSync(join(root, 'data', 'karte.bin'), join(map, 'karte.bin'))
  for (const p of ['server/src', 'web/dist', 'data', 'VERSION', 'CHANGELOG.md', 'package.json']) cpSync(join(root, p), join(game, p), { recursive: true })
  rmSync(join(game, 'data', 'karte.bin'))
  for (const f of ['haupt.mjs', 'einrichten.mjs', 'symbol.ico', 'symbol.png']) cpSync(join(here, f), join(game, 'app', f))
  const lines = [pack(shared, names.karte, 'einzelhandel-live-karte.tar.gz'), pack(shared, names.spiel, `einzelhandel-live-spiel-${version}.tar.gz`)]

  await Promise.all(Object.entries(SYSTEMS).filter(([s]) => !wanted.length || wanted.includes(s)).map(async ([system, platform]) => {
    const [made] = await packager({
      dir: join(here, 'huelle'), out: join(work, system), tmpdir: join(work, `tmp-${system}`), platform, arch: system.split('-')[1], electronVersion: ELECTRON, name: 'Einzelhandel-Live', executableName: platform === 'linux' ? 'einzelhandel-live' : 'Einzelhandel-Live',
      appBundleId: 'de.leitstelle-live.einzelhandel', appCategoryType: 'public.app-category.simulation-games', icon: join(here, platform === 'darwin' ? 'symbol.icns' : 'symbol.ico'), asar: false, prune: false, quiet: true,
      win32metadata: { CompanyName: 'Leitstelle-Live', FileDescription: 'Einzelhandel-Live', ProductName: 'Einzelhandel-Live' },
    })
    // Chromium bringt über 50 Sprachen mit, das Spiel spricht Deutsch.
    if (platform !== 'darwin') for (const f of readdirSync(join(made, 'locales'))) if (!/^(de|en-US)\.pak$/.test(f)) rmSync(join(made, 'locales', f))
    renameSync(made, join(work, system, names.huelle))
    writeFileSync(join(dist, `einzelhandel-live-app-${system}.txt`), `${[version, pack(join(work, system), names.huelle, `einzelhandel-live-huelle-${system}.tar.gz`), ...lines].join('\n')}\n`)
    if (system === 'win-x64') {
      for (const n of [names.karte, names.spiel]) cpSync(join(shared, n), join(work, system, n), { recursive: true })
      execFileSync('makensis', ['-V2', '-INPUTCHARSET', 'UTF8', `-DVERSION=${version}`, `-DHUELLE=${names.huelle}`, `-DKARTE=${names.karte}`, `-DSPIEL=${names.spiel}`, `-DTEILE=${join(work, system)}`, `-DSYMBOL=${join(here, 'symbol.ico')}`, `-DBILD=${join(here, 'setup.bmp')}`, `-DZIEL=${join(dist, 'Einzelhandel-Live-Setup.exe')}`, join(here, 'windows.nsi')], { stdio: 'inherit' })
    }
    console.log(`Fertig: App für ${system}`)
  }))
} finally { rmSync(work, { recursive: true, force: true }) }
