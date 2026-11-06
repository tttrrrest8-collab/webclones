require('dotenv').config();
const crypto = require('crypto');
const db = require('./db');
const { hashPassword } = require('./security');

(async () => {
  const email = 'earnust@gmail.com';
  const password = 'Password123!';
  const secret = crypto.randomBytes(20).toString('base64');

  db.prepare('DELETE FROM users WHERE email = ?').run(email);
  db.prepare(`INSERT INTO users (email, name, phone, password_hash, totp_secret, created_at)
              VALUES (?, ?, ?, ?, ?, ?)`)
    .run(email, 'Earnust', '+1555014821', await hashPassword(password), secret, Date.now());

  const uri = `otpauth://totp/${encodeURIComponent(email)}?secret=${secret.replace(/=+$/, '')}&issuer=Google%20clone`;
  console.log(`seeded ${email} / ${password}`);
  console.log('2FA is on. Add to an authenticator app:');
  console.log(uri);
})();
