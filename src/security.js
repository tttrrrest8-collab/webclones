'use strict';

const crypto = require('node:crypto');

const PARAMS = { N: 16384, r: 8, p: 1, keylen: 64 };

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

function csrf(req, res, next) {
  if (!req.session) return next();

  if (!req.session.csrf) {
    req.session.csrf = crypto.randomBytes(32).toString('hex');
  }
  res.locals.csrf = req.session.csrf;

  if (req.method === 'POST') {
    const sent = String(req.body?._csrf || req.get('x-csrf-token') || '');
    if (sent !== req.session.csrf) {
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

  entry.count += 1;
  if (entry.count > 60) {
    return res.status(429).send('Too many attempts. Wait a minute.');
  }

  next();
}

module.exports = { hashPassword, verifyPassword, csrf, authLimiter };
