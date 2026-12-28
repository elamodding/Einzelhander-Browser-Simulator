<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { dateTime } from '../format'
import { call } from './call'

const rows = ref<any[]>([]), page = ref(0), backups = ref<{ name: string; size: number }[]>([])
const load = async () => { rows.value = await call('GET', `/audit?page=${page.value}`) ?? rows.value }
const loadBackups = async () => { backups.value = await call('GET', '/backups') ?? backups.value }
async function backup() { if (await call('POST', '/backups', {}, 'Sicherung angelegt.')) await Promise.all([load(), loadBackups()]) }
watch(page, load)
onMounted(() => Promise.all([load(), loadBackups()]))
</script>

<template>
  <div class="stack">
    <div class="box stack"><div class="row"><h3 class="grow">Sicherungen</h3><button class="btn" @click="backup">Jetzt sichern</button></div><p class="muted">Jeden Tag entsteht eine Sicherung von selbst, die letzten 14 bleiben. Zurückspielen geht auf dem Server mit <code>einzelhandel-live restore NAME</code>.</p><p v-for="b in backups" :key="b.name" class="row"><code class="grow">{{ b.name }}</code>{{ (b.size / 1e6).toFixed(1).replace('.', ',') }} MB</p></div>
    <div class="scroll"><table class="table"><thead><tr><th>Zeit</th><th>Wer</th><th>Was</th><th>Einzelheiten</th></tr></thead><tbody><tr v-for="r in rows" :key="r.id"><td>{{ dateTime(r.at) }}</td><td>{{ r.user_name }}</td><td>{{ r.action }}</td><td>{{ r.detail }}</td></tr></tbody></table></div>
    <div class="row"><button class="btn" :disabled="!page" @click="page--">Neuere</button><button class="btn" :disabled="rows.length < 100" @click="page++">Ältere</button></div>
  </div>
</template>
