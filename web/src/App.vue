<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { request, RequestError } from './api'
import { euro, num } from './format'
import { catalog, connected, enter, leave, leaveReason, placing, state, toasts, windowOpen, type Window } from './game'
import FirstSteps from './components/FirstSteps.vue'
import GameMap from './components/GameMap.vue'
import OrderList from './components/OrderList.vue'
import Overview from './components/Overview.vue'
import WelcomePage from './components/WelcomePage.vue'
import UpdateBar from './components/UpdateBar.vue'
import GameWindow from './components/GameWindow.vue'

export interface Config { version: string; game: string | null; gameUrl: string; registration: boolean; maintenance: string | null; imprint: string; privacy: string; lokal: { name: string } | null; numbers: { markets: number; players: number } }
const config = ref<Config | null>(null), ready = ref(false), tab = ref<'map' | 'orders' | 'own'>('map')
onMounted(async () => {
  config.value = await request<Config>('GET', '/config').catch(() => null)
  await enter().catch(e => { if (e instanceof RequestError && e.status !== 401) leaveReason.value = e.message })
  ready.value = true
})
const me = computed(() => state.value?.me)
const progress = computed(() => me.value?.xpTo ? (me.value.xp - me.value.xpFrom) / (me.value.xpTo - me.value.xpFrom) * 100 : 100)
const claimable = computed(() => state.value ? [...state.value.goals.heute, ...state.value.goals.erfolge].filter(g => !g.abgeholt && g.stand >= g.ziel).length : 0)
const open = (kind: 'markets' | 'goals' | 'stats' | 'help' | 'account') => { windowOpen.value = windowOpen.value?.kind === kind ? null : { kind } as Window }
async function logout() { await request('POST', '/auth/logout').catch(() => undefined); leave('') }
</script>

<template>
  <div v-if="!ready" class="empty">Die Karte wird geladen …</div>
  <WelcomePage v-else-if="!state || !catalog" :config="config" />
  <div v-else class="game" :data-tab="tab">
    <header>
      <img src="/favicon.svg" alt="" width="30" height="30">
      <strong class="logo">EINZELHANDEL<span>LIVE</span></strong>
      <div class="money" :title="`${num(me!.xp)} Erfahrung`"><b>{{ euro(me!.credits) }}</b><small>Rang {{ me!.rank }} · {{ me!.rankName }}</small><div class="bar"><div :style="{ width: `${progress}%` }" /></div></div>
      <span v-if="state.world.event" class="tag event" :title="state.world.event.text">{{ state.world.event.name }} ×{{ num(state.world.event.factor) }}</span>
      <span v-else-if="state.world.season" class="tag event">{{ state.world.season.name }} ×{{ num(state.world.season.faktor) }}</span>
      <nav>
        <button class="btn primary" @click="open('markets')">Bauen</button>
        <button class="btn" @click="open('goals')">Ziele<b v-if="claimable" class="count">{{ claimable }}</b></button>
        <button class="btn" @click="open('stats')">Statistik</button>
        <button class="btn" @click="open('help')">Hilfe</button>
        <button class="btn" @click="open('account')">{{ me!.name }}</button>
        <a v-if="me!.role !== 'player'" class="btn" href="/admin">Verwaltung</a>
        <a v-if="config && !config.lokal" class="btn" :href="config.gameUrl">Leitstelle-Live</a>
        <button class="btn" @click="logout">Abmelden</button>
      </nav>
    </header>
    <UpdateBar v-if="config?.lokal" :version="config.version" />
    <p v-if="!connected" class="offline" role="status">Verbindung unterbrochen. Ich versuche es weiter …</p>
    <main>
      <div class="map">
        <GameMap />
        <div v-if="placing" class="hint" role="status"><span>Tippe auf die Karte, wo dein Lager stehen soll. Kosten: {{ euro(state.world.warehousePrice) }}</span><button class="btn small" @click="placing = false">Abbrechen</button></div>
        <FirstSteps v-else />
      </div>
      <OrderList class="orders" />
      <Overview class="own" />
    </main>
    <footer>
      <button :aria-pressed="tab === 'map'" @click="tab = 'map'">Karte</button>
      <button :aria-pressed="tab === 'orders'" @click="tab = 'orders'">Aufträge ({{ state.orders.length }})</button>
      <button :aria-pressed="tab === 'own'" @click="tab = 'own'">Betrieb</button>
    </footer>
    <GameWindow v-if="windowOpen" :key="JSON.stringify(windowOpen)" @map="tab = 'map'" />
  </div>
  <div class="toasts" aria-live="polite"><p v-for="t in toasts" :key="t.id" :class="t.kind">{{ t.text }}</p></div>
