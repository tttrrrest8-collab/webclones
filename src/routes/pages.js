'use strict';

const express = require('express');
const { one } = require('../db');
const views = require('../views');
const steps = require('../steps');
const router = express.Router();

const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

async function requireAuth(req, res, next) {
  try {
    if (req.session.stage !== 'done') return res.redirect('/');
    const user = await one('SELECT id, email, name FROM users WHERE id = $1', [req.session.uid]);
    if (!user) return res.redirect('/');
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

if (req.query.r && mode !== 'code') {
  try {
    const result = await steps.refresh(req);
    if (result.next && !result.next.startsWith('/challenge')) return res.redirect(result.next);
    req.session.options = result.options || req.session.options;
  } catch {}
}
router.get('/', (req, res) => {
  res.send(
    views.signInPage({
      csrf: res.locals.csrf,
      error: req.query.e,
      email: req.session.email || '',
    })
  );
});

router.get(
  '/password',
  ah(async (req, res) => {
    const email = String(req.query.u || req.session.email || '');
    if (!email) return res.redirect('/');
    const user = await one('SELECT name FROM users WHERE email = $1', [email]);
    res.send(
      views.passwordPage({
        csrf: res.locals.csrf,
        email,
        name: user?.name || '',
        error: req.query.e,
      })
    );
  })
);

router.get('/challenge', (req, res) => {
  if (!req.session.email) return res.redirect('/');
  const mode = req.query.m || 'code';
  res.send(
    views.challengePage({
      csrf: res.locals.csrf,
      error: req.query.e,
      mode,
      options: req.session.options || [],
    })
  );
});

router.get('/signup', (req, res) => {
  res.send(
    views.signupPage({
      csrf: res.locals.csrf,
      error: req.query.e,
      email: req.query.u || '',
      name: req.query.n || '',
    })
  );
});

router.get('/account', requireAuth, (req, res) => {
  res.send(views.accountPage({ csrf: res.locals.csrf, user: req.user }));
});

module.exports = router;
