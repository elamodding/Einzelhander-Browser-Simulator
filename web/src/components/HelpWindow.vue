<script setup lang="ts">
import { catalog } from '../game'
</script>

<template>
  <div class="stack">
    <div><h3>Der Ablauf</h3><p>Deine Märkte verkaufen Ware aus ihren Regalen, auch wenn du nicht da bist. Werden die Regale leer oder passiert etwas Besonderes, kommt ein Auftrag. Du schickst Fahrzeuge aus deinem Lager hin, sie fahren über echte Straßen, erledigen die Arbeit und kommen zurück.</p></div>
    <div><h3>Farben der Aufträge</h3><p>Rot: offen. Orange: es fehlt noch etwas. Gelb: alles unterwegs. Grün: jemand arbeitet vor Ort. Pünktlich gibt es den vollen Preis, danach 60 %. Nach der dreifachen Frist verfällt der Auftrag.</p></div>
    <div><h3>Lager auffüllen</h3><p>Tippe auf ein Großlager (blau, rund) und schicke einen LKW hin. Kühlware braucht ein Kühlfahrzeug und Platz im Kühllager, Tiefkühlware einen Tiefkühler und ein Tiefkühllager. Die Preise ändern sich täglich, ein Vergleich lohnt sich.</p></div>
    <div><h3>Personal</h3><p v-for="r in catalog!.rollen" :key="r.name"><b>{{ r.name }}:</b> {{ r.text }}<template v-if="r.aufstieg.length"> Aufstieg: {{ r.aufstieg.map(a => `${catalog!.rollen[a.zu]!.name} ab Stufe ${a.stufe}`).join(', ') }}.</template></p></div>
    <div><h3>Zufriedenheit</h3><p>Pünktliche Lieferungen heben sie, leere Regale und verfallene Aufträge senken sie. Zufriedene Kunden kaufen mehr. Verfällt etwas, während du weg bist, passiert nichts.</p></div>
    <div><h3>Öffnungszeiten und Saison</h3><p>Von 7 bis 22 Uhr läuft der Verkauf voll, nachts auf einem Viertel. Zu Ostern, in der Grillsaison oder in der Stollenzeit kaufen die Leute mehr.</p></div>
    <div><h3>Tasten</h3><p>Im Auftrag: <kbd>V</kbd> wählt passende Fahrzeuge aus, <kbd>Enter</kbd> schickt sie los und öffnet den nächsten Auftrag, <kbd>Esc</kbd> schließt das Fenster.</p></div>
    <p class="muted">Märkte und Straßen © OpenStreetMap-Mitwirkende (ODbL). Namen von Handelsketten stammen aus diesen Kartendaten. Das Spiel gehört zu keiner dieser Firmen.</p>
  </div>
</template>

<style scoped>kbd { padding: 0 6px; border: 1px solid var(--border); border-radius: 3px; background: var(--s3); font: inherit; }</style>
