<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { request } from '../api'
import { euro, km, num, span } from '../format'
import { act, amounts, catalog, distance, good, KLASSE, now, state, STATUS, toast, truckType, windowOpen, type Order, type Truck } from '../game'

const props = defineProps<{ item: Order }>()
const emit = defineEmits<{ map: [] }>()
const chosen = ref<number[]>([]), busy = ref(false)
const store = computed(() => state.value!.stores.find(s => s.id === props.item.storeId)!)
const coming = computed(() => state.value!.trucks.filter(t => t.orderId === props.item.id))
const open = computed(() => { const m = props.item.missing; return Object.keys(m.waren).length > 0 || m.abholung > 0 || m.anzahl > 0 })
const rows = computed(() => {
  const { need, done, missing } = props.item, row = (name: string, n: number, d: number, m: number) => ({ name, n, d, way: n - Math.min(n, d) - m, m })
  return [...Object.entries(need.waren ?? {}).map(([g, n]) => row(`${good(g).symbol} ${good(g).name}`, n, done.waren?.[g] ?? 0, missing.waren[g] ?? 0)),
    ...(need.abholung ? [row('Paletten zum Abholen', need.abholung, done.abholung ?? 0, missing.abholung)] : []), ...(need.anzahl ? [row(catalog.value!.rollen[need.rolle!]!.name, need.anzahl, done.anzahl ?? 0, missing.anzahl)] : [])]
})
/** Kann das Fahrzeug helfen? Sonst steht hier, was fehlt. */
function problem(t: Truck): string {
  const type = truckType(t), m = props.item.missing, w = state.value!.warehouses.find(x => x.id === t.warehouseId)!
  const free = (role: string) => state.value!.staff.some(s => s.warehouseId === w.id && s.role === role && !s.busyUntil && !s.truckId)
  if (t.wear >= 100) return 'muss in die Werkstatt'
  if (m.anzahl) return type.art !== (m.rolle === 'techniker' ? 'service' : 'pkw') ? 'falsches Fahrzeug' : free(m.rolle) ? '' : `kein Mitarbeiter „${catalog.value!.rollen[m.rolle]!.name}“ frei`
  if (type.art !== 'lkw') return 'falsches Fahrzeug'
  if (!m.abholung) {
    const fits = Object.keys(m.waren).filter(g => type.klassen.includes(good(g).klasse))
    if (!fits.length) return 'kühlt nicht'
    if (!fits.some(g => (w.stock[g] ?? 0) > 0)) return 'Ware fehlt im Lager'
  }
  return free('fahrer') ? '' : 'kein Fahrer frei'
}
const trucks = computed(() => state.value!.trucks.filter(t => t.status === 'frei').map(t => { const w = state.value!.warehouses.find(x => x.id === t.warehouseId)!; return { t, w, type: truckType(t), meters: distance(w, store.value) * 1.25, problem: problem(t) } })
  .filter(x => x.problem !== 'falsches Fahrzeug').sort((a, b) => Number(!!a.problem) - Number(!!b.problem) || a.meters - b.meters))
async function suggest() {
  try {
    chosen.value = (await request<{ trucks: number[] }>('GET', `/orders/${props.item.id}/suggestion`)).trucks
    if (!chosen.value.length) toast('info', 'Gerade kann kein freies Fahrzeug helfen. Fehlt Ware, Personal oder ein passender Wagen?')
  } catch (e) { toast('schlecht', (e as Error).message) }
}
async function send(then: 'stay' | 'next' = 'stay') {
  if (busy.value || !chosen.value.length) return
  busy.value = true
  const ok = await act('POST', `/orders/${props.item.id}/dispatch`, { trucks: chosen.value })
  busy.value = false
  if (!ok) return
  chosen.value = []
  if (then === 'next') { const o = state.value!.orders.find(x => x.id !== props.item.id && !state.value!.trucks.some(t => t.orderId === x.id)); windowOpen.value = o ? { kind: 'order', id: o.id } : null }
}
async function decline() { if (confirm('Auftrag ablehnen? Die Zufriedenheit im Markt sinkt etwas.') && await act('DELETE', `/orders/${props.item.id}`)) windowOpen.value = null }
const key = (e: KeyboardEvent) => {
  if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('button, a, input')) return
  if (e.key === 'v') void suggest(); else if (e.key === 'Enter') void send('next')
}
onMounted(() => addEventListener('keydown', key))
onBeforeUnmount(() => removeEventListener('keydown', key))
</script>

