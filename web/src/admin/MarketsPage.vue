<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { num } from '../format'
import { call } from './call'

const data = ref<{ markets: any[]; edited: string[]; kinds: Record<string, { name: string }> } | null>(null), q = ref(''), only = ref(''), one = ref<any>(null)
const load = async () => { data.value = await call('GET', '/markets') ?? data.value }
onMounted(load)
const list = computed(() => { const w = q.value.toLowerCase().split(/\s+/).filter(Boolean), e = new Set(data.value!.edited); return data.value!.markets.filter(m => (only.value !== 'edited' || e.has(m.id)) && (only.value !== 'off' || m.aus) && w.every(x => `${m.name} ${m.ort} ${m.teil} ${m.strasse}`.toLowerCase().includes(x))) })
const blank = () => { one.value = { id: '', name: '', ort: '', teil: '', strasse: '', art: 'supermarkt', lat: 51.05, lon: 13.74, aus: false } }
async function save() { const { id, ...body } = one.value; if (await call(id ? 'PUT' : 'POST', `/markets${id ? `/${id}` : ''}`, body, 'Gespeichert.')) { one.value = null; await load() } }
async function reset() { if (confirm(one.value.neu ? 'Diesen eigenen Markt löschen?' : 'Alle Änderungen an diesem Markt verwerfen?') && await call('DELETE', `/markets/${one.value.id}`, undefined, 'Erledigt.')) { one.value = null; await load() } }
</script>

<template>
  <div v-if="data" class="stack">
    <form v-if="one" class="box stack" @submit.prevent="save">
      <h2>{{ one.id ? one.name : 'Neuer Markt' }}</h2>
      <div class="grid"><label class="field">Name<input v-model="one.name" class="input" maxlength="60" required></label><label class="field">Art<select v-model="one.art" class="input"><option v-for="(k, id) in data.kinds" :key="id" :value="id">{{ k.name }}</option></select></label><label class="field">Straße<input v-model="one.strasse" class="input" maxlength="80"></label><label class="field">Ort<input v-model="one.ort" class="input" maxlength="60" required></label><label class="field">Ortsteil<input v-model="one.teil" class="input" maxlength="60"></label><label class="field">Breite<input v-model.number="one.lat" class="input" type="number" step="any" required></label><label class="field">Länge<input v-model.number="one.lon" class="input" type="number" step="any" required></label></div>
      <label class="check"><input v-model="one.aus" type="checkbox">Ausblenden (niemand kann ihn mehr bauen, vorhandene bleiben)</label>
      <div class="row"><button class="btn primary">Speichern</button><button type="button" class="btn" @click="one = null">Abbrechen</button><a v-if="one.id" class="btn" :href="`https://www.openstreetmap.org/?mlat=${one.lat}&mlon=${one.lon}#map=18/${one.lat}/${one.lon}`" target="_blank" rel="noopener">Auf OpenStreetMap ansehen</a><button v-if="data.edited.includes(one.id)" type="button" class="btn" @click="reset">{{ one.neu ? 'Löschen' : 'Änderungen verwerfen' }}</button></div>
    </form>
    <div class="row"><input v-model="q" class="input grow" type="search" placeholder="Name, Ort oder Straße" aria-label="Märkte suchen"><select v-model="only" class="input" style="width: auto" aria-label="Filter"><option value="">Alle</option><option value="edited">Vom Team geändert</option><option value="off">Ausgeblendet</option></select><button class="btn primary" @click="blank">Markt anlegen</button></div>
    <p class="muted">{{ num(list.length) }} Märkte{{ list.length > 200 ? ', gezeigt werden die ersten 200' : '' }}</p>
    <div class="scroll"><table class="table"><thead><tr><th>Name</th><th>Art</th><th>Straße</th><th>Ort</th><th /></tr></thead><tbody><tr v-for="m in list.slice(0, 200)" :key="m.id"><td><button class="link" @click="one = { ...m }"><b>{{ m.name }}</b></button></td><td>{{ data.kinds[m.art]!.name }}</td><td>{{ m.strasse }}</td><td>{{ m.ort }}{{ m.teil ? ` (${m.teil})` : '' }}</td><td><span v-if="m.aus" class="tag bad">ausgeblendet</span> <span v-if="data.edited.includes(m.id)" class="tag">{{ m.neu ? 'eigener Markt' : 'geändert' }}</span></td></tr></tbody></table></div>
  </div>
</template>