</template>

<style scoped>
.game { height: 100dvh; display: flex; flex-direction: column; overflow: hidden; }
header { display: flex; align-items: center; gap: 10px; padding: 7px 12px; background: var(--black); border-bottom: 2px solid var(--red); }
.logo { font: 700 22px/1 var(--head); color: #fff; letter-spacing: .02em; } .logo span { color: #fff; background: var(--red); padding: 0 5px; margin-left: 4px; }
.money { display: grid; grid-template-columns: auto auto; gap: 0 10px; align-items: baseline; margin-left: 10px; min-width: 210px; } .money b { font-size: 17px; font-variant-numeric: tabular-nums; } .money small { color: var(--muted); text-align: right; } .money .bar { grid-column: 1 / -1; height: 4px; }
.event { background: #4a3a00; border-color: #8a6d00; color: #ffe28a; }
nav { display: flex; gap: 6px; margin-left: auto; overflow-x: auto; scrollbar-width: none; }
.count { margin-left: 6px; padding: 0 6px; border-radius: 9px; background: var(--red); color: #fff; font-size: 12px; }
.offline { padding: 5px 12px; background: #6a4300; text-align: center; }
main { flex: 1; min-height: 0; display: grid; grid-template: minmax(0, 1fr) minmax(170px, 27%) / minmax(0, 1fr) minmax(300px, 380px); }
.map { position: relative; min-height: 0; } .orders { grid-row: 1 / 3; grid-column: 2; border-left: 1px solid var(--line); } .own { border-top: 1px solid var(--line); }
.hint { position: absolute; z-index: 800; top: 12px; left: 50%; transform: translateX(-50%); display: flex; gap: 12px; align-items: center; padding: 9px 14px; background: var(--black); border: 1px solid #ffc531; border-radius: var(--radius); max-width: calc(100% - 24px); }
footer { display: none; }
.toasts { position: fixed; z-index: 3000; bottom: 18px; left: 18px; display: grid; gap: 8px; max-width: min(420px, calc(100vw - 36px)); pointer-events: none; }
.toasts p { padding: 9px 13px; background: var(--s3); border-left: 4px solid var(--muted); border-radius: var(--radius); box-shadow: 0 6px 18px rgb(0 0 0 / 50%); } .toasts .gut { border-color: var(--work); } .toasts .schlecht { border-color: var(--red); } .toasts .auftrag { border-color: var(--part); } .toasts .durchsage { border-color: #ffc531; background: #4a3a00; }
@media (max-width: 1150px) { .logo { display: none; } }
@media (max-width: 800px) {
  header { flex-wrap: wrap; gap: 6px 10px; } header img { display: none; } .event { display: none; } .money { margin: 0; flex: 1; } nav { width: 100%; margin: 0; }
  main { display: block; position: relative; } main > .map, main > .orders, main > .own { position: absolute; inset: 0; border: 0; visibility: hidden; }
  [data-tab='map'] .map, [data-tab='orders'] .orders, [data-tab='own'] .own { visibility: visible; }
  footer { display: flex; border-top: 1px solid var(--line); padding-bottom: env(safe-area-inset-bottom); } footer button { flex: 1; padding: 12px 4px; background: var(--black); border: 0; border-top: 3px solid transparent; color: var(--muted); } footer button[aria-pressed='true'] { border-color: var(--red); color: #fff; }
  .toasts { bottom: 64px; left: 10px; right: 10px; }
}
</style>
