import { join } from 'node:path'
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite'
import { config } from './config.ts'

export type Row = Record<string, any>

/** Jede Änderung am Schema kommt als neuer Eintrag ans Ende. Vorhandene Einträge bleiben, wie sie sind. */
const MIGRATIONS = [`
CREATE TABLE users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE, password TEXT, role TEXT NOT NULL DEFAULT 'player',
  leitstelle_id INTEGER UNIQUE, credits INTEGER NOT NULL DEFAULT 0, xp INTEGER NOT NULL DEFAULT 0,
  banned_until INTEGER, ban_reason TEXT, created_at INTEGER NOT NULL, seen_at INTEGER NOT NULL, next_order_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE sessions (hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, expires_at INTEGER NOT NULL) WITHOUT ROWID;
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE warehouses (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, name TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL,
  departments TEXT NOT NULL, stock TEXT NOT NULL, building TEXT, build_until INTEGER, counted_at INTEGER NOT NULL, auto INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX warehouses_user ON warehouses(user_id);
CREATE INDEX warehouses_build ON warehouses(build_until) WHERE build_until IS NOT NULL;
CREATE TABLE stores (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, market_id TEXT NOT NULL, level INTEGER NOT NULL DEFAULT 1,
  shelf REAL NOT NULL, till REAL NOT NULL DEFAULT 0, earned REAL NOT NULL DEFAULT 0, mood REAL NOT NULL DEFAULT 75, paid INTEGER NOT NULL,
  build_until INTEGER, UNIQUE(user_id, market_id)
);
CREATE INDEX stores_build ON stores(build_until) WHERE build_until IS NOT NULL;
CREATE TABLE staff (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, role TEXT NOT NULL, name TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1, xp INTEGER NOT NULL DEFAULT 0, store_id INTEGER REFERENCES stores ON DELETE CASCADE,
  warehouse_id INTEGER REFERENCES warehouses ON DELETE CASCADE, truck_id INTEGER, task TEXT, busy_until INTEGER
);
CREATE INDEX staff_user ON staff(user_id);
CREATE INDEX staff_busy ON staff(busy_until) WHERE busy_until IS NOT NULL;
CREATE TABLE orders (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, store_id INTEGER NOT NULL REFERENCES stores ON DELETE CASCADE,
  template TEXT NOT NULL, need TEXT NOT NULL, done TEXT NOT NULL, reward INTEGER NOT NULL, xp INTEGER NOT NULL, created_at INTEGER NOT NULL,
  due_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
CREATE INDEX orders_user ON orders(user_id);
CREATE INDEX orders_store ON orders(store_id);
CREATE INDEX orders_expires ON orders(expires_at);
CREATE TABLE trucks (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, warehouse_id INTEGER NOT NULL REFERENCES warehouses ON DELETE CASCADE,
  type TEXT NOT NULL, name TEXT NOT NULL, wear REAL NOT NULL DEFAULT 0, meters INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'frei',
  order_id INTEGER, store_id INTEGER, depot_id TEXT, cargo TEXT, started_at INTEGER, until INTEGER, path TEXT, trip_meters INTEGER
);
CREATE INDEX trucks_user ON trucks(user_id);
CREATE INDEX trucks_until ON trucks(until) WHERE until IS NOT NULL;
CREATE TABLE ledger (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, at INTEGER NOT NULL, amount INTEGER NOT NULL, text TEXT NOT NULL);
CREATE INDEX ledger_user ON ledger(user_id, id);
CREATE TABLE messages (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, at INTEGER NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL);
CREATE INDEX messages_user ON messages(user_id, id);
CREATE TABLE counters (user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, day TEXT NOT NULL, key TEXT NOT NULL, value INTEGER NOT NULL, PRIMARY KEY(user_id, day, key)) WITHOUT ROWID;
CREATE TABLE claims (user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, day TEXT NOT NULL, key TEXT NOT NULL, PRIMARY KEY(user_id, day, key)) WITHOUT ROWID;
CREATE TABLE content (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE market_edits (id TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE events (id INTEGER PRIMARY KEY, name TEXT NOT NULL, text TEXT NOT NULL, factor REAL NOT NULL, starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL);
CREATE TABLE audit (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, user_name TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL);
`]

export const db = new DatabaseSync(join(config.dataDir, 'einzelhandel.db'))
db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')

const statements = new Map<string, StatementSync>()
function prepare(sql: string) {
  let s = statements.get(sql)
  if (!s) statements.set(sql, s = db.prepare(sql))
  return s
}
export const all = (sql: string, ...p: SQLInputValue[]) => prepare(sql).all(...p) as Row[]
export const get = (sql: string, ...p: SQLInputValue[]) => prepare(sql).get(...p) as Row | undefined
export const run = (sql: string, ...p: SQLInputValue[]) => prepare(sql).run(...p)
export const insert = (sql: string, ...p: SQLInputValue[]) => Number(prepare(sql).run(...p).lastInsertRowid)

let depth = 0
let after: (() => void)[] = []
/** Alles oder nichts. Verschachtelte Aufrufe gehören zur äußeren Transaktion. */
export function tx<T>(fn: () => T): T {
  if (depth) return fn()
  db.exec('BEGIN IMMEDIATE')
  depth++
  try {
    const result = fn()
    db.exec('COMMIT')
    const done = after
    after = []
    depth--
    for (const f of done) f()
    return result
  } catch (e) {
    after = []
    depth--
    if (db.isTransaction) db.exec('ROLLBACK')
    throw e
  }
}
/** Läuft erst, wenn die Änderung wirklich gespeichert ist. */
export const afterCommit = (fn: () => void) => { if (depth) after.push(fn); else fn() }

const version = Number(get('PRAGMA user_version')!.user_version)
if (version > MIGRATIONS.length) throw new Error('Die Datenbank gehört zu einer neueren Version des Spiels.')
for (let i = version; i < MIGRATIONS.length; i++) tx(() => { db.exec(MIGRATIONS[i]!); db.exec(`PRAGMA user_version = ${i + 1}`) })
