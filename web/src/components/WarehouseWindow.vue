<script setup lang="ts">
import { computed, ref } from 'vue'
import { euro, km, num, span } from '../format'
import { act, catalog, focusMap, KLASSE, now, state, STATUS, truckType, windowOpen, type Truck, type Warehouse } from '../game'
import StaffList from './StaffList.vue'

const props = defineProps<{ item: Warehouse }>()
const emit = defineEmits<{ map: [] }>()
const tab = ref<'stock' | 'departments' | 'trucks' | 'staff'>(state.value!.trucks.some(t => t.warehouseId === props.item.id) ? 'stock' : 'trucks'), name = ref(props.item.name)
const trucks = computed(() => state.value!.trucks.filter(t => t.warehouseId === props.item.id)), slots = computed(() => props.item.departments.fuhrpark! * 4)
const space = (k: string) => (props.item.departments[k] ?? 0) * catalog.value!.abteilungen[k]!.je!
const used = (k: string) => catalog.value!.waren.filter(g => g.klasse === k).reduce((a, g) => a + (props.item.stock[g.id] ?? 0), 0)
const post = (path: string, body?: unknown) => act('POST', `/warehouses/${props.item.id}/${path}`, body)
const sell = (t: Truck) => { if (confirm(`${t.name} zum halben Preis verkaufen?`)) void act('DELETE', `/trucks/${t.id}`) }
const show = () => { focusMap.value = { lat: props.item.lat, lon: props.item.lon }; emit('map') }
</script>

<template>
  <div class="stack">
    <div class="tabs">
      <button :aria-pressed="tab === 'stock'" @click="tab = 'stock'">Bestand</button><button :aria-pressed="tab === 'trucks'" @click="tab = 'trucks'">Fuhrpark ({{ trucks.length }}/{{ slots }})</button>
      <button :aria-pressed="tab === 'departments'" @click="tab = 'departments'">Abteilungen</button><button :aria-pressed="tab === 'staff'" @click="tab = 'staff'">Personal</button>
    </div>
    <template v-if="tab === 'stock'">
      <div v-for="(label, k) in KLASSE" :key="k" class="box">
        <div class="row"><h3 class="grow">{{ catalog!.abteilungen[k]!.name }}</h3><span>{{ num(used(k)) }} von {{ num(space(k)) }} Paletten</span></div>
        <div class="bar"><div :style="{ width: `${space(k) ? used(k) / space(k) * 100 : 0}%` }" /></div>
        <p v-if="!space(k)" class="muted">Noch nicht gebaut. {{ label }}ware geht erst nach dem Bau unter „Abteilungen“.</p>
        <p v-else class="row goods"><span v-for="g in catalog!.waren.filter(x => x.klasse === k)" :key="g.id" :class="{ muted: !item.stock[g.id] }">{{ g.symbol }} {{ g.name }} <b>{{ item.stock[g.id] ?? 0 }}</b></span></p>
      </div>
      <div class="box">
        <h3>Großlager</h3><p class="muted">Nachschub holst du mit deinen LKW. Die Preise wechseln jeden Tag.</p>
        <div class="row goods"><button v-for="d in catalog!.grosslager" :key="d.id" class="btn small" @click="windowOpen = { kind: 'depot', id: d.id }">{{ d.name }}</button></div>
      </div>
      <div class="box row"><span class="grow">Bestand stimmt zu <b :class="{ bad: item.accuracy < 80 }">{{ item.accuracy }} %</b>. Je ungenauer, desto länger dauert das Beladen.</span><button class="btn small" @click="post('count')">Inventur starten</button></div>
      <label class="box check"><input type="checkbox" :checked="item.auto" :disabled="!item.canAuto && !item.auto" @change="post('auto', { on: ($event.target as HTMLInputElement).checked })"><span>Automatische Disposition: Der Bezirksleiter schickt freie Fahrzeuge selbst los. <span v-if="!item.canAuto" class="muted">Braucht hier einen Bezirksleiter ab Stufe 3.</span></span></label>
      <form class="row" @submit.prevent="post('name', { name })"><input v-model="name" class="input grow" maxlength="40" aria-label="Name des Lagers"><button class="btn">Umbenennen</button><button type="button" class="btn" @click="show">Auf der Karte zeigen</button></form>
    </template>
    <template v-else-if="tab === 'departments'">
      <p v-if="item.buildUntil" class="box">Im Bau: <b>{{ catalog!.abteilungen[item.building!]!.name }}</b>, noch {{ span(item.buildUntil - now) }}</p>
      <div class="grid"><div v-for="(d, id) in catalog!.abteilungen" :key="id" class="box stack tight"><h3>{{ d.name }}</h3><p>Stufe {{ item.departments[id] ?? 0 }} von 12</p><p class="muted">{{ d.text }}</p><button v-if="(item.departments[id] ?? 0) < 12" class="btn small" :disabled="!!item.building" @click="post('upgrade', { department: id })">{{ item.departments[id] ? 'Ausbauen' : 'Bauen' }} für {{ euro(item.prices[id]!) }}</button></div></div>
    </template>
    <StaffList v-else-if="tab === 'staff'" :warehouse-id="item.id" :limit="item.departments.sozial! * 8" />
    <template v-else>
      <div v-if="trucks.length" class="scroll"><table class="table"><thead><tr><th>Fahrzeug</th><th>Status</th><th class="num">Gefahren</th><th class="num">Verschleiß</th><th /></tr></thead><tbody><tr v-for="t in trucks" :key="t.id">
        <td><b>{{ t.name }}</b> {{ truckType(t).name }}</td><td>{{ STATUS[t.status] }}{{ t.until ? `, ${span(t.until - now)}` : '' }}</td><td class="num">{{ km(t.km * 1000) }}</td><td class="num" :class="{ bad: t.wear >= 70 }">{{ t.wear }} %</td>
        <td><div v-if="t.status === 'frei'" class="row end"><button v-if="t.wear >= 5" class="btn small" @click="act('POST', `/trucks/${t.id}/repair`)">Werkstatt {{ euro(t.repairPrice) }}</button><button class="btn small" @click="sell(t)">Verkaufen</button></div></td>
      </tr></tbody></table></div>
      <h3>Kaufen</h3>
      <p v-if="trucks.length >= slots" class="bad">Alle Stellplätze sind belegt. Baue den Fuhrpark unter „Abteilungen“ aus.</p>
      <div class="grid"><div v-for="f in catalog!.fahrzeuge" :key="f.id" class="box stack tight">
        <b>{{ f.name }}</b><p class="muted">{{ f.art === 'lkw' ? `${f.paletten} Paletten · ${f.klassen.map(k => KLASSE[k]).join(', ')}` : f.art === 'pkw' ? 'Für Vertretungen, Inventurhelfer und Bezirksleiter' : 'Für Servicetechniker' }}</p>
        <button class="btn small" :disabled="state!.me.rank < f.rang || trucks.length >= slots" @click="act('POST', '/trucks', { type: f.id, warehouseId: item.id })">{{ state!.me.rank < f.rang ? `Ab Rang ${f.rang}` : `Kaufen für ${euro(f.preis)}` }}</button>
      </div></div>
    </template>
  </div>
</template>

<style scoped>.goods { gap: 6px 18px; margin-top: 8px; } .tight { gap: 6px; } .tight .btn { justify-self: start; } .end { justify-content: flex-end; }</style>
