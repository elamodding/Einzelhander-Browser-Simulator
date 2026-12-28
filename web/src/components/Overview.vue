<script setup lang="ts">
import { computed, ref } from 'vue'
import { clock, euro, num, span } from '../format'
import { act, now, selectedTruck, state, STATUS, truckType, windowOpen } from '../game'

const tab = ref<'trucks' | 'stores' | 'warehouses' | 'messages'>('trucks')
const trucks = computed(() => [...state.value!.trucks].sort((a, b) => Number(a.status === 'frei') - Number(b.status === 'frei') || (a.until ?? 0) - (b.until ?? 0)))
const target = (t: { storeId: number | null; depotId: string | null; warehouseId: number; status: string }) => {
  const w = state.value!.warehouses.find(x => x.id === t.warehouseId)?.name ?? ''
  if (['frei', 'rueckfahrt', 'einlagern', 'werkstatt'].includes(t.status)) return w
  const s = state.value!.stores.find(x => x.id === t.storeId)
  return s ? `${s.name}, ${s.ort}` : 'Großlager'
}
</script>

<template>
  <section class="panel">
    <div class="tabs">
      <button :aria-pressed="tab === 'trucks'" @click="tab = 'trucks'">Fuhrpark ({{ state!.trucks.length }})</button>
      <button :aria-pressed="tab === 'stores'" @click="tab = 'stores'">Märkte ({{ state!.stores.length }})</button>
      <button :aria-pressed="tab === 'warehouses'" @click="tab = 'warehouses'">Lager ({{ state!.warehouses.length }})</button>
      <button :aria-pressed="tab === 'messages'" @click="tab = 'messages'">Meldungen</button>
    </div>
    <div class="body">
      <template v-if="tab === 'trucks'">
        <p v-if="!trucks.length" class="empty">Noch kein Fahrzeug. Kaufe eins in deinem Lager unter „Fuhrpark“.</p>
        <table v-else class="table"><tbody><tr v-for="t in trucks" :key="t.id">
          <td><button class="link" @click="t.path ? (selectedTruck = t.id) : (windowOpen = { kind: 'warehouse', id: t.warehouseId })"><b>{{ t.name }}</b></button></td><td>{{ truckType(t).name }}</td>
          <td><i class="dot" :class="t.status" />{{ STATUS[t.status] }}</td><td>{{ target(t) }}</td><td class="num">{{ t.until ? span(t.until - now) : '' }}</td>
          <td class="num"><button v-if="t.orderId && (t.status === 'anfahrt' || t.status === 'laden')" class="btn small" @click="act('POST', `/trucks/${t.id}/recall`)">Zurückrufen</button><span v-else-if="t.wear >= 70" class="bad">{{ t.wear }} % Verschleiß</span></td>
        </tr></tbody></table>
      </template>
      <template v-else-if="tab === 'stores'">
        <p v-if="!state!.stores.length" class="empty">Noch kein Markt. Tippe auf der Karte auf einen Punkt oder oben auf „Bauen“.</p>
        <table v-else class="table"><thead><tr><th>Markt</th><th>Regale</th><th class="num">Zufriedenheit</th><th class="num">Umsatz je Stunde</th></tr></thead><tbody><tr v-for="s in state!.stores" :key="s.id">
          <td><button class="link" @click="windowOpen = { kind: 'store', id: s.id }"><b>{{ s.name }}</b>, {{ s.ort }}</button></td><td class="shelf"><div class="bar" :class="{ low: s.shelf / s.shelfMax < .35 }"><div :style="{ width: `${s.shelf / s.shelfMax * 100}%` }" /></div></td>
          <td class="num">{{ s.mood }} %</td><td class="num">{{ euro(s.perHour) }}</td>
        </tr></tbody></table>
      </template>
      <template v-else-if="tab === 'warehouses'">
        <p v-if="!state!.warehouses.length" class="empty">Noch kein Lager.</p>
        <table v-else class="table"><tbody><tr v-for="w in state!.warehouses" :key="w.id"><td><button class="link" @click="windowOpen = { kind: 'warehouse', id: w.id }"><b>{{ w.name }}</b></button></td><td>{{ num(Object.values(w.stock).reduce((a, b) => a + b, 0)) }} Paletten</td><td>{{ w.auto ? 'Automatische Disposition' : '' }}</td></tr></tbody></table>
      </template>
      <template v-else>
        <p v-if="!state!.messages.length" class="empty">Noch keine Meldungen.</p>
        <p v-for="m in state!.messages" :key="m.id" class="message"><time class="muted">{{ clock(m.at) }}</time> <span :class="{ good: m.kind === 'gut', bad: m.kind === 'schlecht' }">{{ m.text }}</span></p>
      </template>
    </div>
  </section>
</template>

<style scoped>
.panel { display: flex; flex-direction: column; min-height: 0; background: var(--s1); } .body { flex: 1; overflow: auto; } .shelf { min-width: 90px; } .message { padding: 4px 12px; border-bottom: 1px solid var(--line); }
.dot { display: inline-block; width: 9px; height: 9px; margin-right: 7px; border-radius: 50%; background: var(--work); } .dot.laden, .dot.einlagern { background: var(--part); } .dot.anfahrt { background: var(--way); } .dot.arbeit { background: var(--red); } .dot.rueckfahrt { background: #1c7ed6; } .dot.werkstatt { background: #888; }
</style>
