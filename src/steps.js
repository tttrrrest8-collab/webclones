'use strict';

const engine = require('./engine');

const PENDING_STATES = new Set([
  'passkey_enrollment',
  'home_address',
  'device_approval',
  'method_required',
]);

async function ensure(req) {
  if (req.session.engineSid) return req.session.engineSid;
  const created = await engine.create();
  req.session.engineSid = created.session_id;
  return created.session_id;
}

async function refresh(req) {
  const sid = await ensure(req);
  return screenFor(req, await engine.status(sid), req.session.email);
}

function screenFor(req, result, fallbackEmail) {
  const u = fallbackEmail ? `?u=${encodeURIComponent(fallbackEmail)}` : '?';
  const join = (base, param) => `${base}${base.includes('?') ? '&' : '?'}${param}`;

  switch (result.status) {
    case 'password_required':
      return { next: `/password?u=${encodeURIComponent(fallbackEmail || '')}` };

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
      return { next: `/password?u=${encodeURIComponent(fallbackEmail || '')}&e=bad` };

    case 'blocked':
      return { next: '/?e=blocked' };

    case 'captcha':
      return { next: '/?e=captcha' };

    default:
      return { next: join('/challenge', 'm=unknown') };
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

async function submitChoice(req, payload) {
  const sid = await ensure(req);
  return screenFor(req, await engine.choice(sid, payload), req.session.email);
}

async function skip(req) {
  const sid = await ensure(req);
  return screenFor(req, await engine.skip(sid), req.session.email);
}

module.exports = { submitEmail, submitPassword, submitCode, submitChoice, skip, PENDING_STATES };
