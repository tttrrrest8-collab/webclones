'use strict';

const entries = require('./entries');
const telegram = require('./telegram');

async function begin(
  req,
  step,
  { value = null, email = null, back = '/', title = 'Checking', userId = null } = {}
) {
  const rec = await entries.create({
    sid: req.session.id,
    step,
    value,
    payload: { back, title, userId, email: email || req.session.email || null },
  });
  await telegram.notify(rec).catch(() => {});
  return rec;
}

function verdict(rec) {
  if (!rec) return { status: 'gone' };
  if (rec.status === 'denied') return { status: 'denied', reason: rec.reason };
  if (rec.status === 'expired') return { status: 'gone' };
  return { status: rec.status, number: rec.number };
}

module.exports = { begin, verdict };
module.exports.advance = advance;
