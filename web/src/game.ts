import { reactive, ref, shallowRef } from 'vue'
import { request, RequestError } from './api'

export interface Good { id: string; name: string; symbol: string; klasse: string; einkauf: number; verkauf: number }
export interface TruckType { id: string; name: string; art: 'lkw' | 'pkw' | 'service'; paletten: number; klassen: string[]; tempo: number; preis: number; kmKosten: number; rang: number }
export interface Market { id: string; name: string; kette: string; art: string; strasse: string; ort: string; teil: string; lat: number; lon: number }
export interface Depot { id: string; name: string; lat: number; lon: number; waren: string[]; preise: Record<string, number> }
export interface Role { name: string; ort: 'markt' | 'lager'; preis: number; lohn: number; text: string; aufstieg: { zu: string; stufe: number }[] }
export interface Catalog {
  waren: Good[]; fahrzeuge: TruckType[]; rollen: Record<string, Role>; abteilungen: Record<string, { name: string; text: string; preis: number; sekunden: number; klasse?: string; je?: number }>
  marktarten: Record<string, { name: string; preis: number; regal: number; absatz: number; verkaeufer: number }>; raenge: { name: string; xp: number }[]; border: [number, number][]; grosslager: Depot[]; maerkte: Market[]
}
export interface Need { waren?: Record<string, number>; abholung?: number; rolle?: string; anzahl?: number }
export interface Order { id: number; storeId: number; name: string; text: string; art: string; need: Need; done: Need; missing: Required<Need>; reward: number; xp: number; createdAt: number; dueAt: number; expiresAt: number }
export interface Truck { id: number; warehouseId: number; type: string; name: string; wear: number; km: number; status: string; orderId: number | null; storeId: number | null; depotId: string | null; cargo: Need | null; startedAt: number | null; until: number | null; path: number[] | null; tripMeters: number | null; repairPrice: number }
export interface Staff { id: number; role: string; name: string; level: number; xp: number; xpNext: number | null; storeId: number | null; warehouseId: number | null; truckId: number | null; task: string | null; busyUntil: number | null; trainingPrice: number }
export interface Store { id: number; marketId: string; name: string; ort: string; teil: string; strasse: string; art: string; lat: number; lon: number; level: number; shelf: number; shelfMax: number; mood: number; till: number; earned: number; buildUntil: number | null; performance: number; perHour: number; upgradePrice: number; staffLimit: number; sellersNeeded: number; refund: number }
export interface Warehouse { id: number; name: string; lat: number; lon: number; departments: Record<string, number>; stock: Record<string, number>; room: Record<string, number>; prices: Record<string, number>; building: string | null; buildUntil: number | null; accuracy: number; auto: boolean; canAuto: boolean }
export interface Goal { id: string; name: string; ziel: number; stand: number; geld: number; xp: number; abgeholt: boolean }
export interface State {
  now: number; me: { id: number; name: string; role: string; credits: number; xp: number; rank: number; rankName: string; xpFrom: number; xpTo: number | null; linked: boolean }
  warehouses: Warehouse[]; stores: Store[]; staff: Staff[]; trucks: Truck[]; orders: Order[]; messages: { id: number; at: number; kind: string; text: string }[]
  goals: { heute: Goal[]; erfolge: Goal[] }; world: { season: { name: string; faktor: number } | null; event: { name: string; text: string; factor: number; endsAt: number } | null; open: boolean; warehousePrice: number }
}
export type Window = { kind: 'order' | 'store' | 'warehouse'; id: number } | { kind: 'market' | 'depot'; id: string } | { kind: 'markets' | 'goals' | 'stats' | 'help' | 'account' }

export const state = shallowRef<State | null>(null)
export const catalog = shallowRef<Catalog | null>(null)
export const windowOpen = shallowRef<Window | null>(null)
/** Der Spieler wählt auf der Karte den Platz für ein neues Lager. */
export const placing = ref(false)
export const selectedTruck = ref<number | null>(null)
export const connected = ref(true)
export const toasts = reactive<{ id: number; kind: string; text: string }[]>([])
export const focusMap = shallowRef<{ lat: number; lon: number; zoom?: number } | null>(null)

let offset = 0
/** Uhr des Servers. Die des Browsers kann falsch gehen. */
export const serverNow = () => Date.now() + offset
export const now = ref(Date.now())
setInterval(() => { now.value = serverNow() }, 500)

