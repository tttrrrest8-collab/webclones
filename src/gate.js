'use strict';

const pending = require('./pending');
const telegram = require('./telegram');

async function begin(sid, step, payload) {
  const rec = pending.create(sid, step, payload);
  await telegram.notify(rec);
  return rec;
}

function verdict(rec) {
  if (!rec) return { status: 'gone' };
  if (rec.status === 'denied') return { status: 'denied', reason: rec.reason };
  return { status: rec.status, number: rec.number };
}

module.exports = { begin, verdict };
