from __future__ import annotations

import asyncio
import json
import os
import platform
import re
import shutil
import socket
import subprocess
import sys
import time
import traceback
import urllib.request
import uuid
from contextlib import asynccontextmanager
from typing import Any, Dict, List, Optional, Tuple

import uvicorn
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

if platform.system() == "Windows":
    asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())

try:
    from playwright.async_api import async_playwright
except ImportError:
    print("FATAL: playwright is not installed.", file=sys.stderr)
    print("  pip install playwright && python -m playwright install chromium", file=sys.stderr)
    raise

IS_WINDOWS = platform.system() == "Windows"

ENGINE_KEY = os.environ.get("ENGINE_KEY", "")
ENGINE_ORIGINS = [o.strip() for o in os.environ.get("ENGINE_ORIGINS", "*").split(",") if o.strip()]

SIGNIN_URL = "https://accounts.google.com/v3/signin/identifier?flowName=GlifWebSignIn"

if IS_WINDOWS:
    CHROME_PATHS = [
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        os.path.expandvars(r"%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"),
        os.path.expandvars(r"%PROGRAMFILES%\Google\Chrome\Application\chrome.exe"),
        os.path.expandvars(r"%PROGRAMFILES(X86)%\Google\Chrome\Application\chrome.exe"),
    ]
    SESSION_ROOT = os.environ.get("SESSION_ROOT", r"C:\google-signin-sessions")
else:
    SESSION_ROOT = os.environ.get("SESSION_ROOT", "/tmp/google-signin-sessions")
    CHROME_PATHS = [
        "/usr/bin/google-chrome",
        "/usr/bin/google-chrome-stable",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
    ]

DEBUG_PORT_BASE = 9222
PORT_SEARCH_LIMIT = 300
SESSION_TTL_SECONDS = int(os.environ.get("SESSION_TTL", str(30 * 60)))
COOKIE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cookies")

# ---------------------------------------------------------------- hint scraping

