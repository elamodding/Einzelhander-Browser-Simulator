import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { audit } from './admin.ts'
import { config } from './config.ts'
import { content, saveContent } from './content.ts'
import type { Row } from './db.ts'
import { need } from './errors.ts'
import { broadcast } from './live.ts'

/**
 * Updates. Dieser Server zeigt den Stand und gibt den Auftrag, einspielen darf er nichts:
 * - auf dem eigenen Rechner macht das lokal/start.mjs (Nachrichten über process.send)
 * - auf einem Server ein eigener Dienst mit root-Rechten. Die Auftragsdatei hat keinen Inhalt, sie kann nur „neueste Version“ auslösen.
 */
const ORDER = join(config.dataDir, 'update-auftrag')
const kind = config.lokal ? 'lokal' : config.updateDir ? 'server' : 'hand'
const isVersion = (v: string) => /^\d+\.\d+\.\d+$/.test(v)
export function newer(a: string, b: string) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number), i = x.findIndex((n, k) => n !== y[k])
  return i >= 0 && x[i]! > y[i]!
}

const status = { neu: '', stand: '', fehler: '', geprueft: 0 }
let notes: { version: string; punkte: string[] }[] = []
if (kind === 'lokal') process.on('message', (m: any) => {
  for (const k of ['neu', 'stand', 'fehler'] as const) if (typeof m?.[k] === 'string') status[k] = m[k]
  if (typeof m?.geprueft === 'number') status.geprueft = m.geprueft
  if (typeof m?.neu === 'string') void loadNotes()
})

