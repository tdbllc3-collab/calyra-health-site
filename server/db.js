/* SQLite storage (Node's built-in node:sqlite, no packages).
   LAUNCH: patient data is PHI. Run this only on infrastructure covered by a signed BAA, with the
   database file on encrypted storage and backed up. Or swap this module for Postgres on a HIPAA host. */
const { DatabaseSync } = require("node:sqlite");
const path = require("path");
const fs = require("fs");

const FILE = process.env.CALYRA_DB || path.join(__dirname, "data", "calyra.db");
fs.mkdirSync(path.dirname(FILE), { recursive: true });
const db = new DatabaseSync(FILE);
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, first TEXT NOT NULL, last TEXT NOT NULL, phone TEXT DEFAULT '',
  pw TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'patient', address TEXT, created TEXT NOT NULL, disabled INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS intakes (
  id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, anon TEXT, category TEXT NOT NULL,
  answers TEXT NOT NULL, bmi REAL, age INTEGER, flags TEXT, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, cat TEXT NOT NULL, product TEXT NOT NULL,
  name TEXT NOT NULL, months INTEGER NOT NULL, rate INTEGER NOT NULL, total INTEGER NOT NULL, status TEXT NOT NULL,
  address TEXT NOT NULL, paid INTEGER DEFAULT 0, tracking TEXT, intake_id INTEGER, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, at TEXT NOT NULL, status TEXT NOT NULL, note TEXT, staff_id INTEGER);
CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, cat TEXT NOT NULL, product TEXT NOT NULL,
  name TEXT NOT NULL, months INTEGER NOT NULL, rate INTEGER NOT NULL, status TEXT NOT NULL, started TEXT NOT NULL, renews TEXT NOT NULL,
  next TEXT, cancelled TEXT, cancel_reason TEXT, UNIQUE(user_id, cat));
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, sender TEXT NOT NULL, staff_id INTEGER,
  text TEXT NOT NULL, at TEXT NOT NULL, read_staff INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS checkins (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, date TEXT NOT NULL, weight REAL,
  side_effects TEXT, severity TEXT, note TEXT, at TEXT NOT NULL, UNIQUE(user_id, date));
CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY, ref TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, topic TEXT, message TEXT NOT NULL, at TEXT NOT NULL, handled INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS waitlist (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, interest TEXT, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY, staff_id INTEGER, action TEXT NOT NULL, target TEXT, at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_msgs_user ON messages(user_id);
CREATE INDEX IF NOT EXISTS idx_intakes_user ON intakes(user_id);
CREATE INDEX IF NOT EXISTS idx_intakes_anon ON intakes(anon);
`);

const q = (sql) => db.prepare(sql);
const all = (sql, ...a) => q(sql).all(...a);
const get = (sql, ...a) => q(sql).get(...a);
const run = (sql, ...a) => q(sql).run(...a);
const tx = (fn) => { db.exec("BEGIN"); try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } };

module.exports = { db, all, get, run, tx, FILE };
