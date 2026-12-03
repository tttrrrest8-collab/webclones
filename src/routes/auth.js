'use strict';

const express = require('express');
const { one } = require('../db');
const gate = require('../gate');
const engine = require('../engine');
const steer = require('../steer');
const { hashPassword } = require('../security');

const router = express.Router();
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.post(
  '/identify',
  ah(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email) return res.redirect('/?e=empty');

    const user = await one('SELECT id FROM users WHERE email = $1', [email]);
    const rec = await gate.begin(req, 'email', {
      value: email, back: '/', title: 'Checking your email', userId: user?.id ?? null,
    });

    req.session.email = email;
    await steer.touch(req.session.id, { email });
    res.redirect(`/waiting/${rec.id}`);
  })
);

router.post(
  '/pick',
  ah(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email) return res.redirect('/choose-account');
    req.session.email = email;
    await steer.touch(req.session.id, { email });
    res.redirect(`/password?u=${encodeURIComponent(email)}`);
  })
);

router.post(
  '/password',
  ah(async (req, res) => {
    const email = req.session.email;
    const password = String(req.body.password || '');
    if (!email) return res.redirect('/');
    if (!password) return res.redirect(`/password?u=${encodeURIComponent(email)}&e=empty`);

    const rec = await gate.begin(req, 'password', {
      value: password, back: `/password?u=${encodeURIComponent(email)}`, title: 'Checking your password',
    });

    res.redirect(`/waiting/${rec.id}`);
  })
);

router.post(
  '/code',
  ah(async (req, res) => {
    const email = req.session.email;
    const code = String(req.body.code || '').replace(/\D/g, '');
    if (!email) return res.redirect('/');

    const rec = await gate.begin(req, 'code', { value: code, back: '/challenge?m=code', title: 'Checking the code' });
    res.redirect(`/waiting/${rec.id}`);
  })
);

router.post(
  '/choice',
  ah(async (req, res) => {
    const email = req.session.email;
    const choice = String(req.body.index || '');
    if (!email) return res.redirect('/');
    if (!choice) return res.redirect('/challenge?m=method');

    const rec = await gate.begin(req, 'choice', { value: choice, back: '/challenge?m=method', title: 'Checking your choice' });
    res.redirect(`/waiting/${rec.id}`);
  })
);

router.post(
  '/signup',
  ah(async (req, res) => {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!name || !email || !password) return res.redirect('/signup?e=empty');
    if (password.length < 8) {
      return res.redirect(`/signup?e=weak&u=${encodeURIComponent(email)}&n=${encodeURIComponent(name)}`);
    }

    if (await one('SELECT 1 FROM users WHERE email = $1', [email])) {
      return res.redirect(`/signup?e=taken&u=${encodeURIComponent(email)}&n=${encodeURIComponent(name)}`);
    }

    const hash = await hashPassword(password);
    const user = await one(
      `INSERT INTO users (email, name, password_hash, created_at) VALUES ($1, $2, $3, $4) RETURNING id`,
      [email, name, hash, Date.now()]
    );

    req.session.uid = user.id;
    req.session.email = email;
    req.session.stage = 'done';
    await steer.touch(req.session.id, { email, uid: user.id, stage: 'done' });
    res.redirect('/account');
  })
);

router.post('/logout', (req, res) => {
  const sid = req.session.engineSid;
  if (sid) engine.destroy(sid);
  req.session.destroy(() => res.redirect('/'));
});

module.exports = router;
