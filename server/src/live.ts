import type { ServerResponse } from 'node:http'
import { afterCommit } from './db.ts'

/** Offene Verbindungen der Browser (Server-Sent Events). */
const streams = new Map<number, Set<ServerResponse>>()
const seen = new Map<number, number>()
const waiting = new Set<number>()

export function connect(userId: number, res: ServerResponse) {
  const set = streams.get(userId) ?? new Set()
  // Mehr als acht Fenster gleichzeitig braucht niemand, das älteste geht.
  if (set.size >= 8) set.values().next().value!.end()
  set.add(res)
  streams.set(userId, set)
  res.on('close', () => { set.delete(res); if (!set.size && streams.get(userId) === set) streams.delete(userId); seen.set(userId, Date.now()) })
}
const send = (userId: number, event: string, data: unknown) => { for (const r of streams.get(userId) ?? []) r.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`) }
export const toast = (userId: number, kind: string, text: string) => afterCommit(() => send(userId, 'toast', { kind, text }))
/** Der Stand hat sich geändert. Viele Änderungen kurz hintereinander ergeben eine Meldung. */
export function changed(userId: number) {
  afterCommit(() => {
    if (!streams.has(userId) || waiting.has(userId)) return
    waiting.add(userId)
    setTimeout(() => { waiting.delete(userId); send(userId, 'change', {}) }, 150)
  })
}
export const broadcast = (event: string, data: unknown) => { for (const id of streams.keys()) send(id, event, data) }
export const touch = (userId: number) => { seen.set(userId, Date.now()) }
export const online = () => [...streams.keys()]
/** Aktiv ist, wer das Spiel offen hat oder es in den letzten zwei Minuten offen hatte. */
export const active = () => {
  for (const [id, at] of seen) if (at < Date.now() - 120_000) seen.delete(id)
  return [...new Set([...streams.keys(), ...seen.keys()])]
}
export const disconnect = (userId: number) => { for (const r of streams.get(userId) ?? []) r.end(); seen.delete(userId) }
export const disconnectAll = () => { for (const id of streams.keys()) disconnect(id) }
setInterval(() => { for (const set of streams.values()) for (const r of set) r.write(': da\n\n') }, 25_000).unref()
