<script setup lang="ts">
import { euro, num } from '../format'
import { act, state } from '../game'
</script>

<template>
  <div class="stack">
    <template v-for="(name, key) in { heute: 'Heute', erfolge: 'Erfolge' }" :key="key">
      <h3>{{ name }}</h3>
      <div v-for="g in state!.goals[key]" :key="g.id" class="box row">
        <div class="grow"><b>{{ g.name }}</b><div class="bar"><div :style="{ width: `${g.stand / g.ziel * 100}%` }" /></div><small class="muted">{{ num(g.stand) }} von {{ num(g.ziel) }} · {{ euro(g.geld) }} und {{ num(g.xp) }} Erfahrung</small></div>
        <span v-if="g.abgeholt" class="good">Abgeholt ✓</span><button v-else class="btn" :class="{ primary: g.stand >= g.ziel }" :disabled="g.stand < g.ziel" @click="act('POST', '/goals/claim', { id: g.id })">Abholen</button>
      </div>
    </template>
    <p class="muted">Die Tagesziele wechseln um Mitternacht.</p>
  </div>
</template>
