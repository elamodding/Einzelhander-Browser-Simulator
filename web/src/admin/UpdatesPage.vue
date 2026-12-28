<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { request } from '../api'
import { dateTime } from '../format'
import { call, say } from './call'

interface Overview { art: 'lokal' | 'server' | 'hand'; version: string; neu: string; geprueft: number; neuerungen: { version: string; punkte: string[] }[]; auto: boolean; zuletzt: number; laeuft: boolean; stand: string; fehler: string }
const data = ref<Overview | null>(null), searching = ref(false), running = ref(false)
let timer = 0
/** Während des Updates ist der Server kurz weg. Kommt er mit einer anderen Version wieder, lädt die Seite neu. */
async function look() {
  clearTimeout(timer)
  try {
    const next = await request<Overview>('GET', '/admin/updates')
    if (data.value && next.version !== data.value.version) { location.reload(); return }
    data.value = next
    running.value = next.laeuft
  } catch (e) { if (!data.value) say((e as Error).message, true) }
  timer = window.setTimeout(look, running.value ? 1000 : 10_000)
}
async function search() {
  searching.value = true
  await call('POST', '/updates/suchen')
  // Auf dem eigenen Rechner sucht das Startprogramm, die Antwort kommt einen Moment später.
  if (data.value?.art === 'lokal') await new Promise(done => setTimeout(done, 2500))
  await look()
  if (data.value && !data.value.fehler) say(data.value.neu ? `Version ${data.value.neu} ist da.` : 'Das ist die neueste Version.')
  searching.value = false
}
async function start() {
  if (!confirm(`Version ${data.value!.neu} jetzt einspielen? Das Spiel ist kurz weg, alle Spielstände bleiben.`)) return
  if (await call('POST', '/updates')) { running.value = true; void look() }
}
async function auto(e: Event) {
  const on = (e.target as HTMLInputElement).checked, next = await call<Overview>('POST', '/updates/auto', { auto: on }, on ? 'Neue Versionen kommen ab jetzt nachts von selbst.' : 'Updates startest du ab jetzt selbst.')
  if (next) data.value = next; else (e.target as HTMLInputElement).checked = !on
}
onMounted(look)
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div v-if="data" class="stack narrow">
    <div class="box stack">
      <div class="row"><h2 class="grow">Version {{ data.version }}</h2><button class="btn" :disabled="searching || running" @click="search">{{ searching ? 'Wird gesucht …' : 'Nach Updates suchen' }}</button></div>
      <p v-if="running" role="status"><b>{{ data.stand || 'Das Spiel startet neu …' }}</b><br><span class="muted">Lass die Seite offen, sie lädt danach von selbst neu.</span></p>
      <template v-else>
        <p v-if="data.fehler" class="bad" role="alert">{{ data.fehler }}</p>
        <p v-if="!data.neu && !data.fehler" :class="data.geprueft ? 'good' : 'muted'">{{ data.geprueft ? 'Das ist die neueste Version.' : 'Noch nicht nach Updates gesucht.' }}</p>
        <p class="muted"><template v-if="data.geprueft">Zuletzt gesucht {{ dateTime(data.geprueft) }}. </template><template v-if="data.zuletzt">Zuletzt aktualisiert {{ dateTime(data.zuletzt) }}.</template></p>
      </template>
    </div>
    <div v-if="data.neu && !running" class="box stack">
      <h2>Version {{ data.neu }} ist da</h2>
      <div v-for="n in data.neuerungen" :key="n.version"><h3 v-if="data.neuerungen.length > 1">{{ n.version }}</h3><ul><li v-for="(p, i) in n.punkte" :key="i">{{ p }}</li></ul></div>
      <p class="muted">Vorher wird der Spielstand gesichert. Startet die neue Version nicht, läuft danach wieder die alte.</p>
      <button v-if="data.art !== 'hand'" class="btn primary" @click="start">Jetzt aktualisieren</button>
      <p v-else>Dieses Spiel wurde nicht mit dem Installer eingerichtet. Spiele das Update deshalb von Hand ein.</p>
    </div>
    <div v-if="data.art === 'server'" class="box"><label class="check"><input type="checkbox" :checked="data.auto" @change="auto">Neue Versionen nachts zwischen 4 und 5 Uhr von selbst einspielen</label></div>
  </div>
</template>

<style scoped>.narrow { max-width: 760px; } ul { margin: 6px 0; padding-left: 20px; line-height: 1.6; } .btn.primary { justify-self: start; }</style>
