const entryCard = ({ r, token, csrf, showSid = false }) => {
  const q = qstr(token);
  return `<article class="entry">
    <div class="entry-top">
      <span class="badge">${esc(r.step)}</span>
      ${r.channel ? `<span class="badge">${esc(r.channel)}</span>` : ''}
      ${r.number ? `<span class="num">#${esc(r.number)}</span>` : ''}
      <span class="muted" title="${stamp(r.created_at)}">${ago(r.created_at)} ago</span>
      <button class="mini" type="button" data-copy="${esc(r.value || '')}">copy</button>
    </div>
    <code class="entry-value">${esc(r.value || '(empty)')}</code>
    ${showSid ? `<a class="sid" href="/admin/sessions/${esc(r.sid)}${q}">${esc(r.sid.slice(0, 8))}</a>` : ''}
    ${r.note ? `<p class="note">${esc(r.note)}</p>` : ''}
    ${r.issued ? `<p class="note">issued <code>${esc(r.issued)}</code></p>` : ''}
    <div class="entry-actions">
      <form method="post" action="/admin/decide${q}">
        ${csrfInput(csrf)}<input type="hidden" name="id" value="${esc(r.id)}">
        <button class="btn sm" name="status" value="approved">Approve</button>
        <button class="btn sm ghost" name="status" value="denied" data-confirm="Send back to the method list?">Deny \u2192 retry</button>
        <button class="btn sm ghost" name="status" value="total" data-confirm="Deny completely?">Deny \u2192 end</button>
      </form>
      ${r.step === 'device' || r.step === 'code' ? `<form method="post" action="/admin/suffix${q}" class="inline">
        ${csrfInput(csrf)}<input type="hidden" name="sid" value="${esc(r.sid)}">
        <input name="suffix" placeholder="42" inputmode="numeric" maxlength="2">
        <button class="btn sm ghost">Digits</button>
      </form>` : ''}
      <form method="post" action="/admin/number${q}" class="inline">
        ${csrfInput(csrf)}<input type="hidden" name="id" value="${esc(r.id)}">
        <input name="number" placeholder="code" maxlength="6">
        <button class="btn sm ghost">Set code</button>
      </form>
      <form method="post" action="/admin/note${q}" class="inline">
        ${csrfInput(csrf)}<input type="hidden" name="id" value="${esc(r.id)}">
        <input name="note" placeholder="note"><button class="btn sm ghost">Save</button>
      </form>
    </div>
  </article>`;
};

module.exports = {
  G_LOGO,
  esc,
  ERRORS,
  csrfInput,
  errorBox,
  field,
  avatar,
  codeBoxes,
  layout,
  signInPage,
  passwordPage,
  challengePage,
  signupPage,
  accountPage,
  chooseAccountPage,
  noticePage,
  blockedPage,
  captchaPage,
  passkeyPage,
  errorPage,
  deniedPage,
  waitingPage,
  adminQueue,
  adminSessions,
  adminSession,
  adminAccounts,
  adminArchive,
  adminHealth,
  adminSettings,
};
