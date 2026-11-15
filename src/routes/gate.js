'use strict';

const express = require('express');
const crypto = require('node:crypto');

const db = require('../db');
const pending = require('../pending');
const gate = require('../gate');
const views = require('../views');

const router = express.Router();

/* promote an approved record and return where to go */
function advance(req, rec) {
  if (rec.step === 'email') {
    const user = rec.payload.userId
      ? db.prepare('SELECT id, email FROM users WHERE id = ?').get(rec.payload.userId)
      : null;
    if (!user) {
      pending.decide(rec.id, 'denied', 'No account with that email');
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

/* ---------- waiting screen ---------- */
router.get('/waiting/:id', (req, res) => {
  const rec = pending.get(req.params.id);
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

  if (rec.status === 'approved') {
    return res.redirect(advance(req, rec));
  }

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
});

/* ---------- poll (used by the script, not required) ---------- */
router.get('/api/pending/:id', (req, res) => {
  const rec = pending.get(req.params.id);
  if (!rec) return res.json({ status: 'gone' });
  res.json(gate.verdict(rec));
});

/* ---------- continue ---------- */
router.post('/api/pending/:id/continue', (req, res) => {
  const rec = pending.get(req.params.id);
  if (!rec) return res.json({ next: '/' });

  if (rec.status === 'denied') {
    return res.json({ next: rec.payload.back || '/', denied: true });
  }

  if (rec.status !== 'approved') {
    return res.json({ next: null, pending: true });
  }

  res.json({ next: advance(req, rec) });
});

/* ---------- debug ---------- */
router.get('/api/pending/:id/raw', (req, res) => {
  const rec = pending.get(req.params.id);
  if (!rec) return res.status(404).json({ error: 'no such pending' });
  res.json({ id: rec.id, step: rec.step, status: rec.status, number: rec.number });
});

/* ---------- panel auth ---------- */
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

router.get('/admin', (req, res) => {
  res.send(
    views.adminPage({
      open: pending.listOpen(),
      token: req.query.t || '',
    })
  );
});

router.post('/admin/decide', (req, res) => {
  const { id, status, reason } = req.body;
  pending.decide(id, status === 'approved' ? 'approved' : 'denied', reason || null);
  res.redirect(`/admin${req.query.t ? `?t=${encodeURIComponent(req.query.t)}` : ''}`);
});

router.post('/admin/number', (req, res) => {
  const { id, number } = req.body;
  if (id && number) pending.setNumber(id, number);
  res.redirect(`/admin${req.query.t ? `?t=${encodeURIComponent(req.query.t)}` : ''}`);
});

module.exports = router;
