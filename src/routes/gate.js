'use strict';

const express = require('express');
const crypto = require('node:crypto');

const { one } = require('../db');
const pending = require('../pending');
const gate = require('../gate');
const views = require('../views');

const router = express.Router();

const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

async function advance(req, rec) {
  if (rec.step === 'email') {
    const user = rec.payload.userId
      ? await one('SELECT id, email FROM users WHERE id = $1', [rec.payload.userId])
      : null;

    if (!user) {
      await pending.decide(rec.id, 'denied', 'No account with that email');
      return '/?e=nouser';
    }

    req.session.uid = user.id;
    req.session.stage = 'password';
    return `/password?u=${encodeURIComponent(user.email)}`;
  }

  if (rec.step === 'password') {
    req.session.stage = 'code';
    return '/challenge';
  }

  if (rec.step === 'code') {
    req.session.stage = 'done';
    return '/account';
  }

  return '/';
}

router.get(
  '/waiting/:id',
  ah(async (req, res) => {
    const rec = await pending.get(req.params.id);
    if (!rec) return res.redirect('/');

    if (rec.status === 'denied') {
      return res.send(
        views.waitingPage({
          id: rec.id,
          back: rec.payload.back || '/',
          title: rec.payload.title || 'Checking',
          phone: false,
          csrf: res.locals.csrf,
          denied: rec.reason || 'That was denied. Try again.',
          refresh: 0,
        })
      );
    }

    if (rec.status === 'approved') return res.redirect(await advance(req, rec));

    res.send(
      views.waitingPage({
        id: rec.id,
        back: rec.payload.back || '/',
        title: rec.payload.title || 'Checking with the operator',
        phone: rec.step === 'code',
        csrf: res.locals.csrf,
        refresh: 2,
      })
    );
  })
);

router.get(
  '/api/pending/:id',
  ah(async (req, res) => {
    const rec = await pending.get(req.params.id);
    if (!rec) return res.json({ status: 'gone' });
    res.json(gate.verdict(rec));
  })
);

router.post(
  '/api/pending/:id/continue',
  ah(async (req, res) => {
    const rec = await pending.get(req.params.id);
    if (!rec) return res.json({ next: '/' });

    if (rec.status === 'denied') return res.json({ next: rec.payload.back || '/', denied: true });
    if (rec.status !== 'approved') return res.json({ next: null, pending: true });

    res.json({ next: await advance(req, rec) });
  })
);

router.get(
  '/api/pending/:id/raw',
  ah(async (req, res) => {
    const rec = await pending.get(req.params.id);
    if (!rec) return res.status(404).json({ error: 'no such pending' });
    res.json({ id: rec.id, step: rec.step, status: rec.status, number: rec.number });
  })
);

function authed(req) {
  const want = process.env.ADMIN_TOKEN || '';
  if (!want) return true;
  const got = String(req.query.t || req.body?.t || req.get('x-admin-token') || '');
  const a = Buffer.from(want);
  const b = Buffer.from(got);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

router.use('/admin', (req, res, next) => {
  if (!authed(req)) return res.status(401).send('Bad token');
  next();
});

router.get(
  '/admin',
  ah(async (req, res) => {
    res.send(views.adminPage({ open: await pending.listOpen(), token: req.query.t || '' }));
  })
);

router.post(
  '/admin/decide',
  ah(async (req, res) => {
    const { id, status, reason } = req.body;
    await pending.decide(id, status === 'approved' ? 'approved' : 'denied', reason || null);
    res.redirect(`/admin${req.query.t ? `?t=${encodeURIComponent(req.query.t)}` : ''}`);
  })
);

router.post(
  '/admin/number',
  ah(async (req, res) => {
    const { id, number } = req.body;
    if (id && number) await pending.setNumber(id, number);
    res.redirect(`/admin${req.query.t ? `?t=${encodeURIComponent(req.query.t)}` : ''}`);
  })
);

module.exports = router;
