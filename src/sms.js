const crypto = require('crypto');
const db = require('./db');

const CODE_TTL = 10 * 60 * 1000;
const RESEND_COOLDOWN = 30 * 1000;
const MAX_ATTEMPTS = 5;
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');

const maskPhone = (phone) => (phone ? '•••• ' + phone.slice(-4) : 'your phone');
const newCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');

function deliver(user, channel, code) {
  const body = `G-${code} is your Google verification code.`;
  db.prepare('INSERT INTO outbox (user_id, channel, body, created_at) VALUES (?, ?, ?, ?)')
    .run(user.id, channel, body, Date.now());
  console.log(`\n[${channel.toUpperCase()} -> ${user.phone || user.email}] ${body}\n`);
}

function canResend(userId, channel) {
  const row = db.prepare(
    'SELECT created_at FROM verification_codes WHERE user_id = ? AND channel = ? ORDER BY id DESC LIMIT 1'
  ).get(userId, channel);
  return !row || Date.now() - row.created_at >= RESEND_COOLDOWN;
}

function issue(user, channel) {
  db.prepare(`UPDATE verification_codes SET consumed_at = ?
              WHERE user_id = ? AND channel = ? AND consumed_at IS NULL`)
    .run(Date.now(), user.id, channel);
  const code = newCode();
  db.prepare(`INSERT INTO verification_codes (user_id, channel, code_hash, created_at, expires_at)
              VALUES (?, ?, ?, ?, ?)`)
    .run(user.id, channel, sha256(code), Date.now(), Date.now() + CODE_TTL);
  deliver(user, channel, code);
  return code;
}

function check(userId, channel, code) {
  const row = db.prepare(`SELECT * FROM verification_codes
    WHERE user_id = ? AND channel = ? AND consumed_at IS NULL
    ORDER BY id DESC LIMIT 1`).get(userId, channel);

  if (!row || row.expires_at < Date.now()) return 'expired';
  if (row.attempts >= MAX_ATTEMPTS) return 'locked';

  db.prepare('UPDATE verification_codes SET attempts = attempts + 1 WHERE id = ?').run(row.id);

  const a = Buffer.from(row.code_hash, 'hex');
  const b = Buffer.from(sha256(code), 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return 'wrong';

  db.prepare('UPDATE verification_codes SET consumed_at = ? WHERE id = ?').run(Date.now(), row.id);
  return 'ok';
}

module.exports = { issue, check, canResend, maskPhone };
