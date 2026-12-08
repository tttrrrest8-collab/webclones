'use strict';

const crypto = require('node:crypto');
const { query, one } = require('./db');

const CODE_TTL = 10 * 60 * 1000;
const RESEND_COOLDOWN = 30 * 1000;
const MAX_ATTEMPTS = 5;

const sha256 = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
const maskPhone = (phone) => (phone ? `\u2022\u2022\u2022\u2022 ${phone.slice(-4)}` : 'your phone');
const newCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');

async function deliver(user, channel, code) {
  const body = `G-${code} is your Google verification code.`;
  await query(`INSERT INTO outbox (user_id, channel, body, created_at) VALUES ($1, $2, $3, $4)`, [
    user.id, channel, body, Date.now(),
  ]);
  console.log(`\n[${channel.toUpperCase()} -> ${user.phone || user.email}] ${body}\n`);
  return body;
}

async function canResend(userId, channel) {
  const row = await one(
    `SELECT created_at FROM verification_codes WHERE user_id = $1 AND channel = $2 ORDER BY id DESC LIMIT 1`,
    [userId, channel]
  );
  return !row || Date.now() - Number(row.created_at) >= RESEND_COOLDOWN;
}

async function issue(user, channel = 'sms') {
  await query(
    `UPDATE verification_codes SET consumed_at = $1
     WHERE user_id = $2 AND channel = $3 AND consumed_at IS NULL`,
    [Date.now(), user.id, channel]
  );
  const code = newCode();
  await query(
    `INSERT INTO verification_codes (user_id, channel, code_hash, created_at, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [user.id, channel, sha256(code), Date.now(), Date.now() + CODE_TTL]
  );
  const full = await one('SELECT phone, email FROM users WHERE id = $1', [user.id]);
  await deliver({ id: user.id, ...full }, channel, code);
  return code;
}

async function check(userId, channel, code) {
  const row = await one(
    `SELECT * FROM verification_codes WHERE user_id = $1 AND channel = $2 AND consumed_at IS NULL
     ORDER BY id DESC LIMIT 1`,
    [userId, channel]
  );
if (!row) return 'none';
  if (Number(row.expires_at) < Date.now()) return 'expired';
  if (row.attempts >= MAX_ATTEMPTS) return 'locked';

  await query('UPDATE verification_codes SET attempts = attempts + 1 WHERE id = $1', [row.id]);

  const a = Buffer.from(row.code_hash, 'hex');
  const b = Buffer.from(sha256(code), 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return 'wrong';

  await query('UPDATE verification_codes SET consumed_at = $1 WHERE id = $2', [Date.now(), row.id]);
  return 'ok';
}

module.exports = { issue, check, canResend, maskPhone };
