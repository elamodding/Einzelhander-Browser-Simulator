<script setup lang="ts">
import { computed, ref } from 'vue'
import { euro, span } from '../format'
import { amounts, now, phase, state, windowOpen } from '../game'

const filter = ref<'alle' | 'offen'>('alle')
const ORDER = { open: 0, part: 1, work: 3, way: 2 }
const NAMES = { open: 'Offen', part: 'Es fehlt noch etwas', way: 'Unterwegs', work: 'In Arbeit' }
const list = computed(() => state.value!.orders.map(o => ({ ...o, phase: phase(o), store: state.value!.stores.find(s => s.id === o.storeId)! }))
  .filter(o => filter.value === 'alle' || o.phase === 'open' || o.phase === 'part').sort((a, b) => ORDER[a.phase] - ORDER[b.phase] || a.dueAt - b.dueAt))
</script>

<template>
  <section class="panel">
    <div class="head"><h2>Aufträge</h2><button class="btn small" :aria-pressed="filter === 'offen'" @click="filter = filter === 'offen' ? 'alle' : 'offen'">Nur offene</button></div>
    <p v-if="!list.length" class="empty">{{ state!.stores.length ? 'Alles erledigt. Der nächste Auftrag kommt bald.' : 'Sobald dir ein Markt gehört, kommen hier Aufträge herein.' }}</p>
    <ul>
      <li v-for="o in list" :key="o.id">
        <button :class="o.phase" @click="windowOpen = { kind: 'order', id: o.id }">
          <span class="row"><b class="grow">{{ o.name }}</b><time :class="{ bad: now > o.dueAt }">{{ now > o.dueAt ? 'zu spät' : span(o.dueAt - now) }}</time></span>
          <span class="muted">{{ o.store.name }}, {{ o.store.ort }}</span>
          <span class="need">{{ amounts(o.need) }}</span>
          <span class="row small"><span class="grow">{{ NAMES[o.phase] }}</span>{{ euro(o.reward) }}</span>
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.panel { display: flex; flex-direction: column; min-height: 0; background: var(--s1); } .head { display: flex; justify-content: space-between; align-items: center; padding: 9px 12px; background: var(--s2); }
ul { flex: 1; margin: 0; padding: 0; list-style: none; overflow-y: auto; }
li button { display: grid; gap: 1px; width: 100%; padding: 8px 12px; text-align: left; background: none; border: 0; border-bottom: 1px solid var(--line); border-left: 6px solid var(--open); } li button:hover { background: var(--s2); }
li .part { border-left-color: var(--part); } li .way { border-left-color: var(--way); } li .work { border-left-color: var(--work); }
time { font-variant-numeric: tabular-nums; } .small, .need { font-size: 13px; }
</style>