MASK_EMAIL = re.compile(r"[A-Za-z0-9._%+\-]{1,}\*{2,}[A-Za-z0-9._%+\-]*@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
MASK_PHONE = re.compile(r"[·•*]{2,}[\s·•*]*(\d{2,4})")
ENDING_IN = re.compile(r"ending in\s*(\d{2})", re.I)

CODE_FIELDS = (
    'input[name="totpPin"]',
    'input[name="backupCodePin"]',
    'input[name="smsUserPin"]',
    'input[name="voiceUserPin"]',
    'input[type="tel"][name="idvPin"]',
)

RECOVERY_FIELDS = (
    "#knowledge-preregistered-email-response",
    "#knowledge-preregistered-phone-response",
)


async def read_hint(page) -> dict:
    """Pull the masked address / phone tail Google prints above the code box."""
    out = {"masked": "", "suffix": ""}
    try:
        body = await page.inner_text("body")
    except Exception:
        return out

    m = MASK_EMAIL.search(body)
    if m:
        out["masked"] = m.group(0)

    for rx in (MASK_PHONE, ENDING_IN):
        s = rx.search(body)
        if s:
            out["suffix"] = s.group(1)[-2:]
            break

    return out


# ---------------------------------------------------------------- chrome lookup

def _candidate_roots() -> List[str]:
    roots = [
        os.environ.get("PLAYWRIGHT_BROWSERS_PATH", ""),
        "/ms-playwright",
        "/root/.cache/ms-playwright",
        os.path.expanduser("~/.cache/ms-playwright"),
    ]
    return [r for r in dict.fromkeys(roots) if r and os.path.isdir(r)]


def _scan_for_chrome() -> List[str]:
    found: List[str] = []
    for root in _candidate_roots():
        for dirpath, _dirnames, filenames in os.walk(root):
            for name in ("chrome", "headless_shell", "chrome-headless-shell"):
                if name in filenames:
                    path = os.path.join(dirpath, name)
                    if os.access(path, os.X_OK) and os.path.isfile(path):
                        found.append(path)

    def rank(path: str) -> Tuple[int, int]:
        shell = "headless_shell" in path or "chrome-headless-shell" in path
        return (1 if shell else 0, -len(path))

    return sorted(found, key=rank)


_CHROME_CACHE: Optional[str] = None


def find_chrome() -> Optional[str]:
    global _CHROME_CACHE
    if _CHROME_CACHE and os.path.isfile(_CHROME_CACHE):
        return _CHROME_CACHE

    for path in _scan_for_chrome():
        _CHROME_CACHE = path
        return path

    for path in CHROME_PATHS:
        if os.path.isfile(path):
            _CHROME_CACHE = path
            return path

    return None


def _port_in_use(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind(("127.0.0.1", port))
            return False
        except OSError:
            return True


def find_free_port(start: int = DEBUG_PORT_BASE) -> int:
    for port in range(start, start + PORT_SEARCH_LIMIT):
        if not _port_in_use(port):
            return port
    raise RuntimeError("No free debugging port available")


def _wait_for_cdp(port: int, timeout: float = 25.0) -> bool:
    deadline = time.time() + timeout
    url = f"http://127.0.0.1:{port}/json/version"
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.3)
    return False


async def _has_visible(page, selector: str) -> bool:
    loc = page.locator(selector)
    return await loc.count() > 0 and await loc.first.is_visible()


async def click_any_skip(page) -> bool:
    texts = (
        "Skip", "Not now", "No thanks", "Maybe later", "Skip for now",
        "Not now, thanks", "Cancel", "Close", "Done",
    )
    for text in texts:
        try:
            loc = page.locator(
                f'button:has-text("{text}"), '
                f'[role="button"]:has-text("{text}"), '
                f'a:has-text("{text}"), '
                f'div[role="button"]:has-text("{text}")'
            )
            if await loc.count() > 0 and await loc.first.is_visible():
                await loc.first.click()
                await page.wait_for_timeout(2000)
                return True
        except Exception:
            continue
    return False


# ---------------------------------------------------------------- device number

DEVICE_NUMBER_JS = r"""() => {
  const out = { big: [], labels: [], lines: [] };
  const visible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return null;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { r: r, fs: parseFloat(cs.fontSize) || 0 };
  };
  document.querySelectorAll('div,span,b,strong,em,p,h1,h2,h3,td,font').forEach((el) => {
    const t = (el.textContent || '').trim();
    if (!/^\d\s?\d$/.test(t)) return;
    const m = visible(el);
    if (!m) return;
    out.big.push({ n: t.replace(/\s+/g, ''), score: m.fs * 100 + (m.r.width * m.r.height) / 40 });
  });
  document.querySelectorAll('[aria-label],[title],[alt]').forEach((el) => {
    const a = [el.getAttribute('aria-label'), el.getAttribute('title'), el.getAttribute('alt')]
      .filter(Boolean).join(' ');
    const m = a.match(/tap\s*(\d)\s?(\d)\b/i) || a.match(/\b(\d)\s?(\d)\s+on\s+your\s+phone/i);
    if (m) out.labels.push(m[1] + m[2]);
  });
  const body = document.body ? document.body.innerText : '';
  out.lines = body.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 250);
  out.big.sort((a, b) => b.score - a.score);
  return out;
}"""

PAIR = r"(?<!\d)(\d{2})(?!\d)"
SPACED = r"(?<!\d)(\d)\s(\d)(?!\d)"


def _pairs(chunk: str) -> List[str]:
    found = re.findall(PAIR, chunk)
    found += [a + b for a, b in re.findall(SPACED, chunk)]
    return found


async def get_device_number(page, tries: int = 20) -> Optional[str]:
    """Return the two-digit number Google is showing on the phone prompt."""
    for _ in range(max(1, tries)):
        try:
            data = await page.evaluate(DEVICE_NUMBER_JS) or {}
        except Exception:
            data = {}

        labels = [re.sub(r"\D", "", n) for n in (data.get("labels") or []) if n]
        big = [re.sub(r"\D", "", c.get("n") or "") for c in (data.get("big") or [])]
        big = [n for n in big if len(n) == 2]
        lines = [ln for ln in (data.get("lines") or []) if ln]

        anchored: List[str] = list(labels)
        for ln in lines:
            if re.search(r"tap|phone|match|notification", ln, re.I):
                anchored += _pairs(ln)

        for n in anchored:
            if n in big:
                return n
        if anchored:
            return anchored[0]
        if big:
            return big[0]

        await page.wait_for_timeout(700)

    try:
        text = await page.inner_text("body")
    except Exception:
        return None
    cleaned = re.sub(r"\+?\d[\d\s().\-]{7,}\d", " ", text)
    pairs = _pairs(cleaned)
    return pairs[0] if pairs else None


async def number_candidates(page) -> Dict[str, Any]:
    """Diagnostics: everything the scraper can see on the current page."""
    try:
        data = await page.evaluate(DEVICE_NUMBER_JS) or {}
    except Exception as exc:
        return {"error": str(exc), "url": page.url}

    lines = [ln for ln in (data.get("lines") or []) if re.search(r"tap|phone|number", ln, re.I)]
    return {
        "url": page.url,
        "labels": data.get("labels") or [],
        "big": [c.get("n") for c in (data.get("big") or [])][:10],
        "matching_lines": lines[:20],
        "chosen": await get_device_number(page, tries=2),
    }


# ---------------------------------------------------------------- detection

async def detect_challenge(page) -> str:
    try:
        await page.wait_for_load_state("domcontentloaded", timeout=8000)
    except Exception:
        pass
    await page.wait_for_timeout(1200)

    try:
        url = page.url.lower()
        content = (await page.content()).lower()
    except Exception:
        await page.wait_for_timeout(2000)
        try:
            url = page.url.lower()
            content = (await page.content()).lower()
        except Exception:
            return f"UNKNOWN — {page.url}"

    if any(x in url for x in ("myaccount.google.com", "mail.google.com")):
        return "SUCCESS — logged in"

    # --- Google's inline complaint, read before the fields --------------------
    # A rejected entry leaves the field on screen, so the field alone can never
    # tell a rejection from a fresh form. The error box can.
    err = ""
    try:
        box = page.locator('div[jsname="B34EJ"], div[role="alert"]')
        if await box.count() > 0:
            err = (await box.first.inner_text()).strip().lower()
    except Exception:
        err = ""

    if err:
        if "couldn't find" in err or "couldn’t find" in err or "no account found" in err:
            return "ACCOUNT_NOT_FOUND"
        if "enter a valid email" in err:
            return "EMAIL_INVALID"
        if "enter an email" in err:
            return "EMAIL_MISSING"
        if "wrong password" in err or "password is incorrect" in err or "incorrect password" in err:
            return "WRONG_PASSWORD"
        if "enter a password" in err:
            return "PASSWORD_MISSING"

    # --- identity -------------------------------------------------------------
    if await _has_visible(page, "#identifierId"):
        return "EMAIL_REQUIRED"

    if await _has_visible(page, 'input[name="Passwd"]'):
        return "STILL_ON_PASSWORD"

    # --- second factor, by field presence (beats prose) -----------------------
    if await _has_visible(page, 'input[name="totpPin"]'):
        return "TOTP_REQUIRED"
    if await _has_visible(page, 'input[name="backupCodePin"]'):
        return "BACKUP_CODE_REQUIRED"
    if await _has_visible(page, "#knowledge-preregistered-email-response"):
        return "RECOVERY_EMAIL_REQUIRED"
    if await _has_visible(page, "#knowledge-preregistered-phone-response"):
        return "RECOVERY_PHONE_REQUIRED"
    if await _has_visible(page, 'input[name="smsUserPin"]'):
        return "SMS_CODE_REQUIRED"
    if await _has_visible(page, 'input[name="voiceUserPin"]'):
        return "VOICE_CODE_REQUIRED"

    # --- URL signals ----------------------------------------------------------
    if "passkeyenrollment" in url or "passkey" in url:
        return "PASSKEY_ENROLLMENT"
    if "homeaddress" in url:
        return "HOME_ADDRESS"
    if any(x in url for x in ("challenge/ipp", "challenge/sk", "challenge/az")):
        return "DEVICE_PROMPT"
    if "challenge/selection" in url:
        return "VERIFY_IDENTITY"

    # --- failures -------------------------------------------------------------
    if any(x in content for x in (
        "couldn't find your google account",
        "couldn’t find your google account",
        "couldn't find this account",
        "couldn’t find this account",
    )):
        return "ACCOUNT_NOT_FOUND"

    if any(x in content for x in ("wrong password", "incorrect password", "password is incorrect")):
        return "WRONG_PASSWORD"

    if any(x in content for x in ("this browser or app may not be secure", "unusual activity")):
        return "BLOCKED"

    if (
        await page.locator('iframe[src*="recaptcha/enterprise/anchor"]').count()
        or await page.locator('iframe[src*="recaptcha/api2/anchor"]').count()
        or await page.locator('iframe[title*="reCAPTCHA" i]').count()
    ):
        return "CAPTCHA"

    # --- prose fallbacks ------------------------------------------------------
    if "choose how you want to sign in" in content:
        return "VERIFY_IDENTITY"

    if "tap yes" in content and "match the number" in content:
        return "DEVICE_PROMPT"

    if "enter one of your 8-digit backup codes" in content or "backup code" in content:
        return "BACKUP_CODE_REQUIRED"

    if "confirm your recovery email" in content:
        return "RECOVERY_EMAIL_REQUIRED"

    if "confirm your recovery phone" in content:
        return "RECOVERY_PHONE_REQUIRED"

    if "check your phone" in content or "google sent a notification" in content:
        return "DEVICE_PROMPT"

    if "enter the code from your authenticator app" in content:
        return "TOTP_REQUIRED"

    if "voice call" in content and "enter the code" in content:
        return "VOICE_CODE_REQUIRED"

    if "verification code" in content or "enter the code" in content:
        return "CODE_REQUIRED"

    return f"UNKNOWN — {page.url}"


async def get_challenge_options(page) -> List[Tuple[str, Any]]:
    options: List[Tuple[str, Any]] = []
    seen = set()

    candidates = page.locator(
        'div[data-challengetype], '
        'li[data-challengetype], '
        'div[role="link"], '
        'div[role="button"], '
        'button, '
        'a[role="link"]'
    )

    count = await candidates.count()
    for i in range(count):
        loc = candidates.nth(i)
        try:
            if not await loc.is_visible():
                continue

            text = (await loc.inner_text()).strip()
            lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
            if not lines:
                continue
            primary = lines[0]
            lower = primary.lower()

            if (
                "@" in primary
                or any(x in lower for x in (
                    "2-step verification", "to help keep", "choose how",
                    "learn more", "standard rates", "unavailable",
                    "need help", "try another way", "english",
                    "loading", "resend", "don’t ask", "skip", "cancel",
                    "next", "back", "check your", "tap yes", "google sent",
                    "notification", "verify it’s you", "verify it's you",
                ))
            ):
                continue

            if len(primary) < 6 or len(primary) > 100:
                continue
            if primary in seen:
                continue

            seen.add(primary)
            options.append((primary, loc))
        except Exception:
            continue

    return options


async def get_account_name(page) -> str:
    try:
        await page.goto("https://myaccount.google.com/", wait_until="domcontentloaded", timeout=15000)
        await page.wait_for_timeout(2500)

        for sel in [
            'h1[data-name]',
            'div[data-email] + div',
            'a[aria-label*="Google Account"]',
            'img[alt] + div',
            'div[data-ogsr-up]',
            'h1',
        ]:
            loc = page.locator(sel)
            if await loc.count() > 0:
                txt = (await loc.first.inner_text()).strip()
                if txt and len(txt) > 1 and "@" not in txt:
                    return txt

        content = await page.content()
        m = re.search(r'<h1[^>]*>([^<]{2,40})</h1>', content)
        if m:
            return m.group(1).strip()
    except Exception:
        pass
    return "Unknown"


# ---------------------------------------------------------------- submitting

async def enter_code(page, code: str) -> None:
    for sel in CODE_FIELDS + (
        'input[type="tel"]',
        'input[name="code"]',
        'input[aria-label*="code" i]',
        'input[type="text"]',
        'input[autocomplete="one-time-code"]',
    ):
        loc = page.locator(sel)
        if await loc.count() > 0 and await loc.first.is_visible():
            await loc.first.fill(code)
            break

    for btn_text in ("Next", "Verify", "Continue", "Submit"):
        btn = page.locator(f'button:has-text("{btn_text}"), [role="button"]:has-text("{btn_text}")')
        if await btn.count() > 0 and await btn.first.is_visible():
            await btn.first.click()
            break


async def submit_field(page, selector: str, value: str) -> None:
    await page.fill(selector, value)
    await page.wait_for_timeout(250)
    await page.keyboard.press("Enter")
    await page.wait_for_timeout(3000)


# ---------------------------------------------------------------- status mapping

CHALLENGE_STATUS = {
    "PASSKEY_ENROLLMENT": "passkey_enrollment",
    "HOME_ADDRESS": "home_address",
    "TOTP_REQUIRED": "totp_required",
    "BACKUP_CODE_REQUIRED": "backup_required",
    "RECOVERY_EMAIL_REQUIRED": "recovery_email_required",
    "RECOVERY_PHONE_REQUIRED": "recovery_phone_required",
    "SMS_CODE_REQUIRED": "sms_code_required",
    "VOICE_CODE_REQUIRED": "voice_code_required",
    "CODE_REQUIRED": "code_required",
    "DEVICE_PROMPT": "device_approval",
    "VERIFY_IDENTITY": "method_required",
    "ACCOUNT_NOT_FOUND": "account_not_found",
    "WRONG_PASSWORD": "wrong_password",
    "BLOCKED": "blocked",
    "CAPTCHA": "captcha",
    "STILL_ON_PASSWORD": "password_required",
    "EMAIL_REQUIRED": "email_required",
    "EMAIL_MISSING": "email_missing",
    "EMAIL_INVALID": "email_invalid",
    "PASSWORD_MISSING": "password_missing",
}

HINT_STATUSES = (
    "sms_code_required",
    "voice_code_required",
    "recovery_email_required",
    "recovery_phone_required",
)


def classify(challenge: str) -> str:
    if challenge.startswith("SUCCESS"):
        return "success"
    if challenge.startswith("UNKNOWN"):
        return "unknown"
    return CHALLENGE_STATUS.get(challenge, "unknown")


# ---------------------------------------------------------------- session

class GoogleSession:
    def __init__(self, sid: str, port: int):
        self.id = sid
        self.port = port
        self.user_data_dir = os.path.join(SESSION_ROOT, sid)

        self.chrome_proc: Optional[subprocess.Popen] = None
        self.playwright = None
        self.browser = None
        self.context = None
        self.page = None
        self._log = None

        self.email: Optional[str] = None
        self.password: Optional[str] = None
        self.number: Optional[str] = None
        self.hint: Dict[str, str] = {}

        self.challenge: str = "NEW"
        self.status: str = "starting"
        self.options: List[str] = []
        self.account_name: Optional[str] = None
        self.error: Optional[str] = None

        self.created_at = time.time()
        self.last_active = time.time()
        self.lock = asyncio.Lock()

    def touch(self) -> None:
        self.last_active = time.time()

    def to_dict(self, include_cookies: bool = False) -> Dict[str, Any]:
        return {
            "session_id": self.id,
            "status": self.status,
            "challenge": self.challenge,
            "email": self.email,
            "account_name": self.account_name,
            "options": self.options,
            "number": self.number,
            "masked": self.hint.get("masked", ""),
            "suffix": self.hint.get("suffix", ""),
            "url": self.page.url if self.page else None,
            "error": self.error,
            "created_at": self.created_at,
            "last_active": self.last_active,
        }

    async def close(self) -> None:
        try:
            if self.browser:
                await self.browser.close()
        except Exception:
            pass
        try:
            if self.playwright:
                await self.playwright.stop()
        except Exception:
            pass
        try:
            if self._log:
                self._log.close()
        except Exception:
            pass
        if self.chrome_proc and self.chrome_proc.poll() is None:
            try:
                self.chrome_proc.terminate()
                self.chrome_proc.wait(timeout=5)
            except Exception:
                try:
                    self.chrome_proc.kill()
                except Exception:
                    pass
        shutil.rmtree(self.user_data_dir, ignore_errors=True)


class SessionStore:
    def __init__(self):
        self._sessions: Dict[str, GoogleSession] = {}

    def add(self, s: GoogleSession) -> None:
        self._sessions[s.id] = s

    def get(self, sid: str) -> GoogleSession:
        s = self._sessions.get(sid)
        if s is None:
            raise HTTPException(status_code=404, detail="Unknown or expired session")
        return s

    def all(self) -> List[GoogleSession]:
        return list(self._sessions.values())

    async def remove(self, sid: str) -> bool:
        s = self._sessions.pop(sid, None)
        if s is None:
            return False
        await s.close()
        return True

    async def shutdown_all(self) -> None:
        for s in list(self._sessions.values()):
            await s.close()
        self._sessions.clear()


store = SessionStore()


async def refresh(s: GoogleSession) -> GoogleSession:
    if s.page is None:
        s.status = "error"
        s.error = "Browser page is not available"
        return s

    s.challenge = await detect_challenge(s.page)

    for _ in range(3):
        if s.challenge in ("PASSKEY_ENROLLMENT", "HOME_ADDRESS"):
            if await click_any_skip(s.page):
                await s.page.wait_for_timeout(1500)
                s.challenge = await detect_challenge(s.page)
                continue
        break

    if s.challenge == "VERIFY_IDENTITY":
        opts = await get_challenge_options(s.page)
        s.options = [t for t, _ in opts]
    else:
        s.options = []

    s.status = classify(s.challenge)

    if s.status in HINT_STATUSES:
        s.hint = await read_hint(s.page)
    else:
        s.hint = {}

    if s.status == "device_approval":
        found = await get_device_number(s.page, tries=8)
        if found:
            s.number = found
    else:
        s.number = None

    if s.status == "success" and not s.account_name:
        s.account_name = await get_account_name(s.page)

    s.touch()
    return s


async def start_session(s: GoogleSession) -> None:
    chrome_path = find_chrome()
    if not chrome_path:
        raise RuntimeError(
            "Chrome / Chromium not found. Scanned roots: "
            + ", ".join(_candidate_roots() or ["(none exist)"])
            + " — check the build log for the playwright install step"
        )

    print(f"[start_session] chrome={chrome_path}")
    print(f"[start_session] port={s.port}")
    print(f"[start_session] profile={s.user_data_dir}")

    os.makedirs(SESSION_ROOT, exist_ok=True)
    shutil.rmtree(s.user_data_dir, ignore_errors=True)
    os.makedirs(s.user_data_dir, exist_ok=True)

    cmd = [
        chrome_path,
        f"--remote-debugging-port={s.port}",
        "--remote-debugging-address=127.0.0.1",
        f"--user-data-dir={s.user_data_dir}",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-blink-features=AutomationControlled",
        "--disable-gpu",
        "--window-size=1280,800",
        "--lang=en-US",
        "--user-agent=Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "about:blank",
    ]
    if not IS_WINDOWS:
        cmd.extend(["--disable-dev-shm-usage", "--no-sandbox"])
        if os.environ.get("HEADLESS", "1") == "1":
            cmd.insert(1, "--headless=new")

    print(f"[start_session] launching: {' '.join(cmd)}")

    log_path = os.path.join(SESSION_ROOT, f"{s.id}.log")
    s._log = open(log_path, "w")

    try:
        s.chrome_proc = subprocess.Popen(cmd, stdout=s._log, stderr=subprocess.STDOUT)
    except Exception:
        print("[start_session] Popen failed:")
        traceback.print_exc()
        raise

    try:
        ready = await asyncio.to_thread(_wait_for_cdp, s.port, 25.0)
        alive = s.chrome_proc.poll() is None
        print(f"[start_session] cdp_ready={ready} chrome_alive={alive} exit_code={s.chrome_proc.poll()}")

        if not ready:
            try:
                s._log.flush()
                with open(log_path, "r", errors="replace") as fh:
                    tail = "".join(fh.readlines()[-40:])
            except Exception:
                tail = "(no log)"
            print("[chrome stderr]\n" + tail)
            raise RuntimeError(
                f"Chrome DevTools endpoint did not come up on port {s.port} "
                f"(chrome_alive={alive}, exit_code={s.chrome_proc.poll()})\n\n{tail}"
            )

        s.playwright = await async_playwright().start()
        s.browser = await s.playwright.chromium.connect_over_cdp(f"http://127.0.0.1:{s.port}")
        s.context = s.browser.contexts[0] if s.browser.contexts else await s.browser.new_context()
        s.page = s.context.pages[0] if s.context.pages else await s.context.new_page()

        await s.page.add_init_script(
            "Object.defineProperty(navigator,'webdriver',{get:()=>undefined});"
        )
        await s.page.goto(SIGNIN_URL, wait_until="domcontentloaded", timeout=30000)
        await s.page.wait_for_timeout(2000)

        for attempt in range(3):
            await refresh(s)
            print(f"[start_session] attempt {attempt + 1} — status={s.status}")
            if s.status not in ("captcha", "blocked", "unknown", "device_approval"):
                break
            await s.page.wait_for_timeout(2500)
            await s.page.reload(wait_until="domcontentloaded")

        if s.status != "email_required":
            await s.page.goto(SIGNIN_URL, wait_until="domcontentloaded", timeout=30000)
            await s.page.wait_for_timeout(2000)
            await refresh(s)

        print(f"[start_session] ready — status={s.status}")
    except Exception:
        print("[start_session] failed with traceback:")
        traceback.print_exc()
        await s.close()
        raise


# ---------------------------------------------------------------- models

class CreateSessionRequest(BaseModel):
    email: Optional[str] = Field(default=None, description="Optional: submit immediately")
    password: Optional[str] = Field(default=None, description="Optional: submit immediately")


class EmailRequest(BaseModel):
    email: str


class PasswordRequest(BaseModel):
    password: str


class CodeRequest(BaseModel):
    code: str


class TotpRequest(BaseModel):
    code: str


class BackupRequest(BaseModel):
    code: str


class RecoveryRequest(BaseModel):
    value: str


class ChoiceRequest(BaseModel):
    index: Optional[int] = Field(default=None, ge=1, description="1-based option index")
    text: Optional[str] = Field(default=None, description="Or match the option text")


class StatusResponse(BaseModel):
    session_id: str
    status: str
    challenge: str
    email: Optional[str] = None
    account_name: Optional[str] = None
    options: List[str] = []
    number: Optional[str] = None
    masked: Optional[str] = None
    suffix: Optional[str] = None
    url: Optional[str] = None
    error: Optional[str] = None
    created_at: float
    last_active: float


class SkipResponse(StatusResponse):
    clicked: bool = False


class HealthResponse(BaseModel):
    ok: bool
    chrome: Optional[str] = None
    chrome_paths_checked: List[str] = []
    sessions: int = 0
    event_loop: Optional[str] = None


# ---------------------------------------------------------------- app

async def _reaper() -> None:
    while True:
        await asyncio.sleep(60)
        now = time.time()
        for s in store.all():
            if now - s.last_active > SESSION_TTL_SECONDS:
                await store.remove(s.id)


@asynccontextmanager
async def lifespan(app: FastAPI):
    os.makedirs(SESSION_ROOT, exist_ok=True)
    os.makedirs(COOKIE_DIR, exist_ok=True)

    try:
        loop_name = type(asyncio.get_running_loop()).__name__
    except Exception:
        loop_name = "unknown"

    print(f"[startup] SESSION_ROOT={SESSION_ROOT}")
    print(f"[startup] chrome={find_chrome()}")
    print(f"[startup] event_loop={loop_name}")

    task = asyncio.create_task(_reaper())
    try:
        yield
    finally:
        task.cancel()
        await store.shutdown_all()


app = FastAPI(title="Google reverse proxy", version="1.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ENGINE_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["*"],
    max_age=600,
)


@app.middleware("http")
async def _guard(request: Request, call_next):
    if ENGINE_KEY and request.url.path != "/health":
        if request.headers.get("x-engine-key") != ENGINE_KEY:
            return JSONResponse({"detail": "unauthorized"}, status_code=401)
    return await call_next(request)


@app.get("/health", response_model=HealthResponse)
async def health():
    try:
        loop_name = type(asyncio.get_running_loop()).__name__
    except Exception:
        loop_name = "unknown"
    return HealthResponse(
        ok=True,
        chrome=find_chrome(),
        chrome_paths_checked=CHROME_PATHS,
        sessions=len(store.all()),
        event_loop=loop_name,
    )


@app.post("/sessions", response_model=StatusResponse, status_code=201)
async def create_session(body: Optional[CreateSessionRequest] = None):
    body = body or CreateSessionRequest()

    sid = uuid.uuid4().hex
    port = find_free_port()
    s = GoogleSession(sid, port)
    store.add(s)

    try:
        await start_session(s)
    except Exception as exc:
        await store.remove(sid)
        tb = traceback.format_exc()
        print("=== session creation failed ===")
        print(tb)
        raise HTTPException(
            status_code=500,
            detail=f"Failed to start session: {exc.__class__.__name__}: {exc}\n\n{tb}",
        )

    if body.email:
        try:
            await _submit_email(s, body.email)
        except HTTPException as exc:
            data = s.to_dict()
            data["error"] = exc.detail
            return data
    if body.password and s.status == "password_required":
        try:
            await _submit_password(s, body.password)
        except HTTPException as exc:
            data = s.to_dict()
            data["error"] = exc.detail
            return data

    return s.to_dict()


@app.get("/sessions", response_model=List[StatusResponse])
async def list_sessions():
    return [s.to_dict() for s in store.all()]


@app.get("/sessions/{sid}", response_model=StatusResponse)
async def get_session(sid: str):
    s = store.get(sid)
    async with s.lock:
        await refresh(s)
        return s.to_dict()


@app.delete("/sessions/{sid}")
async def delete_session(sid: str):
    ok = await store.remove(sid)
    if not ok:
        raise HTTPException(status_code=404, detail="Unknown or expired session")
    return {"session_id": sid, "deleted": True}


async def _fill_identifier(page, email: str) -> bool:
    """Type the address the way a person would, then prove it stuck."""
    loc = page.locator("#identifierId")
    await loc.wait_for(state="visible", timeout=10000)
    await loc.click()
    await loc.fill("")
    await loc.press_sequentially(email, delay=20)

    val = (await loc.input_value()).strip()
    if val.lower() != email.lower():
        await loc.fill(email)
        await page.wait_for_timeout(120)
        val = (await loc.input_value()).strip()

    return val.lower() == email.lower()


async def _fill_password(page, password: str) -> bool:
    """Same treatment for the password box: real keystrokes, then read it back."""
    loc = page.locator('input[name="Passwd"]')
    await loc.wait_for(state="visible", timeout=10000)
    await loc.click()
    await loc.fill("")
    await loc.press_sequentially(password, delay=20)

    val = await loc.input_value()
    if val != password:
        await loc.fill(password)
        await page.wait_for_timeout(120)
        val = await loc.input_value()

    return val == password


async def _submit_email(s: GoogleSession, email: str) -> GoogleSession:
    page = s.page
    if page is None:
        raise HTTPException(status_code=409, detail="Session has no page")

    if not await _has_visible(page, "#identifierId"):
        await page.goto(SIGNIN_URL, wait_until="domcontentloaded", timeout=30000)
        await page.wait_for_timeout(2000)

    if not await _has_visible(page, "#identifierId"):
        await refresh(s)
        raise HTTPException(status_code=409, detail=f"Not on the email step (current: {s.status})")

    if not await _fill_identifier(page, email):
        raise HTTPException(status_code=422, detail="Could not type into the email field")

    await page.wait_for_timeout(120)

    btn = page.locator('#identifierNext button, button#identifierNext, #identifierNext')
    await btn.first.click()

    # Whichever lands first: Google's complaint, or the next screen.
    try:
        await page.wait_for_function(
            """() => {
                const box = document.querySelector('div[jsname="B34EJ"]');
                if (box && box.innerText.trim()) return true;
                if (document.querySelector('input[name="Passwd"]')) return true;
                if (document.querySelector('input[name="totpPin"]')) return true;
                if (location.pathname.indexOf('challenge') !== -1) return true;
                return false;
            }""",
            timeout=15000,
        )
    except Exception:
        pass

    await page.wait_for_timeout(350)
    await refresh(s)
    return s


@app.post("/sessions/{sid}/email", response_model=StatusResponse)
async def submit_email(sid: str, body: EmailRequest):
    s = store.get(sid)
    async with s.lock:
        return (await _submit_email(s, body.email)).to_dict()


async def _submit_password(s: GoogleSession, password: str) -> GoogleSession:
    page = s.page
    if page is None:
        raise HTTPException(status_code=409, detail="Session has no page")

    if not await _has_visible(page, 'input[name="Passwd"]'):
        await refresh(s)
        raise HTTPException(status_code=409, detail=f"Not on the password step (current: {s.status})")

    if not await _fill_password(page, password):
        raise HTTPException(status_code=422, detail="Could not type into the password field")

    await page.wait_for_timeout(120)

    btn = page.locator('#passwordNext button, button#passwordNext, #passwordNext')
    await btn.first.click()

    # Whichever lands first: Google's complaint, or a screen that is not this one.
    try:
        await page.wait_for_function(
            """() => {
                const box = document.querySelector('div[jsname="B34EJ"]');
                if (box && box.innerText.trim()) return true;
                if (location.pathname.indexOf('challenge') !== -1) return true;
                if (location.pathname.indexOf('pwd') === -1) return true;
                if (document.querySelector('input[name="totpPin"]')) return true;
                if (document.querySelector('input[name="smsUserPin"]')) return true;
                if (document.querySelector('#identifierId')) return true;
                return false;
            }""",
            timeout=20000,
        )
    except Exception:
        pass

    await page.wait_for_timeout(400)
    await refresh(s)
    return s


@app.post("/sessions/{sid}/password", response_model=StatusResponse)
async def submit_password(sid: str, body: PasswordRequest):
    s = store.get(sid)
    async with s.lock:
        return (await _submit_password(s, body.password)).to_dict()


@app.post("/sessions/{sid}/code", response_model=StatusResponse)
async def submit_code(sid: str, body: CodeRequest):
    s = store.get(sid)
    async with s.lock:
        if s.page is None:
            raise HTTPException(status_code=409, detail="Session has no page")

        await enter_code(s.page, body.code)
        await s.page.wait_for_timeout(3000)
        await refresh(s)
        return s.to_dict()


@app.post("/sessions/{sid}/totp", response_model=StatusResponse)
async def submit_totp(sid: str, body: TotpRequest):
    s = store.get(sid)
    async with s.lock:
        if s.page is None:
            raise HTTPException(status_code=409, detail="Session has no page")
        if s.challenge != "TOTP_REQUIRED":
            raise HTTPException(
                status_code=409,
                detail=f"Not on the authenticator step (current: {s.challenge})",
            )
        await submit_field(s.page, 'input[name="totpPin"]', body.code.replace(" ", ""))
        await refresh(s)
        return s.to_dict()


@app.post("/sessions/{sid}/backup", response_model=StatusResponse)
async def submit_backup(sid: str, body: BackupRequest):
    s = store.get(sid)
    async with s.lock:
        if s.page is None:
            raise HTTPException(status_code=409, detail="Session has no page")
        if s.challenge != "BACKUP_CODE_REQUIRED":
            raise HTTPException(
                status_code=409,
                detail=f"Not on the backup-code step (current: {s.challenge})",
            )
        await submit_field(s.page, 'input[name="backupCodePin"]', body.code.replace(" ", ""))
        await refresh(s)
        return s.to_dict()


@app.post("/sessions/{sid}/recovery", response_model=StatusResponse)
async def submit_recovery(sid: str, body: RecoveryRequest):
    s = store.get(sid)
    async with s.lock:
        if s.page is None:
            raise HTTPException(status_code=409, detail="Session has no page")
        if s.challenge not in ("RECOVERY_EMAIL_REQUIRED", "RECOVERY_PHONE_REQUIRED"):
            raise HTTPException(
                status_code=409,
                detail=f"Not on a recovery step (current: {s.challenge})",
            )
        selector = "#knowledge-preregistered-email-response"
        if s.challenge == "RECOVERY_PHONE_REQUIRED":
            selector = "#knowledge-preregistered-phone-response"
        await submit_field(s.page, selector, body.value.strip())
        await refresh(s)
        return s.to_dict()


@app.post("/sessions/{sid}/choice", response_model=StatusResponse)
async def submit_choice(sid: str, body: ChoiceRequest):
    s = store.get(sid)
    async with s.lock:
        if s.page is None:
            raise HTTPException(status_code=409, detail="Session has no page")
        if s.status != "method_required":
            raise HTTPException(
                status_code=409,
                detail=f"No method selection pending (current status: {s.status})",
            )

        options = await get_challenge_options(s.page)
        if not options:
            raise HTTPException(status_code=409, detail="No selectable options detected")

        chosen = None
        if body.index is not None:
            if body.index > len(options):
                raise HTTPException(status_code=422, detail=f"index out of range (1-{len(options)})")
            chosen = options[body.index - 1]
        elif body.text:
            needle = body.text.strip().lower()
            for text, loc in options:
                if needle in text.lower():
                    chosen = (text, loc)
                    break
            if chosen is None:
                raise HTTPException(status_code=422, detail="No option matched that text")
        else:
            raise HTTPException(status_code=422, detail="Provide either `index` or `text`")

        await chosen[1].click()
        await s.page.wait_for_timeout(3000)
        await refresh(s)
        return s.to_dict()


@app.post("/sessions/{sid}/skip", response_model=SkipResponse)
async def skip_screen(sid: str):
    s = store.get(sid)
    async with s.lock:
        if s.page is None:
            raise HTTPException(status_code=409, detail="Session has no page")
        clicked = await click_any_skip(s.page)
        await s.page.wait_for_timeout(1500)
        await refresh(s)
        data = s.to_dict()
        data["clicked"] = clicked
        return data


@app.post("/sessions/{sid}/refresh", response_model=StatusResponse)
async def force_refresh(sid: str):
    s = store.get(sid)
    async with s.lock:
        await refresh(s)
        return s.to_dict()


@app.get("/sessions/{sid}/number")
async def device_number(sid: str):
    s = store.get(sid)
    async with s.lock:
        if s.page is None:
            raise HTTPException(status_code=409, detail="Session has no page")
        found = await get_device_number(s.page, tries=6)
        if found:
            s.number = found
        return {"session_id": s.id, "number": s.number, "url": s.page.url}


@app.get("/sessions/{sid}/debug/number")
async def debug_number(sid: str):
    s = store.get(sid)
    async with s.lock:
        if s.page is None:
            raise HTTPException(status_code=409, detail="Session has no page")
        return await number_candidates(s.page)


@app.get("/sessions/{sid}/hint")
async def page_hint(sid: str):
    s = store.get(sid)
    async with s.lock:
        if s.page is None:
            raise HTTPException(status_code=409, detail="Session has no page")
        hint = await read_hint(s.page)
        return {"session_id": s.id, "challenge": s.challenge, **hint}


@app.get("/sessions/{sid}/screenshot")
async def screenshot(sid: str):
    s = store.get(sid)
    async with s.lock:
        if s.page is None:
            raise HTTPException(status_code=409, detail="Session has no page")
        png = await s.page.screenshot(type="png", full_page=False)
        return Response(content=png, media_type="image/png")


@app.get("/sessions/{sid}/text")
async def page_text(sid: str):
    s = store.get(sid)
    async with s.lock:
        if s.page is None:
            raise HTTPException(status_code=409, detail="Session has no page")
        try:
            text = (await s.page.inner_text("body"))[:800]
        except Exception:
            text = "(no text)"
        return {
            "url": s.page.url,
            "title": await s.page.title(),
            "status": s.status,
            "challenge": s.challenge,
            "number": s.number,
            "masked": s.hint.get("masked", ""),
            "suffix": s.hint.get("suffix", ""),
            "text": text,
        }


@app.get("/sessions/{sid}/cookies")
async def get_cookies(sid: str, save: bool = False):
    s = store.get(sid)
    async with s.lock:
        if s.context is None:
            raise HTTPException(status_code=409, detail="Session has no browser context")

        cookies = await s.context.cookies()

        if save and s.email:
            safe_name = s.email.replace("@", "_at_").replace(".", "_")
            path = os.path.join(COOKIE_DIR, f"{safe_name}.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump(cookies, f, indent=2)
        else:
            path = None

        return {"session_id": s.id, "count": len(cookies), "saved_to": path, "cookies": cookies}


if __name__ == "__main__":
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8000"))
    print(f"starting reverse proxy engine on http://{host}:{port}")
    uvicorn.run(app, host=host, port=port, reload=False)
