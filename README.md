<div align="center">

<img src="frontend/public/editorshall-logo.png" alt="EditorsHall Logo" width="88" />

# EditorsHall (built on ShortLoom)

**Production AI Captions & Subtitle Generator with Phonetic Romanization, 31 Creator Style Presets & WYSIWYG Export — plus Private Creator Tools & Admin Control Room**

[![Frontend](https://img.shields.io/badge/Frontend-React%2019%20%2B%20Vite%206%20%2B%20Tailwind-2563EB?style=flat-square)](frontend/package.json)
[![Backend](https://img.shields.io/badge/Backend-Flask%20%2B%20Whisper%20%2B%20FFmpeg-0EA5E9?style=flat-square)](backend/server.py)
[![ASR](https://img.shields.io/badge/Captions%20ASR-Offline%20Whisper%20(Zero%20API%20Cost)-10B981?style=flat-square)](backend/captions_engine.py)
[![Architecture](https://img.shields.io/badge/Docs-Complete%20End--to--End-7C3AED?style=flat-square)](PROJECT_END_TO_END.md)

[Architecture](#-system-architecture) • [AI Captions Flagship](#-public-flagship-ai-captions--subtitle-generator) • [Production Hardening](#-production-security-quotas--reliability) • [Private Workspace & Admin](#-private-workspace--administrator-dashboard) • [Quick Start](#-quick-start-local-setup)

</div>

---

## Overview

**EditorsHall** is the public product release built on the **ShortLoom** monorepo. For public launch, the workspace opens directly into the **EditorsHall Creator Tools Workspace**, spotlighting the **AI Captions & Subtitle Generator** while gating the internal **AI Shorts Generator**, **Multi-Track Studio Editor**, **Thumbnail Studio**, **Background Remover**, and **Voice Changer & TTS Templates** behind an authenticated **Private Workspace** for internal testing and staged releases.

> **Complete Documentation:** See [PROJECT_END_TO_END.md](PROJECT_END_TO_END.md) for full database schemas, execution lifecycles, and all 82 REST endpoints, and [EDITORSHALL_DEPLOYMENT.md](EDITORSHALL_DEPLOYMENT.md) for production hosting setup.

---

## Public Flagship: AI Captions & Subtitle Generator

Built in [`CaptionsGeneratorTool.tsx`](frontend/src/components/CaptionsGeneratorTool.tsx), [`CaptionOverlayPreview.tsx`](frontend/src/components/CaptionOverlayPreview.tsx), and [`backend/captions_engine.py`](backend/captions_engine.py):

- **Phonetic Transliteration (Primary Mode A):** Converts spoken Indian and regional speech (e.g., Telugu, Hindi, Tamil, Kannada, Malayalam, Marathi, Bengali, Gujarati, Punjabi) into readable **Romanized phonetics** preserving spoken pronunciation **without translating meaning or altering audio** (e.g., `"ఇక్కడ ఉన్న ప్రతి ఒక్కరికీ నమస్కారం"` → `"Ekkada Vunna Prathi Okkariki Namaskaram"`). Also supports **Original Native Script (Mode B)** and **Translation Subtitles (Mode C)** across **17 language options**.
- **Zero-API-Cost Local Transcription:** Runs **OpenAI Whisper (`small`)** locally on CUDA/CPU under thread-safe locks, with offline Indic phonetic script tables and `allow_cloud_asr = 'false'` by default.
- **31 Creator Style Presets + Searchable Library:** Organized across categories (*Viral & Social Media*, *Podcast & Interview*, *Reels & Shorts*, *Educational*, *Cinematic*, *Gaming*, *Minimal*, etc.) in [`captionPresets.ts`](frontend/src/types/captionPresets.ts) and [`CaptionPresetsLibraryModal.tsx`](frontend/src/components/CaptionPresetsLibraryModal.tsx) with favorites & recently-used tracking.
- **Interactive Canvas Manipulation & Dynamic Aspect Ratios:** Switch live between `Original`, `9:16`, `16:9`, `1:1`, and `4:5`; click, drag anywhere on the video canvas, resize handles, snap to guides, and edit cues/timestamps inline.
- **Single-Source-of-Truth WYSIWYG Export:** Uses **48 bundled Google Font `.ttf` files** (`backend/fonts/`) mapped consistently between browser preview and FFmpeg/ASS rendering (`burn_captions_video`) to export MP4 alongside `.srt`, `.vtt`, and native/Romanized `.txt`.

---

## Production Security, Quotas & Reliability

1. **Strict Upload & Concurrency Guards ([`media_guard.py`](backend/media_guard.py)):**
   - Enforces a **90-second maximum video duration** (`<= 90.0s`) independently on frontend and backend (`FFmpeg` probing, container magic-byte inspection, MIME rejection, audio-track verification, frame decode checks).
   - Enforces **1 active upload (`upload_locks`, 300s TTL)** and **1 active generation job** per user (`409 Conflict` on parallel calls).
2. **Alternating IST Daily Quotas (`Asia/Kolkata`):**
   - Free accounts follow a backend-enforced alternating schedule anchored to registration date (`users.created_at`): **Day 1 = 3**, **Day 2 = 1**, **Day 3 = 3**, **Day 4 = 1**, continuing indefinitely.
   - Backed by atomic `quota_reservations` and `Idempotency-Key` support: consumed only on completion, cleanly released on failure/cancellation.
3. **Bounded Worker Pool & Crash Recovery:**
   - `ThreadPoolExecutor(max_workers=2)` processes `queued → processing` jobs with explicit FFmpeg timeouts, terminal-state immutability, partial export cleanup, dead-PID restart recovery, and background `_run_maintenance_sweep` hygiene.
4. **Hardened Auth, Suspension & Private Media Ownership:**
   - JWT access/refresh rotation, HttpOnly `eh_access_session` cookie, server-side `/logout` revocation (`revoked_tokens`), hashed OTP/reset 5-attempt lockouts with `token_version` invalidation, immediate suspended-account blocking (`403`), and authenticated ownership enforcement on `/static/captions_tool/*` and `/static/clips/*`.
5. **No Demo Bypasses + Pro Waitlist:**
   - `/demo-login` (`404`) and `/upgrade-plan` billing bypasses (`403 PRO_COMING_SOON`) are disabled; **Upgrade to Pro** opens [`ProWaitlistModal.tsx`](frontend/src/components/ProWaitlistModal.tsx) (`pro_waitlist`).
6. **Support Center (`/support`) & Excel/CSV Exports ([`support_xlsx.py`](backend/support_xlsx.py)):**
   - Dedicated feedback/ticket portal (`SupportCenterPage.tsx`), CAK welcome announcement popup (`CaptionsWelcomeSupportPopup.tsx`), 5-star ratings, duplicate deduplication, and zero-dependency `.xlsx` / `.csv` exports.

---

## Private Workspace & Administrator Dashboard

- Discreetly unlocked from the footer **Private Workspace** link via timing-safe server-side password verification (`PRIVATE_WORKSPACE_PASSWORD_HASH` / `PRIVATE_WORKSPACE_PASSWORD`), rate limiting (`429`), HttpOnly session cookies, and `X-Private-Token`.
- **Admin Dashboard (`/admin`, [`PrivateAdminDashboard.tsx`](frontend/src/components/PrivateAdminDashboard.tsx)):** Protected in both React and 12 backend `/admin/*` & `/support/admin/*` endpoints across **11 sections**:
  - `Overview` • `Analytics` • `Users` (search, suspend/reactivate) • `Video Generation` (inspect & recover stuck jobs) • `Usage & Quotas` (IST ledger) • `Support & Complaints` • `Pro Waitlist` • `Feedback & Ratings` • `Database Management` (table counts & cleanup sweep) • `System Health` (CUDA/FFmpeg/Whisper status) • `Application Settings` (`Locked Launch Policy` read-only vs. `Enforced Live` settings).
- **Private Internal Tools (`Private Workspace` Only):** AI Shorts Generator (`App.tsx`), Multi-Track NLE Studio (`ClipEditorWindow.tsx`), 180° Depth-Anything-V2 3D B-Roll (`Frame3DModal.tsx`, Three.js `CustomDepthStudioModal.tsx`), Thumbnail Studio (`ThumbnailStudioTool.tsx`), Background Remover (`BackgroundRemoverTool.tsx`), and Voice Changer & TTS (`VoiceTemplateTool.tsx`).

---

## System Architecture

```mermaid
flowchart LR
  UI["React 19 + Vite 6 + Tailwind + Three.js"] -->|JWT + Cookie + X-Private-Token| API["Flask Server (backend/server.py)"]
  API --> DB["SQLite WAL (15 tables, shortloom_users.db)"]
  API --> GUARD["Media Guard (media_guard.py)"]
  API --> POOL["ThreadPoolExecutor (max_workers=2)"]
  POOL --> CAP["Captions Engine (captions_engine.py)"]
  CAP --> WHISPER["Local Whisper (small CUDA/CPU) + Indic Phonetics"]
  CAP --> FFMPEG["FFmpeg + 48 Fonts -> ASS MP4 / SRT / VTT / TXT"]
  API --> XLSX["OOXML Excel Builder (support_xlsx.py)"]
  API -->|Private Tools| PRIV["OpenCV / PySceneDetect / Vosk / Depth-Anything-V2 / Gemini + Apify"]
```

---

## Quick Start (Local Setup)

### 1. Environment Variables (`backend/.env`)
Copy [`backend/.env.production.example`](backend/.env.production.example) or create `backend/.env` with your local values (never commit `.env` files):

```env
SECRET_KEY=replace_with_long_random_secret
PRIVATE_WORKSPACE_PASSWORD_HASH=replace_with_werkzeug_hash_or_use_PRIVATE_WORKSPACE_PASSWORD
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
FLASK_DEBUG=false
# Optional (only needed for Private Shorts AI Studio or optional cloud ASR override):
GEMINI_API_KEY=
APIFY_API_TOKEN=
```

### 2. Backend (`http://localhost:5000`)
Follow [DEPLOYMENT.md](DEPLOYMENT.md) / [EDITORSHALL_DEPLOYMENT.md](EDITORSHALL_DEPLOYMENT.md) for Python environment & FFmpeg setup, then run:
```powershell
cd backend
.\venv\Scripts\python.exe server.py
```

### 3. Frontend (`http://localhost:5173`)
```powershell
cd frontend
npm install
npm run dev
```
Open **`http://localhost:5173`** in your browser to create an account and launch the **AI Captions & Subtitle Generator**.
