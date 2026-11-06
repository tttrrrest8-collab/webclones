const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('./db');

const COOKIE = 'sid';
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
const randomToken = () => crypto.randomBytes(32).toString('hex');

const hashPassword = (pw) => bcrypt.hash(pw, 12);
const verifyPassword = (pw, hash) => bcrypt.compare(pw, hash);

function createSession(userId, res) {
  const raw = randomToken();
  const now = Date.now();
  db.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(sha256(raw), userId, now, now + MAX_AGE);
  res.cookie(COOKIE, raw, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: MAX_AGE,
    path: '/'
  });
}

function destroySession(req, res) {
  const raw = req.cookies?.[COOKIE];
  if (raw) db.prepare('DELETE FROM sessions WHERE id = ?').run(sha256(raw));
  res.clearCookie(COOKIE, { path: '/' });
}

function loadSession(req, res, next) {
  req.user = null;
  const raw = req.cookies?.[COOKIE];
  if (raw) {
    req.user = db.prepare(`
      SELECT u.id, u.email, u.name FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.id = ? AND s.expires_at > ?
    `).get(sha256(raw), Date.now()) || null;
  }
  next();
}

function csrfToken(req, res, next) {
  let token = req.cookies?.csrf;
  if (!token) {
    token = randomToken();
    res.cookie('csrf', token, { sameSite: 'lax', maxAge: MAX_AGE, path: '/' });
  }
  res.locals.csrf = token;
  req.csrf = token;
  next();
}

function checkCsrf(req, res, next) {
  const sent = req.body?._csrf || req.get('x-csrf-token');
  if (!sent || sent !== req.cookies?.csrf) return res.status(403).send('Invalid CSRF token');
  next();
}

const requireAuth = (req, res, next) => (req.user ? next() : res.redirect('/'));

function totp(secretB64, drift = 0) {
  const counter = Math.floor(Date.now() / 1000 / 30) + drift;
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', Buffer.from(secretB64, 'base64')).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  return ((hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0');
}

function verifyTotp(secretB64, code) {
  if (!secretB64 || !/^\d{6}$/.test(code || '')) return false;
  return [-1, 0, 1].some((d) => totp(secretB64, d) === code);
}

const logEvent = (kind, email, ip) =>
  db.prepare('INSERT INTO events (email, kind, ip, created_at) VALUES (?, ?, ?, ?)')
    .run(email || null, kind, ip || null, Date.now());

module.exports = {
  hashPassword, verifyPassword, createSession, destroySession, loadSession,
  csrfToken, checkCsrf, requireAuth, verifyTotp, logEvent, sha256, randomToken
};
