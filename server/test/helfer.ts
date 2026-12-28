import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after } from 'node:test'

/** Jede Testdatei bekommt eine eigene leere Datenbank. Vor allen anderen Modulen laden. */
const dir = mkdtempSync(join(tmpdir(), 'einzelhandel-test-'))
process.env.DATA_DIR = dir
process.env.BASE_URL = 'http://spiel.test'
after(() => rmSync(dir, { recursive: true, force: true }))

const real = Date.now
let shift = 0
Date.now = () => real() + shift
/** Stellt die Uhr des Spiels vor. */
export const forward = (seconds: number) => { shift += seconds * 1000 }
