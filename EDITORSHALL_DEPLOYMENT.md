# EditorsHall — Captions & Subtitle Generator Production Deployment Guide

This guide covers deploying **EditorsHall** with **only the AI Captions & Subtitle Generator** exposed publicly while keeping all other internal ShortLoom tools locked inside the password-protected **Private Workspace**.

---

## 1. Release Scope & Access Architecture

- **Publicly accessible features:**
  - User auth (`/register`, `/login`, `/logout`, `/refresh-token`, `/forgot-password`, `/reset-password`, `/auth/send-verification-code`, `/auth/verify-email`, `/auth/me`)
  - Pro Waitlist (`/waitlist/pro`, `/waitlist/pro/status`) & Support Center (`/support/tickets`, `/support/ratings`)
  - EditorsHall Homepage / Creator Tools Workspace (only **AI Captions & Subtitle Generator** enabled; **Shorts Generator**, **Thumbnail Creator**, **Background Remover**, **Voice Changer**, and other tools show **Coming Soon**)
  - Public Captions APIs (`/captions-tool/languages`, `/captions-tool/upload`, `/captions-tool/generate`, `/captions-tool/convert-mode`, `/captions-tool/regenerate-segment`, `/captions-tool/export`, `/static/captions_tool/<filename>`, `/job-status/<job_id>`, `/my-clips`, `/clips/<clip_id>`)
- **Restricted internal routes (`@private_workspace_required`, HTTP `403` unless unlocked):**
  - Shorts Generator, Thumbnail Studio, Background Remover, Voice Changer, Brand Kits, Audio/Overlay/Depth/Render endpoints (`/upload`, `/youtube-upload`, `/render-clip`, `/generate-thumbnail`, `/remove-background`, `/convert-voice`, `/voice-templates`, `/trends/live`, `/generate-metadata`, etc.)
- **Private Workspace Authentication:**
  - Accessed discreetly from Footer -> Support -> **Private Workspace** (`POST /private-workspace/login`, `GET /private-workspace/status`, `POST /private-workspace/logout`)
  - Rate-limited (`5` requests / `60` seconds per IP/user), verified server-side against `PRIVATE_WORKSPACE_PASSWORD_HASH`, issues a `4`-hour `HS256` `private_access` JWT + `HttpOnly`, `SameSite=Lax` cookie (`eh_private_session`; `Secure` automatically enabled over HTTPS / `X-Forwarded-Proto: https`).

---

## 2. System Prerequisites (Linux / Production VM or Container)

1. **Python 3.10+** and virtual environment (`backend/venv`)
2. **Node.js 18+** (for building `frontend/dist/`)
3. **FFmpeg & FFprobe** installed and available in system `PATH` (compiled with `libx264`, `aac`, and `libass` / `subtitles` filter support for WYSIWYG `.ass` burn-in export)
4. **Fonts bundled:** Keep `backend/fonts/` deployed alongside `backend/server.py` and `backend/captions_engine.py`, or run `fc-cache -f backend/fonts` so `libass`/FFmpeg resolves all creator preset fonts (`Anton`, `Bebas Neue`, `Montserrat`, `Poppins`, `Oswald`, `Inter`, etc.).
5. **Whisper Model Cache:** Pre-download or mount the Whisper `small.pt` model cache (`~/.cache/whisper`) so the first public transcription request does not block downloading weights.
6. **Nginx** (or Caddy / Cloud Load Balancer) with HTTPS TLS termination.

---

## 3. Environment Variables

### Backend (`backend/.env`)
Start from [`backend/.env.production.example`](backend/.env.production.example):

| Variable | Required | Purpose |
|---|---|---|
| `SECRET_KEY` | Yes | Signs auth JWTs and Private Workspace session tokens (must NOT fall back to dev default) |
| `PRIVATE_WORKSPACE_PASSWORD_HASH` | Yes | Werkzeug password hash generated server-side for Private Workspace login |
| `ALLOWED_ORIGINS` | Yes | Comma-separated production origins (e.g. `https://editorshall.com,https://www.editorshall.com`) |
| `GEMINI_API_KEY` | Yes | Used for phonetic transliteration (`phonetic`), script normalization, and translation subtitles |
| `FLASK_DEBUG` | Yes | Set to `false` |
| `HUGGING_FACE_API_KEY` | Internal only | Only needed inside Private Workspace tools |
| `APIFY_API_TOKEN` | Internal only | Only needed inside Private Workspace tools |

