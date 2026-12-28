import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { config } from './config.ts'
import { all, get, run } from './db.ts'
import { ApiError } from './errors.ts'
import { inSaxony } from './geo.ts'

export type Klasse = 'trocken' | 'kuehl' | 'tk'
export interface Good { id: string; name: string; symbol: string; klasse: Klasse; einkauf: number; verkauf: number }
export interface TruckType { id: string; name: string; art: 'lkw' | 'pkw' | 'service'; paletten: number; klassen: Klasse[]; tempo: number; preis: number; kmKosten: number; rang: number }
export interface Template {
  id: string; name: string; text: string; art: 'nachschub' | 'ware' | 'abholung' | 'personal'; gewicht: number; rang: number; min: number; max: number
  waren: string[]; rolle: string; anzahl: number; lohn: number; xp: number; frist: number; arbeit: number
}
export interface Depot { id: string; name: string; lat: number; lon: number; waren: string[]; faktor: number }
export interface Season { id: string; name: string; von: string; bis: string; faktor: number; waren: string[] }
export interface Settings {
  registrierungOffen: boolean; startguthaben: number; fahrtfaktor: number; baufaktor: number; auftragSekunden: number; auftraegeGrund: number; auftraegeMax: number
  lohnfaktor: number; verkaufsfaktor: number; epfaktor: number; wartung: boolean; wartungText: string; impressumUrl: string; datenschutzUrl: string; autoUpdate: boolean
}
export interface Content { waren: Good[]; fahrzeuge: TruckType[]; auftraege: Template[]; grosslager: Depot[]; saison: Season[]; einstellungen: Settings }

