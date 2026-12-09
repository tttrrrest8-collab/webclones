'use strict';

const { query, one } = require('./db');

async function touch(sid, { email = null, stage = null, uid = null } = {}) {
  const now = Date.now();
  await query(
    `INSERT INTO sessions (id, email, stage, uid, created_at, last_seen)
     VALUES ($1, $2, $3, $4, $5, $5)
     ON CONFLICT (id) DO UPDATE
       SET last_seen = EXCLUDED.last_seen,
           email = COALESCE(EXCLUDED.email, sessions.email),
           stage = COALESCE(EXCLUDED.stage, sessions.stage),
           uid = COALESCE(EXCLUDED.uid, sessions.uid)`,
    [sid, email, stage, uid, now]
  );
}

const get = (sid) => one('SELECT * FROM sessions WHERE id = $1', [sid]);

async function list(limit = 60) {
  const { rows } = await query(
    `SELECT s.*, COUNT(e.id) FILTER (WHERE e.status = 'pending')::int AS open
     FROM sessions s LEFT JOIN entries e ON e.sid = s.id
     GROUP BY s.id ORDER BY s.last_seen DESC LIMIT $1`,
    [limit]
  );
  return rows;
}

const setDirective = (sid, screen, note = null) =>
  query('UPDATE sessions SET directive = $1, directive_note = $2 WHERE id = $3', [screen, note, sid]);

const peek = (sid) =>
  one('SELECT directive, directive_note FROM sessions WHERE id = $1 AND directive IS NOT NULL', [sid]);

const clear = (sid) =>
  query('UPDATE sessions SET directive = NULL, directive_note = NULL WHERE id = $1', [sid]);

const consume = (sid) =>
  one(
    `UPDATE sessions SET directive = NULL, directive_note = NULL
     WHERE id = $1 AND directive IS NOT NULL RETURNING directive, directive_note`,
    [sid]
  );

const markDone = (sid) => query(`UPDATE sessions SET stage = 'done' WHERE id = $1`, [sid]);
const remove = (sid) => query('DELETE FROM sessions WHERE id = $1', [sid]);

const setSuffix = (sid, suffix) => query('UPDATE sessions SET suffix = $1 WHERE id = $2', [suffix, sid]);

async function getSuffix(sid) {
  const row = await one('SELECT suffix FROM sessions WHERE id = $1', [sid]);
  return row?.suffix || null;
}

async function emailOf(sid) {
  const row = await one('SELECT email FROM sessions WHERE id = $1', [sid]);
  return row?.email || null;
}

const DEFAULTS = { default_screen: '', notice_text: '' };

async function settings() {
  const { rows } = await query('SELECT key, value FROM settings');
  const out = { ...DEFAULTS };
  for (const r of rows) if (r.key in out) out[r.key] = r.value;
  return out;
}

const setSetting = (key, value) =>
  query(
    `INSERT INTO settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [key, value]
  );

module.exports = {
  touch, get, list, setDirective, peek, clear, consume, markDone, remove, setSuffix, getSuffix,
  emailOf, settings, setSetting,
};
