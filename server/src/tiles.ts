import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { config } from './config.ts'
import { ApiError, need } from './errors.ts'

/**
 * Kartenkacheln von OpenStreetMap mit eigenem Zwischenspeicher, damit dessen Server wenig zu tun haben und kein Browser dort direkt anfragt.
 * Es gibt nur Kacheln um Sachsen herum. Nutzungsregeln: https://operations.osmfoundation.org/policies/tiles/
 */
const dir = join(config.dataDir, 'kacheln')
const FRESH = 7 * 86_400_000
const SITE = config.lokal ? 'https://github.com/elamodding/Einzelhander-Browser-Simulator' : config.baseUrl
const AGENT = `Einzelhandel-Live/${config.version} (+${SITE})`
const running = new Map<string, Promise<Buffer>>()

const column = (lon: number, z: number) => Math.floor((lon + 180) / 360 * 2 ** z)
const line = (lat: number, z: number) => Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z)

export async function tile(z: number, x: number, y: number): Promise<Buffer> {
  need(z >= 6 && z <= 18 && x >= column(10.2, z) && x <= column(16.8, z) && y >= line(52.5, z) && y <= line(49.4, z), 'Diese Kachel gibt es hier nicht.', 404)
  const key = `${z}/${x}/${y}`, file = join(dir, `${key}.png`), age = await stat(file).then(s => Date.now() - s.mtimeMs, () => Infinity)
  if (age < FRESH) return readFile(file)
  let job = running.get(key)
  if (!job) {
    if (running.size > 200) { if (age < Infinity) return readFile(file); throw new ApiError(503, 'Die Karte lädt gerade sehr viel. Bitte gleich noch einmal.') }
    job = load(key, file).finally(() => running.delete(key))
    running.set(key, job)
  }
  return job.catch(e => { if (age < Infinity) return readFile(file); console.error(`Kachel ${key}: ${e.message}`); throw new ApiError(502, 'Der Kartendienst antwortet nicht.') })
}
async function load(key: string, file: string) {
  const res = await fetch(`https://tile.openstreetmap.org/${key}.png`, { headers: { 'User-Agent': AGENT, Referer: `${SITE}/` }, signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`Antwort ${res.status}`)
  const data = Buffer.from(await res.arrayBuffer())
  await mkdir(dirname(file), { recursive: true })
  await writeFile(`${file}.neu`, data)
  await rename(`${file}.neu`, file)
  return data
}
/** Löscht Kacheln, die seit 60 Tagen niemand neu geladen hat. */
export async function cleanTiles() {
  for (const f of await readdir(dir, { recursive: true }).catch(() => [])) {
    if (!f.endsWith('.png') && !f.endsWith('.neu')) continue
    const path = join(dir, f), s = await stat(path).catch(() => null)
    if (s && s.mtimeMs < Date.now() - 60 * 86_400_000) await rm(path, { force: true })
  }
}
