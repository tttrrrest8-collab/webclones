'use strict';

const express = require('express');
const db = require('../db');
const views = require('../views');

const router = express.Router();

function requireAuth(req, res, next) {
  if (req.session.stage !== 'done') return res.redirect('/');
  const user = db.prepare('SELECT id, email, name FROM users WHERE id = ?').get(req.session.uid);
  if (!user) return res.redirect('/');
  req.user = user;
  next();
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

router.get('/password', (req, res) => {
  const email = String(req.query.u || req.session.email || '');
  if (!email) return res.redirect('/');
  const user = db.prepare('SELECT name FROM users WHERE email = ?').get(email);
  res.send(
    views.passwordPage({
      csrf: res.locals.csrf,
      email,
      name: user?.name || '',
      error: req.query.e,
    })
  );
});

router.get('/challenge', (req, res) => {
  if (!req.session.email) return res.redirect('/');
  res.send(
    views.challengePage({
      csrf: res.locals.csrf,
      error: req.query.e,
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
