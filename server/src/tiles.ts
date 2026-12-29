import { openSync, readSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { config } from './config.ts'

/** Die Karte liegt fertig im Spiel (data/karte.bin oder KARTE, siehe tools/karte/karte.mjs). Kein Kartendienst, kein Internet. */
const file = openSync(config.mapFile, 'r')
function read(at: number, length: number) {
  const data = Buffer.alloc(length)
  readSync(file, data, 0, length, at)
  return data
}
const headLength = read(0, 4).readUInt32LE(), start = 4 + headLength
const index: Record<string, [number, number]> = JSON.parse(gunzipSync(read(4, headLength)).toString())

/** Eine Kachel „z/x/y“ oder „orte“, fertig mit gzip gepackt. */
export function tile(key: string): Buffer | null {
  const hit = Object.hasOwn(index, key) ? index[key] : undefined
  return hit ? read(start + hit[0], hit[1]) : null
}
