'use strict';

const express = require('express');

const router = express.Router();
const ENGINE = String(process.env.ENGINE_URL || '').replace(/\/+$/, '');

const HOP = new Set([
  'host',
  'connection',
  'keep-alive',
  'content-length',
  'accept-encoding',
  'cookie',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

router.use(express.urlencoded({ extended: false, limit: '5mb' }));
router.use(express.raw({ type: '*/*', limit: '20mb' }));

const strip = (url) => String(url || '').replace(/^https?:\/\/(www\.)?accounts\.google\.com/, '/p');

const rewrite = (html) =>
  String(html)
    .replace(/https?:\/\/(www\.)?accounts\.google\.com/gi, '/p')
    .replace(/(\saction=")\//gi, '$1/p/')
    .replace(/(\shref=")\//gi, '$1/p/');

async function createSession() {
  const res = await fetch(`${ENGINE}/session`, { method: 'POST' });
  if (!res.ok) throw new Error(`session ${res.status}`);
  return (await res.json()).session_id;
}

async function step(sid, path, method, body) {
  const res = await fetch(`${ENGINE}/step`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sid, path, method, body }),
  });
  if (!res.ok) throw new Error(`step ${res.status}`);
  return res.json();
}

const waiting = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="refresh" content="2"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Waiting</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
font:16px/1.5 "Google Sans",Roboto,Arial,sans-serif;color:#444746}
.b{width:56px;height:56px;border:4px solid #dadce0;border-top-color:#0b57d0;border-radius:50%;
animation:s .9s linear infinite}@keyframes s{to{transform:rotate(360deg)}}</style></head>
<body><div class="b" aria-label="Waiting for the operator"></div></body></html>`;

router.all('/*', async (req, res) => {
  if (!ENGINE) return res.status(503).send('ENGINE_URL is not set');

  try {
    if (!req.session.engineSid) {
      req.session.engineSid = await createSession();
    }
  } catch (err) {
    return res.status(502).send(`Engine unreachable: ${String(err.message || err)}`);
  }

  const path = req.originalUrl.replace(/^\/p/, '') || '/';
  const body = req.body && !Buffer.isBuffer(req.body) ? req.body : {};

  let out;
  try {
    out = await step(req.session.engineSid, path, req.method, body);
  } catch (err) {
    return res.status(502).send(`Engine error: ${String(err.message || err)}`);
  }

  if (out.paused) return res.send(waiting);

  res.status(out.status || 200);

  const headers = out.headers || {};
  for (const [key, value] of Object.entries(headers)) {
    const lower = key.toLowerCase();
    if (lower === 'location') res.setHeader('location', strip(value));
    else if (!['content-encoding', 'transfer-encoding', 'content-length', 'connection', 'set-cookie'].includes(lower)) {
      res.setHeader(key, value);
    }
  }

  const html = String(headers['content-type'] || '').includes('text/html');
  res.send(html ? rewrite(out.body) : out.body);
});

module.exports = router;
