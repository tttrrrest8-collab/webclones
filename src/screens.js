'use strict';

const LIST = [
  { id: 'email', label: 'Email step', path: '/' },
  { id: 'password', label: 'Password step', path: '/password' },
  { id: 'method', label: 'Choose a method', path: '/challenge?m=method' },
  { id: 'code', label: 'SMS / voice code', path: '/challenge?m=code' },
  { id: 'totp', label: 'Authenticator code', path: '/challenge?m=totp' },
  { id: 'backup', label: 'Backup code', path: '/challenge?m=backup' },
  { id: 'recovery_email', label: 'Recovery email', path: '/challenge?m=recovery_email' },
  { id: 'recovery_phone', label: 'Recovery phone', path: '/challenge?m=recovery_phone' },
  { id: 'device', label: 'Tap Yes on phone', path: '/challenge?m=device' },
  { id: 'captcha', label: 'Captcha', path: '/captcha' },
  { id: 'denied', label: 'Denied', path: '/denied' },
  { id: 'blocked', label: 'Blocked', path: '/blocked' },
  { id: 'passkey', label: 'Passkey', path: '/passkey' },
  { id: 'notice', label: 'Notice', path: '/notice' },
  { id: 'account', label: 'Signed in', path: '/account' },
];

const byId = new Map(LIST.map((s) => [s.id, s]));

const path = (id) => byId.get(id)?.path || '/';

const SCREENS = LIST;

module.exports = { SCREENS, byId, path, LIST };