<template>
  <div class="stack">
    <p>{{ item.text }}</p>
    <div class="row">
      <button class="link" @click="windowOpen = { kind: 'store', id: store.id }"><b>{{ store.name }}</b>, {{ store.strasse }}, {{ store.ort }}</button>
      <span class="tag">{{ euro(item.reward) }}</span><span class="tag">{{ item.xp }} Erfahrung</span>
      <span class="tag" :class="{ bad: now > item.dueAt }">{{ now > item.dueAt ? `zu spät, nur noch 60 %. Verfällt in ${span(item.expiresAt - now)}` : `Frist ${span(item.dueAt - now)}` }}</span>
    </div>
    <div class="scroll"><table class="table"><thead><tr><th>Gebraucht</th><th class="num">Menge</th><th class="num">Erledigt</th><th class="num">Unterwegs</th><th class="num">Fehlt</th></tr></thead>
      <tbody><tr v-for="r in rows" :key="r.name"><td>{{ r.name }}</td><td class="num">{{ r.n }}</td><td class="num">{{ Math.min(r.n, r.d) }}</td><td class="num">{{ r.way }}</td><td class="num" :class="r.m ? 'bad' : 'good'">{{ r.m || '✓' }}</td></tr></tbody></table></div>
    <div v-if="coming.length" class="box">
      <h3>Fahrzeuge im Auftrag</h3>
      <p v-for="t in coming" :key="t.id" class="row"><b>{{ t.name }}</b><span class="grow muted">{{ STATUS[t.status] }}{{ t.cargo ? `: ${amounts(t.cargo)}` : '' }}</span>{{ t.until ? span(t.until - now) : '' }}
        <button v-if="t.status === 'anfahrt' || t.status === 'laden'" class="btn small" @click="act('POST', `/trucks/${t.id}/recall`)">Zurückrufen</button></p>
    </div>
    <template v-if="open">
      <div class="row"><h3 class="grow">Freie Fahrzeuge</h3><button class="btn" title="Taste V" @click="suggest">Vorschlag</button></div>
      <p v-if="!trucks.length" class="empty">Kein passendes Fahrzeug frei.</p>
      <div v-else class="scroll"><table class="table"><tbody><tr v-for="x in trucks" :key="x.t.id" :class="{ off: x.problem }">
        <td><label class="check"><input v-model="chosen" type="checkbox" :value="x.t.id" :disabled="!!x.problem"><b>{{ x.t.name }}</b></label></td><td>{{ x.type.name }}</td>
        <td>{{ x.type.paletten ? `${x.type.paletten} Paletten · ${x.type.klassen.map(k => KLASSE[k]).join(', ')}` : '' }}</td><td>{{ x.w.name }}</td><td class="num">≈ {{ km(x.meters) }}</td><td class="bad">{{ x.problem }}</td>
      </tr></tbody></table></div>
      <div class="row">
        <button class="btn primary" :disabled="!chosen.length || busy" @click="send()">{{ num(chosen.length) }} losschicken</button>
        <button class="btn" :disabled="!chosen.length || busy" title="Eingabetaste" @click="send('next')">Losschicken und weiter</button>
        <button class="btn" @click="windowOpen = { kind: 'depot', id: catalog!.grosslager.find(d => Object.keys(item.missing.waren).some(g => d.waren.includes(g)))?.id ?? catalog!.grosslager[0]!.id }">Ware einkaufen</button>
        <button v-if="!coming.length" class="btn" style="margin-left: auto" @click="decline">Ablehnen</button>
      </div>
    </template>
    <button v-else class="btn" @click="emit('map')">Zur Karte</button>
  </div>
</template>

<style scoped>.off { opacity: .6; }</style>