> **Security check:** Never put `PRIVATE_WORKSPACE_PASSWORD_HASH`, plaintext private workspace passwords, `SECRET_KEY`, or `GEMINI_API_KEY` inside `frontend/.env.production` or any `VITE_*` variable.

### Frontend (`frontend/.env.production`)
Start from [`frontend/.env.production.example`](frontend/.env.production.example):

- Set `VITE_API_URL=https://api.editorshall.com` if backend runs on a separate subdomain.
- Keep `VITE_API_URL=` empty if Nginx serves `frontend/dist/` and proxies API routes on the same origin (note: in `frontend/src/auth.ts`, `API_BASE_URL` uses same-origin `''` in production builds when `VITE_API_URL` is unset, avoiding `localhost` dependencies).

---

## 4. Storage, Upload Limits & Timeouts

- **Upload limit (`backend/server.py`):** `MAX_CONTENT_LENGTH = 500 * 1024 * 1024` (500 MB).
- **Persistent directories to mount / back up:**
  - `backend/users.db` (SQLite user accounts & library clip metadata — back up regularly or migrate to managed Postgres at higher scale)
  - `backend/static/captions_tool/` (uploaded source videos, generated preview/exported MP4s, `.srt`, `.vtt`, `.txt`)
  - `backend/uploads/` & `backend/static/clips/` (kept for background jobs & private tools)
- **Nginx configuration requirements:**
  ```nginx
  client_max_body_size 500M;
  proxy_read_timeout 600s;
  proxy_send_timeout 600s;
  proxy_set_header Host $host;
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  ```
  `X-Forwarded-Proto` is required behind TLS-terminating proxies so `eh_private_session` sets `Secure=True`.

---

## 5. Build & Run Commands

### Build Frontend
```bash
cd frontend
npm ci
npm run build
```
- `frontend/vite.config.js` sets `build.sourcemap = false`, so production JS bundles do not ship `.map` files.
- Serve `frontend/dist/` via Nginx / CDN with SPA fallback (`try_files $uri /index.html;`).

### Run Backend (WSGI Production Server)
Instead of Flask's development server, run `backend/server.py` (`app`) via Gunicorn (Linux) or Waitress (Windows):

Linux example (single worker with multiple threads is important because `jobs = {}` / `rate_limit_store` are currently in-memory):
```bash
cd backend
source venv/bin/activate
gunicorn -w 1 --threads 8 --timeout 600 -b 0.0.0.0:5000 server:app
```
> **Important concurrency note:** Job state (`jobs`) and rate-limit counters (`rate_limit_store`) in `backend/server.py` live in process memory. Use **1 Gunicorn worker with multiple threads** (`-w 1 --threads 8`) unless you move `jobs` and rate limiting to Redis for multi-worker scaling.

---

## 6. Post-Deploy Verification Checklist (Run Against Live HTTPS URL)

Because deployment infrastructure (domain, TLS certs, hosting server, Redis/storage) is provisioned externally, **verify all items below directly on your live production URL before announcing launch**:

1. Open `https://<your-domain>/`: confirm **EditorsHall** logo, favicon, title, and Creator Tools Workspace load directly (no `Create Shorts` or `Tools session` toggle in public navbar).
2. Confirm only **AI Captions & Subtitle Generator** is enabled and **Thumbnail Creator**, **Background Remover**, **Voice Changer**, and **Shorts Generator** show **Coming Soon** and cannot be opened.
3. Unauthenticated / normal public user check: confirm `POST /upload`, `POST /generate-thumbnail`, `POST /remove-background`, and `POST /convert-voice` return HTTP `403`.
4. Upload a short video (e.g. 9:16 + Telugu speech) via AI Captions & Subtitle Generator, generate phonetic captions, customize a preset, drag/resize on canvas, export MP4/SRT/VTT, and confirm WYSIWYG playback & audio preservation.
5. Open Footer -> Support -> **Private Workspace**, test wrong password rejection (`401`) and rate limit (`429`), then unlock with your configured password and confirm Shorts Generator & internal tools work.
6. Confirm browser DevTools Network/Sources tabs show zero `.map` files, zero `localhost` URLs, and zero secrets.
