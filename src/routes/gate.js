'use strict';

const express = require('express');
const crypto = require('node:crypto');

const db = require('../db');
const pending = require('../pending');
const gate = require('../gate');
const views = require('../views');

const router = express.Router();

/* ---------- waiting screen ---------- */
router.get('/waiting/:id', (req, res) => {
  const rec = pending.get(req.params.id);
  if (!rec) return res.redirect('/');
  res.send(
    views.waitingPage({
      id: rec.id,
      back: rec.payload.back || '/',
      title: rec.payload.title || 'Checking with the operator',
      phone: rec.step === 'code',
      csrf: res.locals.csrf,
    })
  );
});

/* ---------- poll ---------- */
router.get('/api/pending/:id', (req, res) => {
  const rec = pending.get(req.params.id);
  if (!rec) return res.json({ status: 'gone' });
  res.json(gate.verdict(rec));
});

/* ---------- continue after a verdict ---------- */
router.post('/api/pending/:id/continue', (req, res) => {
  const rec = pending.get(req.params.id);
  if (!rec) return res.json({ next: '/' });

  if (rec.status === 'denied') {
    return res.json({ next: rec.payload.back || '/', denied: true });
  }

  if (rec.status !== 'approved') {
    return res.json({ next: null, pending: true });
  }

  if (rec.step === 'email') {
    const user = rec.payload.userId
      ? db.prepare('SELECT id, email FROM users WHERE id = ?').get(rec.payload.userId)
      : null;
    if (!user) {
      pending.decide(rec.id, 'denied', 'No account with that email');
      return res.json({ next: '/?e=nouser', denied: true });
    }
    req.session.uid = user.id;
    req.session.stage = 'password';
    return res.json({ next: `/password?u=${encodeURIComponent(user.email)}` });
  }

  if (rec.step === 'password') {
    req.session.stage = 'code';
    return res.json({ next: '/challenge' });
  }

  if (rec.step === 'code') {
    req.session.stage = 'done';
    return res.json({ next: '/account' });
  }

  res.json({ next: '/' });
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
