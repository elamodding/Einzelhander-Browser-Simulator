<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { dateTime, num } from '../format'
import { call } from './call'

const list = ref<any[]>([]), local = (at: number) => new Date(at - new Date(at).getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
const f = reactive({ name: '', text: '', factor: 1.5, from: local(Date.now()), to: local(Date.now() + 2 * 86_400_000) })
const load = async () => { list.value = await call('GET', '/events') ?? list.value }
onMounted(load)
async function add() { if (await call('POST', '/events', { name: f.name, text: f.text, factor: f.factor, startsAt: +new Date(f.from), endsAt: +new Date(f.to) }, 'Event angelegt.')) { f.name = ''; f.text = ''; await load() } }
async function remove(e: any) { if (confirm(`„${e.name}“ löschen?`) && await call('DELETE', `/events/${e.id}`, undefined, 'Gelöscht.')) await load() }
const when = (e: any) => e.ends_at < Date.now() ? 'vorbei' : e.starts_at > Date.now() ? 'geplant' : 'läuft'
</script>

<template>
  <div class="stack">
    <p class="muted">Während eines Events verkaufen alle Märkte mehr oder weniger. Es gilt zusätzlich zur Saison. Laufen mehrere, zählt das stärkste.</p>
    <form class="box stack" @submit.prevent="add"><h3>Neues Event</h3><div class="grid"><label class="field">Name<input v-model="f.name" class="input" maxlength="60" required></label><label class="field">Faktor auf den Umsatz<input v-model.number="f.factor" class="input" type="number" min="0.1" max="10" step="0.05" required></label><label class="field">Beginn<input v-model="f.from" class="input" type="datetime-local" required></label><label class="field">Ende<input v-model="f.to" class="input" type="datetime-local" required></label></div><label class="field">Beschreibung<input v-model="f.text" class="input" maxlength="300"></label><div><button class="btn primary">Anlegen</button></div></form>
    <div class="scroll"><table class="table"><thead><tr><th>Name</th><th class="num">Faktor</th><th>Von</th><th>Bis</th><th>Stand</th><th /></tr></thead><tbody><tr v-for="e in list" :key="e.id"><td><b>{{ e.name }}</b></td><td class="num">{{ num(e.factor) }}</td><td>{{ dateTime(e.starts_at) }}</td><td>{{ dateTime(e.ends_at) }}</td><td :class="{ good: when(e) === 'läuft' }">{{ when(e) }}</td><td class="num"><button class="btn small" @click="remove(e)">Löschen</button></td></tr></tbody></table><p v-if="!list.length" class="empty">Noch keine Events.</p></div>
  </div>
</template>
