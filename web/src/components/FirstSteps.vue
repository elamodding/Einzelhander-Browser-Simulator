<script setup lang="ts">
import { computed, ref } from 'vue'
import { placing, state, windowOpen } from '../game'

const KEY = 'erste-schritte-zu', closed = ref(localStorage.getItem(KEY) === '1')
const steps = computed(() => {
  const s = state.value!, w = s.warehouses[0], done = s.goals.erfolge.find(g => g.id === 'a1')!.stand > 0
  return [
    { text: 'Baue dein erstes Lager', done: !!w, button: 'Platz wählen', run: () => { placing.value = true } },
    { text: 'Baue einen Markt in der Nähe', done: !!s.stores.length, button: 'Märkte zeigen', run: () => { windowOpen.value = { kind: 'markets' } } },
    { text: 'Kaufe einen LKW für dein Lager', done: !!s.trucks.length, button: 'Zum Lager', run: () => { if (w) windowOpen.value = { kind: 'warehouse', id: w.id } } },
    { text: 'Erledige den ersten Auftrag', done, button: 'Auftrag öffnen', run: () => { const o = s.orders[0]; if (o) windowOpen.value = { kind: 'order', id: o.id } } },
  ]
})
const next = computed(() => steps.value.findIndex(s => !s.done))
const close = () => { closed.value = true; localStorage.setItem(KEY, '1') }
</script>

<template>
  <aside v-if="!closed && next >= 0" class="box">
    <div class="row"><h3 class="grow">Erste Schritte</h3><button class="btn small" aria-label="Erste Schritte ausblenden" @click="close">✕</button></div>
    <ol>
      <li v-for="(s, i) in steps" :key="i" :class="{ done: s.done, next: i === next }">{{ s.text }}<button v-if="i === next && !(i === 3 && !state!.orders.length)" class="btn small primary" @click="s.run">{{ s.button }}</button><small v-else-if="i === next" class="muted"> kommt gleich herein …</small></li>
    </ol>
  </aside>
</template>

<style scoped>
aside { position: absolute; z-index: 750; top: 10px; left: 10px; width: min(330px, calc(100% - 20px)); box-shadow: 0 6px 18px rgb(0 0 0 / 50%); } ol { margin: 8px 0 0; padding-left: 20px; display: grid; gap: 5px; color: var(--muted); } .next { color: #fff; font-weight: 600; } .next .btn { margin-left: 8px; } .done { text-decoration: line-through; }
@media (max-width: 800px) { aside { top: auto; bottom: 26px; } }
</style>
