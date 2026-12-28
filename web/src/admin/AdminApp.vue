<script setup lang="ts">
import { computed, onMounted, reactive, ref, type Component } from 'vue'
import { request, RequestError } from '../api'
import { call, note } from './call'
import AuditPage from './AuditPage.vue'
import ContentPage from './ContentPage.vue'
import DashboardPage from './DashboardPage.vue'
import EventsPage from './EventsPage.vue'
import MarketsPage from './MarketsPage.vue'
import PlayersPage from './PlayersPage.vue'
import UpdatesPage from './UpdatesPage.vue'

const phase = ref<'load' | 'login' | 'denied' | 'in'>('load'), form = reactive({ name: '', password: '' }), error = ref(''), isAdmin = ref(false)
const PAGES: { id: string; name: string; view: Component; admin?: boolean }[] = [
  { id: 'uebersicht', name: 'Übersicht', view: DashboardPage }, { id: 'spieler', name: 'Spieler', view: PlayersPage }, { id: 'maerkte', name: 'Märkte', view: MarketsPage, admin: true },
  { id: 'inhalte', name: 'Inhalte und Einstellungen', view: ContentPage, admin: true }, { id: 'events', name: 'Events', view: EventsPage, admin: true }, { id: 'updates', name: 'Updates', view: UpdatesPage, admin: true }, { id: 'protokoll', name: 'Protokoll und Sicherungen', view: AuditPage, admin: true },
]
const pages = computed(() => PAGES.filter(p => !p.admin || isAdmin.value)), fromUrl = () => location.pathname.split('/')[2] || 'uebersicht', page = ref(fromUrl())
const current = computed(() => pages.value.find(p => p.id === page.value) ?? pages.value[0]!)
const go = (id: string) => { page.value = id; history.pushState(null, '', `/admin/${id}`) }
addEventListener('popstate', () => { page.value = fromUrl() })
async function load() {
  try {
    await request('GET', '/admin/dashboard')
    // Das Team darf die Übersicht sehen, die Inhalte nur ein Admin.
    isAdmin.value = await request('GET', '/admin/events').then(() => true, () => false)
    phase.value = 'in'
    if (isAdmin.value) fresh.value = !!(await request('GET', '/admin/updates').catch(() => null))?.neu
  } catch (e) { phase.value = e instanceof RequestError && e.status === 403 ? 'denied' : 'login'; if (e instanceof RequestError && e.status !== 401) error.value = e.message }
}
async function login() { error.value = ''; try { await request('POST', '/auth/login', form); form.password = ''; await load() } catch (e) { error.value = (e as Error).message } }
async function logout() { await request('POST', '/auth/logout').catch(() => undefined); phase.value = 'login' }
const fresh = ref(false)
const message = ref('')
async function announce() { const r = await call<{ reached: number }>('POST', '/announce', { text: message.value }); if (r) { message.value = ''; note.text = `Durchsage an ${r.reached} Spieler gesendet.`; note.bad = false } }
onMounted(load)
</script>

<template>
  <p v-if="phase === 'load'" class="empty">Wird geladen …</p>
  <form v-else-if="phase !== 'in'" class="login box stack" @submit.prevent="login">
    <h1>Verwaltung</h1><p v-if="error" class="bad" role="alert">{{ error }}</p>
    <template v-if="phase === 'login'"><label class="field">Spielername<input v-model="form.name" class="input" autocomplete="username" required></label><label class="field">Passwort<input v-model="form.password" class="input" type="password" autocomplete="current-password" required></label><button class="btn primary">Anmelden</button><p class="muted">Mit einem Leitstelle-Live-Konto meldest du dich zuerst <a href="/">im Spiel</a> an.</p></template>
    <button v-else type="button" class="btn" @click="logout">Mit anderem Konto anmelden</button><a href="/">Zum Spiel</a>
  </form>
  <div v-else class="shell">
    <nav><strong>EINZELHANDEL<span>LIVE</span></strong><button v-for="p in pages" :key="p.id" :aria-current="p === current ? 'page' : undefined" @click="go(p.id)">{{ p.name }}<b v-if="p.id === 'updates' && fresh" class="new">neu</b></button><a href="/">Zum Spiel</a><button @click="logout">Abmelden</button></nav>
    <main><div class="row head"><h1 class="grow">{{ current.name }}</h1><form class="row" @submit.prevent="announce"><input v-model="message" class="input" maxlength="300" placeholder="Durchsage an alle, die online sind" aria-label="Durchsage" required><button class="btn">Senden</button></form></div><component :is="current.view" :admin="isAdmin" /></main>
  </div>
  <p v-if="note.text" class="note" :class="{ wrong: note.bad }" role="status">{{ note.text }}</p>
</template>

<style scoped>
.new { margin-left: 8px; padding: 0 6px; border-radius: 9px; background: var(--red); color: #fff; font-size: 12px; }
.login { width: min(380px, calc(100% - 24px)); margin: 12vh auto; padding: 20px; }
.shell { min-height: 100%; display: grid; grid-template-columns: 230px minmax(0, 1fr); } nav { display: flex; flex-direction: column; background: var(--s1); border-right: 1px solid var(--line); padding-bottom: 12px; } nav strong { padding: 14px 16px; font: 700 20px/1 var(--head); color: #fff; } nav span { margin-left: 4px; padding: 0 5px; background: var(--red); }
nav button, nav a { padding: 9px 16px; background: none; border: 0; border-left: 3px solid transparent; text-align: left; color: var(--muted); text-decoration: none; } nav button:hover, nav a:hover { background: var(--s2); color: #fff; } nav [aria-current] { border-color: var(--red); background: var(--s2); color: #fff; font-weight: 600; } nav a { margin-top: auto; }
main { padding: 16px 20px 40px; max-width: 1500px; } .head { margin-bottom: 14px; } .head .input { width: 300px; }
.note { position: fixed; z-index: 3000; right: 18px; bottom: 18px; max-width: min(460px, calc(100vw - 36px)); padding: 10px 14px; background: #17351e; border: 1px solid var(--work); border-radius: var(--radius); } .note.wrong { background: #4a1417; border-color: #8c2329; }
@media (max-width: 800px) { .shell { display: block; } nav { flex-direction: row; overflow-x: auto; padding: 0; } nav strong { display: none; } nav button, nav a { white-space: nowrap; border-left: 0; border-bottom: 3px solid transparent; } main { padding: 12px; } .head .input { width: 180px; } }
</style>