// --- Feste Teile des Spiels
export interface Role { name: string; ort: 'markt' | 'lager'; preis: number; lohn: number; text: string; aufstieg: { zu: string; stufe: number }[] }
export const ROLES: Record<string, Role> = {
  verkaeufer: { name: 'Verkäufer', ort: 'markt', preis: 1500, lohn: 14, text: 'Räumt ein, kassiert und berät. Fehlen Verkäufer, sinkt der Umsatz.', aufstieg: [{ zu: 'stellvertreter', stufe: 5 }, { zu: 'vertretung', stufe: 3 }] },
  stellvertreter: { name: 'Stv. Filialleiter', ort: 'markt', preis: 6000, lohn: 19, text: 'Mehr Umsatz im Markt, je Stufe 1 % zusätzlich.', aufstieg: [{ zu: 'filialleiter', stufe: 5 }] },
  filialleiter: { name: 'Filialleiter', ort: 'markt', preis: 14000, lohn: 26, text: 'Deutlich mehr Umsatz im Markt, und die Kundschaft bleibt zufriedener.', aufstieg: [{ zu: 'bezirksleiter', stufe: 5 }] },
  bezirksleiter: { name: 'Bezirksleiter', ort: 'lager', preis: 45000, lohn: 38, text: 'Steigert den Umsatz aller Märkte, fährt zu Kontrollen und schaltet ab Stufe 3 die automatische Disposition frei.', aufstieg: [] },
  vertretung: { name: 'Vertretungskraft', ort: 'lager', preis: 3500, lohn: 16, text: 'Springt in Märkten ein, wenn jemand ausfällt. Fährt im Dienstwagen.', aufstieg: [] },
  fahrer: { name: 'Fahrer', ort: 'lager', preis: 4000, lohn: 18, text: 'Ohne Fahrer rollt kein LKW. Mit Erfahrung schneller am Ziel.', aufstieg: [] },
  wareneingang: { name: 'Mitarbeiter Warenannahme', ort: 'lager', preis: 3000, lohn: 15, text: 'Entlädt ankommende LKW schneller.', aufstieg: [{ zu: 'logistik', stufe: 3 }] },
  logistik: { name: 'Lager- und Logistikmitarbeiter', ort: 'lager', preis: 3200, lohn: 16, text: 'Kommissioniert und belädt LKW schneller.', aufstieg: [] },
  inventur: { name: 'Inventurhelfer', ort: 'lager', preis: 2500, lohn: 14, text: 'Zählt im Lager und in den Märkten.', aufstieg: [] },
  techniker: { name: 'Servicetechniker', ort: 'lager', preis: 7000, lohn: 22, text: 'Repariert Kühlung, Kassen und Automaten. Braucht einen Servicewagen.', aufstieg: [] },
}
export interface Department { name: string; text: string; preis: number; sekunden: number; start: number; klasse?: Klasse; je?: number }
export const DEPARTMENTS: Record<string, Department> = {
  trocken: { name: 'Trockenlager', text: '50 Paletten je Stufe', preis: 22000, sekunden: 240, start: 1, klasse: 'trocken', je: 50 },
  kuehl: { name: 'Kühllager', text: '25 Paletten je Stufe', preis: 32000, sekunden: 300, start: 1, klasse: 'kuehl', je: 25 },
  tk: { name: 'Tiefkühllager', text: '20 Paletten je Stufe', preis: 42000, sekunden: 360, start: 0, klasse: 'tk', je: 20 },
  wareneingang: { name: 'Warenannahme', text: 'Entladen 8 % schneller je Stufe', preis: 18000, sekunden: 240, start: 1 },
  kommission: { name: 'Kommissionierung', text: 'Beladen 8 % schneller je Stufe', preis: 18000, sekunden: 240, start: 1 },
  fuhrpark: { name: 'Fuhrpark', text: '4 Stellplätze je Stufe', preis: 24000, sekunden: 240, start: 1 },
  sozial: { name: 'Sozialräume', text: '8 Mitarbeiter je Stufe', preis: 14000, sekunden: 180, start: 1 },
}
export interface StoreKind { name: string; preis: number; regal: number; absatz: number; verkaeufer: number }
export const STORE_KINDS: Record<string, StoreKind> = {
  nahversorger: { name: 'Nahversorger', preis: 95000, regal: 14, absatz: 1.1, verkaeufer: 2 },
  bio: { name: 'Biomarkt', preis: 140000, regal: 16, absatz: 1.4, verkaeufer: 3 },
  discounter: { name: 'Discounter', preis: 175000, regal: 24, absatz: 2.1, verkaeufer: 4 },
  supermarkt: { name: 'Supermarkt', preis: 260000, regal: 34, absatz: 3, verkaeufer: 5 },
  grossflaeche: { name: 'Verbrauchermarkt', preis: 620000, regal: 72, absatz: 6.8, verkaeufer: 10 },
}
export const RANKS = ['Azubi', 'Krämer', 'Kaufmann', 'Marktbetreiber', 'Händler', 'Großhändler', 'Filialist', 'Regionalgröße', 'Handelsprofi', 'Logistikmeister',
  'Handelshaus', 'Marktführer', 'Handelsriese', 'Handelsmagnat', 'Sachsens Handelslegende'].map((name, i) => ({ name, xp: Math.round(120 * i ** 2.1 / 10) * 10 }))
export const rankOf = (xp: number) => RANKS.findLastIndex(r => xp >= r.xp) + 1

