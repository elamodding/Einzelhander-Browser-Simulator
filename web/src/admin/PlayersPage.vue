<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'
import { dateTime, euro, num } from '../format'
import { call, say } from './call'

defineProps<{ admin: boolean }>()
const q = ref(''), sort = ref('seen'), page = ref(0), list = ref<{ total: number; rows: any[] }>({ total: 0, rows: [] }), one = ref<any>(null)
const load = async () => { list.value = await call('GET', `/players?q=${encodeURIComponent(q.value)}&sort=${sort.value}&page=${page.value}`) ?? list.value }
let timer = 0
watch(q, () => { page.value = 0; clearTimeout(timer); timer = window.setTimeout(load, 250) })
watch(sort, () => { page.value = 0; void load() })
watch(page, load)
onMounted(load)
const f = reactive({ amount: 0, xp: 0, hours: 24, reason: '', text: '', role: 'player', name: '' }), fresh = ref('')
async function show(id: number) { fresh.value = ''; const r = await call('GET', `/players/${id}`); if (!r) return; one.value = r; Object.assign(f, { amount: 0, xp: r.player.xp, reason: '', text: '', role: r.player.role, name: '' }); scrollTo({ top: 0 }) }
async function change(body: any, done: string) {
  const id = one.value.player.id, r = await call('POST', `/players/${id}`, body)
  if (!r) return
  say(done)
  if (body.action === 'delete') one.value = null; else { await show(id); if (r.password) fresh.value = r.password }
  await load()
}
const banned = (p: any) => p.banned_until && p.banned_until > Date.now()
const ROLES: Record<string, string> = { player: 'Spieler', moderator: 'Moderator', admin: 'Admin' }
</script>

