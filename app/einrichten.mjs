// Verknüpfungen unter macOS und Linux. Unter Windows macht das der Installer und nach einem Wechsel der Hülle haupt.mjs.
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Programmdatei in einer Hülle */
export const programOf = shell => process.platform === 'win32' ? join(shell, 'Einzelhandel-Live.exe') : process.platform === 'darwin' ? join(shell, 'Einzelhandel-Live.app', 'Contents', 'MacOS', 'Einzelhandel-Live') : join(shell, 'einzelhandel-live')

const write = (file, text, mode) => { mkdirSync(dirname(file), { recursive: true }); rmSync(file, { force: true, recursive: true }); writeFileSync(file, text); if (mode) chmodSync(file, mode) }
export function setUp(root, shell, icon) {
  const program = programOf(shell), home = homedir()
  if (process.platform === 'darwin') {
    const link = join(home, 'Applications', 'Einzelhandel-Live.app')
    mkdirSync(dirname(link), { recursive: true })
    rmSync(link, { force: true, recursive: true })
    symlinkSync(join(shell, 'Einzelhandel-Live.app'), link)
    rmSync(join(home, 'Applications', 'Einzelhandel-Live.command'), { force: true })
  } else if (process.platform === 'linux') {
    const start = join(home, '.local', 'bin', 'einzelhandel-live')
    // Ohne --no-sandbox startet Electron auf vielen Systemen nicht (gesperrte User-Namespaces). Die App zeigt nur ihre eigenen Seiten.
    write(start, `#!/bin/sh\nexec '${program.replaceAll("'", `'\\''`)}' --no-sandbox "$@"\n`, 0o755)
    write(join(home, '.local', 'share', 'applications', 'einzelhandel-live.desktop'), `[Desktop Entry]\nType=Application\nName=Einzelhandel-Live\nComment=Supermarkt-Simulator für Sachsen\nExec="${start}"\nIcon=${icon}\nTerminal=false\nStartupWMClass=einzelhandel-live\nCategories=Game;Simulation;\n`)
  }
}
/** Nach dem Umbenennen beim Bau passt Apples Signatur nicht mehr, ohne gültige startet ein Mac mit Apple-Chip das Programm nicht. */
export const sign = shell => { if (process.platform === 'darwin') execFileSync('codesign', ['--force', '--deep', '--sign', '-', join(shell, 'Einzelhandel-Live.app')], { stdio: 'ignore' }) }

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [root, shell] = process.argv.slice(2)
  setUp(root, shell, join(dirname(fileURLToPath(import.meta.url)), 'symbol.png'))
}
