<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { call } from './call'

interface Field { key: string; label: string; type: string; min?: number; max?: number; int?: boolean; options?: string[]; from?: string }
const NAMES: Record<string, string> = { einstellungen: 'Einstellungen', auftraege: 'Aufträge', fahrzeuge: 'Fahrzeuge', waren: 'Waren', grosslager: 'Großlager', saison: 'Saison' }
const data = ref<{ fields: Record<string, Field[]>; content: any; edited: string[] } | null>(null), key = ref('einstellungen'), draft = ref<any>(null), open = ref(0)
const fields = computed(() => data.value!.fields[key.value]!), dirty = computed(() => !!draft.value && JSON.stringify(draft.value) !== JSON.stringify(data.value!.content[key.value]))
const pick = (k: string) => { key.value = k; open.value = 0; draft.value = JSON.parse(JSON.stringify(data.value!.content[k])) }
const choose = (k: string) => { if (!dirty.value || confirm('Nicht gespeicherte Änderungen verwerfen?')) pick(k) }
async function load() { data.value = await call('GET', '/content'); if (data.value) pick(key.value) }
async function save() { if (await call('PUT', `/content/${key.value}`, { value: draft.value }, 'Gespeichert. Es gilt sofort für alle.')) { const at = open.value; await load(); open.value = at } }
async function reset() { if (confirm(`${NAMES[key.value]} auf die Vorgaben des Spiels zurücksetzen?`) && await call('DELETE', `/content/${key.value}`, undefined, 'Zurückgesetzt.')) await load() }
const options = (f: Field) => f.from ? data.value!.content[f.from].map((w: any) => ({ id: w.id, name: w.name })) : f.options!.map(o => ({ id: o, name: ({ '': 'keins', trocken: 'Trocken', kuehl: 'Kühl', tk: 'Tiefkühl', lkw: 'LKW', pkw: 'Dienstwagen', service: 'Servicewagen', nachschub: 'Nachschub (Regal)', ware: 'Warenlieferung', abholung: 'Abholung', personal: 'Personaleinsatz', vertretung: 'Vertretungskraft', bezirksleiter: 'Bezirksleiter', inventur: 'Inventurhelfer', techniker: 'Servicetechniker' } as Record<string, string>)[o] ?? o }))
function add() { const copy = { ...JSON.parse(JSON.stringify(draft.value[open.value])), id: `neu-${Date.now().toString(36)}`, name: 'Neuer Eintrag' }; draft.value.push(copy); open.value = draft.value.length - 1 }
function remove() { if (draft.value.length > 1 && confirm(`„${draft.value[open.value].name}“ löschen? Erst mit dem Speichern gilt es.`)) { draft.value.splice(open.value, 1); open.value = 0 } }
const row = computed(() => Array.isArray(draft.value) ? draft.value[open.value] : draft.value)
const guard = (e: BeforeUnloadEvent) => { if (dirty.value) e.preventDefault() }
onMounted(() => { addEventListener('beforeunload', guard); void load() })
onBeforeUnmount(() => removeEventListener('beforeunload', guard))
</script>

<template>
  <div v-if="data && draft" class="stack">
    <div class="tabs"><button v-for="(n, k) in NAMES" :key="k" :aria-pressed="k === key" @click="choose(k)">{{ n }}{{ data.edited.includes(k) ? ' *' : '' }}</button></div>
    <div :class="{ split: Array.isArray(draft) }">
      <div v-if="Array.isArray(draft)" class="list"><button v-for="(r, i) in draft" :key="r.id" :aria-pressed="i === open" @click="open = i">{{ r.symbol ? `${r.symbol} ` : '' }}{{ r.name }}</button><button v-if="key !== 'waren'" class="new" @click="add">+ Kopie als neuer Eintrag</button></div>
      <form class="box fields" @submit.prevent="save">
        <div v-for="f in fields" :key="`${key}.${open}.${f.key}`" class="field" :class="{ full: f.type === 'long' || f.type === 'multi' }">
          <label v-if="f.type === 'bool'" class="check"><input v-model="row[f.key]" type="checkbox">{{ f.label }}</label>
          <template v-else-if="f.type === 'multi'"><span>{{ f.label }}</span><div class="row"><label v-for="o in options(f)" :key="o.id" class="check"><input v-model="row[f.key]" type="checkbox" :value="o.id">{{ o.name }}</label></div></template>
          <label v-else class="field">{{ f.label }}
            <select v-if="f.type === 'choice'" v-model="row[f.key]" class="input"><option v-for="o in options(f)" :key="o.id" :value="o.id">{{ o.name }}</option></select>
            <textarea v-else-if="f.type === 'long'" v-model="row[f.key]" class="input" maxlength="500" rows="2" />
            <input v-else-if="f.type === 'number'" v-model.number="row[f.key]" class="input" type="number" :min="f.min" :max="f.max" :step="f.int ? 1 : 'any'" required>
            <input v-else v-model="row[f.key]" class="input" maxlength="200">
          </label>
        </div>
        <div class="row full"><button class="btn primary" :disabled="!dirty">Speichern</button><span class="grow muted">{{ dirty ? 'Noch nicht gespeichert' : data.edited.includes(key) ? 'Vom Team geändert (*)' : 'Vorgabe des Spiels' }}</span><button v-if="Array.isArray(draft) && key !== 'waren'" type="button" class="btn" @click="remove">Eintrag löschen</button><button v-if="data.edited.includes(key)" type="button" class="btn" @click="reset">Auf Vorgabe zurücksetzen</button></div>
      </form>
    </div>
  </div>
</template>

<style scoped>
.split { display: grid; grid-template-columns: 260px minmax(0, 1fr); gap: 14px; align-items: start; } .list { display: grid; max-height: 70vh; overflow-y: auto; background: var(--s2); border: 1px solid var(--line); } .list button { padding: 7px 12px; text-align: left; background: none; border: 0; border-bottom: 1px solid var(--line); } .list button:hover, .list [aria-pressed='true'] { background: var(--s3); color: #fff; } .list .new { color: var(--muted); }
.fields { display: grid; gap: 12px 16px; grid-template-columns: repeat(auto-fit, minmax(min(230px, 100%), 1fr)); align-items: end; } .full { grid-column: 1 / -1; } @media (max-width: 800px) { .split { grid-template-columns: 1fr; } .list { max-height: 200px; } }
</style>
