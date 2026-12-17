# ShortLoom — Senior Technical Interviewer & Architecture Prep Guide

> **Verification Standard:** Every module, symbol, endpoint, schema, limitation, and question in this guide was verified directly against the ShortLoom source code (`backend/server.py`, `backend/requirements.txt`, `frontend/package.json`, `frontend/src/App.tsx`, `frontend/src/components/*.tsx`, and `frontend/src/types/*.ts`). Discrepancies between documentation (`PROJECT_END_TO_END.md`, `DEPLOYMENT.md`, `MVP_FEATURES.md`) and actual code are explicitly flagged.

---

## 1. Complete Project Overview

**ShortLoom** is an AI-powered short-form video creation, non-linear editing (NLE), creator utility, and viral metadata intelligence platform built to convert long-form videos or YouTube links into publish-ready **YouTube Shorts, Instagram Reels, and TikTok** clips (`9:16`, `16:9`, or `1:1`).

### Implementation Status Matrix (Implemented vs. Partial vs. Planned)

| Area | Status | Code-Verified Reality |
| :--- | :--- | :--- |
| **JWT Auth & Quota Gate** | **Implemented (with dev shortcuts)** | Email/password register & login, `HS256` access/refresh tokens (`backend/server.py`), 6-digit password reset, Free (`50`) / Pro (`1000`) clip quotas. **Caveats:** `/demo-login` auto-logs into a hardcoded demo account; `/upgrade-plan` toggles Pro without payment verification; `/forgot-password` returns `dev_code` in JSON; OAuth buttons and `keepSignedIn` checkbox in `AuthSplitScreen.tsx` are UI-only placeholders. |
| **Video & YouTube Ingestion** | **Implemented** | Multipart upload (`MAX_CONTENT_LENGTH = 500 MB`) and YouTube download via 4-step `yt_dlp` client fallback, running asynchronously in Python `threading.Thread` backed by in-memory `_jobs`. |
| **Content-Aware Highlight Extraction** | **Implemented (with bug)** | `VideoAnalyzer` samples ~4 FPS, scores frames via Haar Cascade faces, optical flow, Laplacian sharpness, brightness/contrast, and snaps boundaries to `PySceneDetect` cuts and `Vosk` speech pauses (`>= 0.45s`). **Caveats:** `emotion_filter` is stored/passed from UI but unused in `VideoAnalyzer`; `calcOpticalFlowPyrLK` takes `norm(flow)` instead of `norm(flow - pts)`. |
| **Smart Reframing & Captions** | **Implemented** | Center crop, dynamic Haar face-tracking crop, Two-Face Split-Screen (`vstack`), Blur-Fill (`boxblur`), offline `Vosk` word-timed STT, `.vtt` + styled `.ass` burn-in (`pop`, `fade`, `karaoke`, `HookBanner`). |
| **ShortLoom Studio NLE (`ClipEditorWindow.tsx`)** | **Implemented (with caveats)** | 5,999-line 3-pane studio with 4 timeline tracks (`Overlays`, `Captions`, `Main Track`, `Audio`), 40-step undo/redo (`EditorSnapshot`), Dead Air silence cuts, Freeze Frame, Voice Enhance, procedural 6-SFX pack, Brand Kits, and `BroadcastChannel` multi-tab sync. **Caveat:** `bgRemoval` and `replaceAudioFilename` are excluded from undo snapshots. |
| **AI Depth Compositing & 3D B-Roll** | **Implemented** | `Depth-Anything-V2` (offline local HF cache on CUDA/CPU, with OpenCV Sobel/Haar heuristic fallback), Text-Behind-Person, Studio Bokeh blur, `Frame3DModal` 5-layer Telea-inpainted parallax (`torch.grid_sample` / `cv2.remap`), and Three.js `CustomDepthStudioModal` keyframed 180° camera studio. |
| **Creator Templates (8 Built-In)** | **Implemented** | `TemplateLibraryModal.tsx` + `/templates/<id>/asset` synthesizes 8 preview MP4s and appends template segments, SFX, and overlays non-destructively to the right of existing timeline segments. |
| **Gemini + Apify Metadata Intelligence** | **Implemented** | 5-model `Gemini` / `Gemma 4` quota cascade (`auto`) + `HuggingFace` Mistral-7B fallback + `spaCy`/Google Suggest deterministic fallback; `Apify` actors for live niche trends (6h SQLite cache) and Reference URL style scraping (12h cache). |
| **Library & Batch Export Queue** | **Implemented (basic)** | Persistent SQLite library (`/my-clips`), inline A/B title switching, Download Modal (`HEAD` size probe + Blob download), and sequential `/render-clip` batch queue (skips clips without `.project.json`; doesn't check `res.ok`). |
| **Creator Tools Hub (`ToolsHubPage.tsx`)** | **Mixed (3 Live / 3 Planned)** | **Live:** `BackgroundRemoverTool` (Depth+GrabCut / Chroma / GrabCut + client refine brush), `ThumbnailStudioTool` (multi-page HTML5 canvas editor + `/enhance-image` + `/inpaint-object` + `/save-thumbnail-image`), `VoiceTemplateTool` (7 DSP voice presets via `librosa`/`soundfile`/FFmpeg + Windows SAPI5 TTS). **Planned Stubs:** `Image to PDF`, `Word to PDF`, `PDF Merge & Compress` only trigger a `"Planned"` toast. |
| **Analytics (`analytics.ts`)** | **Partial / Local-only** | Logs up to 100 events in `localStorage` (`shortloom_analytics`); `sendToServer` is a comment stub. Engagement predictions (`Est. Views/Likes/Shares`) are linear client-side heuristics of `score`. |
| **Legacy / Unused Code** | **Dead Code Present** | `process_short()` (`openai-whisper`, `googletrans`, `EleutherAI/gpt-neo-1.3B`) in `backend/server.py` and `ClipCard`/`GeneratedShorts`/`handleYoutubeImport` in `App.tsx` are unreferenced by active flows. |

---

## 2. Technology Stack & Justification

### Backend (`backend/server.py` — 6,250 lines, `backend/requirements.txt`)

| Layer | Technology / Library | Role in ShortLoom | Why Chosen / Interview Justification & Caveats |
| :--- | :--- | :--- | :--- |
| **Web & Auth** | `Flask==2.0.1`, `flask-cors==3.0.10`, `Werkzeug==2.0.1`, `PyJWT==2.1.0`, `gunicorn==20.1.0`, `python-dotenv==0.19.1` | REST API server, password hashing (`generate_password_hash`), `HS256` JWTs, multipart uploads, CORS. | Lightweight Python glue around C++/CUDA ML & FFmpeg libraries without async event-loop friction. *Caveat:* `requirements.txt` duplicates `werkzeug==2.0.1` and pins old Flask/PyJWT; `gunicorn` in Linux vs `server.py` dev server (`threaded=True`) on Windows. |
| **Database** | `sqlite3` (`shortloom_users.db`, `PRAGMA busy_timeout = 30000`) | Stores `users`, `clips`, `trend_cache`, `brand_kits`, `password_resets`. | Zero-config embedded DB ideal for local/single-node deployment; *caveat:* single-writer lock limits horizontal scaling. |
| **Computer Vision** | `opencv-python==4.5.3.56`, `face-recognition==1.3.0`, `scenedetect==0.6.0`, `Pillow` *(used, unpinned in reqs)* | Haar face detection, optical flow, Laplacian sharpness, bilateral filtering, `INPAINT_TELEA` disocclusion fill, `cv2.remap`, `CLAHE`/`fastNlMeans`, RGBA callouts & cover thumbnails. | Mature C++ bindings (`cv2`) and deterministic shot-boundary detection (`ContentDetector`); `Pillow` handles clean Unicode/styled text overlays. |
| **Speech Recognition** | `vosk==0.3.32` (`vosk-model-small-en-us-0.15`) | Offline word-level `{word, start, end}` STT for captions, karaoke `\kf`, pause snapping, silence cutting, and AI transcript context. | Fast CPU-only Kaldi recognizer with word-level timestamps out of the box, no API cost, thread-safe via double-checked `_vosk_lock` + per-call `KaldiRecognizer`. |
| **Neural Depth & 3D** | `torch` *(used, not in reqs)*, `transformers` (unpinned), `Depth-Anything-V2` | Local offline monocular depth (`HF_HUB_OFFLINE=1`, `local_files_only=True`), CUDA `F.grid_sample(..., mode='bicubic')` 5-layer parallax warping, EMA-smoothed depth compositing. | High-quality monocular relative depth on consumer GPUs (e.g., RTX 2050) without external inference bills; degrades to Sobel/radial/Haar heuristic if uncached. |
| **Video & Audio DSP** | `ffmpeg` (`imageio-ffmpeg` / system), `moviepy==1.0.3`, `scipy`, `numpy==1.21.2`, `librosa` & `soundfile` *(used, not in reqs)* | Multi-pass `filter_complex` NLE render (`trim`, `xfade`, `acrossfade`, `boxblur`, `colorkey`, `loudnorm`, `acompressor`, `showwaves`), MoviePy initial clip cut/watermark, NumPy procedural SFX WAVs, `librosa` pitch/formant shifting + Windows SAPI5 TTS. | MoviePy is simple for initial subclip/watermark; raw FFmpeg `filter_complex` scales to multi-track transitions, overlays, and hardware-efficient encoding (`libx264`). |
| **NLP & Ingestion** | `spacy==3.1.3` (`en_core_web_sm`), `yt-dlp==2021.10.10`, `requests==2.26.0` | Noun/PROPN lemma extraction for hashtag fallback; 4-client YouTube download fallback; HTTP calls to Gemini/Gemma, Apify, HuggingFace, Google Suggest. | `en_core_web_sm` loads eagerly at startup for instant offline fallback; `yt-dlp` handles YouTube client rotation (*note:* `2021.10.10` in `requirements.txt` is outdated compared to modern `yt-dlp` APIs like `android_vr`). |
| **Legacy / Unused** | `openai-whisper`, `googletrans==4.0.0rc1`, `EleutherAI/gpt-neo-1.3B` | Referenced only inside dead `process_short()` function (`server.py:6189`). | Leftover early prototype code; you must know it is **not** part of the active pipeline. |

### Frontend (`frontend/package.json` & `frontend/src/`)

| Layer | Technology / Library | Role in ShortLoom | Why Chosen / Interview Justification |
| :--- | :--- | :--- | :--- |
| **Core UI & Build** | `React 19.1.0`, `Vite 6.3.5`, `TypeScript` (`strict: true`, `allowJs: true`), `Tailwind CSS 3.4.17` | Component UI, fast HMR bundling, utility-first dark/light styling. | Rapid iteration with Vite + Tailwind; *caveat:* `"build": "vite build"` does not run `tsc`, so type errors don't fail builds. |
| **3D & Canvas** | `three ^0.187.0` (`@types/three`), HTML5 `<canvas>`, Web Audio `AudioContext` | Blender-style 180° Depth Studio (`CustomDepthStudioModal`), live parallax (`Frame3DModal`), multi-page `ThumbnailStudioTool`, waveform decoding (`decodeAudioData`). | `Three.js` provides real-time WebGL displaced mesh + camera frustum preview; HTML5 Canvas enables pixel-level masking/brushing without server round-trips. |
| **UX & Icons** | `lucide-react`, `react-icons`, `framer-motion`, `react-draggable`, `axios` | Icons, animations, draggable elements; *note:* `auth.ts` uses native `fetch` (not `axios`), and timeline/canvas drag uses native `PointerEvent`s. | Native `PointerEvent` with `setPointerCapture` gives tight control over scrubbing, snapping, and edge-trimming on the timeline. |

---

## 3. Architecture & Module Breakdown

### System Architecture Diagram

```mermaid
flowchart LR
  subgraph Client["React 19 + Vite Frontend (localhost:5173)"]
    APP["App.tsx (Auth Gate, Create, Library, Batch Queue)"]
    TOOLS["ToolsHubPage (BgRemover, ThumbnailStudio, VoiceTemplate)"]
    STUDIO["ClipEditorWindow.tsx (?editor=1&clip=...)"]
    M3D["Frame3DModal + CustomDepthStudioModal (Three.js)"]
    STUDIO <-->|"BroadcastChannel('shortloom_editor') + localStorage"| APP
  end

  subgraph Backend["Flask Monolith (backend/server.py — localhost:5000)"]
    API["REST API + @token_required + @rate_limit"]
    JOBS["In-Memory _jobs + Daemon Threads"]
    CV["VideoAnalyzer (OpenCV + PySceneDetect + Vosk + SciPy)"]
    DEPTH["Depth-Anything-V2 (CUDA/CPU) + PyTorch grid_sample"]
    FF["FFmpeg Multi-Pass Compositor + Audio DSP (librosa/SAPI5)"]
    AI["Gemini/Gemma Cascade + Apify Scrapers + Trend Cache"]
  end

  subgraph Storage["Local Persistence"]
    DB["SQLite (shortloom_users.db)"]
    FS["uploads/ + static/{clips,music,sfx,overlays}/ + <stem>.project.json"]
  end

  Client -->|"Bearer JWT + REST/Multipart"| API
  API --> JOBS --> CV
  API --> DEPTH
  API --> FF
  API --> AI
  API <--> DB
  FF <--> FS
  AI <-->|"6h / 12h Cache"| DB
```

### Repository Structure & Module Responsibilities

```text
shortloom/
├── PROJECT_END_TO_END.md / DEPLOYMENT.md / MVP_FEATURES.md / Read.md
├── static/sfx/                              # Root SFX copy (backend uses backend/static/sfx/)
├── backend/
│   ├── .env                                 # GEMINI_API_KEY, APIFY_API_TOKEN, HUGGING_FACE_API_KEY, SECRET_KEY
│   ├── requirements.txt                     # Python dependencies (partially out of sync with server.py)
│   ├── server.py                            # 6,250-line monolithic Flask server & all ML/CV/FFmpeg pipelines
│   ├── shortloom_users.db                   # SQLite DB (users, clips, trend_cache, brand_kits, password_resets)
│   ├── shortloom_watermark.png              # Watermark overlay image
│   ├── ShortLoom.ai_logo_animation_video_1080p.mp4 # Studio splash intro video
│   ├── vosk-model-small-en-us-0.15/         # Offline Kaldi/Vosk acoustic & language model
│   ├── uploads/                             # Ephemeral uploaded videos & yt-dlp downloads (deleted in finally)
│   └── static/                              # clips/ (+ *.project.json, *_cover_*.jpg, *.vtt), music/, sfx/, overlays/
└── frontend/
    ├── package.json / vite.config.js / tailwind.config.js / tsconfig.json
    └── src/
        ├── main.jsx                         # React.StrictMode root mount
        ├── auth.ts                          # API_BASE_URL, localStorage JWTs, auto-refresh, makeAuthenticatedRequest
        ├── analytics.ts                     # Client-side localStorage event logger (max 100 events)
        ├── types/ai.ts                      # AIModelOption, TrendInsights, ReferenceStyle, DEFAULT_AI_MODELS
        ├── types/thumbnailTemplates.ts      # 27 crop presets, 12 SVG templates, 21 vector elements
        ├── App.tsx                          # Auth gate, ?editor=1 router, Upload/YT modals, VideoProcessingOptions, Library, Batch Queue
        └── components/
            ├── AuthSplitScreen.tsx          # Login / Register / Forgot-Password / Demo Login UI
            ├── EnhancedGeneratedShorts.tsx  # Clip cards, inline video, A/B title switcher, score breakdown
            ├── AIMetadataStudioModal.tsx    # Gemini + Apify trend/reference regeneration modal
            ├── DownloadModal.tsx            # HEAD size probe, filename sanitization, Blob download
            ├── ClipEditorWindow.tsx         # 5,999-line multi-track NLE studio + Web Audio/Canvas/Mask sync
            ├── Frame3DModal.tsx             # 2.5D interactive tilt preview + 5-layer 3D B-roll generator
            ├── CustomDepthStudioModal.tsx   # Blender-inspired Three.js 180° depth camera keyframer
            ├── TemplateLibraryModal.tsx     # 8 Creator Templates with Demo preview & right-append Use
            ├── ThumbnailModal.tsx           # Modal wrapper around ThumbnailStudioTool for clip covers
            ├── ToolsHubPage.tsx             # Hub listing 5 active tools + 3 planned PDF stubs
            ├── BackgroundRemoverTool.tsx    # Depth/GrabCut/Chroma cutout + Canvas Keep/Remove brush
            ├── ThumbnailStudioTool.tsx      # 2,600-line Canva-style multi-page thumbnail studio
            └── VoiceTemplateTool.tsx        # Mic recorder / SAPI5 TTS + 7 DSP voice templates
```

### Database Schema (`backend/shortloom_users.db`) & Sidecar Persistence

1. **`users`**: `id` (PK), `email` (UNIQUE), `password_hash`, `plan` (`'free'`/`'pro'`), `clips_generated`, `created_at`.
2. **`clips`**: `id` (PK UUID), `user_email`, `base_filename`, `rendered_filename`, `url`, `srt_url`, `thumbnail_url`, `title`, `description`, `hashtags_json`, `ai_meta_json`, `category`, `platform`, `aspect_ratio`, `quality`, `emotion_filter`, `duration`, `score`, `captions_added`, `created_at`.
3. **`trend_cache`**: `cache_key` (PK), `platform`, `category`, `query`, `payload_json`, `updated_at`.
4. **`brand_kits`**: `id` (PK), `user_email`, `name`, `config_json`, `created_at`.
5. **`password_resets`**: `id` (PK), `email`, `code`, `expires_at`, `used`.
6. **Sidecar Project File (`backend/static/clips/<stem>.project.json`)**: Note that the actual code strips `_cc` (not `_proj.json`) to form `<stem>.project.json`, storing `cues`, `style`, `segments`, `audio_segments`, `text_overlays`, `media_overlays`, `hook_banner`, `text_behind`, `depth_blur`, `depth_threshold`, `retention_overlays`, `filter`, `adjustments`, `crop_layout`, `fit_mode`, `voice_enhance`, `auto_zoom`, `duck_music`.

---

## 4. Feature-by-Feature Explanation Areas

To master ShortLoom in an interview, you must be able to walk through the **internals** of every single feature area:

1. **Authentication, Quotas & Rate Limiting**: `HS256` JWT generation (`generate_tokens`), `@token_required`, sliding-window `@rate_limit`, `makeAuthenticatedRequest` client-side expiration pre-check, password reset flow, and plan quotas (`50` vs `1000`).
2. **Ingestion & Async Job Orchestration**: `POST /upload` (`500 MB` limit) and `POST /youtube-upload` (4-tier `yt_dlp` fallback) spawning daemon `threading.Thread` workers updating `_jobs` under `_jobs_lock`, polled at `1000ms` via `GET /job-status/<job_id>`.
3. **Content-Aware Highlight Extraction (`VideoAnalyzer`)**: Frame sampling (~4 FPS), category-weighted face/motion/sharpness/contrast scoring, score smoothing, `scipy.signal.find_peaks` (60th percentile), and boundary snapping to `PySceneDetect` cuts + `Vosk` speech pauses (`>= 0.45s`).
4. **Reframing & Aspect Ratio Adaptation**: Center crop, MoviePy subject-X crop (`_detect_subject_x_center`), Two-Face Split-Screen (`_detect_two_subjects_centers` + `vstack`), Dynamic Face Tracking (`_build_face_track_crop_filter` piecewise-linear `if(lt(t,...))`), and Blur-Fill (`boxblur=24:6` + centered overlay).
5. **Offline Speech-to-Text & ASS/VTT Captions**: 16 kHz mono WAV extraction (`extract_audio`), thread-safe `_get_vosk_model`, `KaldiRecognizer` with `SetWords(True)`, cue grouping (`max_words=4`, `max_chars=28`, `max_gap=0.75s`), `.vtt` vs `.ass` styling, `\kf` karaoke fill tags, animations (`pop`, `fade`), and `HookBanner`.
6. **ShortLoom Studio Multi-Track NLE (`ClipEditorWindow.tsx`)**: Timeline coordinate math (`segmentRanges`, `xfade` overlap), `EditorSnapshot` undo/redo stack, PointerEvent drag/trim/reorder/snap, offscreen `<video>` filmstrip sampling, Web Audio `decodeAudioData` waveforms, Dead Air silence detection (`_detect_audio_silences`), Freeze Frame (`/create-freeze-frame`), Brand Kits (`/brand-kits`), and `BroadcastChannel` tab sync.
7. **Multi-Pass FFmpeg & Audio Render Engine (`render_project_ffmpeg`)**: Multi-source segment trim/speed (`setpts`, `atempo`), `xfade`/`acrossfade` transitions, 2D pan/zoom/rotate, global color presets/`eq`, optional Pass 1 → Depth Pass → Pass 2 split, chroma `colorkey`, audio mixing (`amix`), static `0.55` ducking, `voice_enhance` (`highpass`, `acompressor`, `loudnorm`), PIL RGBA text callouts, media PiP overlays, animated `lavfi` progress bar, and `showwaves` visualizer.
8. **AI Depth Compositing & 3D Studio B-Roll**: Offline `Depth-Anything-V2` loading + bilateral filtering + OpenCV heuristic fallback; EMA-smoothed keyframe depth interpolation (`_apply_depth_compositing_pass`) for Studio Bokeh & Text-Behind-Person; 5-layer percentile depth slicing with `cv2.INPAINT_TELEA` disocclusion fill; CUDA `F.grid_sample(..., mode='bicubic')` vs CPU `cv2.remap`; `Frame3DModal` inverse-warp canvas preview; `CustomDepthStudioModal` Three.js WebGL stage + cosine/linear camera keyframing.
9. **Creator Templates (`TemplateLibraryModal.tsx`)**: On-demand MP4 synthesis (`/templates/<id>/asset`) + non-destructive right-append timeline insertion + global look/SFX/overlay patching.
10. **Gemini/Gemma Cascade & Apify Trend Intelligence**: 5-model free-tier cascade (`auto`), `_extract_gemini_response_text` (skipping `thought` parts), `responseMimeType` toggling for Gemini vs Gemma, HuggingFace Mistral-7B & `spaCy`/Google Suggest fallbacks, Apify actors for YouTube/TikTok/Instagram trends (6h SQLite cache) & Reference URL style extraction (12h cache), and inline A/B title persistence.
11. **Standalone Creator Tools Suite**:
    - **Background Remover (`BackgroundRemoverTool.tsx` / `/remove-background`)**: `auto` (Depth + GrabCut), `chroma`, `grabcut`, sticker outline dilation, and HTML5 canvas Keep/Remove brush with 25-step undo.
    - **A–Z Thumbnail Studio (`ThumbnailStudioTool.tsx`)**: Multi-page canvas editor with layer transforms, CSS filter pipeline, safe zones, `/enhance-image` (Lanczos + unsharp, `fastNlMeansDenoisingColored`, LAB `CLAHE`), `/inpaint-object` (`INPAINT_TELEA`), and `/save-thumbnail-image`.
    - **Voice Changer & TTS (`VoiceTemplateTool.tsx` / `/convert-voice`)**: Mic recording / upload or Windows PowerShell SAPI5 TTS + 7 DSP presets (`librosa` formant/pitch/time-stretch, sine ring-mod, `tanh` radio saturation, FFmpeg EQ/compressor/loudnorm).

---

## 5. End-to-End Application Workflow

1. **Startup & Auth Gate:** `App.tsx` checks `shortloom_auth` in `localStorage` -> if expired, attempts `POST /refresh-token`; if unauthenticated, renders `AuthSplitScreen` (`/login`, `/register`, `/demo-login`, `/forgot-password`, `/reset-password`).
2. **Ingestion & Configuration:** User uploads a video (`<= 500 MB`) or pastes a YouTube URL -> `VideoProcessingOptions` fetches `/ai-models`, optionally previews `/trends/live`, and submits `POST /upload` or `/youtube-upload` (`async: true`).
3. **Async Extraction Pipeline (`202 Accepted`):** Backend spawns a worker thread updating `_jobs[job_id]`. Frontend polls `GET /job-status/<job_id>` every `1s`. Backend downloads/reads source -> optionally split-screen crops or center/face-crops -> `VideoAnalyzer` extracts up to 5 peaks snapped to scene cuts/Vosk pauses -> MoviePy trims & watermarks -> optional Vosk `.vtt`/`.ass` caption burn-in -> Apify + Gemini/Gemma metadata synthesis -> writes `<stem>.project.json` + SQLite `clips` row -> deletes raw source file in `finally`.
4. **Review & AI Studio:** `EnhancedGeneratedShorts` displays cards with A/B title pills (`PATCH /clips/<id>/metadata`), `AIMetadataStudioModal` (`/generate-metadata`), and `DownloadModal` (`HEAD` probe + Blob download).
5. **Studio Editing (`/?editor=1&clip=...`):** Clicking **Edit** opens `ClipEditorWindow` in a new tab -> loads `/clip-project/<filename>`, `/sfx-library`, `/brand-kits` -> user edits segments, captions, depth blur, text-behind-person, 3D B-roll, templates, audio -> clicks **Export MP4** (`POST /render-clip`).
6. **Render & Cross-Tab Sync:** Backend runs multi-pass FFmpeg (+ optional depth compositing pass) -> writes `<stem>_edited_<6hex>.mp4` + updates `<stem>.project.json` & SQLite -> frontend writes to `localStorage` and broadcasts via `BroadcastChannel('shortloom_editor')` so the main dashboard updates live.

---

## 6. Comprehensive Categorized Interview Question Bank

> **Legend:**
> - **L1** = Fundamental | **L2** = Technical Deep Dive | **L3** = Advanced
> - **SDE** = Entry/Mid SDE | **AI** = AI/ML Engineer | **Both** = Relevant to both tracks

---

### Category A: Project Introduction & Overview

1. **[L1 | Both]** Walk me through ShortLoom in 2 minutes: what problem does it solve, and how does a raw 30-minute video become a publish-ready Short?
2. **[L1 | Both]** Who are the target users, and which specific pain points in their existing workflow (downloading, clipping, reframing, captioning, B-roll, metadata) did you unify?
3. **[L1 | Both]** What differentiates ShortLoom from commercial tools like OpusClip, CapCut, or VidIQ? *(Focus on actual implemented capabilities: local Vosk + Depth-Anything-V2 + 5-layer 3D B-roll + live Apify trend/reference matching + transparent Gemini/Gemma quota cascade.)*
4. **[L1 | Both]** Why did you build a browser-based multi-track NLE (`ClipEditorWindow`) and standalone Tools Hub in addition to automated highlight generation?
5. **[L2 | Both]** What were the hardest engineering challenges you faced while integrating computer vision, FFmpeg, 3D rendering, and generative AI into one local-first application?
6. **[L1 | Both]** Which parts of ShortLoom are fully production-implemented today versus partially implemented or planned stubs? *(Tests honesty and codebase awareness—e.g., PDF tools, OAuth buttons, `keepSignedIn`, `analytics.ts`, `process_short` dead code.)*

---

### Category B: Technology Stack & Design Decisions

1. **[L1 | SDE]** Why did you choose Flask + SQLite on the backend instead of FastAPI + PostgreSQL or Django?
2. **[L2 | SDE]** What happens if you replace Flask's synchronous WSGI model with FastAPI (`asyncio`) when most heavy work is CPU/GPU-bound (OpenCV, PyTorch, FFmpeg subprocesses)?
3. **[L1 | SDE]** Why React 19 + Vite + Tailwind CSS on the frontend, and why did you avoid a state management library (Redux/Zustand) and a client router (`react-router-dom`)?
4. **[L2 | SDE]** What role does `MoviePy` play versus raw `FFmpeg` `subprocess` calls in `backend/server.py`, and why didn't you use MoviePy for `/render-clip`?
5. **[L1 | AI]** Why did you choose `Vosk` (`vosk-model-small-en-us-0.15`) over `OpenAI Whisper` for the active transcription pipeline—even though `openai-whisper` is in `requirements.txt`?
6. **[L2 | AI]** Why `Depth-Anything-V2` (via HuggingFace `transformers`) instead of MediaPipe Selfie Segmentation or MiDaS for Text-Behind-Person and 3D Frame B-Roll?
7. **[L2 | AI]** Why did you build a multi-model Gemini + Gemma cascade (`auto`) instead of calling a single flagship LLM?
8. **[L2 | SDE]** Why did you use `Three.js` in `CustomDepthStudioModal` while using plain HTML5 `<canvas>` in `Frame3DModal` and `ThumbnailStudioTool`?
9. **[L2 | Both]** What would break if you replaced `yt-dlp` with an official YouTube Data API, or replaced `Apify` with direct scraping?
10. **[L2 | SDE]** Your frontend `package.json` includes `axios`, yet `auth.ts` and `ClipEditorWindow.tsx` use `fetch`. Why are both present, and what is the inconsistency risk?

---

### Category C: Architecture & Project Structure

1. **[L1 | Both]** Draw and explain ShortLoom's end-to-end system architecture from the browser to local disk, SQLite, GPU, and external APIs.
2. **[L2 | SDE]** Why is the entire backend (~6,250 lines) inside a single `backend/server.py` file, and how would you decompose it into clean modules/blueprints?
3. **[L2 | SDE]** Explain the "sidecar project architecture" (`<stem>.project.json` + immutable `base_filename` + mutable `rendered_filename`). Why separate project state from SQLite `clips`?
4. **[L2 | SDE]** How does ShortLoom launch the Studio Editor in a separate browser tab (`/?editor=1&clip=...`) and keep the main Dashboard/Library synchronized?
5. **[L2 | SDE]** Walk through the complete execution flow on backend startup (import-time `init_db()`, `spacy.load`, `_ensure_sfx_pack()`, lazy Vosk/Depth model loading, cleanup thread).
6. **[L3 | SDE]** Look at `if __name__ == '__main__':` in `backend/server.py`: what happens to `cleanup_old_files()` if you deploy with `gunicorn server:app` as documented in `DEPLOYMENT.md`?
7. **[L2 | SDE]** Trace the full data flow when a user uploads a 200 MB `.mp4`, polls status, edits captions + depth blur in Studio, and exports the final MP4.

---

### Category D: Feature-by-Feature Deep Dive

#### D1. Ingestion & Highlight Extraction (`VideoAnalyzer`, `/upload`, `/youtube-upload`)
1. **[L1 | Both]** How does `VideoAnalyzer` select up to 5 highlight clips instead of slicing fixed 30-second intervals?
2. **[L2 | AI]** Explain the exact scoring formula in `VideoAnalyzer.calculate_frame_score` (category weights for faces vs. motion, Laplacian variance, brightness/contrast).
3. **[L3 | AI]** In `calculate_frame_score`, you pass `pts` into `cv2.calcOpticalFlowPyrLK(prev_gray, gray, pts, None)[0]` and compute `np.linalg.norm(flow.reshape(-1, 2), axis=1)`. What does `calcOpticalFlowPyrLK` actually return, and what bug does this cause in the motion score?
4. **[L2 | AI]** How does `find_best_segments` combine `scipy.signal.find_peaks`, `PySceneDetect` (`ContentDetector`), and `Vosk` speech pauses (`>= 0.45s`) to snap clip boundaries?
5. **[L2 | SDE]** Why does `/youtube-upload` iterate through 4 distinct `yt_dlp` format/player-client configurations (`android_vr`, `tv`, `ios`, `android`, `web`), and what happens if `yt-dlp==2021.10.10` from `requirements.txt` is installed?

#### D2. Reframing, Split-Screen & Captions
6. **[L2 | AI]** How does Two-Face Split-Screen (`_detect_two_subjects_centers` + `_build_split_screen_filter`) detect two podcast speakers and construct the FFmpeg `vstack` filtergraph?
7. **[L2 | AI]** How does Dynamic Face Tracking (`_build_face_track_crop_filter`) smooth camera motion using EMA (`0.55`/`0.45` X, `0.65`/`0.35` Y) and encode keyframes into FFmpeg expressions?
8. **[L3 | SDE]** In `render_project_ffmpeg`, `_build_face_track_crop_filter` uses source timestamps `0..dur`, while each segment runs `trim=start=...:end=...,setpts=(PTS-STARTPTS)/spd` *before* cropping. What happens to face tracking when a segment is trimmed or sped up?
9. **[L2 | Both]** How does `_group_caption_cues` chunk word timestamps (`max_words=4`, `max_chars=28`, `max_gap=0.75s`), and how does `write_ass_subtitles` render `\kf` karaoke highlights and `HookBanner`?
10. **[L2 | SDE]** Why does `write_ass_subtitles` force `ass_align = 5` regardless of `left`/`center`/`right` alignment in UI style?

#### D3. ShortLoom Studio NLE (`ClipEditorWindow.tsx` & `render_project_ffmpeg`)
11. **[L2 | SDE]** Explain the `segmentRanges` timeline math (`srcStart`, `srcEnd`, `speed`, `transitionDur`) and how `xfade` transition overlaps affect total timeline duration and audio `acrossfade`.
12. **[L2 | SDE]** How does `ClipEditorWindow` synchronize multi-source `<video>` playback, `bgAudioRef` background music, `replaceAudioRef` voiceovers, and one-shot SFX audio elements?
13. **[L2 | SDE]** How do Dead Air silence removal (`_detect_audio_silences`), Freeze Frame (`/create-freeze-frame`), and Text-Based Video Cutting (`handleCutVideoByCue`) modify `segments` and `cues`?
14. **[L2 | SDE]** Explain the Undo/Redo architecture (`EditorSnapshot`, 40-entry cap, `JSON.parse(JSON.stringify(...))`). Why do `bgRemoval` and `replaceAudioFilename` fail to undo?
15. **[L3 | SDE]** Walk through all 9 stages of `render_project_ffmpeg`—specifically why it splits rendering into **Pass 1 -> Python Depth Compositing Pass -> Pass 2** when depth features are active.

#### D4. AI Depth Compositing & 3D B-Roll (`Frame3DModal`, `CustomDepthStudioModal`)
16. **[L2 | AI]** How does `_load_neural_depth_pipeline` enforce offline model loading (`HF_HUB_OFFLINE=1`, `local_files_only=True`), and how does the OpenCV fallback approximate depth without a neural network?
17. **[L3 | AI]** Explain `_build_layered_depth_planes`: why split depth into 5 percentile layers (`[22, 44, 66, 84]`) and run `cv2.INPAINT_TELEA` on downscaled dilated masks? What artifact would appear without inpainting?
18. **[L3 | AI]** Compare the CUDA `torch.nn.functional.grid_sample(..., mode='bicubic')` warping path with the CPU `cv2.remap` fallback in `_render_3d_parallax_video` (including the missing `roll_rad` bug on CPU).
19. **[L3 | AI]** In `_apply_depth_compositing_pass`, why do you estimate depth every 3rd frame at `256px` width, apply EMA smoothing (`0.35 * ema + 0.65 * d`), and linearly interpolate between keyframes?
20. **[L2 | SDE]** Compare `Frame3DModal`'s 2D inverse-warp canvas preview with `CustomDepthStudioModal`'s Three.js `PlaneGeometry(..., 128, 128)` `displacementMap` + wireframe `virtualCam`.

#### D5. Gemini + Gemma Cascade & Apify Trend Intelligence
21. **[L1 | AI]** How does ShortLoom solve the problem of generating metadata for visual-heavy videos (dance, music, B-roll) that have sparse speech?
22. **[L2 | AI]** Walk through the `auto` model cascade (`gemini-3.5-flash-lite` -> `3.1-flash-lite` -> `gemma-4-31b-it` -> `gemma-4-26b-a4b-it` -> `2.5-flash-lite`). Why must `_call_gemini_generate` omit `responseMimeType: "application/json"` for Gemma models and strip `thought` parts?
23. **[L2 | AI]** How does `_fetch_apify_niche_trends` choose Apify actors per platform, cache results in SQLite `trend_cache` (6h vs 12h TTLs), and fall back to Google/YouTube Autocomplete + `spaCy`?
24. **[L2 | AI]** How does `_scrape_apify_reference_video` extract structural style signals (`question_hook`, `pipe_divider`, `cta_phrases`) from a competitor URL and inject them into `create_ai_prompt`?

#### D6. Creator Templates & Standalone Tools Suite
25. **[L2 | SDE]** How does `TemplateLibraryModal` preview templates (`/templates/<id>/asset`) and apply them non-destructively (`handleUseTemplate`) without overwriting user clips?
26. **[L2 | AI]** How does `_remove_image_background` implement its 3 modes (`auto` Depth+GrabCut, `chroma` Euclidean BGR distance, `grabcut` rectangle), and how does `BackgroundRemoverTool` implement client-side Keep/Remove brush refinement?
27. **[L2 | SDE]** How does `ThumbnailStudioTool` combine client-side HTML5 `<canvas>` multi-page editing with server-side OpenCV operations (`/enhance-image`, `/inpaint-object`)?
28. **[L2 | AI]** Explain the DSP pipeline in `_apply_voice_template_dsp` (`librosa` trim -> formant shift via `time_stretch` + `resample_poly` -> `pitch_shift` -> ring-mod/saturation -> FFmpeg EQ/compressor/`loudnorm`) and how Windows SAPI5 TTS integrates with it.

---

### Category E: Backend, APIs & Database

1. **[L1 | SDE]** Summarize the REST API surface (~35 routes in `server.py`) by domain (Auth, Ingestion/Jobs, Studio/Render, Depth/3D, AI/Trends/Library, Tools).
2. **[L2 | SDE]** Why does `POST /upload` return `202 Accepted` with a `job_id` while `POST /render-clip` and `POST /generate-3d-frame` run synchronously inside the HTTP request?
3. **[L2 | SDE]** Explain the usage of `GET`, `POST`, `PATCH`, and `DELETE` across `/my-clips`, `/clips/<id>/metadata`, `/clips/<id>`, `/brand-kits`, and `/templates/<id>/asset` (why does `/templates/<id>/asset` allow both `GET` and `POST`?).
4. **[L2 | SDE]** How is path-traversal prevented in `_resolve_static_clip_path` and `/static/*` routes?
5. **[L2 | SDE]** Walk through the SQLite schema (`users`, `clips`, `trend_cache`, `brand_kits`, `password_resets`). Why is `PRAGMA busy_timeout = 30000` set, and why aren't `WAL` mode or foreign keys enabled?
6. **[L3 | SDE]** Look closely at `_save_clips_to_db` using `INSERT OR REPLACE INTO clips` and `DELETE /clips/<clip_id>`: what data consistency bugs exist? *(Hint: `thumbnail_url`/`created_at` overwritten on replace; `.vtt`/thumbnails orphaned and `clips_generated` not decremented on delete.)*
7. **[L2 | SDE]** How are errors and validation handled across endpoints? Where does the backend leak raw `str(e)` exceptions vs. return structured errors?

---

### Category F: Frontend & User Experience

1. **[L1 | SDE]** How does `App.tsx` manage authentication gating, `?editor=1` window routing, and `activeView` (`create` | `library` | `tools`) without `react-router`?
2. **[L2 | SDE]** Trace `auth.ts`: how does `makeAuthenticatedRequest` handle token storage, `atob` JWT expiry inspection, and `POST /refresh-token`?
3. **[L3 | SDE]** What happens in `makeAuthenticatedRequest` if 3 API calls fire simultaneously right after the access token expires, or if the server returns `401` for a token that isn't expired yet?
4. **[L2 | SDE]** How does `ClipEditorWindow` build the timeline filmstrip (`sampleFrames`) and audio waveform (`AudioContext.decodeAudioData`) entirely in the browser?
5. **[L2 | SDE]** Explain how `PointerEvent` drag-and-drop works on both the video preview canvas (percentage coordinates + 50% center snap) and the timeline tracks (trimming, moving, reordering).
6. **[L2 | SDE]** How does `DownloadModal` display file size before downloading and force a renamed file save via `Blob` + `URL.createObjectURL`?
7. **[L2 | SDE]** How are light/dark theming (`darkMode: 'class'`) and responsiveness handled—and where does responsiveness or theming break (e.g., 3-pane `ClipEditorWindow`, always-light `ThumbnailStudioTool`)?

---

### Category G: Advanced Technical Questions

1. **[L3 | Both]** Identify the top 5 CPU/GPU/I/O bottlenecks in ShortLoom (e.g., synchronous `/render-clip`, per-frame `Depth-Anything-V2` inference, sequential `sampleFrames`, unthrottled `/estimate-depth-mask` during playback, SQLite single-writer lock).
2. **[L3 | Both]** How would you redesign ShortLoom to handle **10,000 concurrent users** (decoupling Flask API from Celery/Redis/RabbitMQ CPU/GPU worker pools, S3/R2 object storage + presigned URLs, PostgreSQL, SSE/WebSockets instead of 1s polling)?
3. **[L3 | AI]** How would you optimize the Depth-Anything-V2 + 5-layer 3D parallax pipeline for throughput and VRAM safety (FP16 inference, batching, ONNX/TensorRT, frame-cache keying, GPU worker queue)?
4. **[L3 | SDE]** Conduct a security audit of `backend/server.py` and `auth.ts`: which critical vulnerabilities exist right now? *(Wildcard CORS + `supports_credentials=True`, hardcoded `SECRET_KEY` fallback, `@token_required` accepting refresh tokens, `/forgot-password` returning `dev_code`, unauthenticated `/demo-login`, unverified `/upgrade-plan`, `X-Forwarded-For` rate-limit spoofing, unescaped PowerShell SAPI5 paths.)*
5. **[L3 | Both]** What happens if Gemini API, Apify, YouTube (`yt-dlp`), or the local HuggingFace cache is unavailable or rate-limited? Trace every degradation path.
6. **[L3 | SDE]** If you were rebuilding ShortLoom from scratch for production SaaS, what architectural choices would you change on day one?

---

### Category H: Practical Coding & Code-Level Questions

1. **[L2 | SDE]** Explain `token_required` and `rate_limit` decorator implementations in `backend/server.py`. Why does `generate_tokens` have a UTC timezone bug with `datetime.utcnow().timestamp()`?
2. **[L2 | AI]** Explain `Vosk` double-checked locking (`_get_vosk_model`) and why `_vosk_model` is a singleton while `KaldiRecognizer` is instantiated per call. What happens if someone passes a different `model_path` later?
3. **[L3 | SDE]** In `ClipEditorWindow.tsx`, inspect `commitSnapshot`: why is calling `setHistoryIndex(updated.length - 1)` inside `setHistory(prev => ...)` dangerous under React 19 concurrent rendering / `StrictMode`?
4. **[L3 | SDE]** In `ClipEditorWindow.tsx`, what causes the `bgAudioRef` SFX routing bug when an SFX segment overlaps background music, and why does the `blur_fill` background `<video>` stay frozen?
5. **[L3 | SDE]** In `CustomDepthStudioModal.tsx`, explain why `splineLine` and `kfGroup` geometries are recreated on every `currentPose` animation frame and what WebGL memory leaks occur on unmount.
6. **[L2 | SDE]** Why does `cleanup_old_files()` risk deleting valid user clips if `conn.execute(...)` throws an exception?
7. **[L2 | AI]** What happens in `_render_3d_parallax_video` if `duration=10` and `fps=60` (600 frames requested vs. `min(480, ...)` cap), or if a user provides invalid/unsorted `custom_keyframes`?
8. **[L2 | SDE]** Explain why `_project_json_path` strips `_cc` but not `_edited_<6hex>`, and what happens if a user opens an `_edited_*.mp4` URL directly in the editor.

---

### Category I: Challenges, Ownership & Decision-Making

1. **[L2 | Both]** What was the most complex feature to architect end-to-end (e.g., two-pass FFmpeg + CUDA depth compositing, or syncing 4 NLE tracks with `xfade` overlaps in React), and how did you debug it?
2. **[L2 | Both]** What trade-offs did you make for local execution on consumer hardware (e.g., `vosk-model-small`, `256px` width + every-3rd-frame depth sampling with EMA, `480`-frame 3D cap, `128x128` Three.js preview plane without occlusion inpainting)?
3. **[L2 | SDE]** Why did you allow dual-mode editing (`ClipEditorWindow` instant CSS/Canvas/Three.js preview vs. server-side FFmpeg/CUDA final render), and where do preview fidelity and final export diverge?
4. **[L1 | Both]** Which parts of the project took the most iteration time, and what concrete engineering lessons did you take away?

---

### Category J: Future Scope & Improvements

1. **[L2 | Both]** How would you turn ShortLoom's current local setup into a production-ready multi-tenant SaaS (Stripe billing for `/upgrade-plan`, email delivery for password resets, S3 storage, async GPU render queue)?
2. **[L2 | AI]** How would you upgrade the AI pipeline next (e.g., WhisperX / Faster-Whisper for multilingual word alignment, multimodal vision LLM frame captioning instead of manual `videoContext`, true dynamic `sidechaincompress` audio ducking, or actual semantic highlight detection)?
3. **[L2 | SDE]** How would you refactor `ClipEditorWindow.tsx` (5,999 lines) and `server.py` (6,250 lines) without breaking existing `.project.json` files?

---

## 7. Follow-Up Question Trees (Strict Interviewer Mode)

Use these to practice surviving Level 2 -> Level 3 probing when an interviewer refuses to stop at your first answer:

### Tree 1: "Why did you choose Vosk for speech-to-text?"
- **Initial:** Why Vosk instead of Whisper or a cloud STT API?
- **Follow-up 1:** How does `Vosk` represent acoustic + language models (`am/final.mdl`, `Gr.fst`, `HCLr.fst`), and why must audio be converted to `16 kHz` mono `pcm_s16le` first?
- **Follow-up 2:** You load `_vosk_model` once globally—is `vosk.Model` thread-safe across concurrent Flask requests, and why do you create a new `KaldiRecognizer` per request?
- **Follow-up 3:** How do you get word-level timestamps (`SetWords(True)`), and what happens to karaoke `\kf` timing in `write_ass_subtitles` when a user edits a caption word in the Studio UI?
- **Follow-up 4:** Why is `openai-whisper` still in `requirements.txt` and `server.py` (`process_short`)?

### Tree 2: "Explain your AI Depth & 3D Frame B-Roll pipeline."
- **Initial:** How do you turn a single 2D video frame into a 180° 3D video?
- **Follow-up 1:** What kind of depth does `Depth-Anything-V2` output (metric vs. relative affine-invariant), and why do you min-max normalize and bilateral-filter it?
- **Follow-up 2:** If you only displace pixels by depth, holes (disocclusions) appear behind foreground edges. How do your 5 percentile layers + `cv2.INPAINT_TELEA` solve this? Why downscale 0.5x before inpainting?
- **Follow-up 3:** How does `torch.nn.functional.grid_sample` work mathematically (normalized `[-1, 1]` coordinates, inverse mapping, bicubic interpolation, border padding)?
- **Follow-up 4:** Why does your Three.js preview in `CustomDepthStudioModal` look slightly different from the final MP4 produced by `_render_3d_parallax_video`?

### Tree 3: "Walk me through your Multi-Track Studio & FFmpeg Export."
- **Initial:** How does `ClipEditorWindow` preview edits in real time and render the final MP4?
- **Follow-up 1:** How do `xfade` transition overlaps change timeline duration calculations between `segmentRanges` in React and `render_project_ffmpeg` in Python?
- **Follow-up 2:** Why can't FFmpeg alone do Text-Behind-Person or Studio Bokeh in one filtergraph, forcing your two-pass (`_tmp_pre` -> `_apply_depth_compositing_pass` -> `_tmp_post`) design?
- **Follow-up 3:** Every `onTimeUpdate` updates `currentTime` in a 5,999-line component with 45+ `useState` hooks. What performance impact does that have, and how would you isolate playback state (`useRef` / Zustand / split components)?
- **Follow-up 4:** If a user runs Dead Air removal or cuts a video cue, what happens to aligned `audioSegments`, `textOverlays`, and `textBehind` timestamps?

### Tree 4: "Explain your Gemini + Apify Metadata Pipeline."
- **Initial:** Why combine Gemini/Gemma with Apify instead of prompting an LLM alone?
- **Follow-up 1:** How do you structure your model fallback cascade (`AI_MODEL_CATALOG`), and why must Gemma 4 (`gemma-4-31b-it`, `gemma-4-26b-a4b-it`) omit `responseMimeType` and filter out `thought` parts?
- **Follow-up 2:** How do you prevent Apify actor latency/costs from slowing down repeated requests (`trend_cache`, 6h vs. 12h TTLs)?
- **Follow-up 3:** What happens in `_scrape_apify_reference_video` when given an Instagram Reel URL vs. a YouTube URL? *(Be ready to spot the `{"username": [ref_url]}` parameter bug vs. `yt_dlp` fallback!)*

### Tree 5: "How are Authentication, Quotas, and Jobs implemented?"
- **Initial:** Walk me through login, token refresh, and async video processing.
- **Follow-up 1:** How do you differentiate an access token from a refresh token on `/upload` vs. `/refresh-token`? *(Trap: `@token_required` currently does NOT check `token_type == 'access'`!)*
- **Follow-up 2:** Why did you use in-memory `_jobs` + `threading.Thread` instead of Celery, and what breaks if Gunicorn spawns 4 worker processes (`-w 4`)?
- **Follow-up 3:** Where does `makeAuthenticatedRequest` fail under concurrent expired-token requests or server-side `401` rejections?

---

## 8. Advanced Technical & Scenario-Based Questions

1. **Scenario — Multi-Worker Deployment Failure:** You deploy ShortLoom behind Nginx with `gunicorn -w 4 server:app`. Users immediately report `404` on `/job-status/<job_id>`, inconsistent rate limits, and disk filling up with old clips. Diagnose every cause from the codebase (`_jobs` in-memory per process, `_rate_buckets` per process, `cleanup_old_files` inside `__main__`, SQLite write contention).
2. **Scenario — 10,000 Concurrent Users / Viral Spike:** 500 users simultaneously hit `/upload` (1080p, 30-min videos) and `/generate-3d-frame` (60fps CUDA). What fails first (RAM, VRAM, FFmpeg CPU threads, SQLite lock, disk I/O), and what exact distributed architecture replaces it?
3. **Scenario — GPU OOM & Cold Cache:** A user runs `Text-Behind-Person` + `3D Frame` concurrently on a 4 GB VRAM GPU, or deploys to a CPU-only container without cached HuggingFace weights. Trace how `_load_neural_depth_pipeline` and `_render_3d_parallax_video` behave, and how you'd add semaphore concurrency control + VRAM cleanup (`torch.cuda.empty_cache()`).
4. **Scenario — Security Penetration Test:** An attacker inspects network traffic and finds `/demo-login`, `/upgrade-plan`, `/forgot-password`, `CORS(supports_credentials=True)`, and `X-Forwarded-For`. Detail the exact exploit chain for each and how to remediate them cleanly.
5. **Scenario — External Dependency Outage:** Apify returns HTTP 402/500, Gemini returns 429 across all 5 cascade models, and YouTube blocks `android_vr` clients. Trace ShortLoom's exact fallback behavior and where the user experience degrades.
6. **Scenario — Timeline Sync Bug Hunt:** A creator inserts a 3-second 3D B-Roll clip, adds an SFX whoosh overlapping background music, turns on `Blur-Fill` + `Face Tracking`, and deletes a middle caption cue via Text-Based Cutting. List the exact bugs in the current code that corrupt preview or export alignment.

---

## 9. Most Important Questions to Prepare First

### Top 15 Priority Questions — Entry-Level SDE Interview
1. Explain ShortLoom's end-to-end architecture and request lifecycle (Upload -> Async Job -> Studio -> FFmpeg Export -> BroadcastChannel sync).
2. Why Flask + SQLite + React + Vite, and how do frontend and backend communicate?
3. Explain the `.project.json` sidecar + immutable `base_filename` design for non-destructive editing.
4. How does async job processing (`_jobs` + `threading.Thread` + `1s` polling) work, and why won't it scale across multiple Gunicorn workers?
5. Walk through JWT auth (`login`, `refresh-token`, `@token_required`, `makeAuthenticatedRequest`) and explain the security issues you would fix before production.
6. How is the SQLite schema structured (`users`, `clips`, `trend_cache`, `brand_kits`, `password_resets`), and why is `PRAGMA busy_timeout` needed?
7. Explain how `ClipEditorWindow` manages multi-track timeline state (`segments`, `cues`, `audioSegments`, `overlays`) and the 40-step Undo/Redo snapshot stack.
8. How do you sync `<video>` playback, `bgAudioRef`, SFX one-shots, and `BroadcastChannel` across tabs?
9. Walk through `render_project_ffmpeg`: how are trim, speed (`setpts`/`atempo`), `xfade`, overlays, and ASS subtitles chained in `filter_complex`?
10. Why did you use `PointerEvent`s instead of HTML5 DnD for timeline scrubbing, trimming, and canvas caption dragging?
11. How do Dead Air silence removal (`silencedetect`), Freeze Frame, and Template right-append insertion work?
12. How do you prevent path traversal in `/static/clips/` and `/clip-project/` (`_resolve_static_clip_path`)?
13. Why is `ClipEditorWindow.tsx` (~6,000 lines) a performance/maintainability bottleneck, and how would you refactor it?
14. Explain how `DownloadModal` probes file size (`HEAD`) and handles cross-origin/blob downloads.
15. How would you scale ShortLoom to 10,000 concurrent users (worker queues, object storage, PostgreSQL, WebSockets)?

### Top 15 Priority Questions — AI / ML Engineer Interview
1. Walk through ShortLoom's complete AI stack: Vision (`OpenCV`, `PySceneDetect`), Speech (`Vosk`), Depth (`Depth-Anything-V2`), Audio DSP (`librosa`), and LLMs (`Gemini`/`Gemma` + `Apify`).
2. Explain `VideoAnalyzer`'s highlight scoring algorithm (`calculate_frame_score`) and how `find_peaks` snaps to `PySceneDetect` cuts and `Vosk` pauses.
3. What is the optical flow bug in `calculate_frame_score` (`norm(flow)` vs. `norm(flow - pts)`), and how would you fix and validate it?
4. Why choose offline `Vosk` over `Whisper` for word-level captions, and how does `_group_caption_cues` + `\kf` karaoke generation work?
5. Explain how `Depth-Anything-V2` runs offline (`HF_HUB_OFFLINE=1`), how its output is normalized/bilateral-filtered, and how the OpenCV Sobel/Haar fallback works.
6. Explain the 5-layer percentile depth decomposition + `cv2.INPAINT_TELEA` disocclusion pipeline in `_build_layered_depth_planes`.
7. How does CUDA `torch.nn.functional.grid_sample(..., mode='bicubic')` render 3D parallax frames, and how does it compare to the CPU `cv2.remap` path?
8. How does `_apply_depth_compositing_pass` achieve temporal smoothness (3-frame sampling, `256px` width, EMA `0.35/0.65`, linear interpolation) for Text-Behind-Person and Studio Bokeh?
9. Compare the 3 background removal algorithms in `_remove_image_background` (`auto` Depth+GrabCut, `chroma` BGR distance, `grabcut`).
10. Explain the Gemini + Gemma 4 free-tier quota cascade (`auto`): why switch `responseMimeType` and strip `thought` parts?
11. How do live `Apify` niche trends and Reference URL style scraping prevent LLM hallucination on non-speech videos (dance/music/B-roll)?
12. Explain the DSP voice template pipeline (`_apply_voice_template_dsp`): how do you shift formants independently of pitch (`time_stretch` + `resample_poly` + `pitch_shift`)?
13. How do Two-Face Split-Screen and Dynamic Face Tracking work with Haar Cascades, and why does Haar fail on side-profiles or fast motion compared to MediaPipe/RetinaFace?
14. What causes `face_track` crop keyframes to desync from trimmed/sped-up segments in `render_project_ffmpeg`?
15. How would you evaluate and improve ShortLoom's highlight quality and metadata quality quantitatively (offline benchmarks, A/B retention metrics, multimodal VLMs)?

---

## 10. Potential Weaknesses, Bugs & Knowledge Gaps an Interviewer Might Identify

Knowing these proactively turns potential gotchas into proof of senior-level engineering awareness:

### A. Critical Security & Auth Weaknesses
- **`@token_required` accepts refresh tokens:** Decodes JWT and reads `data['email']` without verifying `token_type == 'access'` or checking that the user still exists in SQLite.
- **Unprotected / Dev-Only Auth Endpoints:** `/demo-login` logs anyone into `demodemo@gmail.com`; `/upgrade-plan` grants `'pro'` (`1000` clips) with zero billing verification; `/forgot-password` returns `'dev_code': code` in JSON and logs it to stdout; `SECRET_KEY` has a hardcoded fallback (`'shortloom_dev_secret_change_in_prod'`).
- **CORS & Rate Limiter:** `CORS(app, supports_credentials=True)` with default wildcard `*` origins; `@rate_limit` trusts `X-Forwarded-For` directly (easily spoofed) and uses unbounded in-memory dicts.
- **Command Injection / String Interpolation Risk:** `_synthesize_sapi5_wav` interpolates file paths into single-quoted PowerShell strings without escaping `'`.
- **Client Auth Gaps:** `AuthSplitScreen.tsx` OAuth buttons are non-functional notices and `keepSignedIn` is cosmetic; `makeAuthenticatedRequest` lacks a shared refresh lock across concurrent requests and doesn't retry on `401`.

### B. Verified Code Bugs & Logic Flaws
1. **Optical Flow Bug (`VideoAnalyzer.calculate_frame_score`):** Computes `np.linalg.norm(flow)` (pixel position relative to `(0,0)`) instead of `np.linalg.norm(flow - pts)` (actual inter-frame motion vector), saturating the motion score at `32` on nearly every frame.
2. **Unused `emotion_filter`:** Collected in `VideoProcessingOptions`, passed to `/upload`, stored in SQLite, yet `self.emotion_filter` is never referenced inside `VideoAnalyzer`.
3. **UTC Timestamp Offset Bug (`generate_tokens`):** `datetime.utcnow().timestamp()` interprets a naive `datetime` as local system time, shifting JWT `exp` by the server's UTC offset.
4. **Face-Track Timeline Desync (`_build_face_track_crop_filter`):** Keyframe timestamps are based on `0..dur` of the source clip, whereas `render_project_ffmpeg` trims and speed-scales each segment (`setpts=(PTS-STARTPTS)/spd`) *before* applying the crop filter.
5. **CPU 3D Roll Bug (`_render_3d_parallax_video`):** CPU `cv2.remap` branch unpacks `roll_rad` but never applies it, making `rotY` camera roll work only on CUDA.
6. **ASS Alignment Bug (`write_ass_subtitles`):** `ass_align = 5 if align_mode in ("left", "center", "right") else 5` always evaluates to `5`.
7. **Studio Preview/State Bugs (`ClipEditorWindow.tsx`):**
   - `bgAudioRef` binds `activeAudioSeg` even when `source === 'sfx'`, routing `/static/music/<sfx>.wav` (404) and cutting off music.
   - `blur_fill` background `<video>` has no `ref`/sync, staying frozen at `t = 0`.
   - `/estimate-depth-mask` runs on every `currentTime` tick (200ms debounce) during playback.
   - `commitSnapshot` calls `setHistoryIndex` inside `setHistory` updater; `bgRemoval` and `replaceAudioFilename` aren't snapshotted.
   - Cutting/deleting video segments shifts `cues` but not `audioSegments`, `textOverlays`, `mediaOverlays`, or `textBehind`.
8. **Three.js Memory/Frame Churn (`CustomDepthStudioModal.tsx`):** Recreates `splineLine` and `kfGroup` geometries/materials on every animation frame (`currentPose` dependency) and leaks grid/axis/backplane/line materials on unmount.
9. **Instagram Apify Reference Bug (`_scrape_apify_reference_video`):** Passes `{"username": [ref_url]}` to `apify~instagram-reel-scraper`.
10. **DB/Lifecycle Gaps:** `cleanup_old_files()` never starts under Gunicorn and risks deleting valid files if SQL fails; `_save_clips_to_db`'s `INSERT OR REPLACE` drops `thumbnail_url`; `DELETE /clips/<id>` leaves `.vtt`/thumbnails on disk and doesn't decrement `clips_generated`.

### C. "Black-Box Library" Knowledge Traps an Interviewer Will Probe
Don't just say *"I used OpenCV / Vosk / Depth-Anything-V2 / FFmpeg / Three.js"*—make sure you can explain the underlying mechanics:
- **Optical Flow:** Lukas-Kanade assumptions (brightness constancy, small motion, spatial coherence) and pyramid scaling (`PyrLK`).
- **Inpainting (`INPAINT_TELEA`):** Fast Marching Method propagating boundary smoothness along image gradients (and why it blurs large occlusions compared to generative inpainting).
- **Depth Estimation:** Monocular scale/shift ambiguity (affine-invariant relative depth vs. true metric meters).
- **FFmpeg Filtergraphs:** Difference between `pts`/`setpts`, `xfade` time-offset math, `lavfi` virtual sources, and why `ass` burn-in requires re-encoding video (`libx264`).
- **Voice DSP:** Why naive resampling changes both pitch and speed, and how phase-vocoder `time_stretch` + resampling shifts formants.
- **Dependencies & Tooling Integrity:** Be aware that `backend/requirements.txt` omits `torch`, `Pillow`, `librosa`, and `soundfile` (while pinning `yt-dlp==2021.10.10` and duplicating `werkzeug`), and `frontend` `"build": "vite build"` skips `tsc` type-checking.
