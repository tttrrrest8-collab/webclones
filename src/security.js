'use strict';

const crypto = require('node:crypto');

const PARAMS = { N: 16384, r: 8, p: 1, keylen: 64 };
const COOKIE = 'csrf';
const MAX_AGE = 1000 * 60 * 60 * 12;

function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16);
    crypto.scrypt(password, salt, PARAMS.keylen, PARAMS, (err, key) => {
      if (err) return reject(err);
      resolve(`scrypt$${salt.toString('hex')}$${key.toString('hex')}`);
    });
  });
}

function verifyPassword(password, stored) {
  return new Promise((resolve) => {
    if (typeof stored !== 'string' || !stored.startsWith('scrypt$')) return resolve(false);
    const parts = stored.split('$');
    if (parts.length !== 3) return resolve(false);
    const salt = Buffer.from(parts[1], 'hex');
    const expected = Buffer.from(parts[2], 'hex');
    crypto.scrypt(password, salt, expected.length, PARAMS, (err, key) => {
      if (err) return resolve(false);
      if (key.length !== expected.length) return resolve(false);
      resolve(crypto.timingSafeEqual(key, expected));
    });
  });
}

function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const t = part.trim();
    const eq = t.indexOf('=');
    if (eq === -1) continue;
    if (t.slice(0, eq) === name) return decodeURIComponent(t.slice(eq + 1));
  }
  return null;
}

function csrf(req, res, next) {
  let token = readCookie(req, COOKIE);

  if (!token) {
    token = crypto.randomBytes(32).toString('hex');
    res.cookie(COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: MAX_AGE,
      path: '/',
    });
  }

  res.locals.csrf = token;

  if (req.method === 'POST') {
    const sent = String(req.body?._csrf || req.get('x-csrf-token') || '');
    const a = Buffer.from(token);
    const b = Buffer.from(sent);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(403).send('Bad CSRF token. Reload and try again.');
    }
  }

  next();
}

const hits = new Map();

function authLimiter(req, res, next) {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const entry = hits.get(key);

  if (!entry || now > entry.reset) {
    hits.set(key, { count: 1, reset: now + 60_000 });
    return next();
  }

  if (++entry.count > 60) return res.status(429).send('Too many attempts. Wait a minute.');
  next();
}

const same = (a, b) => {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

const adminOk = (req) => {
  const want = process.env.ADMIN_TOKEN || '';
  if (!want) return true;
  return same(req.query.t || req.body?.t || req.get('x-admin-token') || '', want);
};

module.exports = { hashPassword, verifyPassword, csrf, authLimiter, adminOk, same };
