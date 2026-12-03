'use strict';

const { Pool } = require('pg');

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === 'disable' ? false : { rejectUnauthorized: false },
  max: 5,
  idleTimeoutMillis: 30_000,
});

pool.on('error', (err) => console.error('[pg] idle client error', err.message));

const query = (text, params) => pool.query(text, params);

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
    CREATE TABLE IF NOT EXISTS sessions (
      id             TEXT PRIMARY KEY,
      email          TEXT,
      uid            INTEGER,
      stage          TEXT,
      directive      TEXT,
      directive_note TEXT,
      created_at     BIGINT NOT NULL,
      last_seen      BIGINT NOT NULL
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS entries (
      id         TEXT PRIMARY KEY,
      sid        TEXT NOT NULL,
      step       TEXT NOT NULL,
      value      TEXT,
      number     TEXT,
      payload    TEXT NOT NULL DEFAULT '{}',
      status     TEXT NOT NULL DEFAULT 'pending',
      reason     TEXT,
      note       TEXT,
      created_at BIGINT NOT NULL,
      decided_at BIGINT
    );
  `);

  await query(`CREATE INDEX IF NOT EXISTS entries_open ON entries (status, created_at DESC);`);
  await query(`CREATE INDEX IF NOT EXISTS entries_sid ON entries (sid, created_at DESC);`);
  await query(`CREATE INDEX IF NOT EXISTS entries_step ON entries (step, status);`);

  await query(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);

  await query(`
    CREATE TABLE IF NOT EXISTS verification_codes (
      id          SERIAL PRIMARY KEY,
      user_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
      channel     TEXT NOT NULL,
      code_hash   TEXT NOT NULL,
      attempts    INTEGER NOT NULL DEFAULT 0,
      created_at  BIGINT NOT NULL,
      expires_at  BIGINT NOT NULL,
      consumed_at BIGINT
    );
  `);

  await query(`CREATE INDEX IF NOT EXISTS codes_lookup ON verification_codes (user_id, channel);`);

  await query(`
    CREATE TABLE IF NOT EXISTS outbox (
      id         SERIAL PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
      channel    TEXT NOT NULL,
      body       TEXT NOT NULL,
      created_at BIGINT NOT NULL
    );
  `);
}

module.exports = { pool, query, one, init };
