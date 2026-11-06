# Google sign-in clone with human approval

A sign-in flow that looks like Google's, but decides nothing on its own. Every
email, password and verification code is posted to a Telegram bot (or a local
operator panel) and waits there until a human approves or denies it. The browser
sits on a waiting screen with an indeterminate progress bar until a verdict
lands. Denials come back as inline errors on the original screen.

The push-notification number is typed by the operator with `/num 42` and appears
on the waiting screen's phone mockup, so the digits are never in the page source.

---

## 1. Requirements

- Node.js 20 or newer (`fetch` is used in the bot, no polyfill)
- npm
- A Telegram account, if you want the bot path
- Optional: a server if you want it reachable off your machine

---

## 2. Install

```bash
git clone <your-repo-url> google-clone
cd google-clone
npm install
```

If `better-sqlite3` fails to build, install build tools first:

```bash
# Debian / Ubuntu
sudo apt install -y build-essential python3

# macOS
xcode-select --install
```

---

## 3. Configure

Copy the example file and fill it in:

```bash
cp .env.example .env
```

```ini
PORT=3000
SESSION_SECRET=replace-with-64-random-chars
ADMIN_TOKEN=replace-with-another-long-random-string
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
NODE_ENV=development
```

Generate the two secrets:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Run it twice, once for each value.

`ADMIN_TOKEN` protects `/admin`. Leave `TELEGRAM_*` empty and the app still works
— it just uses the panel only.

### 3a. Create the bot

1. Message **@BotFather** on Telegram, send `/newbot`, follow the prompts.
2. Copy the token into `TELEGRAM_BOT_TOKEN`.
3. Send your new bot any message, then fetch the chat id:

```bash
curl -s "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getUpdates" | grep -o '"id":[0-9-]*' | head
```

The number beside `"chat"` is your `TELEGRAM_CHAT_ID`. For a group, add the bot
to the group first, then read the negative id from the same response.

4. Restart the app. The console should print `http://localhost:3000` and no
   `[telegram] disabled` line.

---

## 4. Seed a test account

```bash
npm run seed
```

Creates `earnust@gmail.com` with password `Password123!` and phone
`+1555014821`.

---

## 5. Run locally

```bash
npm run dev
```

Open <http://localhost:3000>.

### Walkthrough

1. Type `earnust@gmail.com`, press **Next**.
2. The browser lands on `/waiting/<id>` and the progress bar starts.
3. Telegram posts the email with **Approve** / **Deny**.
4. Press **Approve** — the page moves to the password screen on its own.
5. Type `Password123!`, press **Next**, approve again.
6. The phone mockup appears with `--` in place of the number.
7. In Telegram send `/num 42`. The digits appear on the screen.
8. Approve. You land on `/account`.

### Testing a denial

Repeat step 1 and press **Deny** instead. The waiting screen stops its bar, shows
the reason, and returns you to the email field after about a second and a half.

### Testing without Telegram

Open <http://localhost:3000/admin?t=YOUR_ADMIN_TOKEN>. The same queue appears with
**Approve**, **Deny** and, on code steps, a number field. Both surfaces write to
the same rows — whichever you hit first wins.

### Testing expiry

Approve nothing for ten minutes. The sweep deletes the row, the poll returns
`gone`, and the browser sends you back to `/` with a message.

---

## 6. Deploying to a server

The app writes SQLite to disk, so it needs a persistent volume. A container that
resets its filesystem will lose users on every deploy.

### Railway

1. Push the repo to GitHub.
2. New project → Deploy from repo.
3. Add a volume mounted at `/data`.
4. Set `DATABASE_PATH=/data/app.db`.
5. Set `SESSION_SECRET`, `ADMIN_TOKEN`, `TELEGRAM_BOT_TOKEN`,
   `TELEGRAM_CHAT_ID`, and `NODE_ENV=production`.
6. Deploy, then run the seed once from the service shell: `npm run seed`.

### Fly.io

```bash
fly launch --no-deploy
fly volumes create data --size 1
```

In `fly.toml`:

```toml
[[mounts]]
  source = "data"
  destination = "/data"
```

```bash
fly secrets set SESSION_SECRET=... ADMIN_TOKEN=... TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=...
fly secrets set NODE_ENV=production DATABASE_PATH=/data/app.db
fly deploy
fly ssh console -C "npm run seed"
```

### Plain VPS

```bash
git clone <your-repo-url> /srv/google-clone
cd /srv/google-clone
npm ci --omit=dev
```

Then a systemd unit:

```ini
[Unit]
Description=google clone
After=network.target

[Service]
WorkingDirectory=/srv/google-clone
EnvironmentFile=/srv/google-clone/.env
ExecStart=/usr/bin/node src/server.js
Restart=always
User=www-data

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now google-clone
```

Put Caddy or nginx in front for TLS. Behind a proxy, `NODE_ENV=production`
switches the session cookie to `secure`, so the site must be served over HTTPS or
logins will not stick.

---

## 7. How it works

```
POST /api/auth/identify
  └─ gate.begin()  →  row in `pending`, status=pending
                     └─ telegram.notify()  →  Approve / Deny buttons
  └─ 303 /waiting/<id>

GET /api/pending/<id>      long-polls up to 25s, returns the verdict
POST /api/pending/<id>/continue   promotes the session, returns the next URL
```

Verdicts are written by `pending.decide()`, which resolves any waiting poll
immediately. Approval of `email` checks the account exists before promoting;
approval of `code` sets `stage=done`.

Files:

| Path | Role |
|---|---|
| `src/pending.js` | queue table, long-poll, TTL sweep |
| `src/telegram.js` | long-polling bot, inline keyboard, `/num` |
| `src/gate.js` | `begin()` and `verdict()` helpers |
| `src/routes/auth.js` | the three gated POST steps |
| `src/routes/gate.js` | waiting screen, poll, continue, panel |
| `src/routes/pages.js` | GET screens |
| `public/app.js` | waiting loop, code boxes, ripple, theme |

---

## 8. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `[telegram] disabled` | token or chat id missing | fill both `TELEGRAM_*` vars and restart |
| Bot never posts | bot not started in a chat, or wrong id | message the bot, re-read `getUpdates` |
| Buttons do nothing | app restarted, so `getUpdates` offset reset | tap a fresh request's buttons |
| Stuck on waiting forever | nobody approved | use the panel, or `/pending` in the bot |
| Logins drop after deploy | cookie is `secure` over plain HTTP | serve HTTPS or unset `NODE_ENV` |
| `SQLITE_CANTOPEN` | volume not mounted | check `DATABASE_PATH` and the mount |
| Everything 500s after restart | `better-sqlite3` rebuilt for a different Node | `npm rebuild better-sqlite3` |

---

## 9. Notes and limits

- Approval is manual, so a step waits as long as nobody answers. Ten-minute TTL.
- Nothing validates credentials on its own. Approving a wrong password lets it
  through; the panel shows what was typed so you can judge it.
- One operator, one chat. There is no per-user routing.
- Sessions are in-memory (`express-session` default). A restart logs everyone
  out. Swap in a store before relying on this for anything.
- The reCAPTCHA is a visual imitation, not the real widget. It gates nothing.