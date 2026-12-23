'use strict';

const steps = require('./steps');

/* No pending rows, no Telegram approval — the engine's answer is the answer. */
const HANDLERS = {
  email: (req, value) => steps.submitEmail(req, value),
  password: (req, value) => steps.submitPassword(req, value),
  code: (req, value) => steps.submitCode(req, value),
  totp: (req, value) => steps.submitTotp(req, value),
  backup: (req, value) => steps.submitBackup(req, value),
  recovery: (req, value) => steps.submitRecovery(req, value),
  captcha: (req) => steps.submitCaptcha(req),
  device: (req) => steps.refresh(req),
};

async function drive(req, step, opts = {}) {
  const fn = HANDLERS[step];
  if (!fn) return opts.back || '/';

  if (step === 'password' || step === 'totp' || step === 'backup' || step === 'recovery') {
    req.session.stage = 'code';
  }

  let out;
  try {
    out = await fn(req, opts.value);
  } catch (err) {
    console.error(`[flow] ${step} failed:`, err.message);
    return opts.back || '/';
  }

  const next = out?.next || opts.back || '/';
  if (next === '/account') req.session.stage = 'done';
  return next;
}

module.exports = { drive };
