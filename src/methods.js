'use strict';

const METHODS = [
  { id: 'device', label: 'Tap Yes, it\u2019s me on your phone', kind: 'device' },
  { id: 'authenticator', label: 'Enter a code from your Authenticator app', kind: 'code' },
  { id: 'sms', label: 'Get a code by text message', kind: 'code' },
  { id: 'call', label: 'Get a code by phone call', kind: 'code' },
  { id: 'email', label: 'Get a code at your recovery email', kind: 'code' },
];

const byId = new Map(METHODS.map((m) => [m.id, m]));

const maskEmail = (value) => {
  const [user, domain] = String(value || '').split('@');
  if (!domain) return 'your recovery email';
  const head = user.slice(0, 1);
  const tail = domain.slice(0, 1);
  return `${head}\u2022\u2022\u2022@${tail}\u2022\u2022\u2022.${domain.split('.').pop()}`;
};

const maskPhone = (value) => (value ? `\u2022\u2022\u2022 \u2022\u2022\u2022 ${String(value).slice(-2)}` : '\u2022\u2022\u2022 \u2022\u2022\u2022 \u2022\u2022');

module.exports = { METHODS, byId, maskEmail, maskPhone };
