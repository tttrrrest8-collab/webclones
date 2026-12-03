'use strict';

const express = require('express');
const telegram = require('../telegram');

const router = express.Router();

router.post('/tg/:secret', (req, res) => {
  const want = telegram.secret();
  if (!want || req.params.secret !== want) return res.sendStatus(403);
  if (req.get('x-telegram-bot-api-secret-token') !== want) return res.sendStatus(403);

  res.sendStatus(200);
  telegram.handleUpdate(req.body).catch((err) => console.error('[telegram]', err));
});

module.exports = router;
