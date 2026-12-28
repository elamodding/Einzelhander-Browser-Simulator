<script setup lang="ts">
import { reactive, ref } from 'vue'
import { request } from '../api'
import { num } from '../format'
import { enter, leaveReason } from '../game'
import type { Config } from '../App.vue'

const props = defineProps<{ config: Config | null }>()
const mode = ref<'login' | 'register' | 'game' | 'lokal'>(props.config?.lokal ? 'lokal' : props.config?.game ? 'game' : 'login'), form = reactive({ name: props.config?.lokal?.name ?? '', password: '' }), error = ref(''), busy = ref(false)
async function send() {
  busy.value = true
  error.value = ''
  try {
    await request('POST', { login: '/auth/login', register: '/auth/register', game: '/auth/leitstelle', lokal: '/auth/lokal' }[mode.value], form)
    leaveReason.value = ''
    await enter()
  } catch (e) { error.value = (e as Error).message }
  busy.value = false
}
</script>

<template>
  <div class="page">
    <section class="intro">
      <img src="/favicon.svg" alt="" width="64" height="64">
      <h1>EINZELHANDEL<span>LIVE</span></h1>
      <p class="lead">Baue deine Supermarktkette in Sachsen auf.</p>
      <ul>
        <li><b>{{ num(config?.numbers.markets ?? 0) }} echte Märkte</b> von Plauen bis Görlitz</li>
        <li><b>Aufträge</b> annehmen und LKW über echte Straßen schicken</li>
        <li><b>Lager</b> ausbauen und in Großlagern Nachschub holen</li>
        <li><b>Mitarbeiter</b> schulen, vom Verkäufer bis zum Bezirksleiter</li>
      </ul>
    </section>
    <form class="box stack" @submit.prevent="send">
      <h2 v-if="mode === 'lokal'">{{ config?.lokal?.name ? 'Weiterspielen' : 'Neues Spiel' }}</h2>
      <div v-else class="tabs">
        <button v-if="config?.game" type="button" :aria-pressed="mode === 'game'" @click="mode = 'game'">Leitstelle-Live-Konto</button>
        <button type="button" :aria-pressed="mode === 'login'" @click="mode = 'login'">Anmelden</button>
        <button v-if="config?.registration" type="button" :aria-pressed="mode === 'register'" @click="mode = 'register'">Neu hier</button>
      </div>
      <p v-if="leaveReason || config?.maintenance" class="bad">{{ leaveReason || config?.maintenance }}</p>
      <p v-if="mode === 'game'" class="muted">Melde dich mit Namen und Passwort aus Leitstelle-Live an. Dein Spielstand dort bleibt unberührt.</p>
      <label class="field">{{ mode === 'game' ? 'Spielername oder E-Mail-Adresse' : 'Spielername' }}<input v-model="form.name" class="input" autocomplete="username" required maxlength="200"></label>
      <label v-if="mode !== 'lokal'" class="field">Passwort<input v-model="form.password" class="input" type="password" :autocomplete="mode === 'register' ? 'new-password' : 'current-password'" required :minlength="mode === 'register' ? 10 : 1" maxlength="200"></label>
      <p v-if="mode === 'register'" class="muted">Mindestens 10 Zeichen. Eine E-Mail-Adresse brauchst du nicht, merke dir das Passwort also gut.</p>
      <p v-if="mode === 'lokal'" class="muted">Das Spiel läuft nur auf diesem Rechner, ein Passwort brauchst du nicht. Ein anderer Name beginnt einen eigenen Spielstand.</p>
      <p v-if="error" class="bad" role="alert">{{ error }}</p>
      <button class="btn primary" :disabled="busy">{{ mode === 'lokal' ? 'Losspielen' : mode === 'register' ? 'Konto anlegen und losspielen' : 'Anmelden' }}</button>
    </form>
    <footer class="muted">
      <a v-if="config && !config.lokal" :href="config.gameUrl">Leitstelle-Live</a>
      <a v-if="config?.imprint" :href="config.imprint">Impressum</a>
      <a v-if="config?.privacy" :href="config.privacy">Datenschutz</a>
      <span>Kartendaten © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap-Mitwirkende</a></span>
      <span v-if="config">Version {{ config.version }}</span>
    </footer>
  </div>
</template>

<style scoped>
.page { min-height: 100%; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(330px, 100%), 430px)); gap: 40px 70px; justify-content: center; align-content: center; padding: 30px 20px; }
.intro { align-self: center; } h1 { font-size: 46px; margin: 14px 0 16px; } h1 span { background: var(--red); padding: 0 8px; margin-left: 6px; } .lead { font-size: 20px; } ul { padding-left: 18px; line-height: 1.9; }
form { align-self: center; padding: 16px 18px 20px; } footer { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 13px; }
@media (max-width: 480px) { h1 { font-size: 34px; } }
</style>
