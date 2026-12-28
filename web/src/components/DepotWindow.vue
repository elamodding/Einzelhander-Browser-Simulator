<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { euro, km } from '../format'
import { act, catalog, distance, good, KLASSE, state, truckType, windowOpen, type Depot } from '../game'

const props = defineProps<{ item: Depot }>()
const free = computed(() => state.value!.trucks.filter(t => t.status === 'frei' && truckType(t).art === 'lkw' && t.wear < 100 && state.value!.staff.some(s => s.warehouseId === t.warehouseId && s.role === 'fahrer' && !s.truckId && !s.busyUntil)))
const truckId = ref<number | null>(null), goods = reactive<Record<string, number>>({}), busy = ref(false)
const best = () => [...free.value].sort((a, b) => fit(b) - fit(a))[0]?.id ?? null
const fit = (t: (typeof free.value)[number]) => { const f = truckType(t); return props.item.waren.some(g => f.klassen.includes(good(g).klasse)) ? f.paletten : 0 }
watch(free, () => { if (!free.value.some(t => t.id === truckId.value)) truckId.value = best() }, { immediate: true })
const truck = computed(() => free.value.find(t => t.id === truckId.value)), type = computed(() => truck.value && truckType(truck.value)), house = computed(() => state.value!.warehouses.find(w => w.id === truck.value?.warehouseId))
const loaded = computed(() => props.item.waren.reduce((a, g) => a + (goods[g] || 0), 0)), price = computed(() => props.item.waren.reduce((a, g) => a + (goods[g] || 0) * props.item.preise[g]!, 0))
/** So viel passt noch: Laderaum, Platz im Lager und Kühlung. */
const max = (g: string) => {
  if (!type.value?.klassen.includes(good(g).klasse) || !house.value) return 0
  const k = good(g).klasse, same = props.item.waren.filter(x => x !== g && good(x).klasse === k).reduce((a, x) => a + (goods[x] || 0), 0)
  return Math.max(0, Math.min(type.value.paletten - loaded.value + (goods[g] || 0), house.value.room[k]! - same))
}
/** Sagt, warum sich nichts laden lässt, statt nur alle Knöpfe zu sperren. */
const blocked = computed(() => {
  if (!type.value || loaded.value || props.item.waren.some(g => max(g) > 0)) return ''
  const fits = props.item.waren.some(g => type.value!.klassen.includes(good(g).klasse))
  return fits ? 'In deinem Lager ist für diese Waren kein Platz mehr. Baue die Abteilung aus.' : `${type.value.name} kann hier nichts laden. Du brauchst ein Fahrzeug für: ${[...new Set(props.item.waren.map(g => KLASSE[good(g).klasse]))].join(', ')}.`
})
watch(truckId, () => { for (const g of props.item.waren) goods[g] = 0 }, { immediate: true })
const set = (g: string, n: number) => { goods[g] = Math.max(0, Math.min(max(g), Math.floor(n) || 0)) }
async function send() {
  busy.value = true
  if (await act('POST', `/trucks/${truckId.value}/supply`, { depotId: props.item.id, goods: { ...goods } })) for (const g of props.item.waren) goods[g] = 0
  busy.value = false
}
</script>

<template>
  <div class="stack">
    <p class="muted">Dein LKW fährt hin, lädt und bringt die Ware in sein Lager. Bezahlt wird beim Losfahren.</p>
    <div class="row"><button v-for="d in catalog!.grosslager.filter(x => x.id !== item.id)" :key="d.id" class="btn small" @click="windowOpen = { kind: 'depot', id: d.id }">{{ d.name }}</button></div>
    <p v-if="!free.length" class="box">Gerade ist kein LKW mit Fahrer frei.</p>
    <label v-else class="field">LKW<select v-model="truckId" class="input"><option v-for="t in free" :key="t.id" :value="t.id">{{ t.name }} · {{ truckType(t).name }} · {{ truckType(t).paletten }} Paletten · {{ state!.warehouses.find(w => w.id === t.warehouseId)!.name }}</option></select></label>
    <p v-if="house">Entfernung ≈ {{ km(distance(house, item) * 1.25) }}. Beladen: <b>{{ loaded }} von {{ type!.paletten }}</b> Paletten.</p>
    <p v-if="blocked" class="box" role="status">{{ blocked }}</p>
    <div class="scroll"><table class="table"><thead><tr><th>Ware</th><th class="extra">Lagerung</th><th class="num">Preis heute</th><th class="num extra">Üblich</th><th class="num">Im Lager</th><th>Paletten</th></tr></thead><tbody>
      <tr v-for="g in item.waren" :key="g"><td>{{ good(g).symbol }} {{ good(g).name }}</td><td class="extra">{{ KLASSE[good(g).klasse] }}</td><td class="num" :class="item.preise[g]! <= good(g).einkauf ? 'good' : 'bad'">{{ euro(item.preise[g]!) }}</td><td class="num muted extra">{{ euro(good(g).einkauf) }}</td><td class="num">{{ house?.stock[g] ?? 0 }}</td>
        <td><div class="amount"><button class="btn small extra" :disabled="!goods[g]" :aria-label="`Weniger ${good(g).name}`" @click="set(g, goods[g]! - 1)">−</button><input :value="goods[g]" class="input" type="number" min="0" :max="max(g)" :disabled="!max(g)" :aria-label="good(g).name" @change="set(g, Number(($event.target as HTMLInputElement).value)); ($event.target as HTMLInputElement).value = String(goods[g])"><button class="btn small extra" :disabled="goods[g]! >= max(g)" :aria-label="`Mehr ${good(g).name}`" @click="set(g, goods[g]! + 1)">+</button><button class="btn small" :disabled="goods[g]! >= max(g)" @click="set(g, max(g))">max</button></div></td></tr>
    </tbody></table></div>
    <button class="btn primary" :disabled="!loaded || busy" @click="send">Losfahren und {{ euro(price) }} bezahlen</button>
  </div>
</template>

<style scoped>.amount { display: flex; gap: 4px; } .amount .input { width: 62px; padding: 3px 6px; } button.primary { justify-self: start; } @media (max-width: 800px) { .extra { display: none !important; } .amount .input { width: 46px; } .table :is(th, td) { padding-inline: 4px; } .amount .btn { padding-inline: 7px; } }</style>
