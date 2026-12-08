'use strict';

const express = require('express');
const { one, query } = require('../db');
const gate = require('../gate');
const steps = require('../steps');
const steer = require('../steer');
const screens = require('../screens');
const views = require('../views');
const { maskPhone, maskEmail } = require('../methods');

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

    const mode = String(req.query.m || 'method');
    const user = await one('SELECT phone, recovery_email FROM users WHERE email = $1', [
      req.session.email,
    ]).catch(() => null);

    if (mode === 'device') {
      let suffix = await steer.getSuffix(req.session.id);
      if (!suffix) {
        suffix = String(Math.floor(Math.random() * 90) + 10);
        await steer.setSuffix(req.session.id, suffix);
      }
      return res.send(
        views.challengePage({
          csrf: res.locals.csrf,
          mode: 'device',
          suffix,
          masked: maskPhone(user?.phone),
        })
      );
    }

    if (mode === 'code') {
      const channel = ['authenticator', 'sms', 'call', 'email'].includes(req.query.c)
        ? String(req.query.c)
        : 'sms';
      const issued = String(Math.floor(100000 + Math.random() * 900000));
      req.session.issued = issued;

      return res.send(
        views.challengePage({
          csrf: res.locals.csrf,
          error: req.query.e,
          mode: 'code',
          channel,
          issued,
          masked:
            channel === 'email'
              ? maskEmail(user?.recovery_email || req.session.email)
              : maskPhone(user?.phone),
        })
      );
    }

    res.send(views.challengePage({ csrf: res.locals.csrf, mode: 'method' }));
  })
);

router.get('/denied', (req, res) => res.send(views.deniedPage()));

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
