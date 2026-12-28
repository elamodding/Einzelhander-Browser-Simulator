import { reactive } from 'vue'
import { request } from '../api'

export const note = reactive({ text: '', bad: false })
let timer = 0
export function say(text: string, bad = false) { Object.assign(note, { text, bad }); clearTimeout(timer); timer = window.setTimeout(() => { note.text = '' }, 7000) }
/** Ruft die Verwaltung auf und zeigt Fehler unten an. null heißt: hat nicht geklappt. */
export async function call<T = any>(method: string, path: string, body?: unknown, done?: string): Promise<T | null> {
  try { const r = await request<T>(method, `/admin${path}`, body); if (done) say(done); return r } catch (e) { say((e as Error).message, true); return null }
}
