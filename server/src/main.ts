import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import * as admin from './admin.ts'
import { checkName, checkPassword, createUser, endAllSessions, hashPassword } from './auth.ts'
import { config } from './config.ts'
import { all, db, get, run } from './db.ts'
import * as game from './game.ts'
import { markets } from './geo.ts'
import { server } from './http.ts'
import { disconnectAll } from './live.ts'
import * as updates from './updates.ts'

const [command, name] = process.argv.slice(2)

async function password() {
  if (process.env.ADMIN_PASSWORD) return checkPassword(process.env.ADMIN_PASSWORD)
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question('Passwort (mindestens 10 Zeichen): ')
  rl.close()
  return checkPassword(answer)
}

try {
  if (command === 'create-admin') {
    const hash = await hashPassword(await password()), known = get('SELECT id FROM users WHERE name = ?', checkName(name))
    if (known) { run(`UPDATE users SET role = 'admin', password = ? WHERE id = ?`, hash, known.id); endAllSessions(known.id) } else createUser(name!, hash, 'admin')
    console.log(`${name} ist jetzt Admin.`)
  } else if (command === 'make-admin') {
    if (!run(`UPDATE users SET role = 'admin' WHERE name = ?`, checkName(name)).changes) throw new Error('Diesen Spieler gibt es nicht. Er muss sich zuerst einmal anmelden.')
    console.log(`${name} ist jetzt Admin.`)
  } else if (command === 'has-admin') process.exitCode = all(`SELECT 1 FROM users WHERE role = 'admin' LIMIT 1`).length ? 0 : 1
  else if (command === 'backup') console.log(admin.backup().name)
  else if (command) throw new Error(`Unbekannter Befehl: ${command}. Es gibt create-admin NAME, make-admin NAME, has-admin und backup.`)
  else {
    game.start()
    // Bis 0.2.0 lagen hier zwischengespeicherte Kartenbilder.
    rmSync(join(config.dataDir, 'kacheln'), { recursive: true, force: true })
    const hourly = () => { try { game.cleanup(); admin.dailyBackup() } catch (e) { console.error('Aufräumen:', e) } void updates.hourly().catch(e => console.error('Updates:', e)) }
    hourly()
    setInterval(hourly, 3_600_000).unref()
    server.listen(config.port, config.host, () => console.log(`Einzelhandel-Live ${config.version} läuft auf http://${config.host}:${config.port} mit ${markets.size} Märkten`))
    const end = () => { game.stop(); disconnectAll(); server.close(() => { db.close(); process.exit(0) }); setTimeout(() => process.exit(0), 5000).unref(); server.closeIdleConnections() }
    // Die App auf dem eigenen Rechner. Unter Windows gibt es kein SIGTERM.
    if (config.lokal) { process.on('message', (m: any) => { if (m?.ende) end() }); process.on('disconnect', end) }
    process.on('SIGTERM', end)
    process.on('SIGINT', end)
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e)
  process.exitCode = 1
}
