'use strict';

require('dotenv').config();

const { init, one, query } = require('./db');
const { hashPassword } = require('./security');

const EMAIL = 'earnust@gmail.com';
const NAME = 'Demo User';
const PHONE = '+1555014821';
const PASSWORD = 'Password123!';

(async () => {
  await init();

  const hash = await hashPassword(PASSWORD);

  await query(
    `INSERT INTO users (email, name, phone, password_hash, created_at)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (email) DO UPDATE
       SET name = EXCLUDED.name,
           phone = EXCLUDED.phone,
           password_hash = EXCLUDED.password_hash`,
    [EMAIL, NAME, PHONE, hash, Date.now()]
  );

  const user = await one('SELECT id, email FROM users WHERE email = $1', [EMAIL]);
  console.log('seeded', user);
  process.exit(0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
