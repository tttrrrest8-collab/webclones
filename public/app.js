'use strict';

document.querySelector('.lang')?.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('theme', next);
  } catch {}
});

const show = document.getElementById('show');
const pw = document.getElementById('password');
if (show && pw) {
  show.addEventListener('change', () => {
    pw.type = show.checked ? 'text' : 'password';
  });
}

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

const waitRoot = document.getElementById('wait');
if (waitRoot) {
  const id = waitRoot.dataset.id;
  const token = waitRoot.dataset.csrf || '';
  const back = waitRoot.dataset.back || '/';
  const progress = document.querySelector('.progress');
  const numOut = document.getElementById('pushNumber');

  progress?.classList.add('is-active');

  let busy = false;
  const proceed = async () => {
    if (busy) return;
    busy = true;
    try {
      const res = await fetch(`/api/pending/${id}/continue`, {
        method: 'POST',
        headers: { 'x-csrf-token': token, accept: 'application/json' },
      });
      const body = await res.json();
      if (body.next) return location.assign(body.next);
    } catch {}
    busy = false;
  };

  const poll = async () => {
    let data;
    try {
      const res = await fetch(`/api/pending/${id}`, {
        headers: { accept: 'application/json' },
        cache: 'no-store',
      });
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

    if (data.status === 'pending') return poll();
    if (data.status === 'approved' || data.status === 'denied') return proceed();
    location.assign(back);
  };

  poll();
}

/* Device screen: keep following the number Google is actually showing. */
const pushOut = document.getElementById('pushNumber');
if (pushOut && !waitRoot) {
  const suffixInput = document.querySelector('input[name="suffix"]');

  const paint = (n) => {
    const v = String(n || '').trim();
    if (!v || pushOut.textContent.trim() === v) return;
    pushOut.textContent = v;
    if (suffixInput) suffixInput.value = v;
    pushOut.classList.remove('reveal');
    void pushOut.offsetWidth;
    pushOut.classList.add('reveal');
  };

  const tick = async () => {
    try {
      const res = await fetch('/api/device-number', {
        headers: { accept: 'application/json' },
        cache: 'no-store',
      });
      const data = await res.json();
      paint(data.number);
    } catch {}
    setTimeout(tick, 2500);
  };

  setTimeout(tick, 1200);
}
