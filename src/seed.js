'use strict';

require('dotenv').config();

const db = require('./db');
const { hashPassword } = require('./security');

const EMAIL = 'earnust@gmail.com';
const NAME = 'Demo User';
const PHONE = '+1555014821';
const PASSWORD = 'Password123!';

(async () => {
  const hash = await hashPassword(PASSWORD);

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(EMAIL);
  if (existing) {
    db.prepare('UPDATE users SET name = ?, phone = ?, password_hash = ? WHERE id = ?').run(
      NAME,
      PHONE,
      hash,
      existing.id
    );
    console.log('updated', EMAIL);
    return;
  }

  db.prepare('INSERT INTO users (email, name, phone, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(
    EMAIL,
    NAME,
    PHONE,
    hash,
    Date.now()
  );
  console.log('created', EMAIL);
})();
