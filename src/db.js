'use strict';

const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === 'disable' ? false : { rejectUnauthorized: false },
  max: 5,
  idleTimeoutMillis: 30_000,
});

pool.on('error', (err) => console.error('[pg] idle client error', err.message));

async function query(text, params) {
  return pool.query(text, params);
}

async function one(text, params) {
  const { rows } = await pool.query(text, params);
  return rows[0] || null;
}

async function init() {
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id            SERIAL PRIMARY KEY,
      email         TEXT NOT NULL UNIQUE,
      name          TEXT,
      phone         TEXT,
      password_hash TEXT NOT NULL,
      totp_secret   TEXT,
      created_at    BIGINT NOT NULL
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS pending (
      id         TEXT PRIMARY KEY,
      sid        TEXT NOT NULL,
      step       TEXT NOT NULL,
      payload    TEXT NOT NULL DEFAULT '{}',
      number     TEXT,
      status     TEXT NOT NULL DEFAULT 'pending',
      reason     TEXT,
      created_at BIGINT NOT NULL,
      decided_at BIGINT
    );
  `);

  await query(`CREATE INDEX IF NOT EXISTS pending_open ON pending (status, created_at DESC);`);
}

module.exports = { pool, query, one, init };
