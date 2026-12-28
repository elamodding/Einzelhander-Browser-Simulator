const number = new Intl.NumberFormat('de-DE')
const time = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' })
const full = new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' })
export const num = (v: number) => number.format(v)
export const euro = (v: number) => `${number.format(Math.round(v))} €`
export const clock = (at: number) => time.format(at)
export const dateTime = (at: number) => full.format(at)
/** Restzeit als 4:05 oder 1:02:30. */
export function span(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`
}
export const km = (meters: number) => `${(meters / 1000).toLocaleString('de-DE', { maximumFractionDigits: meters < 10_000 ? 1 : 0 })} km`
