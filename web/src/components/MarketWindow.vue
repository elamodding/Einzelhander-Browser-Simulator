<script setup lang="ts">
import { computed } from 'vue'
import { euro, km, num } from '../format'
import { act, catalog, distance, focusMap, state, windowOpen, type Market } from '../game'

const props = defineProps<{ item: Market }>()
const emit = defineEmits<{ map: [] }>()
const kind = computed(() => catalog.value!.marktarten[props.item.art]!), own = computed(() => state.value!.stores.find(s => s.marketId === props.item.id))
const near = computed(() => state.value!.warehouses.map(w => ({ w, m: distance(w, props.item) * 1.25 })).sort((a, b) => a.m - b.m)[0])
async function build() { const r = await act<{ id: number }>('POST', '/stores', { marketId: props.item.id }); if (r) windowOpen.value = { kind: 'store', id: r.id } }
</script>

<template>
  <div class="stack">
    <p>{{ kind.name }} · {{ item.strasse }}, {{ item.ort }}{{ item.teil ? ` (${item.teil})` : '' }}</p>
    <div class="grid"><div class="box"><span class="muted">Regale</span><p><b>{{ kind.regal }} Paletten</b></p></div><div class="box"><span class="muted">Absatz</span><p><b>{{ num(kind.absatz) }} Paletten</b> je Stunde</p></div><div class="box"><span class="muted">Volle Besetzung</span><p><b>{{ kind.verkaeufer }} Verkäufer</b></p></div><div class="box"><span class="muted">Nächstes Lager</span><p><b>{{ near ? `≈ ${km(near.m)}` : 'keins' }}</b></p><small v-if="near" class="muted">{{ near.w.name }}</small></div></div>
    <div class="row"><button v-if="own" class="btn primary" @click="windowOpen = { kind: 'store', id: own.id }">Gehört dir. Öffnen</button><button v-else class="btn primary" :disabled="!near || state!.me.credits < kind.preis" @click="build">Bauen für {{ euro(kind.preis) }}</button><button class="btn" @click="focusMap = { lat: item.lat, lon: item.lon }; emit('map')">Auf der Karte zeigen</button></div>
    <p v-if="!near" class="bad">Baue zuerst ein Lager. Von dort kommt die Ware.</p><p v-else-if="!own && state!.me.credits < kind.preis" class="bad">Dir fehlen {{ euro(kind.preis - state!.me.credits) }}.</p>
  </div>
</template>
