'use strict';

require('dotenv').config();

const proxy = require('./routes/proxy');
const path = require('node:path');
const express = require('express');
const session = require('express-session');

const security = require('./security');
const telegram = require('./telegram');
const entries = require('./entries');
const { ensureSchema, tables, one, query } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

const DEMO_EMAIL = (process.env.DEMO_EMAIL || 'earnust@gmail.com').toLowerCase();
const DEMO_NAME = process.env.DEMO_NAME || 'Demo User';
const DEMO_PHONE = process.env.DEMO_PHONE || '+1555014821';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Password123!';

function mount(prefix, router, label) {
  if (typeof router !== 'function') throw new Error(`${label} did not export a function`);
  app.use(prefix, router);
}

async function ensureDemoUser() {
  try {
    if (await one('SELECT id FROM users WHERE email = $1', [DEMO_EMAIL])) return;
    const hash = await security.hashPassword(DEMO_PASSWORD);
    await query(
      `INSERT INTO users (email, name, phone, password_hash, created_at)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (email) DO NOTHING`,
      [DEMO_EMAIL, DEMO_NAME, DEMO_PHONE, hash, Date.now()]
    );
    console.log(`[seed] created ${DEMO_EMAIL}`);
  } catch (err) {
    console.error('[seed] failed:', err.message);
  }
}

app.set('trust proxy', 1);
app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/healthz', async (req, res) => {
  const t = await tables().catch((e) => ({ error: e.message }));
  const ok = Boolean(t) && !t.error && Object.values(t).every(Boolean);
  res.status(ok ? 200 : 503).json({
    ok,
    tables: t,
    engine: Boolean(process.env.ENGINE_URL),
    telegram: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID),
    node: process.version,
  });
});

mount('/', require('./routes/telegram'), 'src/routes/telegram.js');

app.use(session({
  name: 'sid',
  secret: process.env.SESSION_SECRET || 'dev-secret-change-me',
  resave: false,
  saveUninitialized: true,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 12,
  },
}));

app.use(security.csrf);

mount('/', require('./routes/gate'), 'src/routes/gate.js');
mount('/api/auth', security.authLimiter, 'security.authLimiter');
mount('/api/auth', require('./routes/auth'), 'src/routes/auth.js');
mount('/', require('./routes/pages'), 'src/routes/pages.js');

app.use((req, res) => res.status(404).send('Not found'));
app.use('/p', proxy);

app.use((err, req, res, next) => {
  console.error('[500]', req.method, req.originalUrl, '\n', err.stack || err.message);
  if (req.query.debug || req.get('accept')?.includes('application/json')) {
    return res.status(500).json({ error: err.message, where: `${req.method} ${req.originalUrl}` });
  }
  res.status(500).send('Something went wrong');
});

(async () => {
  const ok = await ensureSchema();
  console.log(`[schema] ${ok ? 'ready' : 'INCOMPLETE — see errors above'}`);
  await ensureDemoUser();

  app.listen(PORT, () => {
    console.log(`http://localhost:${PORT}`);
    telegram.start();
  });

  setInterval(() => {
    entries.expire().catch(() => {});
    entries.prune().catch(() => {});
  }, 60_000);
})().catch((err) => {
  console.error('startup failed', err);
  process.exit(1);
});
