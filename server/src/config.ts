import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')
const env = process.env
/** Adresse des Hauptspiels auf demselben Server. Leer schaltet die gemeinsame Anmeldung ab. */
const game = (env.LEITSTELLE_API ?? '').replace(/\/$/, '')

export const config = {
  root,
  version: readFileSync(join(root, 'VERSION'), 'utf8').trim(),
  host: env.HOST ?? '127.0.0.1',
  port: Number(env.PORT ?? 8095),
  dataDir: resolve(env.DATA_DIR ?? join(root, 'var')),
  webDir: resolve(env.WEB_DIR ?? join(root, 'web/dist')),
  baseUrl: (env.BASE_URL ?? 'http://localhost:8095').replace(/\/$/, ''),
  leitstelleApi: game,
  leitstelleUrl: (env.LEITSTELLE_URL ?? 'https://leitstelle-live.de').replace(/\/$/, ''),
  /** Läuft das Spiel auf dem eigenen Rechner, steht hier die Kennung der Installation (setzt lokal/start.mjs). */
  lokal: env.LOKAL ?? '',
  /** Weitere erlaubte Herkunft, nur für die Entwicklung mit Vite. */
  devOrigin: env.DEV_ORIGIN ?? '',
}
mkdirSync(config.dataDir, { recursive: true })
