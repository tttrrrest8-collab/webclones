'use strict';

require('dotenv').config();

const path = require('node:path');
const express = require('express');
const session = require('express-session');

const security = require('./security');
const telegram = require('./telegram');
const pending = require('./pending');

const app = express();
const PORT = process.env.PORT || 3000;

if (typeof security.csrf !== 'function') {
  throw new Error('src/security.js must export a csrf middleware');
}
if (typeof security.authLimiter !== 'function') {
  throw new Error('src/security.js must export an authLimiter middleware');
}

function mount(prefix, router, label) {
  if (typeof router !== 'function') {
    throw new Error(`${label} did not export a function — check its module.exports`);
  }
  app.use(prefix, router);
}

app.set('trust proxy', 1);
app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use(
  session({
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
  })
);

app.use(security.csrf);

mount('/api/auth', security.authLimiter, 'security.authLimiter');
mount('/api/auth', require('./routes/auth'), 'src/routes/auth.js');
mount('/', require('./routes/gate'), 'src/routes/gate.js');
mount('/', require('./routes/pages'), 'src/routes/pages.js');

app.use((req, res) => res.status(404).send('Not found'));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).send('Something went wrong');
});

app.listen(PORT, () => {
  console.log(`http://localhost:${PORT}`);
  telegram.start();
});

setInterval(() => pending.sweep(), 60_000);
