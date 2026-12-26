# EditorsHall (formerly ShortLoom) — Complete End-to-End Technical & Product Documentation

> **EditorsHall** is a production-hardened creator tools platform whose **public release flagship** is the **AI Captions & Subtitle Generator**—featuring offline speech recognition, **Phonetic Romanized Transliteration** for Indian & global languages, **31 Creator Style Presets**, direct interactive canvas manipulation, adaptive aspect-ratio preview, single-source-of-truth FFmpeg/ASS WYSIWYG export, a dedicated **Support Center**, **Pro Waitlist**, alternating **IST Daily Quotas**, and a server-authorized **Private Admin Dashboard**.  
> The full **ShortLoom AI Shorts Generator**, **CapCut-style Multi-Track Studio**, **Thumbnail Studio**, **Background Remover**, and **Voice Changer & TTS Templates** remain integrated inside the same codebase behind an authenticated **Private Workspace** gate for internal testing and staged releases.

---

## Table of Contents

1. [Product Evolution & Public vs. Private Scope](#1-product-evolution--public-vs-private-scope)
2. [Problems Before vs. Problems Solved](#2-problems-before-vs-problems-solved)
3. [System Architecture & Execution Flow](#3-system-architecture--execution-flow)
4. [Technology Stack](#4-technology-stack)
5. [AI Models, Phonetic Transliteration & External APIs](#5-ai-models-phonetic-transliteration--external-apis)
6. [Flagship Public Product: AI Captions & Subtitle Generator](#6-flagship-public-product-ai-captions--subtitle-generator)
7. [Production Controls: Upload Limits, Alternating Quotas, Auth, Support & Waitlist](#7-production-controls-upload-limits-alternating-quotas-auth-support--waitlist)
8. [Private Workspace & Private Administrator Dashboard](#8-private-workspace--private-administrator-dashboard)
9. [Internal Private Tools (Shorts Generator, Studio, Thumbnail, Background Remover, Voice)](#9-internal-private-tools-shorts-generator-studio-thumbnail-background-remover-voice)
10. [Studio Editor Shortcuts & Track Controls](#10-studio-editor-shortcuts--track-controls)
11. [Complete SQLite Database Schema (`shortloom_users.db`)](#11-complete-sqlite-database-schema-shortloom_usersdb)
12. [Complete Backend REST API Reference](#12-complete-backend-rest-api-reference)
13. [Configuration, Directory Structure & Running Locally](#13-configuration-directory-structure--running-locally)
14. [Deployment Readiness & Upcoming Scope](#14-deployment-readiness--upcoming-scope)

---

## 1. Product Evolution & Public vs. Private Scope

The repository originally began as **ShortLoom** (long-form video / YouTube link → automated highlight extraction → vertical Shorts & metadata). For real-world public launch, the platform was transformed into **EditorsHall** with strict public/private surface isolation:

| Surface / Tool | Public Users | Private Workspace (`@private_workspace_required`) | Primary Module(s) |
| --- | --- | --- | --- |
| **AI Captions & Subtitle Generator** | **Available (Primary Homepage Tool)** | Available | `CaptionsGeneratorTool.tsx`, `captions_engine.py`, `media_guard.py` |
| **Account, IST Quota & Pro Waitlist** | **Available** | Available | `App.tsx`, `ProWaitlistModal.tsx` |
| **Support Center (`/support`) & Ratings** | **Available** | Available + Ticket Management | `SupportCenterPage.tsx`, `CaptionsWelcomeSupportPopup.tsx`, `support_xlsx.py` |
| **Shorts Generator & Multi-Track Studio** | Marked *Coming Soon* (routes `403`) | **Unlocked** | `App.tsx`, `ClipEditorWindow.tsx`, `Frame3DModal.tsx`, `CustomDepthStudioModal.tsx` |
| **Thumbnail Creator** | Marked *Coming Soon* (`403`) | **Unlocked** | `ThumbnailStudioTool.tsx`, `thumbnailCanvasRenderer.ts` |
| **Background Remover & Cutouts** | Marked *Coming Soon* (`403`) | **Unlocked** | `BackgroundRemoverTool.tsx` |
| **Voice Changer & TTS Templates** | Marked *Coming Soon* (`403`) | **Unlocked** | `VoiceTemplateTool.tsx` |
| **Document Utilities (PDF / Word)** | Marked *Planned / Coming Soon* | Planned | `ToolsHubPage.tsx` |
| **Admin Dashboard (`/admin`) & Exports** | Blocked in UI & Backend (`401`/`403`) | **Unlocked (11 Sections)** | `PrivateAdminDashboard.tsx`, `PrivateSupportManager.tsx` |

### Key Public Launch Changes Implemented
- **Rebrand to EditorsHall:** Updated public navigation, browser metadata, homepage workspace, and logo (`frontend/src/assets/editoshall logo.png`), plus CAK personal welcome announcement branding (`frontend/src/assets/aboutme.png`) in the Captions Studio welcome callout.
- **Complete Demo Removal:** Disabled `/demo-login` (`404`), removed frontend Demo Login buttons and fake usage numbers (`50` clips, mock stats), replaced `/upgrade-plan` billing toggles (`403 PRO_COMING_SOON`) with the **Pro Waitlist**, and removed client-only `analytics.ts` mocks.
- **Strict Media Privacy:** UUID filenames are no longer treated as secret capabilities. Both `/static/captions_tool/<filename>` and `/static/clips/<filename>` require authenticated ownership verification (Bearer JWT, `eh_access_session` HttpOnly cookie, or short-lived single-asset `?mt=` JWT) plus active (non-suspended) account status.

---

## 2. Problems Before vs. Problems Solved

| Area | Pain Point | How EditorsHall / ShortLoom Solves It |
| --- | --- | --- |
| **Regional Speech Captions** | Standard ASR outputs native Indic script (e.g., Telugu `ఇక్కడ ఉన్న ప్రతి ఒక్కరికీ నమస్కారం`), while creators want readable English-letter phonetics without translating meaning away. | **Phonetic Transliteration (Mode A default)** converts speech into natural Romanized pronunciation (`Ekkada Vunna Prathi Okkariki Namaskaram`) while keeping the original spoken audio intact. |
| **Zero-API-Cost Speech Transcription** | Relying on paid cloud audio APIs makes public free-tier captions financially unsustainable. | Runs **OpenAI Whisper (`small`) locally** on CUDA/CPU + offline Unicode Indic phonetic engine; keeps cloud audio fallback disabled by default (`allow_cloud_asr = 'false'`). |
| **Preview vs. Export Mismatch (WYSIWYG)** | Browser CSS caption previews often look completely different after FFmpeg renders the MP4. | **Single-Source-of-Truth styling** (`CaptionStyleConfig` + 48 bundled `.ttf` Google Font files in `backend/fonts/`) maps live React canvas positioning, fonts, colors, outlines, box opacity, and karaoke timing directly into ASS / FFmpeg burn-in. |
| **Rigid Slider Positioning** | Creators have to guess X/Y sliders to avoid Reels/Shorts HUD overlap. | **Interactive Direct Canvas Manipulation** in `CaptionOverlayPreview.tsx` allows clicking, dragging anywhere inside the video frame, resizing via handles, and snapping to center/safe guides. |
| **Abuse & Unbounded Background Threads** | Public anonymous uploads >90s, parallel requests, or unhandled crashes exhaust disk/GPU and corrupt quotas. | `media_guard.py` enforces `<= 90.0s` (magic bytes + FFmpeg probe + audio stream verification); SQLite locks prevent parallel uploads/jobs; `ThreadPoolExecutor(max_workers=2)` bounds execution with `queued -> processing` recovery on crashes/timeouts. |
| **Unfair / Easy-to-Bypass Quotas** | Frontend counters reset on refresh or allow burst exhaustion. | **Backend-enforced alternating IST schedule** (`Day 1: 3`, `Day 2: 1`, continuing indefinitely) anchored to user `created_at` in `Asia/Kolkata`, with atomic `quota_reservations` and `Idempotency-Key` protection. |
| **Internal Highlight Editing (Private)** | Creators also need automated highlight extraction, 2-speaker split framing, 3D parallax B-roll, and trend-backed titles. | Gated inside Private Workspace: `VideoAnalyzer` (faces/motion/PySceneDetect/Vosk), 180° Depth-Anything-V2 B-roll, multi-track studio editor, and Gemini + Apify metadata synthesis. |

---

## 3. System Architecture & Execution Flow

```mermaid
flowchart LR
  UI["React 19 + Vite + Tailwind + Three.js Frontend"] -->|JWT + HttpOnly Session Cookie + X-Private-Token| API["Flask API Server (backend/server.py)"]
  API --> DB["SQLite WAL (backend/shortloom_users.db)"]
  API --> GUARD["Media Guard (backend/media_guard.py)"]
  API --> POOL["Bounded Worker Pool (ThreadPoolExecutor max_workers=2)"]
  POOL --> CAP["Captions Engine (backend/captions_engine.py)"]
  CAP --> WHISPER["Local OpenAI Whisper (small CUDA/CPU) + Indic Phonetic Engine"]
  CAP --> FFMPEG["FFmpeg + 48 Bundled Fonts (backend/fonts/) -> ASS Burn-In / SRT / VTT / TXT"]
  API --> XLSX["Zero-Dependency OOXML Builder (backend/support_xlsx.py)"]
  API -->|Private Workspace Tools| PRIV["CV / PySceneDetect / Vosk / Depth-Anything-V2 / SAPI5"]
  API -->|Private AI Studio + Optional Fallback| GEMINI["Google Gemini / Gemma REST Cascade & Apify"]
```

### Public Captions Request & Job Lifecycle
1. **Authentication & Session:** User authenticates via `/register` or `/login` -> receives `access_token`, `refresh_token`, and HttpOnly `eh_access_session` cookie (for seamless `<video src>` streaming). `/logout` revokes active `jti`s in `revoked_tokens`.
2. **Pre-Upload & Backend Validation (`/captions-tool/upload`):**
   - Frontend checks video duration `<= 90s` before uploading.
   - Backend acquires a per-user row in `upload_locks` (`300s` TTL with renewal), streams upload cleanly, runs `media_guard.validate_uploaded_media_file` (magic container signature, MIME rejection for non-video payloads, FFmpeg duration `<= 90.15s` with `DURATION_MUX_TOLERANCE_SEC`, video+audio stream presence, frame decode check), registers file ownership in `captions_assets`, and releases `upload_locks`.
3. **Atomic Quota Reservation & Bounded Execution (`/captions-tool/generate`):**
   - Checks `Idempotency-Key` in `video_jobs` / `quota_reservations` to replay or attach safely without double-charging.
   - Enforces one active job per user (`409 Conflict` if already queued/processing) and reserves 1 slot atomically against the user's IST alternating limit (`3` or `1`).
   - Enqueues job in `video_jobs` (`status='queued'`) onto `_CAPTION_JOB_EXECUTOR` (`ThreadPoolExecutor(max_workers=2)`).
   - Worker checks FFmpeg audio extraction -> Whisper transcription (`get_whisper_model("small")`) -> Phonetic/Original/Translation formatting -> alignment.
   - `_finalize_video_job_and_quota` enforces **terminal-state immutability** (a timed-out or cancelled job cannot later be overwritten to `completed` or consume released quota).
4. **Live Edit & Single-Source-of-Truth Export (`/captions-tool/export`):**
   - User previews/drags/resizes captions over dynamic aspect ratios (`Original`, `9:16`, `16:9`, `1:1`, `4:5`) in `CaptionsGeneratorTool.tsx` + `CaptionOverlayPreview.tsx`.
   - Exporting MP4 invokes `captions_engine.burn_captions_video` (with subprocess timeout, partial export cleanup on error/cancel, original audio stream preserved, and ownership recorded in `captions_assets`).
   - Also supports `.srt`, `.vtt`, plain `.txt`, and Romanized `.txt` exports.

---

## 4. Technology Stack

### Backend (`backend/`)
- **Web, Auth & Security:** Python 3, **Flask**, **Flask-CORS** (`supports_credentials=True`, headers `Content-Type`, `Authorization`, `X-Private-Token`, `Idempotency-Key`), **Werkzeug** (`generate_password_hash` / `check_password_hash`, `secure_filename`), **PyJWT** (`HS256`), `python-dotenv`, **SQLite3** (WAL mode / `timeout=30.0`), `concurrent.futures.ThreadPoolExecutor`.
- **Captions, Speech & Fonts:**
  - **OpenAI Whisper (`small`)** on PyTorch CUDA/CPU (`captions_engine.py`)
  - **FFmpeg (`imageio-ffmpeg` / system `ffmpeg`)**: 16kHz mono WAV extraction, `ffprobe`-style probing, aspect-ratio pad/crop/blur-fill, ASS subtitle burn-in (`timeout=120s`/`180s`/`300s`).
  - **48 Local `.ttf` Fonts (`backend/fonts/`)**: `Anton`, `Archivo Black`, `Barlow Condensed`, `Bebas Neue`, `DM Sans`, `Inter`, `League Spartan`, `Montserrat`, `Orbitron`, `Oswald`, `Outfit`, `Playfair Display`, `Poppins`, `Roboto`, `Space Grotesk`.
- **Validation & Reporting:** `media_guard.py` (binary magic bytes + OpenCV + FFmpeg), `support_xlsx.py` (pure-Python ZIP/XML OOXML `.xlsx` generator with formula-injection sanitization).
- **Internal / Private Studio Engines:** **OpenCV (`cv2`)**, **MoviePy**, **PySceneDetect**, **`face_recognition`**, **Vosk (`vosk-model-small-en-us-0.15`)**, **Depth-Anything-V2 (`transformers` + `torch.nn.functional.grid_sample`)**, **Pillow (`PIL`)**, **SciPy**, **spaCy (`en_core_web_sm`)**, **`yt-dlp`**, **`googletrans`**, Windows SAPI5 TTS (`voice-changer`).

### Frontend (`frontend/package.json`)
- **Core:** **React 19** (`^19.1.0`), **Vite 6** (`^6.3.5`), **Tailwind CSS 3** (`^3.4.17`), TypeScript/TSX.
- **UI, Animation & 3D:** **Lucide React** (`^0.511.0`), **Framer Motion** (`^12.23.12`), **React Draggable** (`^4.5.0`), **React Icons** (`^5.5.0`), **Three.js** (`^0.187.0` + `@types/three` for Custom Depth 3D studio), **Axios** (`^1.11.0`).

---

## 5. AI Models, Phonetic Transliteration & External APIs

### A. Public Captions ASR & Transliteration Strategy (`ALLOW_CLOUD_ASR=false` Default)
- **Local Primary ASR (`captions_engine.py`):** Loads OpenAI Whisper `small` once under thread locks (`_whisper_load_lock` / `_whisper_infer_lock`), auto-selecting CUDA when available. Produces word-level/segment timestamps with zero external per-minute API cost.
- **Three Distinct Caption Modes:**
  - **Mode A — Phonetic Transliteration (Default):** Converts non-Latin speech into readable Romanized phonetic spelling preserving spoken pronunciation (without diacritics like `ā/ṭ/ṇ` and without translating meaning). Includes offline script tables for **Telugu, Hindi, Marathi, Tamil, Kannada, Malayalam, Bengali, Gujarati, Punjabi**, plus optional Gemini phonetic polish when `allow_cloud_asr` / `GEMINI_API_KEY` are explicitly permitted.
  - **Mode B — Original Native Script:** Displays transcription in the native writing system (e.g., Telugu, Devanagari, Tamil, etc.).
  - **Mode C — Translation Subtitles:** Translates speech into the chosen target subtitle language.
- **17 Language Selectors Supported (`SUPPORTED_CAPTION_LANGUAGES`):** `auto`, `te`, `hi`, `ta`, `kn`, `ml`, `mr`, `bn`, `gu`, `pa`, `en`, `es`, `fr`, `de`, `ja`, `ko`, `ar`.
- **Cloud ASR Isolation:** `allow_cloud_asr` in `app_settings` defaults to `'false'` so `/captions-tool/generate` and `/captions-tool/regenerate-segment` run purely locally unless an admin explicitly turns cloud fallback on (`cloud_asr_fn = _call_gemini_audio_json if _is_runtime_setting_true('allow_cloud_asr', False) else None`).

### B. Private Metadata & Depth AI Models (Internal / Private Workspace)
- **Gemini + Gemma Cascade (`AI_MODEL_CATALOG` / `frontend/src/types/ai.ts`):** `auto` cascade across `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemma-4-31b-it`, `gemma-4-26b-a4b-it`, `gemini-2.5-flash-lite`, plus optional `gemini-3-flash-preview`.
- **Apify Live Trends (`trend_cache`):** YouTube Shorts (`streamers~youtube-scraper`), TikTok (`clockworks~tiktok-hashtag-scraper`), Instagram Reels (`apify~instagram-hashtag-scraper`), and Reference URL matching.
- **Depth-Anything-V2 (`_load_neural_depth_pipeline`):** Strict offline local cache load (`Depth-Anything-V2-Base-hf` / `Small-hf`) for 3D parallax B-Roll, Background Remover matte, and Text-Behind-Person.

---

## 6. Flagship Public Product: AI Captions & Subtitle Generator

Located in [CaptionsGeneratorTool.tsx](file:///C:/Users/ANIL%20KUMAR/OneDrive/Desktop/shortloom/frontend/src/components/CaptionsGeneratorTool.tsx) + [captions_engine.py](file:///C:/Users/ANIL%20KUMAR/OneDrive/Desktop/shortloom/backend/captions_engine.py):

1. **Welcome Support Callout (`CaptionsWelcomeSupportPopup.tsx`):** Glassmorphism onboarding popup pointing toward the top-right **Support** button with **Developed by CAK** circular branding (`aboutme.png`), product pricing promise, auto-fade dismissal, and session persistence.
2. **Video Upload & Media Validation:** Drag-and-drop or browse (`.mp4`, `.mov`, `.webm`, `.avi`, `.mkv`), displaying duration/resolution/size, client-side `<= 90s` block, single-upload lock UI, and backend `media_guard.py` verification.
3. **31 Creator Style Presets + Searchable Library (`captionPresets.ts`, `CaptionPresetsLibraryModal.tsx`):**
   - Organized across categories (`Viral & Social Media`, `Podcast & Interview`, `Reels & Shorts`, `Educational & Tutorials`, `Cinematic & Documentary`, `Gaming & Streaming`, `Minimal & Professional`, `Creative & Experimental`, `Typography & Motion`).
   - Includes *MrBeast Impact*, *Hormozi Bold*, *TikTok Dynamic Pop*, *Alex Podcast Pro*, *Neon Karaoke*, *Netflix Documentary*, *Gaming Neon HUD*, etc., with search, favorites, and recently-used tracking.
4. **Dynamic Aspect-Ratio Preview & Direct Canvas Manipulation (`CaptionOverlayPreview.tsx`):**
   - Switch between `Original`, `9:16`, `16:9`, `1:1`, `4:5` (with Blur-Fill or crop/fit preview).
   - Hover/select caption box directly on the video canvas; drag to any `(xPercent, yPercent)` position; resize width/scale with corner & edge handles; snap to horizontal/vertical center and safe zones; apply edits to single segments or all cues.
5. **Interactive Transcript & Timeline Editor + Precision Controls (`PremiumSlider.tsx`):**
   - Edit cue text, adjust start/end timestamps, split/merge segments, convert mode (`POST /captions-tool/convert-mode`), regenerate individual segments (`POST /captions-tool/regenerate-segment`), cancel active jobs (`POST /captions-tool/cancel/<job_id>`), and customize typography, stroke, shadow, pill background, animations (`pop`, `bounce`, `fade`, `slide`, `pulse`, `glitch`, `scale-in`, `karaoke`, `arcade`), and word highlighting.
6. **Multi-Format Export:** Burned MP4 preserving original audio and matching preview layout pixel-for-pixel, plus `.srt`, `.vtt`, native `.txt`, and Romanized `.txt`.

---

## 7. Production Controls: Upload Limits, Alternating Quotas, Auth, Support & Waitlist

### A. Strict Upload & Concurrency Protections (`media_guard.py`, `server.py`)
- **90-Second Hard Limit:** Both frontend and backend reject videos `> 90s` (`MAX_CAPTION_DURATION_SEC = 90.0`, `DURATION_MUX_TOLERANCE_SEC = 0.15` for AAC mux padding on exact 90.0s files).
- **Container & Stream Validation:** Rejects empty files, spoofed extensions/magic headers (PDF/PNG/JPG/ZIP/HTML/EXE), missing audio streams, corrupted payloads, and undecodable frames; supports variable & unusual FPS cleanly.
- **Per-User Concurrency Locks:** Only 1 active upload (`upload_locks`, `300s` TTL with renewal) and 1 active caption generation job per user at a time; parallel attempts receive `409 Conflict`.

### B. Alternating IST Daily Quota (`Asia/Kolkata`)
- **Alternating Schedule:** Anchored per user to `users.created_at` converted to `Asia/Kolkata` calendar dates:
  - **Day 1, Day 3, Day 5, ... (`FREE_DAY_ODD_QUOTA = 3`)**: `3` generations/day.
  - **Day 2, Day 4, Day 6, ... (`FREE_DAY_EVEN_QUOTA = 1`)**: `1` generation/day.
- **Atomic Reservation & Idempotency:** `/captions-tool/generate` atomically creates a `quota_reservations` row (`status='reserved'`) before starting work. Successful completion marks it `consumed`; cancellation, timeout, or failure marks it `released` without charging the user. Duplicate `Idempotency-Key` submissions do not double-charge.
- **Account & Usage UI (`App.tsx`):** Shows `user_id`, `account_status`, `email_verified`, `plan`, active `Day N` quota (`used / daily_limit`), remaining slots, and IST midnight reset notice fetched directly from `GET /auth/me`.

### C. Authentication, Verification & Suspension (`server.py`, `AuthSplitScreen.tsx`)
- **Full Persistent Account Record:** `users` stores `user_id` (`usr_...`), `email`, `full_name`, salted Werkzeug `password_hash`, `created_at`, `last_login_at`, `last_activity_at`, `account_status` (`Active` / `Suspended`), `email_verified`, `email_verified_at`, `plan`, `clips_generated`, and `token_version`.
- **OTP & Password Reset Hardening:** Codes are stored hashed (`code_hash`), expire cleanly, enforce **5-attempt lockout** (`failed_attempts`), enforce single-use, and increment `token_version` on password reset to revoke old JWTs. Without `SMTP_HOST` configured, email verification endpoints report truthful `503` unavailability unless dev flags are explicitly enabled.
- **Revocation & Suspension Enforcement:** `POST /logout` records token `jti` in `revoked_tokens`; `@token_required` and `@media_access_required` verify active status and `token_version`, immediately blocking suspended accounts (`403 ACCOUNT_SUSPENDED`).

### D. Support Center & Pro Waitlist (`SupportCenterPage.tsx`, `ProWaitlistModal.tsx`, `support_xlsx.py`)
- **Support Center (`/support`):** Structured ticket form (categories like *Caption Synchronization Issue*, *Incomplete Captions*, *Language or Transliteration Issue*, *Report a Bug*, *Feature Request*, duplicate deduplication `dedup_hash`, optional validated screenshot attachment, required consent) + standalone **5-Star Feedback Rating** (`StarRating.tsx` -> `platform_ratings`).
- **Pro Waitlist (`ProWaitlistModal.tsx`):** Clicking **Upgrade to Pro** opens *"Pro Plans Are Coming Soon!"* — prefills the authenticated user's email, captures optional name, desired Pro features, and explicit consent into `pro_waitlist` with unique constraint preventing duplicate signups (returns `WL-...` ID). Zero fake payments or billing endpoints exist.
- **Admin Excel (`.xlsx`) & CSV Exports (`support_xlsx.py`):** Zero-dependency OOXML generator builds formatted multi-sheet Excel workbooks (`Support Tickets & Feedback`, `Pro Waitlist`) with formula-injection protection (`=`, `+`, `-`, `@` escaped).

---

## 8. Private Workspace & Private Administrator Dashboard

### A. Private Workspace Gate (`PrivateWorkspaceAuthModal.tsx`, `server.py`)
- Accessible discreetly via the footer **Private Workspace** link (hidden from public primary navigation).
- `POST /private-workspace/login` validates credentials using timing-safe hash comparison against server env `PRIVATE_WORKSPACE_PASSWORD_HASH` (or fallback dev `PRIVATE_WORKSPACE_PASSWORD`), enforces rate limiting (`429`), sets a signed HttpOnly cookie, and returns `X-Private-Token` for API calls.
- Never stores passwords or hashes in frontend code, HTML, localStorage, or public API responses.

### B. Private Administrator Dashboard (`/admin`, `PrivateAdminDashboard.tsx`)
Protected in both React (`effectiveView === 'admin' && privateAuthorized`) and backend (`@token_required` + `@private_workspace_required` across all `/admin/*` & `/support/admin/*` routes). Comprises **11 live SQLite-backed sections**:

1. **Overview:** Live totals for registered users, today's signups/active users (IST), suspended accounts, video jobs, completion/failure counts, open support tickets, Pro waitlist count, average user rating, and average job duration.
2. **Analytics (`GET /admin/analytics`):** Multi-day trends (`7`/`14`/`30` days) across registrations, jobs, completions/failures, and feature usage.
3. **Users (`GET /admin/users`, `PATCH /admin/users/<user_id>`):** Search/filter users cleanly (no password hashes exposed) and Suspend / Reactivate accounts (immediately invalidating sessions and media access).
4. **Video Generation (`GET /admin/jobs`, `POST /admin/jobs/<job_id>/recover`):** Inspect `queued`/`processing`/`completed`/`failed`/`cancelled` jobs and manually recover stuck jobs while releasing reserved quotas cleanly.
5. **Usage & Quotas (`GET /admin/quotas`):** Live IST daily ledger per user showing Day number, alternating limit, reserved/consumed slots, and remaining quota.
6. **Support & Complaints (`PrivateSupportManager.tsx`):** Search/filter `support_tickets`, download user attachments, update ticket status/internal notes, and export filtered CSV or `.xlsx`.
7. **Pro Waitlist (`PrivateSupportManager.tsx`):** Search/filter waitlist signups by email/date/status, update status/notes, and export CSV or `.xlsx`.
8. **Feedback & Ratings:** View average ratings breakdown and feedback comments from `platform_ratings`.
9. **Database Management (`GET /admin/database`, `POST /admin/database/cleanup`):** Allow-listed table row counts, SQLite DB + WAL disk size, orphaned file metrics, and one-click maintenance sweep (`_run_maintenance_sweep`) respecting active jobs and upload locks.
10. **System Health (`GET /admin/system-health`):** Python version, SQLite journal mode, CUDA GPU & VRAM availability, FFmpeg path, cached Whisper `small.pt` status, disk free/total, active worker jobs/upload locks, and `ALLOW_CLOUD_ASR` status.
11. **Application Settings (`GET/PATCH /admin/settings`):** Honest split between read-only **Locked Launch Policy** settings (`max_upload_duration_sec = 90`, `free_day_odd_quota = 3`, `free_day_even_quota = 1`) and **Enforced Live** operational toggles (`allow_cloud_asr`, `waitlist_enabled`, `support_enabled`, `job_timeout_sec` clamped `60..1800s`).

---

## 9. Internal Private Tools (Shorts Generator, Studio, Thumbnail, Background Remover, Voice)

All original creative tools remain operational inside the authenticated Private Workspace (hidden and backend-blocked for public users):

- **AI Shorts Generator (`App.tsx`, `EnhancedGeneratedShorts.tsx`, `AIMetadataStudioModal.tsx`, `DownloadModal.tsx`):**
  - Upload local video or ingest YouTube URL (`yt_dlp` multi-client fallback), score segments via `VideoAnalyzer` (faces/motion/PySceneDetect cuts/Vosk pauses), crop to `9:16` / `16:9` / `1:1` (including Two-Face Split-Screen & Dynamic Face Tracking), optionally burn Vosk captions, and generate Gemini + Apify viral metadata.
- **ShortLoom Studio Multi-Track Editor (`ClipEditorWindow.tsx`):**
  - Non-destructive `<base>_proj.json` sidecars, Undo/Redo snapshots, Cross-tab `BroadcastChannel`, Dead Air removal (`/detect-silences`), Freeze Frames (`/create-freeze-frame`), 6 synthesized WAV SFX (`static/sfx/`), Voice Studio Enhance (`loudnorm` + `acompressor`), Auto-Duck (`sidechaincompress`), Text-Behind-Person (`Depth-Anything-V2`), Studio Background Bokeh, Audio Waveform (`showwaves`), Completion Progress Bar, Brand Kits (`/brand-kits`), and 8 Creator Templates (`/templates/<id>/asset`).
  - **3D Frame Studio B-Roll (`Frame3DModal.tsx`)** & **Blender-style Custom Depth Camera Keyframing (`CustomDepthStudioModal.tsx` / Three.js)**: Turn static frames/photos into 5-layer Telea-inpainted 180° parallax MP4 clips via CUDA/CPU `torch.nn.functional.grid_sample`.
- **Thumbnail Studio Tool (`ThumbnailStudioTool.tsx`, `thumbnailCanvasRenderer.ts`, `ThumbnailExportModal.tsx`, `ThumbnailRightInspector.tsx`):** Interactive layered canvas editor with YouTube 16:9 & Shorts 9:16 presets, cutouts, outlines, text, and stickers.
- **Background Remover (`BackgroundRemoverTool.tsx`):** Hybrid Depth Matte + GrabCut / Chroma Key background removal (`/remove-background`), object inpainting (`/inpaint-object`), and image enhancement (`/enhance-image`).
- **Voice Changer & TTS Templates (`VoiceTemplateTool.tsx`):** Offline Windows SAPI5 text-to-speech and FFmpeg audio pitch/FX voice transformation across 7 templates (`/voice-templates`, `/voice-system-voices`, `/convert-voice`).

---

## 10. Studio Editor Shortcuts & Track Controls

| Input / Shortcut | Scope | Action |
| --- | --- | --- |
| `Ctrl + B` (or `Cmd + B`) | Active Track (`Main Track` or `Audio`) | Splits selected video or audio segment at the playhead (`handleSplitAtPlayhead`). |
| `Ctrl + M` (or `Cmd + M`) | Main Track / Captions | Merges selected segment/cue with the next segment/cue (`handleMergeNext`). |
| `Delete` | Selected Track Item | Deletes selected video segment, audio segment, overlay item, or caption cue. |
| `Ctrl + Z` | Global Studio | Undo (`handleUndo`). |
| `Ctrl + Y` or `Ctrl + Shift + Z` | Global Studio | Redo (`handleRedo`). |
| `Space` | Global (outside inputs) | Play / Pause video & synced background audio. |
| Canvas Direct Manipulation | Captions Studio & Editor | Click, drag, resize handles, snapping guides, and draggable text/media overlays directly over the video frame. |

---

## 11. Complete SQLite Database Schema (`shortloom_users.db`)

Initialized and safely migrated on startup in `backend/server.py` (`15` application tables):

1. **`users`**: `id`, `email` (unique), `password_hash`, `created_at`, `plan`, `clips_generated`, `user_id` (`usr_...`), `full_name`, `account_status` (`Active`/`Suspended`), `email_verified`, `email_verified_at`, `last_login_at`, `last_activity_at`, `token_version`.
2. **`captions_assets`**: `filename`, `user_id`, `user_email`, `file_size`, `duration`, `created_at` (fail-closed ownership source for `/static/captions_tool/<filename>`).
3. **`upload_locks`**: `user_email`, `lock_id`, `filename`, `started_at`, `expires_at`, `worker_pid`, `heartbeat_at`.
4. **`video_jobs`**: `job_id`, `user_email`, `source_filename`, `video_duration`, `file_size`, `status` (`queued`/`processing`/`completed`/`failed`/`cancelled`), `progress`, `stage`, `stage_label`, `error_message`, `created_at`, `started_at`, `completed_at`, `processing_duration_sec`, `idempotency_key`, `worker_pid`, `heartbeat_at`, `result_json`, `user_id`.
5. **`quota_reservations`**: `id`, `reservation_id`, `job_id`, `user_email`, `quota_date_ist`, `idempotency_key`, `status` (`reserved`/`consumed`/`released`), `created_at`, `updated_at`.
6. **`pro_waitlist`**: `id`, `waitlist_id` (`WL-...`), `user_id`, `email`, `name`, `requested_features`, `feature_notes`, `source`, `consent_given`, `status`, `admin_notes`, `created_at`, `updated_at`.
7. **`support_tickets`**: `id`, `ticket_id` (`EH-...`), `user_email`, `name`, `email`, `category`, `subject`, `message`, `rating`, `attachment_path`, `status`, `internal_notes`, `consent_given`, `dedup_hash`, `created_at`, `updated_at`.
8. **`platform_ratings`**: `id`, `feedback_id` (`FB-...`), `user_email`, `name`, `email`, `rating`, `feedback_text`, `source`, `created_at`.
9. **`app_settings`**: `setting_key`, `setting_value`, `value_type`, `description`, `updated_at`, `updated_by` (stores both Locked Launch Policy and Enforced Live settings).
10. **`revoked_tokens`**: `jti`, `user_email`, `token_type`, `expires_at`, `revoked_at`.
11. **`email_verifications`**: `id`, `user_email`, `code_hash`, `expires_at`, `verified`, `created_at`, `failed_attempts`.
12. **`password_resets`**: `id`, `email`, `code`, `expires_at`, `used`, `code_hash`, `failed_attempts`.
13. **`clips`** *(Private Shorts Generator)*: `id`, `user_email`, `base_filename`, `rendered_filename`, `url`, `srt_url`, `title`, `description`, `hashtags_json`, `category`, `platform`, `aspect_ratio`, `quality`, `emotion_filter`, `duration`, `score`, `captions_added`, `created_at`, `thumbnail_url`, `ai_meta_json` (ownership checked for `/static/clips/<filename>`).
14. **`brand_kits`** *(Private Studio)*: `id`, `user_email`, `name`, `config_json`, `created_at`.
15. **`trend_cache`** *(Private AI Studio)*: `cache_key`, `platform`, `category`, `query`, `payload_json`, `updated_at`.

*(Plus `<base>_proj.json` sidecar project files alongside rendered Shorts in `backend/static/clips/`.)*

---

## 12. Complete Backend REST API Reference

### Health & Authentication
- `GET /` — Backend status greeting.
- `GET /health` — Health check JSON.
- `POST /register` — Create account (`full_name`/`name`, `email`, `password`).
- `POST /login` — Authenticate, update `last_login_at`, set HttpOnly cookie + return JWT pair & profile.
- `POST /refresh-token` — Rotate `refresh_token` (with revocation check & active status check).
- `POST /logout` *(JWT)* — Revoke token JTIs in `revoked_tokens` and clear cookies.
- `POST /forgot-password`, `POST /reset-password` — Hashed reset flow with 5-attempt lockout & `token_version` bump.
- `POST /auth/send-verification-code`, `POST /auth/verify-email` *(JWT)* — Email verification OTP flow (`503` if SMTP not configured).
- `GET /auth/me` *(JWT)* — Full account metadata + live alternating IST quota breakdown (`day_number`, `daily_limit`, `used_today`, `remaining_today`, `quota_date_ist`).
- `POST /upgrade-plan` *(JWT)* — Disabled (`403 PRO_COMING_SOON`; points users to Pro Waitlist).

### Public AI Captions & Subtitle Generator
- `GET /captions-tool/languages` — List `17` supported languages (`auto`, `te`, `hi`, `ta`, `kn`, `ml`, etc.).
- `POST /captions-tool/upload` *(JWT)* — Single-lock validated video upload (`<= 90s`, magic bytes, audio track verification) -> registers `captions_assets` + returns single-asset media token.
- `POST /captions-tool/generate` *(JWT, supports `Idempotency-Key`)* — Atomically reserves IST quota and enqueues bounded Whisper + Transliteration job (`202 Accepted`).
- `GET /job-status/<job_id>` *(JWT)* — Poll job progress/stage/result (owner-verified).
- `POST /captions-tool/cancel/<job_id>` *(JWT)* — Cancel active job idempotently and release reserved quota.
- `POST /captions-tool/convert-mode` *(JWT)* — Switch cues between `phonetic`, `native`, and `translate` modes.
- `POST /captions-tool/regenerate-segment` *(JWT)* — Re-transcribe/regenerate selected cue range.
- `POST /captions-tool/export` *(JWT)* — Render WYSIWYG burned-in MP4 (`captions_engine.burn_captions_video`), `.srt`, `.vtt`, or `.txt`/Romanized `.txt`.
- `GET /static/captions_tool/<filename>` *(Owner Auth / `eh_access_session` Cookie / `?mt=` Token)* — Authenticated owner-only media & caption export delivery.
- `GET /static/branding/logo-animation.mp4` — Public branding animation video.

### Support Center & Pro Waitlist
- `POST /support/tickets` — Submit Support ticket (optional auth, category, subject, message, optional screenshot attachment, rating, consent, duplicate `dedup_hash` guard).
- `POST /support/ratings` — Submit standalone 1–5 star feedback rating.
- `GET /waitlist/pro/status` *(JWT)* — Check authenticated user's existing Pro Waitlist entry.
- `POST /waitlist/pro` *(JWT, rate-limited)* — Register Pro Launch Waitlist interest with explicit consent.

### Private Workspace & Admin Dashboard (`@private_workspace_required`)
- `POST /private-workspace/login` *(rate-limited)* — Verify server-side workspace password hash and issue HttpOnly cookie + `X-Private-Token`.
- `GET /private-workspace/status`, `POST /private-workspace/logout` — Check or revoke Private Workspace session.
- `GET /support/admin/tickets`, `PATCH /support/admin/tickets/<ticket_id>`, `GET /support/admin/attachment/<filename>`, `GET /support/admin/export` (`csv`/`xlsx`) — Admin Support Center management.
- `GET /support/admin/waitlist`, `PATCH /support/admin/waitlist/<waitlist_id>`, `GET /support/admin/waitlist/export` (`csv`/`xlsx`) — Admin Pro Waitlist management.
- `GET /admin/overview` — Platform KPIs.
- `GET /admin/analytics` — Time-series registration, job & feature analytics.
- `GET /admin/users`, `PATCH /admin/users/<user_id>` — Search users & Suspend/Activate accounts.
- `GET /admin/jobs`, `POST /admin/jobs/<job_id>/recover` — Inspect generation jobs & manually recover stuck jobs/quotas.
- `GET /admin/quotas` — IST quota ledger per user.
- `GET /admin/database`, `POST /admin/database/cleanup` — DB table metrics & maintenance cleanup sweep.
- `GET /admin/system-health` — Hardware, FFmpeg, Whisper cache & runtime config diagnostics.
- `GET /admin/settings`, `PATCH /admin/settings` — Read/update live operational settings while blocking edits to Locked Launch Policies.

### Internal Private Studio & Creator Tools (`@token_required` + `@private_workspace_required`)
- **Shorts Pipeline & Library:** `POST /upload`, `POST /youtube-upload`, `GET /my-clips`, `GET /static/clips/<filename>` *(owner auth + `tpl_*` private gate)*, `PATCH /clips/<clip_id>/metadata`, `DELETE /clips/<clip_id>`, `GET /ai-models`, `POST /trends/live`, `POST /generate-metadata`.
- **Multi-Track Studio & 3D Depth:** `GET /clip-project/<filename>`, `POST /transcribe-clip`, `POST /render-clip`, `POST /upload-bg-music`, `GET /sfx-library`, `POST /upload-overlay`, `POST /create-freeze-frame`, `POST /detect-silences`, `POST /generate-thumbnail`, `POST /save-thumbnail-image`, `GET|POST /templates/<template_id>/asset`, `GET|POST /brand-kits`, `DELETE /brand-kits/<kit_id>`, `POST /estimate-depth-map`, `POST /estimate-depth-mask`, `POST /generate-3d-frame`, `/static/music/*`, `/static/sfx/*`, `/static/overlays/*`.
- **Background Remover & Voice Studio:** `POST /remove-background`, `POST /inpaint-object`, `POST /enhance-image`, `GET /voice-templates`, `GET /voice-system-voices`, `POST /convert-voice`.

---

## 13. Configuration, Directory Structure & Running Locally

### Repository Structure
```text
shortloom/
├── PROJECT_END_TO_END.md            # This complete system reference
├── EDITORSHALL_DEPLOYMENT.md        # Production deployment guide for EditorsHall
├── DEPLOYMENT.md / MVP_FEATURES.md / README.md / Read.md / shortloom_interview_prep.md
├── backend/
│   ├── .env                         # Runtime secrets (not committed)
│   ├── .env.production.example      # Production env template (SECRET_KEY, PRIVATE_WORKSPACE_PASSWORD_HASH, ALLOWED_ORIGINS, etc.)
│   ├── requirements.txt
│   ├── server.py                    # Flask API, Auth, Quotas, Worker Pool, Admin endpoints & Private Studio pipelines
│   ├── captions_engine.py           # Offline Whisper + Phonetic Transliteration + ASS/FFmpeg/SRT/VTT/TXT exporter
│   ├── media_guard.py               # Magic bytes, MIME, stream probe & 90s duration validation
│   ├── support_xlsx.py              # Zero-dependency OOXML .xlsx generator
│   ├── shortloom_users.db           # SQLite DB (15 tables)
│   ├── fonts/                       # 48 local Google Font .ttf files for WYSIWYG ASS/FFmpeg rendering
│   ├── vosk-model-small-en-us-0.15/ # Offline Vosk EN model (Private Shorts pipeline)
│   ├── uploads/ & static/           # captions_tool/, clips/, music/, sfx/, overlays/, support attachments
│   └── venv/                        # Python virtual environment
└── frontend/
    ├── package.json                 # React 19, Vite 6, Tailwind, Three.js, Framer Motion, Lucide
    ├── vite.config.js
    └── src/
        ├── App.tsx                  # Auth gate, Navigation, Account & Usage modal, /support & /admin routers, Private Shorts Studio shell
        ├── auth.ts                  # API_BASE_URL, JWT auto-refresh, credentials cookies, X-Private-Token storage
        ├── assets/                  # editoshall logo.png, aboutme.png (CAK branding), etc.
        ├── types/
        │   ├── ai.ts                # AI model catalog types (Private Studio)
        │   ├── captionPresets.ts    # 31 Creator Style Presets + CaptionStyleConfig
        │   └── thumbnailTemplates.ts
        ├── utils/                   # pdfExport.ts, proceduralStudioAssets.ts, thumbnailCanvasRenderer.ts
        └── components/
            ├── AuthSplitScreen.tsx
            ├── ToolsHubPage.tsx             # EditorsHall Creator Tools homepage + Private Workspace banner
            ├── CaptionsGeneratorTool.tsx    # Flagship AI Captions & Subtitle studio
            ├── CaptionOverlayPreview.tsx    # Interactive drag/resize/snap canvas + aspect-ratio preview
            ├── CaptionPresetsLibraryModal.tsx
            ├── CaptionsWelcomeSupportPopup.tsx
            ├── PremiumSlider.tsx
            ├── ProWaitlistModal.tsx
            ├── SupportCenterPage.tsx
            ├── StarRating.tsx
            ├── PrivateWorkspaceAuthModal.tsx
            ├── PrivateAdminDashboard.tsx    # 11-section administrator control room
            ├── PrivateSupportManager.tsx
            ├── ClipEditorWindow.tsx         # Private Multi-Track Studio
            ├── Frame3DModal.tsx / CustomDepthStudioModal.tsx / TemplateLibraryModal.tsx
            ├── ThumbnailStudioTool.tsx / ThumbnailModal.tsx / ThumbnailExportModal.tsx / ThumbnailRightInspector.tsx
            ├── BackgroundRemoverTool.tsx / VoiceTemplateTool.tsx
            └── EnhancedGeneratedShorts.tsx / AIMetadataStudioModal.tsx / DownloadModal.tsx
```

### Environment Variables (`backend/.env`)
- `SECRET_KEY` (or `JWT_SECRET_KEY`) — Strong secret for signing JWT user tokens and Private Workspace tokens.
- `PRIVATE_WORKSPACE_PASSWORD_HASH` *(recommended for production)* or `PRIVATE_WORKSPACE_PASSWORD` *(local fallback)* — Server-side credential protecting Private Workspace & Admin routes.
- `ALLOWED_ORIGINS` — Comma-separated CORS origins (defaults locally to `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:3000`).
- `FLASK_DEBUG` — Must be `false` in production.
- `COOKIE_SECURE` — Set `true` behind HTTPS in production.
- `GEMINI_API_KEY` — Optional Google AI Studio key (used only if `allow_cloud_asr=true` or in Private Shorts Metadata Studio).
- `APIFY_API_TOKEN` / `HUGGING_FACE_API_KEY` — Optional keys for Private Shorts Generator trend scraping / HuggingFace fallback.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` — Optional SMTP config for outbound email verification / reset codes (`ALLOW_DEV_RESET_CODE` / `ALLOW_DEV_EMAIL_CODE` default `false`).

### Local Launch Commands (Windows PowerShell)
- **Backend (`http://localhost:5000`):**
  ```powershell
  cd "C:\Users\ANIL KUMAR\OneDrive\Desktop\shortloom\backend"
  .\venv\Scripts\python.exe server.py
  ```
- **Frontend (`http://localhost:5173`):**
  ```powershell
  cd "C:\Users\ANIL KUMAR\OneDrive\Desktop\shortloom\frontend"
  npm run dev
  ```

---

## 14. Deployment Readiness & Upcoming Scope

- **Verified through Phase 7.1:** All automated suites (Phase 1 Upload Guard, Phase 2 IST Alternating Quotas, Phase 3 Auth/Suspension/Revocation, Phase 4 Media Privacy & Pro Waitlist, Phase 5 Demo Removal, Phase 6 Admin Dashboard, Phase 7 Reliability & Cleanup, Phase 7.1 Restart/Cancel/Timeout Recovery, Support Center & XLSX Exports) and live isolated headless Chrome E2E verification (`PHASE_7_1_BROWSER_E2E_ALL_PASSED`) have been verified.
- **Architectural Constraint for Multi-Instance Scaling:** The current `ThreadPoolExecutor(max_workers=2)` worker pool is designed for a **single-instance beta deployment**. Horizontal multi-instance scaling will require migrating background execution to an external distributed job queue (e.g., Redis + Celery/RQ) and shared object storage.
- **Upcoming / Planned Next Phases:**
  - **Phase 8 (Planned):** Production hosting deployment configuration + `@vercel/analytics` integration.
  - **Phase 9–10 (Planned):** Production security audit, automated DB backups, monitoring, and controlled public beta rollout.