export interface Goal { id: string; name: string; zaehler: string; ziel: number; geld: number; xp: number }
export const DAILY: Goal[] = [
  { id: 'auftraege', name: '12 Aufträge erledigen', zaehler: 'auftraege', ziel: 12, geld: 9000, xp: 60 },
  { id: 'paletten', name: '40 Paletten ausliefern', zaehler: 'paletten', ziel: 40, geld: 8000, xp: 50 },
  { id: 'puenktlich', name: '8 Aufträge pünktlich abschließen', zaehler: 'puenktlich', ziel: 8, geld: 9000, xp: 60 },
  { id: 'grosslager', name: '4 Touren zum Großlager', zaehler: 'grosslager', ziel: 4, geld: 6000, xp: 40 },
  { id: 'kilometer', name: '300 Kilometer fahren', zaehler: 'kilometer', ziel: 300, geld: 7000, xp: 45 },
  { id: 'personal', name: '3 Personaleinsätze in Märkten', zaehler: 'personal', ziel: 3, geld: 7500, xp: 50 },
  { id: 'schulung', name: '2 Schulungen abschließen', zaehler: 'schulung', ziel: 2, geld: 6000, xp: 40 },
]
export const ACHIEVEMENTS: Goal[] = [
  { id: 'a1', name: 'Erste Lieferung', zaehler: 'auftraege', ziel: 1, geld: 5000, xp: 20 },
  { id: 'a2', name: 'Eingespielt: 100 Aufträge', zaehler: 'auftraege', ziel: 100, geld: 40000, xp: 200 },
  { id: 'a3', name: 'Dauerläufer: 1.000 Aufträge', zaehler: 'auftraege', ziel: 1000, geld: 300000, xp: 1500 },
  { id: 'p1', name: '500 Paletten ausgeliefert', zaehler: 'paletten', ziel: 500, geld: 50000, xp: 250 },
  { id: 'p2', name: '10.000 Paletten ausgeliefert', zaehler: 'paletten', ziel: 10000, geld: 600000, xp: 3000 },
  { id: 'k1', name: 'Einmal um die Erde: 40.000 km', zaehler: 'kilometer', ziel: 40000, geld: 400000, xp: 2000 },
  { id: 'm1', name: 'Kleine Kette: 5 Märkte', zaehler: 'maerkte', ziel: 5, geld: 100000, xp: 400 },
  { id: 'm2', name: 'Sachsenweit: 25 Märkte', zaehler: 'maerkte', ziel: 25, geld: 700000, xp: 3000 },
  { id: 's1', name: 'Personalentwickler: 25 Schulungen', zaehler: 'schulung', ziel: 25, geld: 80000, xp: 400 },
  { id: 'b1', name: 'Karriere gemacht: 5 Beförderungen', zaehler: 'befoerderung', ziel: 5, geld: 60000, xp: 300 },
]

// --- Bearbeitbare Teile: Felder beschreiben zugleich das Formular im Admin-Bereich und die Prüfung hier.
export interface Field { key: string; label: string; type: 'text' | 'long' | 'number' | 'bool' | 'choice' | 'multi' | 'url'; min?: number; max?: number; int?: boolean; options?: string[]; from?: 'waren' }
const n = (key: string, label: string, min: number, max: number, int = false): Field => ({ key, label, type: 'number', min, max, int })
const text = (key: string, label: string): Field => ({ key, label, type: 'text' })
const goods: Field = { key: 'waren', label: 'Waren', type: 'multi', from: 'waren' }
const KLASSEN = ['trocken', 'kuehl', 'tk']
export const FIELDS: Record<keyof Content, Field[]> = {
  waren: [text('name', 'Name'), text('symbol', 'Symbol'), { key: 'klasse', label: 'Lagerung', type: 'choice', options: KLASSEN }, n('einkauf', 'Einkauf je Palette (€)', 1, 1e5, true), n('verkauf', 'Verkauf je Palette (€)', 1, 1e5, true)],
  fahrzeuge: [text('name', 'Name'), { key: 'art', label: 'Art', type: 'choice', options: ['lkw', 'pkw', 'service'] }, n('paletten', 'Paletten', 0, 60, true), { key: 'klassen', label: 'Lagerung', type: 'multi', options: KLASSEN },
    n('tempo', 'Tempo (1 = LKW)', .3, 3), n('preis', 'Preis (€)', 0, 1e8, true), n('kmKosten', 'Kosten je km (€)', 0, 100), n('rang', 'Ab Rang', 1, RANKS.length, true)],
  auftraege: [text('name', 'Name'), { key: 'text', label: 'Beschreibung', type: 'long' }, { key: 'art', label: 'Art', type: 'choice', options: ['nachschub', 'ware', 'abholung', 'personal'] }, n('gewicht', 'Häufigkeit', 0, 100), n('rang', 'Ab Rang', 1, RANKS.length, true),
    n('min', 'Paletten mindestens', 0, 100, true), n('max', 'Paletten höchstens', 0, 100, true), goods, { key: 'rolle', label: 'Gebrauchtes Personal', type: 'choice', options: ['', 'vertretung', 'bezirksleiter', 'inventur', 'techniker'] },
    n('anzahl', 'Anzahl Personal', 0, 10, true), n('lohn', 'Vergütung (€)', 0, 1e6, true), n('xp', 'Erfahrung', 0, 1e4, true), n('frist', 'Frist in Minuten', 1, 1440, true), n('arbeit', 'Arbeitszeit in Sekunden', 1, 7200, true)],
  grosslager: [text('name', 'Name'), n('lat', 'Breite', 50, 52), n('lon', 'Länge', 11, 16), goods, n('faktor', 'Preisfaktor', .1, 10)],
  saison: [text('name', 'Name'), text('von', 'Von (MM-TT)'), text('bis', 'Bis (MM-TT)'), n('faktor', 'Absatzfaktor', .1, 10), goods],
  einstellungen: [{ key: 'registrierungOffen', label: 'Registrierung offen', type: 'bool' }, n('startguthaben', 'Startguthaben (€)', 0, 1e9, true), n('fahrtfaktor', 'Fahrten so oft schneller als echt', .1, 100), n('baufaktor', 'Bauzeiten (kleiner = schneller)', .01, 100),
    n('auftragSekunden', 'Sekunden zwischen Aufträgen', 5, 3600, true), n('auftraegeGrund', 'Offene Aufträge ohne Märkte', 1, 100, true), n('auftraegeMax', 'Offene Aufträge höchstens', 1, 200, true), n('lohnfaktor', 'Faktor Vergütung', 0, 100),
    n('verkaufsfaktor', 'Faktor Marktumsatz', 0, 100), n('epfaktor', 'Faktor Erfahrung', 0, 100), { key: 'autoUpdate', label: 'Updates nachts von selbst einspielen (nur Server)', type: 'bool' }, { key: 'wartung', label: 'Wartungsmodus (nur das Team kommt hinein)', type: 'bool' }, { key: 'wartungText', label: 'Text im Wartungsmodus', type: 'long' },
    { key: 'impressumUrl', label: 'Adresse Impressum', type: 'url' }, { key: 'datenschutzUrl', label: 'Adresse Datenschutz', type: 'url' }],
}
export const defaults: Content = JSON.parse(readFileSync(join(config.root, 'data/inhalte.json'), 'utf8'))
export let content: Content = defaults
export let goodsById = new Map<string, Good>()
export let typesById = new Map<string, TruckType>()
export let templatesById = new Map<string, Template>()
export let contentVersion = 0

