<script setup lang="ts">
import { computed, ref } from 'vue'
import { euro, km, num } from '../format'
import { catalog, distance, placing, state, windowOpen } from '../game'

const emit = defineEmits<{ map: [] }>()
const q = ref(''), art = ref(''), sort = ref<'nah' | 'ort'>('nah'), more = ref(60)
const list = computed(() => {
  const words = q.value.toLowerCase().split(/\s+/).filter(Boolean), own = new Set(state.value!.stores.map(s => s.marketId)), houses = state.value!.warehouses
  const found = catalog.value!.maerkte.filter(m => !own.has(m.id) && (!art.value || m.art === art.value) && words.every(w => `${m.name} ${m.kette} ${m.ort} ${m.teil} ${m.strasse}`.toLowerCase().includes(w)))
    .map(m => ({ ...m, meters: houses.length ? Math.min(...houses.map(h => distance(h, m))) * 1.25 : null }))
  return sort.value === 'nah' && houses.length ? found.sort((a, b) => a.meters! - b.meters!) : found
})
const place = () => { placing.value = true; emit('map') }
</script>

<template>
  <div class="stack">
    <div class="box row"><div class="grow"><b>Neues Lager</b><p class="muted">Frei wählbarer Platz in Sachsen, nahe an einer größeren Straße. Nah an den Märkten spart Zeit.</p></div><button class="btn primary" @click="place">Platz wählen, {{ euro(state!.world.warehousePrice) }}</button></div>
    <h3>Markt bauen</h3>
    <div class="row"><input v-model="q" class="input grow" type="search" placeholder="Ort, Straße oder Name, z. B. Chemnitz" aria-label="Märkte suchen"><select v-model="art" class="input" style="width: auto" aria-label="Art"><option value="">Alle Arten</option><option v-for="(k, id) in catalog!.marktarten" :key="id" :value="id">{{ k.name }} ({{ euro(k.preis) }})</option></select><select v-model="sort" class="input" style="width: auto" aria-label="Sortierung"><option value="nah">Nächste zuerst</option><option value="ort">Nach Ort</option></select></div>
    <p class="muted">{{ num(list.length) }} Märkte</p>
    <div class="scroll"><table class="table"><tbody><tr v-for="m in list.slice(0, more)" :key="m.id"><td><i :style="{ background: `var(--${m.art})` }" /><button class="link" @click="windowOpen = { kind: 'market', id: m.id }"><b>{{ m.name }}</b></button></td><td>{{ m.strasse }}, {{ m.ort }}{{ m.teil ? ` (${m.teil})` : '' }}</td><td class="num">{{ m.meters === null ? '' : `≈ ${km(m.meters)}` }}</td><td class="num">{{ euro(catalog!.marktarten[m.art]!.preis) }}</td></tr></tbody></table></div>
    <button v-if="list.length > more" class="btn" @click="more += 100">Mehr zeigen</button>
  </div>
</template>

<style scoped>i { display: inline-block; width: 10px; height: 10px; margin-right: 8px; border-radius: 50%; }</style>
