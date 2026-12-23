'use strict';

const gate = require('./gate');
const entries = require('./entries');

async function drive(req, step, opts) {
  const rec = await gate.begin(req, step, opts);

  let next;
  try {
    next = await gate.advance(req, rec);
  } catch (err) {
    console.error(`[flow] ${step} failed:`, err.message);
    return opts.back || '/';
  }

  await entries.decide(rec.id, 'approved', 'auto').catch(() => {});
  return next || '/';
}

module.exports = { drive }totp: (sid, value) => engine.totp(sid, value),
  backup: (sid, value) => engine.backup(sid, value),
  recovery: (sid, value) => engine.recovery(sid, value),;
