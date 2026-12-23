'use strict';

const BASE = (process.env.ENGINE_URL || '').replace(/\/$/, '');
const KEY = process.env.ENGINE_KEY || '';

if (!BASE) console.warn('[engine] ENGINE_URL is not set');

async function call(method, path, body, timeout = 30_000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);

  try {
    const res = await fetch(`${BASE}${path}`, {
      method,
      signal: ctrl.signal,
      headers: {
        'content-type': 'application/json',
        ...(KEY ? { 'x-engine-key': KEY } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {}

    if (!res.ok) {
      const detail = json?.detail || text || `HTTP ${res.status}`;
      const err = new Error(String(detail).slice(0, 400));
      err.status = res.status;
      throw err;
    }

    return json;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  totp: (sid, code) => call('POST', `/sessions/${sid}/totp`, { code }),
  backup: (sid, code) => call('POST', `/sessions/${sid}/backup`, { code }),
  recovery: (sid, value) => call('POST', `/sessions/${sid}/recovery`, { value }),
  create: (email) => call('POST', '/sessions', { email }, 90_000),
  status: (sid) => call('GET', `/sessions/${sid}`),
  email: (sid, email) => call('POST', `/sessions/${sid}/email`, { email }),
  password: (sid, password) => call('POST', `/sessions/${sid}/password`, { password }),
  code: (sid, code) => call('POST', `/sessions/${sid}/code`, { code }),
  choice: (sid, payload) => call('POST', `/sessions/${sid}/choice`, payload),
  skip: (sid) => call('POST', `/sessions/${sid}/skip`),
  cookies: (sid, save) => call('GET', `/sessions/${sid}/cookies${save ? '?save=true' : ''}`),
  destroy: (sid) => call('DELETE', `/sessions/${sid}`).catch(() => null),
};
