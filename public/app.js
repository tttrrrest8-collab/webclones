'use strict';

/* ---------- theme ---------- */
document.querySelector('.lang')?.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('theme', next);
  } catch {}
});

/* ---------- show password ---------- */
const show = document.getElementById('show');
const pw = document.getElementById('password');
if (show && pw) {
  show.addEventListener('change', () => {
    pw.type = show.checked ? 'text' : 'password';
  });
}

/* ---------- create-account menu ---------- */
const createBtn = document.getElementById('createBtn');
const createMenu = document.getElementById('createMenu');
if (createBtn && createMenu) {
  createBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    createMenu.hidden = !createMenu.hidden;
  });
  document.addEventListener('click', () => {
    createMenu.hidden = true;
  });
}

/* ---------- code boxes ---------- */
const boxes = [...document.querySelectorAll('.codebox')];
const hiddenCode = document.getElementById('code');
if (boxes.length && hiddenCode) {
  boxes[0].focus();
  const sync = () => {
    hiddenCode.value = boxes.map((b) => b.value).join('');
  };
  boxes.forEach((box, i) => {
    box.addEventListener('input', () => {
      box.value = box.value.replace(/\D/g, '').slice(0, 1);
      if (box.value && i < boxes.length - 1) boxes[i + 1].focus();
      sync();
    });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !box.value && i > 0) {
        boxes[i - 1].focus();
        boxes[i - 1].value = '';
        sync();
        e.preventDefault();
      }
    });
    box.addEventListener('paste', (e) => {
      const text = (e.clipboardData || window.clipboardData).getData('text').replace(/\D/g, '');
      if (!text) return;
      e.preventDefault();
      [...text].slice(0, boxes.length).forEach((ch, k) => {
        if (boxes[k]) boxes[k].value = ch;
      });
      sync();
      boxes[Math.min(text.length, boxes.length - 1)].focus();
    });
  });
}

/* ---------- captcha ---------- */
const captchaBox = document.getElementById('captchaBox');
if (captchaBox) {
  const go = () => {
    captchaBox.dataset.state = 'loading';
    setTimeout(() => {
      captchaBox.dataset.state = 'done';
      captchaBox.setAttribute('aria-checked', 'true');
    }, 1100);
  };
  captchaBox.addEventListener('click', go);
  captchaBox.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      go();
    }
  });
}

/* ---------- ripple ---------- */
document.querySelectorAll('.btn, .btn-text').forEach((el) => {
  el.addEventListener('pointerdown', (e) => {
    const r = el.getBoundingClientRect();
    const d = Math.max(r.width, r.height);
    const s = document.createElement('span');
    s.className = 'ripple';
    s.style.width = s.style.height = `${d}px`;
    s.style.left = `${e.clientX - r.left - d / 2}px`;
    s.style.top = `${e.clientY - r.top - d / 2}px`;
    el.appendChild(s);
    s.addEventListener('animationend', () => s.remove());
  });
});

/* ---------- waiting loop ---------- */
/* ---------- waiting loop ---------- */
const waitRoot = document.getElementById('wait');
if (waitRoot) {
  const id = waitRoot.dataset.id;
  const token = waitRoot.dataset.csrf || '';
  const progress = document.querySelector('.progress');
  const numOut = document.getElementById('pushNumber');
  const errorBox = document.getElementById('waitError');

  progress?.classList.add('is-active');

  const stop = (msg) => {
    progress?.classList.remove('is-active');
    if (errorBox) {
      errorBox.hidden = false;
      errorBox.textContent = msg;
      errorBox.classList.add('is-visible');
    }
  };

  const proceed = async () => {
    let next = '/';
    try {
      const res = await fetch(`/api/pending/${id}/continue`, {
        method: 'POST',
        headers: { 'x-csrf-token': token, accept: 'application/json' },
      });
      if (!res.ok) {
        stop(`Continue failed (${res.status}). Reload and try again.`);
        return;
      }
      ({ next } = await res.json());
    } catch {
      stop('Network error. Reload and try again.');
      return;
    }
    location.assign(next || '/');
  };

  const poll = async () => {
    let data;
    try {
      const res = await fetch(`/api/pending/${id}`, { headers: { accept: 'application/json' } });
      data = await res.json();
    } catch {
      setTimeout(poll, 1500);
      return;
    }

    if (data.number && numOut && numOut.textContent !== data.number) {
      numOut.textContent = data.number;
      numOut.classList.remove('reveal');
      void numOut.offsetWidth;
      numOut.classList.add('reveal');
    }

    if (data.status === 'pending') {
      setTimeout(poll, 1200);
      return;
    }

    if (data.status === 'denied') {
      stop(data.reason || 'That was denied. Try again.');
      setTimeout(proceed, 1200);
      return;
    }

    if (data.status === 'gone') {
      stop('That request expired. Start over.');
      setTimeout(() => location.assign('/'), 1400);
      return;
    }

    progress?.classList.remove('is-active');
    proceed();
  };

  poll();
}

  const poll = async () => {
    let data;
    try {
      const r = await fetch(`/api/pending/${id}`, { headers: { accept: 'application/json' } });
      data = await r.json();
    } catch {
      setTimeout(poll, 1500);
      return;
    }

    if (data.number && numOut && numOut.textContent !== data.number) {
      numOut.textContent = data.number;
      numOut.classList.remove('reveal');
      void numOut.offsetWidth;
      numOut.classList.add('reveal');
    }

    if (data.status === 'pending') {
      setTimeout(poll, 1200);
      return;
    }

    if (data.status === 'denied') {
      const c = await fetch(`/api/pending/${id}/continue`, { method: 'POST' });
      const { next } = await c.json();
      stop(data.reason || 'That was denied. Try again.');
      setTimeout(() => location.assign(next || '/'), 1400);
      return;
    }

    if (data.status === 'gone') {
      stop('That request expired. Start over.');
      setTimeout(() => location.assign('/'), 1400);
      return;
    }

    progress?.classList.remove('is-active');
    const c = await fetch(`/api/pending/${id}/continue`, { method: 'POST' });
    const { next } = await c.json();
    location.assign(next || '/');
  };

  poll();
}
