<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, type Component } from 'vue'
import { catalog, state, windowOpen } from '../game'
import AccountWindow from './AccountWindow.vue'
import DepotWindow from './DepotWindow.vue'
import GoalsWindow from './GoalsWindow.vue'
import HelpWindow from './HelpWindow.vue'
import MarketsWindow from './MarketsWindow.vue'
import MarketWindow from './MarketWindow.vue'
import OrderWindow from './OrderWindow.vue'
import StatsWindow from './StatsWindow.vue'
import StoreWindow from './StoreWindow.vue'
import WarehouseWindow from './WarehouseWindow.vue'

defineEmits<{ map: [] }>()
const w = windowOpen.value!, box = ref<HTMLElement>()
const views: Record<string, Component> = { order: OrderWindow, store: StoreWindow, warehouse: WarehouseWindow, market: MarketWindow, depot: DepotWindow, markets: MarketsWindow, goals: GoalsWindow, stats: StatsWindow, help: HelpWindow, account: AccountWindow }
const titles: Record<string, string> = { markets: 'Bauen', goals: 'Ziele und Erfolge', stats: 'Statistik', help: 'So funktioniert das Spiel', account: 'Dein Konto' }
const found = computed<any>(() => {
  const s = state.value!, c = catalog.value!
  switch (w.kind) {
    case 'order': return s.orders.find(o => o.id === w.id)
    case 'store': return s.stores.find(o => o.id === w.id)
    case 'warehouse': return s.warehouses.find(o => o.id === w.id)
    case 'market': return c.maerkte.find(o => o.id === w.id)
    case 'depot': return c.grosslager.find(o => o.id === w.id)
    default: return { name: titles[w.kind] }
  }
})
const close = () => { windowOpen.value = null }
const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
const before = document.activeElement as HTMLElement | null
onMounted(() => { addEventListener('keydown', key); box.value?.focus() })
onBeforeUnmount(() => { removeEventListener('keydown', key); before?.focus?.() })
</script>

<template>
  <div class="back" @mousedown.self="close">
    <section ref="box" role="dialog" aria-modal="true" :aria-label="found?.name ?? 'Fenster'" tabindex="-1" :class="{ wide: ['order', 'warehouse', 'store', 'markets', 'stats'].includes(w.kind) }">
      <header><h2>{{ found?.name ?? 'Erledigt' }}</h2><button class="btn" aria-label="Schließen" @click="close">✕</button></header>
      <div class="content"><component :is="views[w.kind]" v-if="found" :item="found" @map="close(); $emit('map')" /><p v-else class="empty">{{ w.kind === 'order' ? 'Dieser Auftrag ist abgeschlossen.' : 'Das gibt es nicht mehr.' }}</p></div>
    </section>
  </div>
</template>

<style scoped>
.back { position: fixed; z-index: 2000; inset: 0; display: grid; place-items: center; padding: 16px; background: rgb(0 0 0 / 55%); }
section { display: flex; flex-direction: column; width: min(640px, 100%); max-height: 100%; background: var(--s1); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: 0 8px 24px rgb(0 0 0 / 50%); outline: 0; } section.wide { width: min(1040px, 100%); }
header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 9px 12px 9px 16px; background: var(--black); border-bottom: 2px solid var(--red); } .content { overflow: auto; padding: 14px 16px 18px; }
@media (max-width: 800px) { .back { padding: 0; } section, section.wide { width: 100%; height: 100%; border: 0; } .content { padding: 12px; } }
</style>
