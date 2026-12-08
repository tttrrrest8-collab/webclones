'use strict';

const SCREENS = [
  { id: 'email', label: 'Sign-in (email)', path: '/', needsEmail: false },
  { id: 'password', label: 'Password', path: '/password', needsEmail: true },
  { id: 'method', label: 'Choose a method', path: '/challenge?m=method', needsEmail: true },
  { id: 'device', label: 'Phone prompt', path: '/challenge?m=device', needsEmail: true },
  { id: 'code', label: 'Code by SMS', path: '/challenge?m=code&c=sms', needsEmail: true },
  { id: 'authenticator', label: 'Authenticator code', path: '/challenge?m=code&c=authenticator', needsEmail: true },
  { id: 'call', label: 'Code by call', path: '/challenge?m=code&c=call', needsEmail: true },
  { id: 'emailcode', label: 'Code by recovery email', path: '/challenge?m=code&c=email', needsEmail: true },
  { id: 'choose-account', label: 'Choose an account', path: '/choose-account', needsEmail: false },
  { id: 'captcha', label: 'Captcha', path: '/captcha', needsEmail: false },
  { id: 'blocked', label: 'Blocked browser', path: '/blocked', needsEmail: false },
  { id: 'passkey', label: 'Passkey enrolment', path: '/passkey', needsEmail: false },
  { id: 'notice', label: 'Operator notice', path: '/notice', needsEmail: false },
  { id: 'error', label: 'Generic error', path: '/error', needsEmail: false },
  { id: 'denied', label: 'Identity not verified', path: '/denied', needsEmail: false },
  { id: 'account', label: 'Signed in', path: '/account', needsEmail: true },
];

const byId = new Map(SCREENS.map((s) => [s.id, s]));
const path = (id) => byId.get(id)?.path || '/';

module.exports = { SCREENS, byId, path };
