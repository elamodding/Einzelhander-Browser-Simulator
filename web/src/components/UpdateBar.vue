<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { request } from '../api'
import { state, toast } from '../game'

const props = defineProps<{ version: string }>()
interface Status { neu: string; stand: string; fehler: string }
const status = ref<Status>({ neu: '', stand: '', fehler: '' }), busy = ref(false), later = ref('')
let timer = 0, shown = ''
/** Beim Update startet das Spiel neu. Meldet sich eine andere Version, lädt die Seite neu. */
async function look() {
  clearTimeout(timer)
  try {
    if (busy.value && (await request('GET', '/health')).version !== props.version) { location.reload(); return }
    status.value = await request<Status>('GET', '/update')
    // Kein Stand mehr und noch dieselbe Version: Das Update ist gescheitert.
    if (!status.value.stand) busy.value = false
    if (status.value.fehler && status.value.fehler !== shown) toast('schlecht', status.value.fehler)
    shown = status.value.fehler
  } catch { /* startet gerade neu */ }
  timer = window.setTimeout(look, busy.value ? 1000 : 5000)
}
async function start() {
  clearTimeout(timer)
  busy.value = true
  shown = ''
  try { await request('POST', '/admin/updates') } catch (e) { busy.value = false; toast('schlecht', (e as Error).message) }
  void look()
}
onMounted(look)
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <p v-if="busy" class="update" role="status">{{ status.stand || 'Das Update beginnt …' }}</p>
  <p v-else-if="status.neu && status.neu !== later" class="update" role="status">Version {{ status.neu }} ist da. Dein Spielstand bleibt erhalten.
    <button v-if="state!.me.role === 'admin'" class="btn small primary" @click="start">Jetzt aktualisieren</button><button class="btn small" @click="later = status.neu">Später</button></p>
</template>

<style scoped>.update { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 6px 12px; padding: 6px 12px; background: #17351e; border-bottom: 1px solid var(--work); }</style>
