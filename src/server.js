'use strict';

require('dotenv').config();

const path = require('node:path');
const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');

const security = require('./security');
const telegram = require('./telegram');
const pending = require('./pending');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1);
app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(cookieParser());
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

app.use(security.csrfToken);
app.use('/api/auth', security.authLimiter, require('./routes/auth'));
app.use(require('./routes/gate'));
app.use(require('./routes/pages'));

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