<template>
  <div v-if="one" class="stack">
    <div class="row"><button class="btn" @click="one = null">← Alle Spieler</button><h2>{{ one.player.name }}</h2><span class="tag">{{ ROLES[one.player.role] }}</span><span v-if="one.player.leitstelle_id" class="tag">Leitstelle-Live-Konto {{ one.player.leitstelle_id }}</span><span v-if="banned(one.player)" class="tag bad">Gesperrt bis {{ one.player.banned_until > Date.now() + 1.5e12 ? 'auf Weiteres' : dateTime(one.player.banned_until) }}: {{ one.player.ban_reason }}</span></div>
    <p class="muted">Seit {{ dateTime(one.player.created_at) }}, zuletzt da {{ dateTime(one.player.seen_at) }} · Rang {{ one.player.rank }} · {{ euro(one.player.credits) }} · {{ one.state.stores.length }} Märkte, {{ one.state.warehouses.length }} Lager, {{ one.state.trucks.length }} Fahrzeuge, {{ one.state.staff.length }} Mitarbeiter</p>
    <p v-if="fresh" class="box">Neues Passwort: <b class="secret">{{ fresh }}</b><br><span class="muted">Es wird nur einmal angezeigt. Gib es dem Spieler persönlich weiter.</span></p>
    <div class="grid wide">
      <form class="box stack" @submit.prevent="change({ action: 'message', text: f.text }, 'Nachricht gesendet.')"><h3>Nachricht</h3><textarea v-model="f.text" class="input" maxlength="300" required aria-label="Nachricht" /><button class="btn">Senden</button></form>
      <form class="box stack" @submit.prevent="change({ action: 'ban', hours: f.hours, reason: f.reason }, 'Spieler gesperrt.')"><h3>Sperre</h3><select v-model.number="f.hours" class="input" aria-label="Dauer"><option :value="1">1 Stunde</option><option :value="24">1 Tag</option><option :value="168">1 Woche</option><option :value="720">30 Tage</option><option :value="1000000">Dauerhaft</option></select><input v-model="f.reason" class="input" maxlength="200" placeholder="Grund, den der Spieler sieht" aria-label="Grund" required><div class="row"><button class="btn">Sperren</button><button v-if="banned(one.player)" type="button" class="btn" @click="change({ action: 'ban', hours: 0 }, 'Sperre aufgehoben.')">Sperre aufheben</button></div></form>
      <template v-if="admin">
        <form class="box stack" @submit.prevent="change({ action: 'credits', amount: f.amount }, 'Guthaben geändert.')"><h3>Guthaben ändern</h3><input v-model.number="f.amount" class="input" type="number" step="1" aria-label="Betrag, negativ zieht ab"><small class="muted">Negativ zieht Geld ab.</small><button class="btn">Buchen</button></form>
        <form class="box stack" @submit.prevent="change({ action: 'xp', amount: f.xp }, 'Erfahrung geändert.')"><h3>Erfahrung setzen</h3><input v-model.number="f.xp" class="input" type="number" min="0" step="1" aria-label="Erfahrung"><button class="btn">Speichern</button></form>
        <form class="box stack" @submit.prevent="change({ action: 'role', role: f.role }, 'Rolle geändert.')"><h3>Rolle</h3><select v-model="f.role" class="input" aria-label="Rolle"><option v-for="(n, id) in ROLES" :key="id" :value="id">{{ n }}</option></select><small class="muted">Moderatoren dürfen Spieler sehen, anschreiben und sperren.</small><button class="btn">Speichern</button></form>
        <form class="box stack" @submit.prevent="change({ action: 'delete', name: f.name }, 'Konto gelöscht.')"><h3>Konto</h3><button v-if="one.player.hasPassword" type="button" class="btn" @click="change({ action: 'password' }, 'Neues Passwort gesetzt, alle Geräte sind abgemeldet.')">Passwort zurücksetzen</button><input v-model="f.name" class="input" placeholder="Spielername zur Bestätigung" aria-label="Spielername zur Bestätigung" required><button class="btn">Konto endgültig löschen</button></form>
      </template>
    </div>
    <div class="box scroll"><h3>Letzte Buchungen</h3><table class="table"><tbody><tr v-for="l in one.ledger" :key="l.id"><td class="muted">{{ dateTime(l.at) }}</td><td>{{ l.text }}</td><td class="num" :class="l.amount > 0 ? 'good' : 'bad'">{{ euro(l.amount) }}</td></tr></tbody></table></div>
  </div>
  <div v-else class="stack">
    <div class="row"><input v-model="q" class="input grow" type="search" placeholder="Spieler suchen" aria-label="Spieler suchen"><select v-model="sort" class="input" style="width: auto" aria-label="Sortierung"><option value="seen">Zuletzt da</option><option value="new">Neueste</option><option value="xp">Meiste Erfahrung</option><option value="credits">Meistes Geld</option></select></div>
    <div class="scroll"><table class="table"><thead><tr><th>Name</th><th>Rolle</th><th class="num">Rang</th><th class="num">Märkte</th><th class="num">Guthaben</th><th>Zuletzt da</th></tr></thead><tbody><tr v-for="p in list.rows" :key="p.id"><td><button class="link" @click="show(p.id)"><b>{{ p.name }}</b></button> <span v-if="p.online" class="good">● online</span> <span v-if="banned(p)" class="tag bad">gesperrt</span></td><td>{{ ROLES[p.role] }}</td><td class="num">{{ p.rank }}</td><td class="num">{{ p.stores }}</td><td class="num">{{ euro(p.credits) }}</td><td>{{ dateTime(p.seen_at) }}</td></tr></tbody></table></div>
    <div class="row"><span class="grow muted">{{ num(list.total) }} Spieler</span><button class="btn" :disabled="!page" @click="page--">Zurück</button><button class="btn" :disabled="(page + 1) * 50 >= list.total" @click="page++">Weiter</button></div>
  </div>
</template>

<style scoped>.wide { grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr)); } .secret { font-family: monospace; font-size: 18px; user-select: all; }</style>