export function loadContent() {
  const next = structuredClone(defaults)
  for (const row of all('SELECT key, value FROM content')) {
    const key = row.key as keyof Content, value = JSON.parse(row.value)
    // Neue Einstellungen und Waren aus einem Update kommen dazu, auch wenn das Team die Liste schon geändert hat.
    if (key === 'einstellungen') next.einstellungen = { ...next.einstellungen, ...value }
    else if (key === 'waren') next.waren = next.waren.map(g => value.find((v: Good) => v.id === g.id) ?? g)
    else if (key in next) (next as any)[key] = value
  }
  content = next
  goodsById = new Map(next.waren.map(g => [g.id, g]))
  typesById = new Map(next.fahrzeuge.map(t => [t.id, t]))
  templatesById = new Map(next.auftraege.map(t => [t.id, t]))
  contentVersion++
}
loadContent()

function check(fields: Field[], input: any, where: string) {
  const out: any = {}
  for (const f of fields) {
    const v = input?.[f.key], bad = (why: string) => { throw new ApiError(400, `${where}, ${f.label}: ${why}`) }
    const options = f.from ? defaults[f.from].map(g => g.id) : f.options ?? []
    if (f.type === 'number') {
      if (typeof v !== 'number' || !Number.isFinite(v)) bad('Bitte eine Zahl eingeben.')
      if (v < f.min! || v > f.max!) bad(`Erlaubt sind ${f.min} bis ${f.max}.`)
      if (f.int && !Number.isInteger(v)) bad('Bitte eine ganze Zahl eingeben.')
    } else if (f.type === 'bool') { if (typeof v !== 'boolean') bad('Ungültiger Wert.') }
    else if (f.type === 'choice') { if (!options.includes(v)) bad('Ungültige Auswahl.') }
    else if (f.type === 'multi') { if (!Array.isArray(v) || v.some(x => !options.includes(x))) bad('Ungültige Auswahl.') }
    else if (typeof v !== 'string' || v.length > (f.type === 'long' ? 500 : 200)) bad('Text fehlt oder ist zu lang.')
    else if (f.type === 'text' && !v.trim()) bad('Bitte ausfüllen.')
    else if (f.type === 'url' && v && !/^(https:\/\/|\/)[^\s]*$/.test(v)) bad('Die Adresse muss mit https:// beginnen.')
    out[f.key] = v
  }
  return out
}

