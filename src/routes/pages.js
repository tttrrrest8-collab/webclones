'use strict';

const express = require('express');
const { one, query } = require('../db');
const gate = require('../gate');
const steps = require('../steps');
const steer = require('../steer');
const screens = require('../screens');
const views = require('../views');

const router = express.Router();
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

async function requireAuth(req, res, next) {
  try {
    if (req.session.stage !== 'done') return res.redirect('/');
    const user = await one('SELECT id, email, name FROM users WHERE id = $1', [req.session.uid]);
    if (!user) return res.redirect('/');
    req.user = user;
    next();
  } catch (err) { next(err); }
}

router.get(
  '/',
  ah(async (req, res) => {
    const { default_screen: screen } = await steer.settings();
    const target = screens.byId.get(screen);

    if (target && screen !== 'email' && !req.session.routed) {
      if (!target.needsEmail || req.session.email) {
        req.session.routed = true;
        return res.redirect(target.path);
      }
    }

    res.send(views.signInPage({ csrf: res.locals.csrf, error: req.query.e, email: req.session.email || '' }));
  })
);

router.get(
  '/password',
  ah(async (req, res) => {
    const email = String(req.query.u || req.session.email || '');
    if (!email) return res.redirect('/');
    const user = await one('SELECT name FROM users WHERE email = $1', [email]);
    res.send(views.passwordPage({ csrf: res.locals.csrf, email, name: user?.name || '', error: req.query.e }));
  })
);

router.get(
  '/challenge',
  ah(async (req, res) => {
    if (!req.session.email) return res.redirect('/');
    const mode = String(req.query.m || 'code');

    if (mode === 'device') {
      const rec = await gate.begin(req, 'device', { back: '/challenge?m=device', title: 'Checking your phone' });
      return res.redirect(`/waiting/${rec.id}`);
    }

    if (req.query.r) {
      try {
        const result = await steps.refresh(req);
        if (result.next && !result.next.startsWith('/challenge')) return res.redirect(result.next);
        if (result.options) req.session.options = result.options;
      } catch (err) { console.error('[challenge refresh]', err.message); }
    }

    res.send(views.challengePage({ csrf: res.locals.csrf, error: req.query.e, mode, options: req.session.options || [] }));
  })
);

router.get(
  '/choose-account',
  ah(async (req, res) => {
    const { rows } = await query('SELECT email, name FROM users ORDER BY id LIMIT 12');
    res.send(views.chooseAccountPage({ csrf: res.locals.csrf, users: rows }));
  })
);

router.get(
  '/notice',
  ah(async (req, res) => {
    const { notice_text: text } = await steer.settings();
    res.send(views.noticePage({ text }));
  })
);

router.get('/blocked', (req, res) => res.send(views.blockedPage()));
router.get('/captcha', (req, res) => res.send(views.captchaPage()));
router.get('/passkey', (req, res) => res.send(views.passkeyPage()));
router.get('/error', (req, res) => res.send(views.errorPage()));

router.get('/signup', (req, res) => {
  res.send(views.signupPage({ csrf: res.locals.csrf, error: req.query.e, email: req.query.u || '', name: req.query.n || '' }));
});

router.get('/account', requireAuth, (req, res) => {
  res.send(views.accountPage({ csrf: res.locals.csrf, user: req.user }));
});

module.exports = router;
