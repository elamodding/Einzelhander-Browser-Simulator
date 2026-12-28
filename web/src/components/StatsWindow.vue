<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { request } from '../api'
import { dateTime, euro, num } from '../format'
import { state, toast } from '../game'

type Row = { name: string; value: number; rank?: number; stores?: number }
const tab = ref<'geld' | 'rang'>('geld'), money = ref<{ ledger: { id: number; at: number; amount: number; text: string }[]; days: { day: string; income: number; costs: number }[] }>(), ranks = ref<{ xp: Row[]; stores: Row[]; pallets: Row[] }>(), list = ref<'xp' | 'stores' | 'pallets'>('xp')
onMounted(async () => { try { [money.value, ranks.value] = await Promise.all([request('GET', '/finances'), request('GET', '/ranking')]) } catch (e) { toast('schlecht', (e as Error).message) } })
const top = computed(() => Math.max(1, ...money.value?.days.flatMap(d => [d.income, d.costs]) ?? []))
const LISTS = { xp: 'Erfahrung', stores: 'Märkte', pallets: 'Paletten' }
</script>

<template>
  <div class="stack">
    <div class="tabs"><button :aria-pressed="tab === 'geld'" @click="tab = 'geld'">Finanzen</button><button :aria-pressed="tab === 'rang'" @click="tab = 'rang'">Rangliste</button></div>
    <template v-if="tab === 'geld' && money">
      <div v-for="d in money.days" :key="d.day" class="day"><span>{{ d.day.split('-').reverse().slice(0, 2).join('.') }}.</span><div><div class="bar"><div :style="{ width: `${d.income / top * 100}%` }" /></div><div class="bar costs"><div :style="{ width: `${d.costs / top * 100}%` }" /></div></div><span class="num good">+{{ euro(d.income) }}</span><span class="num bad">−{{ euro(d.costs) }}</span></div>
      <p v-if="!money.days.length" class="empty">Noch keine Buchungen.</p>
      <table v-else class="table"><tbody><tr v-for="l in money.ledger" :key="l.id"><td class="muted">{{ dateTime(l.at) }}</td><td>{{ l.text }}</td><td class="num" :class="l.amount > 0 ? 'good' : 'bad'">{{ euro(l.amount) }}</td></tr></tbody></table>
    </template>
    <template v-else-if="ranks">
      <div class="row"><button v-for="(n, k) in LISTS" :key="k" class="btn small" :aria-pressed="list === k" @click="list = k">{{ n }}</button></div>
      <table class="table"><tbody><tr v-for="(r, i) in ranks[list]" :key="r.name" :class="{ me: r.name === state!.me.name }"><td class="num">{{ i + 1 }}.</td><td><b>{{ r.name }}</b></td><td>{{ r.rank ? `Rang ${r.rank}, ${r.stores} Märkte` : '' }}</td><td class="num">{{ num(r.value) }}</td></tr></tbody></table>
      <p v-if="!ranks[list].length" class="empty">Noch steht hier niemand.</p>
    </template>
  </div>
</template>

<style scoped>.day { display: grid; grid-template-columns: 56px minmax(60px, 1fr) 110px 110px; gap: 10px; align-items: center; } .day .bar { height: 6px; margin: 2px 0; } .costs > div { background: var(--open); } .num { text-align: right; font-variant-numeric: tabular-nums; } .me { background: var(--s3); } @media (max-width: 500px) { .day { grid-template-columns: 46px 1fr 84px 84px; gap: 6px; font-size: 13px; } }</style>
