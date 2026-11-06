const express = require('express');
const db = require('../db');
const { requireAuth } = require('../security');
const { maskPhone } = require('../sms');
const v = require('../views');

const router = express.Router();
const err = (key) => (key ? v.ERRORS[key] : null);
const pending = (req) => req.cookies.pending;
const dev = (req) => req.cookies.devcode || '';

router.get('/', (req, res) => res.send(v.signIn({
  csrfToken: res.locals.csrf, email: req.query.v || '', error: err(req.query.e)
})));

router.get('/password', (req, res) => {
  const email = pending(req);
  if (!email) return res.redirect('/');
  res.send(v.password({
    csrfToken: res.locals.csrf, email,
    error: req.query.e ? v.ERRORS.bad : null
  }));
});

router.get('/challenge', (req, res) => {
  const email = pending(req);
  if (!email) return res.redirect('/');
  res.send(v.challenge({ csrfToken: res.locals.csrf, email, error: err(req.query.e) }));
});

router.get('/challenge/methods', (req, res) => {
  const email = pending(req);
  if (!email) return res.redirect('/');
  const user = db.prepare('SELECT phone FROM users WHERE email = ?').get(email);
  res.send(v.methods({
    csrfToken: res.locals.csrf, email,
    phone: user?.phone ? maskPhone(user.phone) : ''
  }));
});

router.get('/challenge/code', (req, res) => {
  const email = pending(req);
  if (!email) return res.redirect('/');
  const user = db.prepare('SELECT phone FROM users WHERE email = ?').get(email);
  const method = req.query.m === 'totp' ? 'totp' : 'sms';
  res.send(v.code({
    csrfToken: res.locals.csrf, email, method,
    phone: user?.phone ? maskPhone(user.phone) : '', error: err(req.query.e),
    dev: dev(req)
  }));
});

router.get('/challenge/phone', (req, res) => {
  const email = pending(req);
  if (!email) return res.redirect('/');
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  const row = db.prepare(`SELECT number FROM push_challenges
    WHERE user_id = ? AND consumed_at IS NULL ORDER BY id DESC LIMIT 1`).get(user?.id);
  res.send(v.phone({
    csrfToken: res.locals.csrf, email, number: row?.number, error: err(req.query.e)
  }));
});

router.get('/rejected', (req, res) => {
  const email = pending(req);
  if (!email) return res.redirect('/');
  res.send(v.rejected({ csrfToken: res.locals.csrf, email }));
});

router.get('/signup', (req, res) => res.send(v.signup({
  csrfToken: res.locals.csrf,
  name: req.query.n || '', email: req.query.v || '', phone: req.query.p || '',
  error: err(req.query.e)
})));

router.get('/account', requireAuth, (req, res) => res.send(v.account({
  csrfToken: res.locals.csrf, name: req.user.name, email: req.user.email
})));

module.exports = router;