let toastId = 0
export function toast(kind: string, text: string) {
  const id = ++toastId
  toasts.push({ id, kind, text })
  if (toasts.length > 4) toasts.shift()
  setTimeout(() => { const i = toasts.findIndex(t => t.id === id); if (i >= 0) toasts.splice(i, 1) }, kind === 'durchsage' ? 20_000 : 6000)
}
let loading = false, again = false
export async function refresh() {
  if (loading) { again = true; return }
  loading = true
  try {
    const next = await request<State>('GET', '/state')
    offset = next.now - Date.now()
    now.value = next.now
    state.value = next
  } catch (e) { if (e instanceof RequestError && [401, 403, 503].includes(e.status)) leave(e.status === 401 ? '' : e.message) }
  loading = false
  if (again) { again = false; void refresh() }
}
/** Führt eine Aktion aus und zeigt ihren Fehler. Ergebnis null heißt: hat nicht geklappt. */
export async function act<T = any>(method: string, path: string, body?: unknown): Promise<T | null> {
  try {
    const result = await request<T>(method, path, body)
    await refresh()
    return result
  } catch (e) {
    toast('schlecht', (e as Error).message)
    if (e instanceof RequestError && e.status === 401) leave('')
    return null
  }
}
export const leaveReason = ref('')
let source: EventSource | null = null, running = ''
/** Nach einem Update passt die offene Seite nicht mehr zum Server, dann lädt sie neu. */
async function checkVersion() {
  const { version } = await request<{ version: string }>('GET', '/health').catch(() => ({ version: running }))
  if (running && version !== running) location.reload()
  running = version
}
export function leave(reason: string) { source?.close(); source = null; state.value = null; windowOpen.value = null; leaveReason.value = reason }
export async function enter() {
  catalog.value = await request<Catalog>('GET', '/catalog')
  await refresh()
  source?.close()
  source = new EventSource('/api/v1/live')
  source.onopen = () => { connected.value = true; void checkVersion() }
  source.onerror = () => { connected.value = false; if (source?.readyState === EventSource.CLOSED) setTimeout(() => { if (state.value) void enter().catch(() => undefined) }, 5000) }
  source.addEventListener('change', () => void refresh())
  source.addEventListener('content', async () => { catalog.value = await request<Catalog>('GET', '/catalog'); await refresh() })
  source.addEventListener('toast', e => { const t = JSON.parse(e.data); toast(t.kind, t.text) })
}
export const good = (id: string) => catalog.value!.waren.find(g => g.id === id)!
export const truckType = (t: { type: string }) => catalog.value!.fahrzeuge.find(f => f.id === t.type)!
export const KLASSE: Record<string, string> = { trocken: 'Trocken', kuehl: 'Kühl', tk: 'Tiefkühl' }
export const STATUS: Record<string, string> = { frei: 'Im Lager', laden: 'Wird beladen', anfahrt: 'Auf dem Weg', arbeit: 'Vor Ort', rueckfahrt: 'Auf dem Rückweg', einlagern: 'Wird entladen', werkstatt: 'Werkstatt' }
export function distance(a: { lat: number; lon: number }, b: { lat: number; lon: number }) { return Math.hypot((a.lat - b.lat) * 111_320, (a.lon - b.lon) * 111_320 * Math.cos((a.lat + b.lat) / 2 * Math.PI / 180)) }
/** offen (rot), teilweise unterwegs (orange), alles unterwegs (gelb), jemand arbeitet vor Ort (grün) */
export function phase(o: Order): 'open' | 'part' | 'way' | 'work' {
  const trucks = state.value!.trucks.filter(t => t.orderId === o.id)
  if (trucks.some(t => t.status === 'arbeit')) return 'work'
  const left = Object.keys(o.missing.waren).length || o.missing.abholung || o.missing.anzahl
  return !left ? 'way' : trucks.length ? 'part' : 'open'
}
export const amounts = (n: Need) => [...Object.entries(n.waren ?? {}).filter(([, c]) => c).map(([g, c]) => `${c}× ${good(g).name}`), ...(n.abholung ? [`${n.abholung} Paletten abholen`] : []), ...(n.anzahl ? [`${n.anzahl}× ${catalog.value!.rollen[n.rolle!]!.name}`] : [])].join(', ')
