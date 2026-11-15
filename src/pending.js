'use strict';

const crypto = require('node:crypto');
const { query, one } = require('./db');

const TTL_MS = 10 * 60 * 1000;

const parse = (row) => (row ? { ...row, payload: JSON.parse(row.payload || '{}') } : null);

async function create(sid, step, payload = {}) {
  const id = crypto.randomUUID();
  const row = await one(
    `INSERT INTO pending (id, sid, step, payload, created_at)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [id, sid, step, JSON.stringify(payload), Date.now()]
  );
  return parse(row);
}

async function get(id) {
  return parse(await one(`SELECT * FROM pending WHERE id = $1`, [id]));
}

async function newestOpen(step) {
  const row = step
    ? await one(
        `SELECT * FROM pending WHERE status = 'pending' AND step = $1
         ORDER BY created_at DESC LIMIT 1`,
        [step]
      )
    : await one(
        `SELECT * FROM pending WHERE status = 'pending' ORDER BY created_at DESC LIMIT 1`
      );
  return parse(row);
}

async function listOpen(limit = 20) {
  const { rows } = await query(
    `SELECT * FROM pending WHERE status = 'pending' ORDER BY created_at DESC LIMIT $1`,
    [limit]
  );
  return rows.map(parse);
}

async function setNumber(id, number) {
  await query(`UPDATE pending SET number = $1 WHERE id = $2`, [number, id]);
}

async function decide(id, status, reason = null) {
  const row = await one(
    `UPDATE pending SET status = $1, reason = $2, decided_at = $3
     WHERE id = $4 AND status = 'pending' RETURNING *`,
    [status, reason, Date.now(), id]
  );
  return parse(row) || (await get(id));
}

async function wait(id, ms = 25000) {
  const deadline = Date.now() + ms;
  for (;;) {
    const rec = await get(id);
    if (!rec || rec.status !== 'pending' || Date.now() > deadline) return rec;
    await new Promise((r) => setTimeout(r, 500));
  }
}

async function sweep() {
  await query(`DELETE FROM pending WHERE created_at < $1`, [Date.now() - TTL_MS]);
}

module.exports = { create, get, newestOpen, listOpen, setNumber, decide, wait, sweep };
