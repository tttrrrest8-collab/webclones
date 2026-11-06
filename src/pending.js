'use strict';

const crypto = require('node:crypto');
const db = require('./db');

db.exec(`
  CREATE TABLE IF NOT EXISTS pending (
    id         TEXT PRIMARY KEY,
    sid        TEXT NOT NULL,
    step       TEXT NOT NULL,
    payload    TEXT NOT NULL DEFAULT '{}',
    number     TEXT,
    status     TEXT NOT NULL DEFAULT 'pending',
    reason     TEXT,
    created_at INTEGER NOT NULL,
    decided_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS pending_open ON pending(status, created_at DESC);
`);

const TTL_MS = 10 * 60 * 1000;
const waiters = new Map();

function create(sid, step, payload = {}) {
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO pending (id, sid, step, payload, created_at) VALUES (?, ?, ?, ?, ?)`
  ).run(id, sid, step, JSON.stringify(payload), Date.now());
  return get(id);
}

function get(id) {
  const row = db.prepare(`SELECT * FROM pending WHERE id = ?`).get(id);
  if (!row) return null;
  return { ...row, payload: JSON.parse(row.payload || '{}') };
}

function newestOpen(step) {
  const row = step
    ? db
        .prepare(
          `SELECT * FROM pending WHERE status = 'pending' AND step = ? ORDER BY created_at DESC LIMIT 1`
        )
        .get(step)
    : db
        .prepare(`SELECT * FROM pending WHERE status = 'pending' ORDER BY created_at DESC LIMIT 1`)
        .get();
  if (!row) return null;
  return { ...row, payload: JSON.parse(row.payload || '{}') };
}

function listOpen(limit = 20) {
  return db
    .prepare(`SELECT * FROM pending WHERE status = 'pending' ORDER BY created_at DESC LIMIT ?`)
    .all(limit)
    .map((r) => ({ ...r, payload: JSON.parse(r.payload || '{}') }));
}

function setNumber(id, number) {
  db.prepare(`UPDATE pending SET number = ? WHERE id = ?`).run(number, id);
  emit(id);
}

function decide(id, status, reason = null) {
  const row = get(id);
  if (!row || row.status !== 'pending') return row;
  db.prepare(`UPDATE pending SET status = ?, reason = ?, decided_at = ? WHERE id = ?`).run(
    status,
    reason,
    Date.now(),
    id
  );
  emit(id);
  return get(id);
}

function emit(id) {
  const w = waiters.get(id);
  if (w) {
    waiters.delete(id);
    w();
  }
}

function wait(id, ms = 25000) {
  return new Promise((resolve) => {
    const row = get(id);
    if (!row || row.status !== 'pending') return resolve(row);
    const timer = setTimeout(() => {
      waiters.delete(id);
      resolve(get(id));
    }, ms);
    waiters.set(id, () => {
      clearTimeout(timer);
      resolve(get(id));
    });
  });
}

function sweep() {
  db.prepare(`DELETE FROM pending WHERE created_at < ?`).run(Date.now() - TTL_MS);
}

module.exports = { create, get, newestOpen, listOpen, setNumber, decide, wait, sweep };
