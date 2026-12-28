<script setup lang="ts">
import { reactive } from 'vue'
import { request } from '../api'
import { leave, state, toast } from '../game'

const form = reactive({ old: '', password: '' }), gone = reactive({ name: '', password: '' })
async function change() { try { await request('POST', '/me/password', form); Object.assign(form, { old: '', password: '' }); toast('gut', 'Dein Passwort ist geändert. Andere Geräte sind abgemeldet.') } catch (e) { toast('schlecht', (e as Error).message) } }
async function remove() { if (!confirm('Konto und Spielstand endgültig löschen?')) return; try { await request('POST', '/me/delete', gone); leave('Dein Konto ist gelöscht.') } catch (e) { toast('schlecht', (e as Error).message) } }
</script>

<template>
  <div class="stack">
    <p v-if="state!.me.linked">Du meldest dich mit deinem Konto von Leitstelle-Live an. Name und Passwort änderst du dort.</p>
    <form v-else class="box stack" @submit.prevent="change"><h3>Passwort ändern</h3><label class="field">Bisheriges Passwort<input v-model="form.old" class="input" type="password" autocomplete="current-password" required></label><label class="field">Neues Passwort (mindestens 10 Zeichen)<input v-model="form.password" class="input" type="password" autocomplete="new-password" minlength="10" required></label><button class="btn">Ändern</button></form>
    <form class="box stack" @submit.prevent="remove"><h3>Konto löschen</h3><p class="muted">Löscht deinen Spielstand hier sofort und endgültig.{{ state!.me.linked ? ' Dein Konto bei Leitstelle-Live bleibt.' : '' }}</p><label class="field">Zur Bestätigung dein Spielername<input v-model="gone.name" class="input" autocomplete="off" required></label><label v-if="!state!.me.linked" class="field">Passwort<input v-model="gone.password" class="input" type="password" autocomplete="current-password" required></label><button class="btn">Endgültig löschen</button></form>
  </div>
</template>
