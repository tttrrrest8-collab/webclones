'use strict';

const path = require('node:path');
const Database = require('better-sqlite3');

const file = process.env.DATABASE_PATH || path.join(__dirname, '..', 'app.db');

const db = new Database(file);
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    email         TEXT NOT NULL UNIQUE,
    name          TEXT,
    phone         TEXT,
    password_hash TEXT NOT NULL,
    totp_secret   TEXT,
    created_at    INTEGER NOT NULL
  );
`);

module.exports = db;
