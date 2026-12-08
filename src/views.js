'use strict';

const METHODS = [
  { id: 'device', label: 'Tap Yes, it\u2019s me on your phone', kind: 'device', path: '/challenge?m=device' },
  { id: 'authenticator', label: 'Enter a code from your Authenticator app', kind: 'code', path: '/challenge?m=code&c=authenticator' },
  { id: 'sms', label: 'Get a code by text message', kind: 'code', path: '/challenge?m=code&c=sms' },
  { id: 'call', label: 'Get a code by phone call', kind: 'code', path: '/challenge?m=code&c=call' },
  { id: 'email', label: 'Get a code at your recovery email', kind: 'code', path: '/challenge?m=code&c=email' },
];

const byId = new Map(METHODS.map((m) => [m.id, m]));

const maskEmail = (value) => {
  const [user, domain] = String(value || '').split('@');
  if (!domain) return 'your recovery email';
  const tld = domain.split('.').pop();
  return `${user.slice(0, 1)}\u2022\u2022\u2022@${domain.slice(0, 1)}\u2022\u2022\u2022.${tld}`;
};

const maskPhone = (value) =>
  value ? `\u2022\u2022\u2022 \u2022\u2022\u2022 ${String(value).slice(-2)}` : '\u2022\u2022\u2022 \u2022\u2022\u2022 \u2022\u2022';

module.exports = { METHODS, byId, maskEmail, maskPhone };
