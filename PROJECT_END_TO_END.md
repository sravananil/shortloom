# ShortLoom — Complete End-to-End Technical & Product Documentation

> **ShortLoom** is an AI-powered short-form video creation, editing, and metadata intelligence platform built to turn long-form videos, raw recordings, or YouTube links into publish-ready **YouTube Shorts, Instagram Reels, and TikTok** clips—complete with word-timed captions, neural 3D parallax B-roll, AI depth compositing, a CapCut-style multi-track studio editor, creator templates, and real-time **Gemini + Apify** viral titles, hooks, descriptions, and hashtags.

---

## Table of Contents

1. [What ShortLoom Is](#1-what-shortloom-is)
2. [Problems Before ShortLoom vs. Problems Solved](#2-problems-before-shortloom-vs-problems-solved)
3. [System Architecture & Data Flow](#3-system-architecture--data-flow)
4. [Technology Stack](#4-technology-stack)
5. [AI Models, Neural Engines & Scraping Stack](#5-ai-models-neural-engines--scraping-stack)
6. [End-to-End Features & How Every Feature Works](#6-end-to-end-features--how-every-feature-works)
7. [Studio Editor Shortcuts & Track Controls](#7-studio-editor-shortcuts--track-controls)
8. [Database Schema & Project Persistence](#8-database-schema--project-persistence)
9. [Complete Backend REST API Reference](#9-complete-backend-rest-api-reference)
10. [Configuration, Directory Structure & Running Locally](#10-configuration-directory-structure--running-locally)

---

## 1. What ShortLoom Is

ShortLoom combines **automated highlight extraction**, **computer vision**, **local speech recognition**, **monocular depth estimation**, **FFmpeg GPU/CPU rendering**, a **full browser-based multi-track NLE studio**, and **live trend-backed generative AI** in a single workflow:

1. **Ingest:** Upload a local video (`.mp4`, `.avi`, `.mov`, `.mkv`, `.wmv`, `.flv` up to `500 MB`) or paste a **YouTube URL**.
2. **Analyze & Clip:** Instead of blindly slicing videos by fixed time intervals, `VideoAnalyzer` scores frames using category-aware face/motion weights, PySceneDetect cuts, and Vosk speech pauses to extract up to **5 peak highlight clips (15–55s)**.
3. **Reframe & Caption:** Automatically reframes into `9:16`, `16:9`, or `1:1` (including optional **Two-Face Split-Screen** for podcasts/interviews), adds the ShortLoom watermark, and optionally runs offline **Vosk** speech-to-text to generate `.vtt` / `.ass` captions burned directly into the clip.
4. **Edit in Studio:** Any clip opens in **ShortLoom Studio** (`ClipEditorWindow`), a browser editor with undo/redo, draggable captions, multi-track timeline (`Overlays`, `Captions`, `Main Track`, `Audio`), dead-air silence removal, voice studio enhancement, 2D transforms, transitions, Text-Behind-Person, Studio Depth Blur, 3D Frame B-Roll + Blender-style Custom Depth Camera Keyframing, Cover Frame generator, Brand Kits, and 8 interactive Creator Templates.
5. **Generate Viral Metadata (Gemini + Apify):** Combines the creator's own **"What Does This Video Cover?"** paragraph, Vosk speech transcript, live **Apify** niche hook/hashtag scrapes, and optional **Creator Reference URL** matching inside **Google Gemini / Gemma** models with transparent free-tier rate-limit selection.

---

## 2. Problems Before ShortLoom vs. Problems Solved

| Area | Pain Point Before ShortLoom | How ShortLoom Solves It |
| --- | --- | --- |
| **Highlight Cutting** | Manual scrubbing through 20–60 min videos or naive tools slicing rigid 30-second chunks mid-sentence. | `VideoAnalyzer` detects scene cuts (`PySceneDetect`), speech pauses (`Vosk`), faces, and optical-flow motion, snapping boundaries to natural pauses/cuts. |
| **Tool Fragmentation** | Creators bounce between 5+ apps: downloader → clipper → caption generator → NLE editor → thumbnail maker → ChatGPT for titles/tags. | Unified end-to-end pipeline: YouTube/Upload → Smart Clips → Full Multi-Track Studio → Cover Picker → Export Modal → Gemini + Apify Metadata Studio. |
| **Missing B-Roll / Studio Angles** | Talking-head creators forget to shoot cinematic studio B-roll or lack slider/gimbal hardware. | **3D Frame Studio B-Roll** & **Custom Depth** turn any static frame or uploaded studio photo into a 180° 5-layer depth-inpainted parallax video on GPU/CPU without hallucinating fake rooms. |
| **Vertical Reframing Podcasts** | Cropping 16:9 interviews to 9:16 cuts off speakers sitting on left/right sides. | **Two-Face Split-Screen** (`split_screen`) detects left/right faces and stacks them top/bottom; **Dynamic Face Tracking** smoothly pans the 9:16 crop window across speaker movement. |
| **Editing Complexity for Beginners** | Non-editors struggle to know how viral Reels/Shorts stack SFX, hooks, bokeh, and progress bars. | **8 Built-In Creator Templates** with interactive **Demo** video previews, step-by-step "Where to find it" instructions, and non-destructive 1-click **Use** insertion at the end of the timeline. |
| **Generic AI Titles & Hashtags** | AI writes vague metadata because it doesn't know what non-spoken visuals (dance/songs/B-roll) show or what hooks/hashtags trend today. | **Gemini + Apify** fuses (1) user's `"What Does This Video Cover?"` paragraph + (2) Vosk transcript + (3) live **Apify** niche viral hooks & hashtags + (4) optional competitor **Reference URL** style scraping. |
| **Unexpected API Rate Limits** | Creators hit opaque 429 quota failures with zero visibility into model daily/minute limits. | Dropdown displays exact `RPM | TPM | RPD` limits per Gemini/Gemma model and defaults to an **Auto Quota Cascade** (`gemini-3.5-flash-lite` → `3.1-flash-lite` → `gemma-4-31b-it` → `gemma-4-26b-a4b-it`). |
| **Multi-Step Downloads & Export Friction** | Clicking download opens raw browser video tabs requiring extra save clicks; silent gaps slow pacing. | **Download Modal** fetches size metadata, supports filename renaming + direct Blob download; **Dead Air** jump-cuts silences via FFmpeg `silencedetect`; **Batch Export Queue** processes Library selections sequentially. |

---

## 3. System Architecture & Data Flow

```mermaid
flowchart LR
  UI["React 19 + Vite + Tailwind + Three.js Frontend"] -->|JWT Auth + REST/JSON| API["Flask API Server (backend/server.py)"]
  API --> DB["SQLite (shortloom_users.db)"]
  API --> FS["Local Asset Store (uploads/, static/clips, music, sfx, overlays)"]
  API --> CV["OpenCV + face_recognition + PySceneDetect + SciPy"]
  API --> STT["Vosk Offline Speech Recognition (EN)"]
  API --> DEPTH["Depth-Anything-V2 (CUDA/CPU) + PyTorch grid_sample"]
  API --> FFMPEG["FFmpeg Multi-Pass Compositor & Audio Mixer"]
  API -->|Live Niche & Ref Scrape| APIFY["Apify Actors API + trend_cache"]
  API -->|Metadata & Hook Synthesis| GEMINI["Google Gemini / Gemma REST API Cascade"]
```

### Processing Lifecycle (Upload / YouTube → Studio → Export)
1. **Auth & Quota Gate:** Every protected route verifies the Bearer JWT via `@token_required` (`HS256`) and checks `_check_user_quota` (`50` free clips / `1000` pro clips) plus per-IP `@rate_limit`.
2. **Async Background Job Execution:** `/upload` and `/youtube-upload` (with `async: true`) return a `job_id` (`202 Accepted`). Frontend polls `GET /job-status/<job_id>` every second for stage progress (`downloading` → `cropping` → `analyzing` → `clipping` → `metadata` → `completed`).
3. **Sidecar Project Architecture:** Every generated clip keeps an immutable `base_filename` alongside a mutable `rendered_filename` and a `<base>_proj.json` sidecar storing all timeline segments, cues, styles, overlays, audio tracks, depth settings, and retention bars—enabling non-destructive re-editing, undo/redo snapshots, and repeatable FFmpeg re-renders.
4. **Live Sync Across Tabs:** Opening the editor (`/?editor=1&clip=...`) launches a standalone Studio tab/window that broadcasts render completion back to the main library/results tab via `BroadcastChannel('shortloom_editor')` and `localStorage`.

---

## 4. Technology Stack

### Backend (`backend/server.py`, `backend/requirements.txt`)
- **Web & Security:** Python 3, **Flask**, **Flask-CORS**, **Werkzeug** (`generate_password_hash` / `check_password_hash`, `secure_filename`), **PyJWT**, `python-dotenv`, SQLite3 (`PRAGMA busy_timeout = 30000`).
- **Video, Vision & Audio Engines:**
  - **OpenCV (`cv2`)**: Haar Cascade face detection, Lukas-Kanade optical flow (`calcOpticalFlowPyrLK`), Laplacian sharpness, bilateral depth filtering, Telea disocclusion inpainting (`INPAINT_TELEA`), `cv2.remap` fallback.
  - **MoviePy (`VideoFileClip`, `ImageClip`, `CompositeVideoClip`)**: Base clip trimming & watermark compositing.
  - **FFmpeg (`imageio-ffmpeg` / system `ffmpeg`)**: Audio extraction, `silencedetect`, multi-segment trim/speed (`setpts`, `atempo`), `xfade`/`acrossfade` transitions, 2D pan/zoom/rotate, dynamic piecewise-linear face-tracking crop, Blur-Fill background, ASS subtitle burning, `loudnorm` + compressor voice enhance, `sidechaincompress` ducking, audio mix (`amix`), PNG/video overlays, progress bar (`drawbox`) & audio waveform (`showwaves`).
  - **PySceneDetect (`VideoManager`, `SceneManager`, `ContentDetector`)**: Shot-boundary detection.
  - **Pillow (`PIL`)**: RGBA text callouts/badges, Text-Behind-Person layers, cover thumbnails, synthesized template frames.
  - **SciPy (`scipy.signal.find_peaks`) & NumPy**: Signal smoothing, peak selection, array math, WAV synthesis for the 6-SFX pack.
  - **PyTorch (`torch`, `torch.nn.functional.grid_sample`) & HuggingFace `transformers`**: GPU/CPU bicubic 5-layer 3D parallax rendering & local neural depth inference.
  - **`yt-dlp`**: Multi-client YouTube ingestion (`android_vr`, `tv`, `ios`, `android`, `web`) + metadata fallback.
  - **`face_recognition`**, **`spaCy` (`en_core_web_sm`)**, **`Vosk` (`vosk-model-small-en-us-0.15`)**, **`googletrans`**, **`requests`**.

### Frontend (`frontend/package.json`)
- **Core:** **React 19** (`19.1.0`), **Vite 6** (`6.3.5`), **Tailwind CSS 3**, TypeScript/TSX.
- **3D & UI Libraries:** **Three.js** (`^0.187.0` + `@types/three` for the Blender-style 180° Custom Depth viewport), **Lucide React** (`lucide-react`), **React Icons** (`react-icons`), **Framer Motion** (`framer-motion`), **React Draggable** (`react-draggable`), **Axios**.

---

## 5. AI Models, Neural Engines & Scraping Stack

### A. Generative Text & Metadata Models (Gemini + Gemma Cascade)
Configured in `backend/server.py` (`AI_MODEL_CATALOG`) and `frontend/src/types/ai.ts` (`DEFAULT_AI_MODELS`), using `GEMINI_API_KEY` against `https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent`:

| Model ID | Display Tier | Limits (`RPM / TPM / RPD`) | Notes |
| --- | --- | --- | --- |
| `auto` | **Free Cascade (Recommended)** | `30 RPM \| 250K TPM \| 15,400+ RPD` | Cascades automatically on HTTP `429/500/503/404`, timeout, or invalid JSON: `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → `gemma-4-31b-it` → `gemma-4-26b-a4b-it` → `gemini-2.5-flash-lite`. |
| `gemini-3.5-flash-lite` | Free Fast | `15 RPM \| 250K TPM \| 500 RPD` | Fast response + native `responseMimeType: "application/json"`. |
| `gemini-3.1-flash-lite` | Free Fast | `15 RPM \| 250K TPM \| 500 RPD` | High-quota fast backup (`application/json`). |
| `gemma-4-31b-it` | Free Bulk | `30 RPM \| 16K TPM \| 14.4K RPD` | Massive daily cap; `_extract_gemini_response_text` skips `thought` parts and omits `responseMimeType` for compatibility. |
| `gemma-4-26b-a4b-it` | Free Bulk | `30 RPM \| 16K TPM \| 14.4K RPD` | Massive daily cap MoE fallback. |
| `gemini-3-flash-preview` | Free Low-Cap | `5 RPM \| 250K TPM \| 20 RPD` | Flagship quality with strict 20 RPD limit (only invoked when explicitly chosen). |
| `gemini-2.5-flash-lite` | Free Low-Cap | `10 RPM \| 250K TPM \| 20 RPD` | Legacy lite fallback. |

- **Legacy / Fallback Metadata Layer:** If `GEMINI_API_KEY` is absent or all Gemini/Gemma models fail, `generate_ai_content` checks HuggingFace Inference (`HUGGING_FACE_API_KEY` via `mistralai/Mistral-7B-Instruct-v0.2`), and finally drops back cleanly to spaCy noun extraction + deterministic templates (`deterministic-fallback`) + YouTube Autocomplete (`suggestqueries.google.com`).

### B. Live Trend & Competitor Scraping (Apify Actors)
Powered by `APIFY_API_TOKEN` via Apify's synchronous dataset endpoint (`https://api.apify.com/v2/acts/{actor}/run-sync-get-dataset-items`) with SQLite `trend_cache`:

1. **Live Viral Hook & Hashtag Intelligence (`_fetch_apify_niche_trends` — 6h SQLite cache):**
   - **YouTube Shorts:** `streamers~youtube-scraper` (`searchQueries`, `maxResultsShorts: 6`) → extracts top performing short titles/hooks, views, likes, authors, and co-occurring hashtags.
   - **TikTok:** `clockworks~tiktok-hashtag-scraper` (`hashtags`, `resultsPerPage: 8`).
   - **Instagram Reels:** `apify~instagram-hashtag-scraper` (`hashtags`, `resultsType: "reels"`, `resultsLimit: 8`).
   - Falls back to Google/YouTube Autocomplete (`fetch_trending_keywords`) if Apify returns empty or token is unset.
2. **Creator / Reference Style Matching (`_scrape_apify_reference_video` — 12h SQLite cache):**
   - Auto-detects URL platform:
     - YouTube (`streamers~youtube-scraper` with `startUrls`, plus **`yt_dlp` metadata-only fallback** if Apify yields nothing)
     - Instagram (`apify~instagram-reel-scraper` with `username: [ref_url]`)
     - TikTok (`clockworks~tiktok-scraper` with `postURLs: [ref_url]`)
   - Extracts reference `title`, `caption_preview`, `hashtags`, `author`, `views`, `likes`, and `style_summary` (question hooks, pipe dividers, CTA phrases like subscribe/comment/save/follow) so Gemini mirrors the structural format on the user's own clip content.

### C. Local Computer Vision, Speech & Depth Models
- **Vosk (`vosk-model-small-en-us-0.15`):** Offline thread-safe English speech recognizer producing word-level `{word, start, end}` timestamps for captions, karaoke highlight, text-based clip cutting, speech pause boundary snapping, and AI transcript context (captured in-memory even if burned captions are toggled OFF).
- **Depth-Anything-V2 (`_load_neural_depth_pipeline`):** Loaded strictly from local HuggingFace cache (`HF_HUB_OFFLINE=1`, `local_files_only=True`) in priority order:
  1. `depth-anything/Depth-Anything-V2-Base-hf`
  2. `depth-anything/Depth-Anything-V2-Small-hf`
  3. `LiheYoung/depth-anything-small-hf`
  Runs on `CUDA` (`cuda:0`, e.g., RTX 2050) if available, otherwise CPU, refined with bilateral filtering (`cv2.bilateralFilter`), and gracefully degrades to **OpenCV Structure Heuristic** (Sobel gradients + radial/vertical prior + Haar face blob) if weights are not cached locally.
- **spaCy (`en_core_web_sm`):** Extracts `NOUN`/`PROPN` lemmas from transcripts for keyword fallback.
- **OpenCV Haar Cascade (`haarcascade_frontalface_default.xml`) & Optical Flow:** Drives content scoring, face-tracking vertical crop, and two-speaker detection.

---

## 6. End-to-End Features & How Every Feature Works

### 6.1 Authentication, Quotas & Navigation
- **JWT Auth (`AuthSplitScreen.tsx`, `/register`, `/login`, `/refresh-token`):** Password hashing with Werkzeug, `HS256` access & refresh tokens (`auth.ts` `makeAuthenticatedRequest` auto-refreshes tokens on expiry), forgot/reset 6-digit password reset codes (`password_resets` table).
- **Account Plans & Rate Limiting:** Free (`50` clips) and Pro (`1000` clips) quotas checked on `/upload` and `/youtube-upload`; interactive upgrade toggle in **Account & Usage** modal; thread-safe sliding-window per-IP rate limiting (`@rate_limit`).

### 6.2 Ingestion & Content-Aware Clipping
- **File Upload (`/upload`) & YouTube Import (`/youtube-upload`):** Multi-client `yt_dlp` fallback sequence downloads YouTube videos safely; both feed `_generate_clips_from_video`.
- **Pre-Processing Modal (`VideoProcessingOptions` in `App.tsx`):**
  - Sentiment focus (`Happy`, `Funny`, `Emotional`, or overall quality)
  - Aspect ratio (`9:16`, `16:9`, `1:1`) & Quality (`720p`, `1080p`, `4k`)
  - **Two-Face Split-Screen Crop** (`9:16` podcast/interview stacked framing via `_detect_two_subjects_centers` & `_build_split_screen_filter`)
  - **Add English Captions** toggle (Vosk speech-to-text + burned ASS subtitles)
  - **Content Category** (`education`, `dance`, `songs`, `comedy`, `tech`, `vlog`, `gaming`, `fitness`, `general`) + **Target Platform** (`youtube`, `instagram`, `tiktok`) + **Topic Hint**
  - **"What Does This Video Cover?"** paragraph textarea (`videoContext`) — essential when the clip is dance, music, product showcase, or B-roll with sparse speech
  - **Gemini Model Selector** displaying exact `RPM | TPM | RPD` limits + **Writing Tone** (`viral`, `educational`, `storytelling`, `funny`, `inspirational`)
  - **Live Viral Hook & Hashtag Intelligence (Apify)** toggle + **"Fetch Live Trends"** preview card
  - **Creator / Reference Style URL** input + **"Inspect Reference"** preview badge.
- **Smart Highlight Extraction (`VideoAnalyzer`):** Samples 4 frames/sec, computes weighted score (`face_weight=1.3` for talking/edu/comedy/vlog; `motion_weight=1.6` for dance/songs/gaming/fitness + Laplacian sharpness + brightness/contrast score), smooths scores, picks peaks with `scipy.signal.find_peaks`, and snaps clip starts/ends within ±5–6s to nearest PySceneDetect scene cut or Vosk 0.45s+ speech pause.

### 6.3 Post-Generation Cards, AI Metadata Studio & Library
- **Enhanced Clip Cards (`EnhancedGeneratedShorts.tsx`):**
  - Inline video preview player, engagement breakdown (`Est. Views`, `Est. Likes`, `Est. Shares`, `Score`), **Edit in Studio** button (opens `/?editor=1&clip=...`), **Download** modal button, **Share**, **Delete**, and **Select** checkbox in Library.
  - Shows **AI Model badge**, **Apify Trends badge**, **Ref Matched badge**, **3 interactive A/B Title pills** (click to switch & save immediately), **On-Screen 0–3s Hook** pill, **Copy All**, **Trending Hashtags** (click individual or all), and **Pinned Comment CTA**.
- **AI Metadata & Apify Trends Studio (`AIMetadataStudioModal.tsx`):**
  - Opened via **AI Studio / Regenerate** on any clip card. Edit `videoContext`, `category`, `platform`, `topicHint`, `tone`, `aiModel` (with limits), `referenceUrl`, trigger **Refresh Live Trends**, append clickable trend hashtags, run **Generate with Gemini + Apify** (`POST /generate-metadata`, auto-reading project `cues` or Vosk transcript if missing), fine-tune fields inline, and **Save Metadata** (`PATCH /clips/<id>/metadata`).
- **Download Modal (`DownloadModal.tsx`):** Probes video byte size via `HEAD`, shows duration/aspect/dimensions/captions/music status, supports live filename renaming, Copy Link, and direct Blob download.
- **My Library & Batch Export Queue (`App.tsx`):** Lists all persisted clips from `/my-clips` with **Select All**, target batch aspect override (`Keep`, `9:16`, `16:9`, `1:1`), **Voice Enhance**, and **Auto-Zoom** queue rendering via sequential `/render-clip` calls.

### 6.4 ShortLoom Studio Editor (`ClipEditorWindow.tsx`)
A CapCut-inspired 3-pane Cinema Workspace (`Script`, `Presets`, `Filters`, `Audio`, `Text`, `Media` tabs + center live canvas preview + right `Style`/`Clip & Cut`/`Position` inspector + resizable multi-track timeline):

1. **Captions & Script Tab:**
   - **Auto Captions (EN)** button (`/transcribe-clip` via Vosk), manual cue add/edit/delete, word-count/timing inspection, and **Text-Based Video Cutting** (delete a cue's speech segment directly from the video timeline).
2. **Presets & Brand Kits Tab:**
   - 4 quick caption presets (`Classic`, `Bold Pop`, `Karaoke` word highlight, `Box Pill`), full typography controls (font family, size, text/highlight/outline/box colors, stroke width, box opacity, bold/italic/underline/uppercase, alignment, caption animation: `none`/`pop`/`fade`/`karaoke`), draggable on-canvas caption positioning, plus **Saved Brand Kits** (`/brand-kits` — saves font/colors/caption style/hook banner/watermark preset per user).
3. **Filters, Framing, Depth & Retention Tab (`filters`):**
   - Look presets (`Original`, `Warm`, `Cool`, `Vivid`, `Cinema`, `B&W`) + Brightness, Contrast, Saturation sliders.
   - **Aspect Ratio & Framing:** `9:16`, `16:9`, `1:1`; **Cover** vs. **Blur-Fill** (`_build_blur_fill_filter`) fit mode; **Speaker Framing Layout** (`Auto`, `Face Tracking`, `2-Face Split`).
   - **Studio Background Bokeh (`depthBlur` + `depthThreshold`):** Depth-Anything-V2 live preview + graduated background blur pass during render.
   - **Retention Auto-Zoom:** Periodic 5-second punch-in zoom cycle.
   - **Viral Retention Overlays:** Configurable top/bottom **Completion Progress Bar** (`drawbox`) and live **Audio Waveform Visualizer** (`showwaves` overlaid via FFmpeg).
   - **Safe Zones Overlay:** Toggle TikTok / Reels / Shorts HUD guide overlay on canvas preview.
4. **Audio Tab (`audio`):**
   - Master clip volume slider, **1-Click Voice Studio Enhance** (`highpass=f=85`, `acompressor`, `loudnorm=I=-14:TP=-1.5:LRA=11`), **Auto-Duck Music** (`sidechaincompress`).
   - **Background Music Upload** (`/upload-bg-music`, `.mp3/.wav/.m4a/.aac/.ogg`) + interactive **Audio Track** clips with independent segment selection, split (`Ctrl+B` when audio track selected), delete (`Delete`), start/end trim, volume, **Fade In**, and **Fade Out**.
   - **Built-in Royalty-Free SFX Pack (6 synthesized WAVs in `static/sfx/`):** `Fast Whoosh` (`0.55s`), `Bubble Pop` (`0.22s`), `Tension Riser` (`1.35s`), `Sparkle Ding` (`0.70s`), `Camera Shutter` (`0.28s`), `Sub Bass Hit` (`0.85s`) — drop directly at the playhead onto the Audio Track.
5. **Text & AI Hook Tab (`text`):**
   - **AI Hook & Tags (Gemini + Apify):** Uses live timeline `cues` + optional clip description + model selector + reference URL to generate hook lines, titles, and hashtags right inside the editor with 1-click **"Use as Banner"** and **"Use Behind Person"**.
   - **Opening Hook Banner (0–3.5s):** Customizable headline, background color, and text color rendered cleanly via ASS.
   - **Text Behind Person (AI Depth):** Places bold background lettering behind the foreground speaker using Depth-Anything-V2 masks (`/estimate-depth-mask` for real-time layered preview; `_apply_depth_compositing_pass` with keyframe depth EMA smoothing on render) with configurable start/end timing, vertical Y%, font size, color, and opacity.
   - **Independent Text Callouts & Stickers Track:** Add/drag/style custom `pill`, `callout`, `neon`, or `plain` overlays on the Overlays timeline track (`/render-clip` composites Pillow-rendered RGBA PNGs via FFmpeg `overlay`).
6. **Media & B-Roll Tab (`media`) + Modals:**
   - **Upload Overlay Media (`/upload-overlay`):** Layer draggable PNG/JPG/WEBP/GIF/MP4/MOV/WEBM stickers or PiP videos onto the Overlays track.
   - **Freeze Frame (`/create-freeze-frame`):** Captures the exact playhead frame into a 0.4–5.0s static MP4 segment inserted on the Main Track.
   - **Dead Air Silence Removal (`/detect-silences`):** Uses FFmpeg `silencedetect` (`-34dB`, `min_silence=0.35s`) to auto-slice main track segments around pauses.
   - **3D Frame Studio B-Roll (`Frame3DModal.tsx`):** Captures the current video frame or accepts any uploaded studio photo; runs `/estimate-depth-map` (`Depth-Anything-V2`); provides real-time interactive mouse-tilt 3D parallax preview on HTML5 Canvas; lets user toggle the Inferno depth map heatmap; offers 4 camera motions (`Studio Orbit`, `3D Push-In`, `Wide Curved Arc`, `Handheld Parallax`), Angle Sweep (`±45°`), Depth Pop, DoF Bokeh Blur, Duration, Ratio, `1080p`/`720p`, `60 FPS`/`30 FPS`, and renders via CUDA `F.grid_sample(..., mode='bicubic')` + 5 Telea-inpainted depth layers (`/generate-3d-frame`), inserting at playhead or appending to end.
   - **Custom Depth Studio (`CustomDepthStudioModal.tsx`):** Blender-inspired 3D viewport built with **Three.js** (`WebGLRenderer`, 3D scene grid, interactive Studio Mesh displaced by real depth map, 3D Camera wireframe frustum, X/Y/Z axis gizmos, viewport presets `Perspective`/`Front`/`Top`/`Left`/`Right`/`Camera View`). Supports adding/editing multi-keyframe 180° camera paths (`locX`, `locY`, `locZ`, `rotX`, `rotY`, `rotZ`, `fov` mm, `smooth` cosine vs. `linear` easing), 4 instant path templates (`Left -> Right Pan`, `Top-Down Reveal`, `Hero Low Rise`, `Orbit + Dolly`), scrubbing & real-time playback inside the 3D scene, and direct FFmpeg/CUDA MP4 export via `/generate-3d-frame`.
   - **Creator Template Library (`TemplateLibraryModal.tsx`):** 8 categorized templates (`AI Depth Hook`, `Podcast Split + Wave`, `3s Flash Hook Intro`, `Explainer PiP Callout`, `Freeze Frame Whip Cut`, `Cinema Studio Bokeh`, `Viral Quote + Progress`, `Follow CTA Outro`). Each offers **Demo** (live synthesized MP4 preview from `/templates/<id>/asset` + 4 step-by-step instructions showing exact UI controls) and **Use** (appends template video + SFX + overlay + retention/depth/split settings cleanly to the right of existing timeline clips without overwriting user footage).
   - **Cover / Thumbnail Frame Picker (`ThumbnailModal.tsx`, `/generate-thumbnail`):** Captures playhead frame and composites styled bold cover headline + accent bar into downloadable JPG.

---

## 7. Studio Editor Shortcuts & Track Controls

| Input / Shortcut | Scope | Action |
| --- | --- | --- |
| `Ctrl + B` (or `Cmd + B`) | Active Track (`Main Track` or `Audio`) | Splits selected video segment **or** selected audio segment at the playhead (`handleSplitAtPlayhead`). |
| `Ctrl + M` (or `Cmd + M`) | Main Track / Captions | Merges selected segment/cue with the next segment/cue (`handleMergeNext`). |
| `Delete` | Selected Track Item | Deletes selected video segment, audio segment, overlay item, or caption cue (`handleDeleteSelected`). |
| `Ctrl + Z` | Global Studio | Undo (`handleUndo`). |
| `Ctrl + Y` or `Ctrl + Shift + Z` | Global Studio | Redo (`handleRedo`). |
| `Space` | Global (outside inputs) | Play / Pause video & synced background audio. |
| Timeline Drag & Resize | All Tracks | Drag clips horizontally across tracks or drag top timeline divider to resize track area height; draggable preview captions & overlays directly on video canvas. |

---

## 8. Database Schema & Project Persistence

Stored in `backend/shortloom_users.db` (SQLite) initialized automatically on startup by `init_db()`:

1. **`users`**: `id`, `email` (unique), `password_hash`, `plan` (`'free'` / `'pro'`), `clips_generated`, `created_at`.
2. **`clips`**: `id`, `user_email`, `base_filename`, `rendered_filename`, `url`, `srt_url`, `thumbnail_url`, `title`, `description`, `hashtags_json`, `ai_meta_json` (`titles`, `hook_line`, `pinned_comment`, `ai_model`, `tone`, `video_context`, `reference_url`, `trend_insights`, `reference_style`), `category`, `platform`, `aspect_ratio`, `quality`, `emotion_filter`, `duration`, `score`, `captions_added`, `created_at`.
3. **`trend_cache`**: `cache_key`, `platform`, `category`, `query`, `payload_json`, `updated_at` (caches Apify live niche trends for 6h and reference video scrapes for 12h).
4. **`brand_kits`**: `id`, `user_email`, `name`, `config_json`, `created_at`.
5. **`password_resets`**: `id`, `email`, `code`, `expires_at`, `used`.
6. **Sidecar Project File (`static/clips/<base>_proj.json`)**: Stores live editor state (`base_filename`, `rendered_filename`, `width`, `height`, `duration`, `aspect_ratio`, `cues`, `style`, `trim`, `segments`, `filter`, `adjustments`, `volume`, `bg_music`, `audio_segments`, `music_volume`, `duck_music`, `voice_enhance`, `auto_zoom`, `crop_layout`, `fit_mode`, `depth_blur`, `depth_threshold`, `text_behind`, `retention_overlays`, `text_overlays`, `media_overlays`, `hook_banner`).

---

## 9. Complete Backend REST API Reference

### Health & Authentication
- `GET /` — Backend status string.
- `GET /health` — Health check JSON.
- `POST /register` — Create user account (`email`, `password`).
- `POST /login` — Authenticate and issue `access_token` + `refresh_token`.
- `POST /refresh-token` — Issue fresh JWT pair from `refresh_token`.
- `POST /forgot-password` — Generate 6-digit reset code.
- `POST /reset-password` — Reset password using code.
- `GET /auth/me` *(JWT)* — Return user profile, plan, `clips_generated`, `quota_limit`.
- `POST /upgrade-plan` *(JWT)* — Switch plan (`free` / `pro`).

### Video Ingestion & Clip Generation
- `POST /upload` *(JWT, rate-limited)* — Upload video file (`async` supported), run `VideoAnalyzer`, crop/watermark/caption, generate Gemini+Apify metadata, save to SQLite & sidecar JSON.
- `POST /youtube-upload` *(JWT, rate-limited)* — Download YouTube URL via multi-client `yt_dlp` fallback and run the same clip + AI metadata pipeline.
- `GET /job-status/<job_id>` *(JWT)* — Poll async job `status`, `progress`, `stage_label`, `result`, `error`.

### Studio Project, Media Assets & Rendering
- `GET /clip-project/<filename>` *(JWT)* — Fetch or bootstrap `<base>_proj.json` studio state.
- `POST /transcribe-clip` *(JWT)* — Run Vosk English speech-to-text on clip and update cues.
- `POST /render-clip` *(JWT)* — Full multi-pass FFmpeg + optional CUDA depth compositing render (`segments`, `transitions`, 2D transforms, `fit_mode`, `crop_layout`, `depth_blur`, `text_behind`, `hook_banner`, ASS `cues`, `text_overlays`, `media_overlays`, `retention_overlays`, `audio_segments`, `voice_enhance`, `duck_music`).
- `POST /upload-bg-music` *(JWT)* — Upload custom background audio track (`mp3/wav/m4a/aac/ogg`).
- `GET /sfx-library` *(JWT)* — List built-in 6-SFX catalog.
- `POST /upload-overlay` *(JWT)* — Upload PNG/JPG/WEBP/GIF/MP4/MOV/WEBM overlay media.
- `POST /create-freeze-frame` *(JWT)* — Turn playhead frame into static MP4 clip.
- `POST /detect-silences` *(JWT)* — FFmpeg `silencedetect` returning non-silent keep segments.
- `POST /generate-thumbnail` *(JWT)* — Extract & style cover JPG thumbnail + persist `thumbnail_url`.
- `GET|POST /templates/<template_id>/asset` *(JWT)* — Synthesize/return MP4 preview clip for built-in Creator Template.
- `GET /brand-kits`, `POST /brand-kits`, `DELETE /brand-kits/<kit_id>` *(JWT)* — CRUD for saved creator Brand Kits.
- `GET /static/clips/<filename>`, `/static/music/<filename>`, `/static/sfx/<filename>`, `/static/overlays/<filename>` — Static asset serving.

### 3D Depth & Masking
- `POST /estimate-depth-map` *(JWT)* — Compute normalized depth map (`Depth-Anything-V2` CUDA/CPU or OpenCV fallback) + Inferno heatmap data URL + engine label.
- `POST /estimate-depth-mask` *(JWT)* — Return base64 PNG foreground alpha mask, inverse background mask, and depth preview for real-time Text-Behind-Person & Studio Blur preview.
- `POST /generate-3d-frame` *(JWT)* — Render 5-layer depth-inpainted MP4 video (`1080p`/`720p`, `30`/`60 FPS`) with preset motion or Blender custom keyframes (`_render_3d_parallax_video`).

### AI Metadata, Live Apify Trends & Library
- `GET /ai-models` — List `AI_MODEL_CATALOG` with exact RPM/TPM/RPD limits and `gemini_configured` / `apify_configured` booleans.
- `POST /trends/live` *(JWT, rate-limited)* — Preview/force-refresh Apify live niche viral hooks/hashtags and optional competitor `reference_url` analysis.
- `POST /generate-metadata` *(JWT, rate-limited)* — Generate/regenerate Gemini + Apify metadata (`title`, `titles`, `hook_line`, `description`, `hashtags`, `pinned_comment`, `ai_model`, `trend_insights`, `reference_style`) from `video_context` + transcript/cues; updates DB if `clip_id` provided.
- `PATCH /clips/<clip_id>/metadata` *(JWT)* — Persist inline edits or selected A/B title to SQLite `clips`.
- `GET /my-clips` *(JWT)* — Return user's saved library clips with parsed `hashtags` and `ai_meta_json`.
- `DELETE /clips/<clip_id>` *(JWT)* — Delete clip row, MP4 files, and sidecar JSON.

---

## 10. Configuration, Directory Structure & Running Locally

### Repository Structure
```text
shortloom/
├── PROJECT_END_TO_END.md
├── DEPLOYMENT.md
├── MVP_FEATURES.md
├── backend/
│   ├── .env                         # GEMINI_API_KEY, APIFY_API_TOKEN, JWT_SECRET_KEY, HUGGING_FACE_API_KEY
│   ├── requirements.txt
│   ├── server.py                    # Flask backend + CV/Vosk/Depth/FFmpeg/Gemini+Apify pipelines
│   ├── shortloom_users.db           # SQLite DB (users, clips, trend_cache, brand_kits, password_resets)
│   ├── shortloom_watermark.png      # Watermark asset
│   ├── vosk-model-small-en-us-0.15/ # Offline English Vosk model
│   ├── uploads/                     # Temporary source uploads / yt-dlp downloads
│   └── static/                      # clips/ (+ *_proj.json), music/, sfx/, overlays/
└── frontend/
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── App.tsx                  # Auth shell, Upload/YouTube modals, VideoProcessingOptions, Library, Batch Queue
        ├── auth.ts                  # API_BASE_URL (default http://localhost:5000) & JWT auto-refresh helper
        ├── analytics.ts             # Local event analytics tracking
        ├── types/ai.ts              # Shared AIModelOption, TrendInsights, ReferenceStyle, DEFAULT_AI_MODELS
        └── components/
            ├── AuthSplitScreen.tsx
            ├── EnhancedGeneratedShorts.tsx
            ├── AIMetadataStudioModal.tsx
            ├── ClipEditorWindow.tsx
            ├── Frame3DModal.tsx
            ├── CustomDepthStudioModal.tsx
            ├── TemplateLibraryModal.tsx
            ├── ThumbnailModal.tsx
            └── DownloadModal.tsx
```

### Environment Variables (`backend/.env`)
- `GEMINI_API_KEY` — Google AI Studio key powering `Gemini 3.5/3.1/2.5/3` and `Gemma 4` models.
- `APIFY_API_TOKEN` — Apify token powering live YouTube Shorts / TikTok / Instagram hashtag trends and Reference URL style scraping.
- `JWT_SECRET_KEY` — Secret key for signing `HS256` JWT tokens (falls back to runtime-generated secret if omitted).
- `HUGGING_FACE_API_KEY` *(optional)* — Legacy fallback for `Mistral-7B-Instruct-v0.2` if Gemini is unconfigured.

### Local Launch Commands (Windows PowerShell)
- **Backend (`http://localhost:5000`):**
  ```powershell
  cd "c:\Users\ANIL KUMAR\OneDrive\Desktop\shortloom\backend"
  .\venv\Scripts\python.exe server.py
  ```
- **Frontend (`http://localhost:5173`):**
  ```powershell
  cd "c:\Users\ANIL KUMAR\OneDrive\Desktop\shortloom\frontend"
  npm run dev
  ```