const load = async (file: string) => {
  const res = await fetch(`${config.updateUrl}/latest/download/${file}`, { signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`${file}: ${res.status}`)
  return (await res.text()).slice(0, 200_000)
}
/** Alle Abschnitte im Änderungsprotokoll, die neuer sind als die laufende Version. */
export function parseNotes(text: string, version = config.version) {
  return text.split(/^## /m).slice(1).map(part => {
    const [head = '', ...lines] = part.split('\n')
    return { version: head.trim(), punkte: lines.filter(l => /^\s*[-*] |^\S/.test(l)).map(l => l.replace(/^\s*[-*] /, '').replace(/[`*]/g, '').trim()) }
  }).filter(n => isVersion(n.version) && newer(n.version, version)).slice(0, 20)
}
async function loadNotes() {
  if (!status.neu) { notes = []; return }
  if (notes[0]?.version !== status.neu) notes = await load('einzelhandel-live-aenderungen.md').then(t => parseNotes(t), () => [])
}
export async function look() {
  if (kind === 'lokal') { process.send?.({ tu: 'suchen' }); return }
  try {
    const latest = (await load('einzelhandel-live-version.txt')).trim()
    status.neu = isVersion(latest) && newer(latest, config.version) ? latest : ''
    Object.assign(status, { fehler: '', geprueft: Date.now() })
    await loadNotes()
  } catch { status.fehler = 'Ich kann gerade nicht nach Updates suchen. Ist GitHub vom Server aus erreichbar?' }
}

/** Was der Dienst auf dem Server zuletzt gemeldet hat. Die Datei gehört root, dieser Server liest sie nur. */
interface Report { stand: 'laeuft' | 'fertig' | 'fehler'; schritt: 'laden' | 'einspielen'; ziel: string; zeit: number }
function report(): Report | null {
  if (kind !== 'server') return null
  try { return JSON.parse(readFileSync(join(config.updateDir, 'stand.json'), 'utf8')) } catch { return null }
}
/** Lokal reicht der eigene Stand, auf dem Server entscheiden Auftrag und Meldung des Dienstes. */
function progress() {
  if (kind !== 'server') return { laeuft: !!status.stand, stand: status.stand, fehler: status.fehler }
  const r = report(), age = r ? Date.now() - r.zeit : 0
  if (existsSync(ORDER)) {
    if (Date.now() - statSync(ORDER).mtimeMs < 60_000) return { laeuft: true, stand: 'Das Update beginnt …', fehler: '' }
    return { laeuft: false, stand: '', fehler: 'Der Updatedienst reagiert nicht. Starte das Update auf dem Server: sudo einzelhandel-live update' }
  }
  if (r?.stand === 'laeuft') return age < 20 * 60_000 ? { laeuft: true, stand: r.schritt === 'laden' ? 'Die neue Version wird geladen …' : 'Das Spiel sichert den Stand und startet neu …', fehler: '' }
    : { laeuft: false, stand: '', fehler: 'Das letzte Update wurde nicht fertig. Einzelheiten: sudo journalctl -u einzelhandel-live-update' }
  if (r?.stand === 'fehler') return { laeuft: false, stand: '', fehler: `${r.schritt === 'laden' ? 'Das Update ließ sich nicht laden.' : `Version ${r.ziel} ließ sich nicht einspielen. Es läuft weiter Version ${config.version} mit dem Spielstand von davor.`} Einzelheiten: sudo journalctl -u einzelhandel-live-update` }
  return { laeuft: false, stand: '', fehler: status.fehler }
}

/** Für den Hinweis im Spiel auf dem eigenen Rechner. */
export function localStatus() {
  need(kind === 'lokal', 'Diese Adresse gibt es nicht.', 404)
  return status
}
export function overview() {
  const r = report()
  return { art: kind, version: config.version, neu: status.neu, geprueft: status.geprueft, neuerungen: notes, auto: content.einstellungen.autoUpdate, zuletzt: r?.stand === 'fertig' && r.ziel === config.version ? r.zeit : 0, ...progress() }
}
function order() {
  broadcast('toast', { kind: 'durchsage', text: `Gleich kommt Version ${status.neu}. Das Spiel startet kurz neu, dein Stand bleibt erhalten.` })
  writeFileSync(ORDER, '')
}
export function start(user: Row) {
  need(kind !== 'hand', 'Dieses Spiel wurde nicht mit dem Installer eingerichtet. Spiele das Update von Hand ein.', 409)
  need(status.neu, 'Es gibt gerade kein Update.', 409)
  need(!progress().laeuft, 'Das Update läuft schon.', 409)
  audit(user, 'Update gestartet', status.neu)
  if (kind === 'server') order()
  else { Object.assign(status, { fehler: '', stand: 'Das Update beginnt …' }); process.send?.({ tu: 'update' }) }
  return overview()
}
export async function search() {
  if (kind === 'lokal') status.fehler = ''
  await look()
  return overview()
}
export function setAuto(user: Row, body: any) {
  need(kind === 'server', 'Das gibt es nur auf einem Server.', 409)
  need(typeof body.auto === 'boolean', 'Ungültige Anfrage.')
  saveContent('einstellungen', { ...content.einstellungen, autoUpdate: body.auto })
  audit(user, body.auto ? 'Nächtliche Updates eingeschaltet' : 'Nächtliche Updates ausgeschaltet')
  return overview()
}

/** Stündlich: nachsehen, und zwischen 4 und 5 Uhr einspielen, wenn das eingeschaltet ist. */
export async function hourly(at = new Date()) {
  if (kind !== 'server') return
  await look()
  const hour = Number(new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: 'numeric', hourCycle: 'h23' }).formatToParts(at).find(p => p.type === 'hour')!.value), r = report()
  // Was schon einmal nicht startete, probiert nur noch ein Mensch.
  if (hour !== 4 || !content.einstellungen.autoUpdate || !status.neu || progress().laeuft || (r?.stand === 'fehler' && r.schritt === 'einspielen' && r.ziel === status.neu)) return
  console.log(`Nächtliches Update auf ${status.neu}`)
  order()
}
/** Ein liegengebliebener Auftrag darf nicht irgendwann später noch loslaufen. */
if (kind === 'server') rmSync(ORDER, { force: true })
