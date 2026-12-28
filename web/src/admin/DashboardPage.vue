<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { euro, num } from '../format'
import { call } from './call'

const d = ref<any>(null)
const load = async () => { d.value = await call('GET', '/dashboard') ?? d.value }
const timer = setInterval(() => { if (!document.hidden) void load() }, 15_000)
onMounted(load)
onBeforeUnmount(() => clearInterval(timer))
const NAMES: Record<string, string> = { online: 'Gerade online', activeToday: 'Aktiv in 24 Stunden', newToday: 'Neu in 24 Stunden', players: 'Spieler', stores: 'Gebaute Märkte', warehouses: 'Lager', trucks: 'Fahrzeuge', driving: 'Davon unterwegs', orders: 'Offene Aufträge', staff: 'Mitarbeiter', markets: 'Märkte in Sachsen' }
const top = computed(() => Math.max(1, ...(d.value?.done ?? []).map((x: any) => x.value)))
const uptime = computed(() => { const s = d.value.uptime; return s > 86400 ? `${Math.floor(s / 86400)} Tage` : s > 3600 ? `${Math.floor(s / 3600)} Stunden` : `${Math.floor(s / 60)} Minuten` })
</script>

<template>
  <div v-if="d" class="stack">
    <div class="grid small"><div v-for="(n, k) in NAMES" :key="k" class="box"><span class="muted">{{ n }}</span><p class="big">{{ num(d.numbers[k]) }}</p></div><div class="box"><span class="muted">Geld aller Spieler</span><p class="big">{{ euro(d.numbers.credits) }}</p></div></div>
    <div class="grid">
      <div class="box"><h3>Erledigte Aufträge je Tag</h3><p v-if="!d.done.length" class="muted">Noch keine.</p><div v-for="x in d.done" :key="x.day" class="line"><span>{{ x.day.split('-').reverse().join('.') }}</span><div class="bar"><div :style="{ width: `${x.value / top * 100}%` }" /></div><b>{{ num(x.value) }}</b></div></div>
      <div class="box"><h3>Beliebte Märkte</h3><p v-if="!d.popular.length" class="muted">Noch keine.</p><p v-for="x in d.popular" :key="x.name" class="row"><span class="grow">{{ x.name }}</span><b>{{ x.value }}</b></p></div>
      <div class="box"><h3>Online</h3><p v-if="!d.online.length" class="muted">Niemand.</p><p v-for="x in d.online" :key="x.id">{{ x.name }}</p></div>
      <div class="box"><h3>System</h3><p>Version {{ d.version }}</p><p>Läuft seit {{ uptime }}</p><p>Arbeitsspeicher {{ d.memory }} MB</p><p>Datenbank {{ (d.database / 1e6).toFixed(1).replace('.', ',') }} MB</p><p>Anmeldung mit Leitstelle-Live: {{ d.leitstelle ? 'an' : 'aus' }}</p></div>
    </div>
  </div>
</template>

<style scoped>.small { grid-template-columns: repeat(auto-fill, minmax(165px, 1fr)); } .big { font: 700 26px/1.2 var(--head); color: #fff; font-variant-numeric: tabular-nums; } .line { display: grid; grid-template-columns: 90px 1fr 60px; gap: 10px; align-items: center; } .line b { text-align: right; } .grid { grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr)); } .grid.small { grid-template-columns: repeat(auto-fill, minmax(165px, 1fr)); }</style>
