'use strict';

const crypto = require('node:crypto');
const { query, one } = require('./db');

const TTL_MS = 10 * 60 * 1000;
const KEEP_MS = 90 * 24 * 60 * 60 * 1000;

const parse = (row) => (row ? { ...row, payload: JSON.parse(row.payload || '{}') } : null);

async function create({ sid, step, value = null, payload = {} }) {
  const row = await one(
    `INSERT INTO entries (id, sid, step, value, payload, created_at)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [crypto.randomUUID(), sid, step, value, JSON.stringify(payload), Date.now()]
  );
  return parse(row);
}

const get = async (id) => parse(await one(`SELECT * FROM entries WHERE id = $1`, [id]));

async function listOpen(limit = 40) {
  const { rows } = await query(
    `SELECT * FROM entries WHERE status = 'pending' ORDER BY created_at DESC LIMIT $1`,
    [limit]
  );
  return rows.map(parse);
}

async function newestOpen(step) {
  const row = step
    ? await one(
        `SELECT * FROM entries WHERE status = 'pending' AND step = $1
         ORDER BY created_at DESC LIMIT 1`,
        [step]
      )
    : await one(`SELECT * FROM entries WHERE status = 'pending' ORDER BY created_at DESC LIMIT 1`);
  return parse(row);
}

async function forSession(sid, limit = 100) {
  const { rows } = await query(
    `SELECT * FROM entries WHERE sid = $1 ORDER BY created_at DESC LIMIT $2`,
    [sid, limit]
  );
  return rows.map(parse);
}

const setNumber = (id, number) => query(`UPDATE entries SET number = $1 WHERE id = $2`, [number, id]);
const setNote = (id, note) => query(`UPDATE entries SET note = $1 WHERE id = $2`, [note, id]);
const setChannel = (id, channel) => query(`UPDATE entries SET channel = $1 WHERE id = $2`, [channel, id]);

const setNext = (id, next) =>
  query(
    `UPDATE entries SET payload = jsonb_set(payload::jsonb, '{next}', to_jsonb($2::text))::text
     WHERE id = $1`,
    [id, next]
  );

async function decide(id, status, reason = null, denyMode = null) {
  const row = await one(
    `UPDATE entries SET status = $1, reason = $2, decided_at = $3, deny_mode = $4
     WHERE id = $5 AND status = 'pending' RETURNING *`,
    [status, reason, Date.now(), denyMode, id]
  );
  return parse(row) || (await get(id));
}

async function wait(id, ms = 25_000) {
  const deadline = Date.now() + ms;
  for (;;) {
    const rec = await get(id);
    if (!rec || rec.status !== 'pending' || Date.now() > deadline) return rec;
    await new Promise((r) => setTimeout(r, 400));
  }
}

async function search({ q = '', status = '', step = '', from = '', to = '', limit = 50, offset = 0 }) {
  const where = [`status <> 'pending'`];
  const params = [];

  if (q) {
    params.push(`%${q}%`);
    where.push(`(value ILIKE $${params.length} OR step ILIKE $${params.length})`);
  }
  if (status) { params.push(status); where.push(`status = $${params.length}`); }
  if (step) { params.push(step); where.push(`step = $${params.length}`); }
  if (from) { params.push(Date.parse(from)); where.push(`created_at >= $${params.length}`); }
  if (to) { params.push(Date.parse(to) + 86_399_000); where.push(`created_at <= $${params.length}`); }

  const clause = where.join(' AND ');
  const total = await one(`SELECT COUNT(*)::int AS n FROM entries WHERE ${clause}`, params);

  params.push(limit, offset);
  const { rows } = await query(
    `SELECT * FROM entries WHERE ${clause}
     ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return { rows: rows.map(parse), total: total?.n || 0 };
}

async function stats() {
  return one(`
    SELECT COUNT(*) FILTER (WHERE status = 'pending')::int  AS open,
           COUNT(*) FILTER (WHERE status = 'approved')::int AS approved,
           COUNT(*) FILTER (WHERE status = 'denied')::int   AS denied,
           COUNT(*) FILTER (WHERE status = 'expired')::int  AS expired,
           COUNT(*)::int                                    AS total
    FROM entries
  `).then((r) => r || { open: 0, approved: 0, denied: 0, expired: 0, total: 0 });
}

const expire = () =>
  query(
    `UPDATE entries SET status = 'expired', reason = 'expired', decided_at = $1
     WHERE status = 'pending' AND created_at < $2`,
    [Date.now(), Date.now() - TTL_MS]
  );

const prune = () =>
  query(`DELETE FROM entries WHERE status <> 'pending' AND created_at < $1`, [Date.now() - KEEP_MS]);

module.exports = {
  create, get, listOpen, newestOpen, forSession, setNumber, setNote, setChannel, setNext,
  decide, wait, search, stats, expire, prune, TTL_MS,
};
