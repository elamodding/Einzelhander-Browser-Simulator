<script setup lang="ts">
import { computed, ref } from 'vue'
import { euro, num, span } from '../format'
import { act, amounts, catalog, focusMap, now, state, windowOpen, type Store } from '../game'
import StaffList from './StaffList.vue'

const props = defineProps<{ item: Store }>()
const emit = defineEmits<{ map: [] }>()
const tab = ref<'markt' | 'personal'>('markt'), orders = computed(() => state.value!.orders.filter(o => o.storeId === props.item.id)), sellers = computed(() => state.value!.staff.filter(s => s.storeId === props.item.id && s.role === 'verkaeufer').length)
const show = () => { focusMap.value = { lat: props.item.lat, lon: props.item.lon }; emit('map') }
async function close() { if (confirm(`Markt wirklich verkaufen? Du bekommst ${euro(props.item.refund)} zurück. Das Personal geht mit.`) && await act('DELETE', `/stores/${props.item.id}`)) windowOpen.value = null }
</script>

<template>
  <div class="stack">
    <p class="muted">{{ catalog!.marktarten[item.art]!.name }}, Stufe {{ item.level }} · {{ item.strasse }}, {{ item.ort }}{{ item.teil ? ` (${item.teil})` : '' }}</p>
    <div class="tabs"><button :aria-pressed="tab === 'markt'" @click="tab = 'markt'">Markt</button><button :aria-pressed="tab === 'personal'" @click="tab = 'personal'">Personal</button></div>
    <StaffList v-if="tab === 'personal'" :store-id="item.id" :limit="item.staffLimit" />
    <template v-else>
      <div class="grid">
        <div class="box"><span class="muted">Regale</span><p><b>{{ num(Math.round(item.shelf)) }}</b> von {{ num(Math.round(item.shelfMax)) }} Paletten</p><div class="bar" :class="{ low: item.shelf / item.shelfMax < .35 }"><div :style="{ width: `${item.shelf / item.shelfMax * 100}%` }" /></div></div>
        <div class="box"><span class="muted">Zufriedenheit</span><p><b>{{ item.mood }} %</b></p><div class="bar" :class="{ low: item.mood < 40 }"><div :style="{ width: `${item.mood}%` }" /></div></div>
        <div class="box"><span class="muted">Umsatz</span><p><b>{{ euro(item.perHour) }}</b> je Stunde{{ state!.world.open ? '' : ' (nachts wenig los)' }}</p><small class="muted">In der Kasse: {{ euro(item.till) }}, insgesamt {{ euro(item.earned) }}</small></div>
        <div class="box"><span class="muted">Leistung des Teams</span><p><b>{{ Math.round(item.performance * 100) }} %</b></p><small :class="sellers < item.sellersNeeded ? 'bad' : 'muted'">{{ sellers }} von {{ item.sellersNeeded }} Verkäufern</small></div>
      </div>
      <div class="box"><h3>Aufträge</h3><p v-if="!orders.length" class="muted">Gerade keine.</p><p v-for="o in orders" :key="o.id" class="row"><button class="link grow" @click="windowOpen = { kind: 'order', id: o.id }"><b>{{ o.name }}</b> · {{ amounts(o.need) }}</button>{{ euro(o.reward) }}</p></div>
      <div class="row">
        <span v-if="item.buildUntil" class="tag">Umbau auf Stufe {{ item.level + 1 }}, noch {{ span(item.buildUntil - now) }}</span>
        <button v-else-if="item.level < 8" class="btn primary" @click="act('POST', `/stores/${item.id}/upgrade`)">Ausbauen auf Stufe {{ item.level + 1 }} für {{ euro(item.upgradePrice) }}</button>
        <button class="btn" @click="show">Auf der Karte zeigen</button><button class="btn" style="margin-left: auto" @click="close">Verkaufen</button>
      </div>
      <p class="muted">Jede Stufe bringt 30 % mehr Regale und 30 % mehr Absatz. Während des Umbaus halbiert sich der Umsatz.</p>
    </template>
  </div>
</template>
