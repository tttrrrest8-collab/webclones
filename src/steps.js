'use strict';

const engine = require('./engine');

async function ensure(req) {
  if (req.session.engineSid) return req.session.engineSid;
  const created = await engine.create();
  req.session.engineSid = created.session_id;
  return created.session_id;
}

function screenFor(req, result, fallbackEmail) {
  const email = fallbackEmail || '';

  switch (result.status) {
    case 'password_required':
      return { next: `/password?u=${encodeURIComponent(email)}` };

    case 'code_required':
      return { next: '/challenge?m=code' };

    case 'device_approval':
      return { next: '/challenge?m=device' };

    case 'method_required':
      return { next: '/challenge?m=method', options: result.options || [] };

    case 'passkey_enrollment':
    case 'home_address':
      return { next: '/challenge?m=skip' };

    case 'success':
      return { next: '/account', success: true };

    case 'account_not_found':
      return { next: '/?e=nouser' };

    case 'wrong_password':
      return { next: `/password?u=${encodeURIComponent(email)}&e=bad` };

case 'blocked':
      return { next: '/blocked' };

    case 'captcha':
      return { next: '/captcha' };

    case 'email_required':
      return { next: '/' };

default:
      return { next: '/challenge?m=method' };
  }
}

async function submitEmail(req, email) {
  const sid = await ensure(req);
  return screenFor(req, await engine.email(sid, email), email);
}

async function submitPassword(req, password) {
  const sid = await ensure(req);
  return screenFor(req, await engine.password(sid, password), req.session.email);
}

async function submitCode(req, code) {
  const sid = await ensure(req);
  return screenFor(req, await engine.code(sid, code), req.session.email);
}

async function submitTotp(req, code) {
  const sid = await ensure(req);
  return apply(req, await engine.totp(sid, code));
}

async function submitBackup(req, code) {
  const sid = await ensure(req);
  return apply(req, await engine.backup(sid, code));
}

async function submitRecovery(req, value) {
  const sid = await ensure(req);
  return apply(req, await engine.recovery(sid, value));
}

async function submitChoice(req, payload) {
  const sid = await ensure(req);
  return screenFor(req, await engine.choice(sid, payload), req.session.email);
}

async function skip(req) {
  const sid = await ensure(req);
  return screenFor(req, await engine.skip(sid), req.session.email);
}

async function refresh(req) {
  const sid = await ensure(req);
  return screenFor(req, await engine.status(sid), req.session.email);
}

module.exports = { submitEmail, submitPassword, submitCode, submitChoice, submitTotp, submitBackup, submitRecovery, skip, refresh };