/** Prüft und speichert eine ganze Liste oder die Einstellungen. */
export function saveContent(key: string, input: any) {
  if (!Object.hasOwn(FIELDS, key)) throw new ApiError(404, 'Diesen Inhalt gibt es nicht.')
  const k = key as keyof Content
  let value: any
  if (k === 'einstellungen') value = check(FIELDS[k], input, 'Einstellungen')
  else {
    if (!Array.isArray(input) || !input.length || input.length > 300) throw new ApiError(400, 'Die Liste braucht 1 bis 300 Einträge.')
    const ids = new Set<string>()
    value = input.map((row: any) => {
      if (typeof row?.id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(row.id)) throw new ApiError(400, 'Kennungen bestehen aus Kleinbuchstaben, Ziffern und Bindestrich.')
      if (ids.has(row.id)) throw new ApiError(400, `Die Kennung ${row.id} gibt es doppelt.`)
      ids.add(row.id)
      return { id: row.id, ...check(FIELDS[k], row, row.name || row.id) }
    })
    if (k === 'waren' && (ids.size !== defaults.waren.length || defaults.waren.some(g => !ids.has(g.id)))) throw new ApiError(400, 'Waren lassen sich ändern, aber nicht hinzufügen oder löschen.')
    if (k === 'fahrzeuge') for (const r of all('SELECT DISTINCT type FROM trucks')) if (!ids.has(r.type)) throw new ApiError(400, `Spieler besitzen noch Fahrzeuge vom Typ ${typesById.get(r.type)?.name ?? r.type}. Der Typ kann nicht gelöscht werden.`)
    if (k === 'fahrzeuge') for (const t of value as TruckType[]) if (t.art === 'lkw' && (!t.paletten || !t.klassen.length)) throw new ApiError(400, `${t.name}: Ein LKW braucht Paletten und Lagerung.`)
    if (k === 'auftraege') {
      if (!value.some((t: Template) => t.art === 'nachschub')) throw new ApiError(400, 'Mindestens ein Auftrag der Art „nachschub“ muss bleiben.')
      for (const t of value as Template[]) {
        if (t.art === 'personal' ? !t.rolle || !t.anzahl : t.min < 1) throw new ApiError(400, `${t.name}: Es fehlt, was gebraucht wird (Personal oder Paletten).`)
        if (t.max < t.min) throw new ApiError(400, `${t.name}: „höchstens“ ist kleiner als „mindestens“.`)
      }
    }
    if (k === 'grosslager') for (const d of value as Depot[]) if (!inSaxony(d.lat, d.lon) || !d.waren.length) throw new ApiError(400, `${d.name}: Der Ort muss in Sachsen liegen und Waren führen.`)
    if (k === 'saison') for (const s of value as Season[]) if (![s.von, s.bis].every(d => /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d)) || s.von > s.bis) throw new ApiError(400, `${s.name}: Zeitraum als MM-TT angeben, innerhalb eines Jahres.`)
  }
  run('INSERT INTO content(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value))
  loadContent()
}
export function resetContent(key: string) { run('DELETE FROM content WHERE key = ?', key); loadContent() }
export const isEdited = (key: string) => !!get('SELECT 1 AS x FROM content WHERE key = ?', key)

const berlin = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', dateStyle: 'short' })
/** Tag in deutscher Ortszeit, JJJJ-MM-TT. */
export const today = (at = Date.now()) => berlin.format(at)
export const seasonNow = (at = Date.now()): Season | undefined => { const d = today(at).slice(5); return content.saison.find(s => s.von <= d && d <= s.bis) }

export function hash(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13
  return h >>> 0
}
/** Einkaufspreis je Palette. Er schwankt von Tag zu Tag um bis zu 12 %, für alle Spieler gleich. */
export function depotPrice(depot: Depot, good: Good) {
  const swing = .88 + hash(`${today()}|${depot.id}|${good.id}`) % 2401 / 10000
  return Math.round(good.einkauf * depot.faktor * swing)
}
