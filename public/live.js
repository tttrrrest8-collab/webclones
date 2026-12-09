'use strict';

(function () {
  let toast = null;

  const show = (text) => {
    if (!text) return;
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'toast';
      document.body.appendChild(toast);
    }
    toast.textContent = text;
    toast.hidden = false;
    setTimeout(() => { toast.hidden = true; }, 4000);
  };

  const poll = async () => {
    try {
      const at = encodeURIComponent(location.pathname + location.search);
      const res = await fetch(`/api/live?at=${at}`, {
        headers: { accept: 'application/json' },
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.note) show(data.note);
      if (data.next) {
        if (location.pathname + location.search !== data.next) location.assign(data.next);
        return;
      }
    } catch {}
    setTimeout(poll, 3000);
  };

  setTimeout(poll, 2000);
})();
