import { config } from './config.ts'
import { need } from './errors.ts'

/** Stand der Updates auf dem eigenen Rechner. Laden und Umschalten macht das Startprogramm (lokal/start.mjs), dieser Server zeigt es nur an. */
const status = { neu: '', stand: '', fehler: '', geprueft: 0 }
if (config.lokal) process.on('message', (m: any) => {
  for (const k of ['neu', 'stand', 'fehler'] as const) if (typeof m?.[k] === 'string') status[k] = m[k]
  if (typeof m?.geprueft === 'number') status.geprueft = m.geprueft
})
export function updateStatus() {
  need(config.lokal, 'Diese Adresse gibt es nicht.', 404)
  return status
}
export function ask(what: 'suchen' | 'update') {
  need(config.lokal && process.send, 'Updates gehen hier nur auf dem Server.', 404)
  need(what === 'suchen' || status.neu, 'Es gibt gerade kein Update.', 409)
  status.fehler = ''
  if (what === 'update') status.stand ||= 'Das Update beginnt …'
  process.send({ tu: what })
  return status
}
