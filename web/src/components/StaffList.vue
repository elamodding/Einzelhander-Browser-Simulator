<script setup lang="ts">
import { computed, ref } from 'vue'
import { euro, span } from '../format'
import { act, catalog, now, state, type Staff } from '../game'

/** Personal eines Marktes oder eines Lagers. */
const props = defineProps<{ storeId?: number; warehouseId?: number; limit: number }>()
const roles = computed(() => catalog.value!.rollen), place = props.storeId ? 'markt' : 'lager'
const people = computed(() => state.value!.staff.filter(s => props.storeId ? s.storeId === props.storeId : s.warehouseId === props.warehouseId).sort((a, b) => a.role.localeCompare(b.role) || b.level - a.level))
const target = ref(state.value!.warehouses[0]?.id)
const hire = (role: string) => act('POST', '/staff', { role, storeId: props.storeId, warehouseId: props.warehouseId })
const doing = (s: Staff) => s.truckId ? 'unterwegs' : s.busyUntil ? `${s.task === 'schulung' ? 'Schulung' : 'Inventur'}, noch ${span(s.busyUntil - now.value)}` : 'bereit'
const promote = (s: Staff, zu: string) => { if (confirm(`${s.name} zum Aufstieg „${roles.value[zu]!.name}“ vorschlagen? Auf der neuen Stelle beginnt die Laufbahn mit einer niedrigeren Stufe.`)) void act('POST', `/staff/${s.id}/promote`, { role: zu, warehouseId: target.value }) }
const fire = (s: Staff) => { if (confirm(`${s.name} wirklich entlassen?`)) void act('DELETE', `/staff/${s.id}`) }
</script>

<template>
  <div class="stack">
    <p class="muted">{{ people.length }} von {{ limit }} Stellen besetzt. Erfahrung kommt mit der Arbeit, schneller geht es mit einer Schulung.</p>
    <div class="scroll"><table class="table"><thead><tr><th>Name</th><th>Stelle</th><th>Stufe</th><th>Gerade</th><th /></tr></thead><tbody>
      <tr v-for="s in people" :key="s.id">
        <td><b>{{ s.name }}</b></td><td>{{ roles[s.role]!.name }}</td>
        <td class="level">{{ s.level }}<div class="bar"><div :style="{ width: `${s.xpNext ? s.xp / s.xpNext * 100 : 100}%` }" /></div></td><td>{{ doing(s) }}</td>
        <td><div v-if="!s.truckId && !s.busyUntil" class="row end">
          <button v-for="a in roles[s.role]!.aufstieg.filter(x => s.level >= x.stufe)" :key="a.zu" class="btn small primary" @click="promote(s, a.zu)">Befördern: {{ roles[a.zu]!.name }}</button>
          <button v-if="s.xpNext" class="btn small" @click="act('POST', `/staff/${s.id}/train`)">Schulung {{ euro(s.trainingPrice) }}</button>
          <button class="btn small" @click="fire(s)">Entlassen</button>
        </div></td>
      </tr>
    </tbody></table></div>
    <label v-if="place === 'markt' && state!.warehouses.length > 1" class="field">Beförderte Vertretungskräfte und Bezirksleiter wechseln in dieses Lager<select v-model="target" class="input"><option v-for="w in state!.warehouses" :key="w.id" :value="w.id">{{ w.name }}</option></select></label>
    <h3>Einstellen</h3>
    <div class="grid"><div v-for="(r, id) in Object.fromEntries(Object.entries(roles).filter(([, x]) => x.ort === place))" :key="id" class="box job"><b>{{ r.name }}</b><p class="muted">{{ r.text }}</p><button class="btn small" :disabled="people.length >= limit" @click="hire(id)">Einstellen für {{ euro(r.preis) }}</button><small class="muted">{{ euro(r.lohn) }} Lohn je Stunde</small></div></div>
  </div>
</template>

<style scoped>.level { min-width: 80px; } .level .bar { height: 4px; } .end { justify-content: flex-end; } .job { display: grid; gap: 6px; align-content: start; } .job p { font-size: 13px; } .job .btn { justify-self: start; }</style>
