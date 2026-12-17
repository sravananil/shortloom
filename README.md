<div align="center">

<img src="frontend/src/assets/shortloom_logo_blue.png" alt="ShortLoom Logo" width="84" />

# ShortLoom

**End-to-End AI Short-Form Video Creation, Multi-Track NLE Studio, 3D Parallax B-Roll, Thumbnail Studio & Viral Trend Intelligence Platform**

[![Frontend](https://img.shields.io/badge/Frontend-React%2019%20%2B%20Vite%20%2B%20Tailwind-2563EB?style=flat-square)](frontend/package.json)
[![Backend](https://img.shields.io/badge/Backend-Flask%20%2B%20OpenCV%20%2B%20FFmpeg-0EA5E9?style=flat-square)](backend/server.py)
[![3D & Depth](https://img.shields.io/badge/3D%20%26%20Depth-Three.js%20%2B%20Depth--Anything--V2-38BDF8?style=flat-square)](PROJECT_END_TO_END.md)
[![AI + Trends](https://img.shields.io/badge/AI%20%2B%20Trends-Gemini%20%2F%20Gemma%20%2B%20Apify-10B981?style=flat-square)](PROJECT_END_TO_END.md)

[Architecture](#-system-architecture) • [Core Capabilities](#-end-to-end-product-capabilities) • [AI & Offline Engines](#-ai-models-offline-cv--scraping-stack) • [API Reference](#-backend-rest-api-summary) • [Quick Start](#-quick-start-local-setup)

</div>

---

## Overview

**ShortLoom** turns long-form videos, raw recordings, or YouTube URLs into publish-ready **YouTube Shorts, Instagram Reels, and TikTok** clips—eliminating tool fragmentation across clippers, captioners, video editors, thumbnail designers, background removers, voice tools, and metadata writers.

Instead of blindly slicing videos into rigid fixed-time intervals, ShortLoom inspects faces, motion, scene cuts, and speech pauses to isolate high-engagement moments, opens them in a CapCut-inspired multi-track studio editor, and pairs them with a standalone **Dark Obsidian A–Z Thumbnail Studio**, offline **Background Remover**, **Voice Changer / TTS Templates**, **180° Neural 3D Frame B-Roll**, and live **Gemini + Apify** trend intelligence.

For full implementation details, see [PROJECT_END_TO_END.md](PROJECT_END_TO_END.md).

---

## Why ShortLoom Exists

| Creator Bottleneck Before | How ShortLoom Solves It |
| :--- | :--- |
| **Dumb Time-Interval Slicing** cuts mid-sentence or misses peak action. | **`VideoAnalyzer`** combines face detection, optical-flow motion weights by category, `PySceneDetect` shot cuts, and `Vosk` speech pauses to extract natural **15–55s** highlights. |
| **5+ Disconnected Apps** (downloader → clipper → captioner → NLE → thumbnail maker → AI writer). | Single unified workflow from URL/upload to Studio NLE edit, cover design, and viral metadata export. |
| **Missing Studio B-Roll** when creators forget extra camera angles. | **3D Frame Studio** & **Custom Depth (Three.js)** transform any video frame or photo into a 180° 5-layer depth-inpainted parallax video without hallucinating fake rooms. |
| **Broken Vertical Crops on Podcasts/Interviews.** | **Two-Face Split-Screen (`9:16`)** stacks left/right speakers top-and-bottom; **Dynamic Face Tracking** smoothly follows speaker motion. |
| **Blank-Canvas Paralysis for New Creators.** | **8 Built-In Creator Templates** feature interactive **Demo** video previews, 4-step UI guides, and non-destructive 1-click **Use** insertion on the timeline. |
| **Generic AI Titles & Opaque Quota Errors.** | **Gemini / Gemma + Apify** fuses your video summary paragraph, Vosk transcript, live scraped niche hooks/hashtags, and optional competitor reference URLs while showing exact `RPM / TPM / RPD` quotas per model. |
| **Offline-First Utilities Needed.** | Thumbnail Studio, Hybrid Background Removal, Object Inpaint, Super Sharp/HDR, and 7 Voice Changer/TTS Templates run locally with zero cloud AI fees. |

---

## System Architecture

```mermaid
flowchart LR
  UI["React 19 + Vite + Tailwind + Three.js Frontend"] -->|JWT Auth + REST/JSON| API["Flask API Server (backend/server.py)"]
  API --> DB["SQLite (shortloom_users.db)"]
  API --> FS["Asset & Sidecar Store (uploads/, static/clips, music, sfx, overlays)"]
  API --> CV["OpenCV + face_recognition + PySceneDetect + SciPy"]
  API --> STT["Vosk Offline Speech Recognition (EN)"]
  API --> DEPTH["Depth-Anything-V2 (CUDA/CPU) + PyTorch grid_sample"]
  API --> FFMPEG["FFmpeg Multi-Pass Compositor & Audio Mixer"]
  API -->|Live Niche & Reference Scrape| APIFY["Apify Actors API + SQLite trend_cache"]
  API -->|Viral Hooks & Metadata| GEMINI["Google Gemini / Gemma Cascade API"]
```

### Key Architectural Patterns
- **Async Background Jobs (`/upload`, `/youtube-upload`):** Immediately return `202 Accepted` with a `job_id`, while the frontend polls `/job-status/<job_id>` for live stage progress (`downloading` → `cropping` → `analyzing` → `clipping` → `metadata` → `completed`).
- **Non-Destructive Sidecar Projects:** Each clip preserves an immutable `base_filename`, a mutable `rendered_filename`, and a `<base>_proj.json` sidecar storing timeline cuts, transitions, caption styles, overlays, audio segments, depth settings, and retention bars.
- **Cross-Tab Live Sync:** Editing opens in a dedicated Studio tab (`/?editor=1&clip=...`) preceded by the ShortLoom animated logo intro (`/static/branding/logo-animation.mp4`) and syncs saved renders back via `BroadcastChannel('shortloom_editor')`.

---

## End-to-End Product Capabilities

### 1. Auth, Quotas & Demo Access
- Split-screen authentication ([`AuthSplitScreen.tsx`](frontend/src/components/AuthSplitScreen.tsx)) with JWT `HS256` access + auto-refresh tokens, 6-digit password reset flow, Free (`50` clips) / Pro (`1000` clips) quotas, per-IP rate limiting, and **1-Click Demo Login** (`/demo-login`).

### 2. Content-Aware Clip Ingestion & Extraction
- Local video uploads up to **500 MB** (`.mp4`, `.avi`, `.mov`, `.mkv`, `.wmv`, `.flv`) and multi-client `yt_dlp` **YouTube URL** import.
- Pre-processing configuration for emotion filter (`Happy`, `Funny`, `Emotional`), aspect ratio (`9:16`, `16:9`, `1:1`), quality (`720p`, `1080p`, `4K`), **Two-Face Split-Screen**, offline **Vosk English Captions**, content category, target platform, **"What Does This Video Cover?"** context, **Gemini/Gemma model picker**, live **Apify trends** toggle, and optional **Reference / Competitor URL**.

### 3. Multi-Track Studio NLE Editor ([`ClipEditorWindow.tsx`](frontend/src/components/ClipEditorWindow.tsx))
- **Multi-Track Timeline:** Resizable tracks (`Overlays`, `Captions`, `Main Track`, `Audio`) with horizontal clip dragging, snap-to-playhead splitting (`Ctrl+B`), merging (`Ctrl+M`), deletion (`Delete`), undo/redo (`Ctrl+Z` / `Ctrl+Y`), and playback (`Space`).
- **Captions & Script:** Offline Vosk word-timed `.vtt`/`.ass` generation, inline cue editing, text-based cutting (delete video by deleting transcript segments), 4 caption presets (`Classic`, `Bold Pop`, `Karaoke` word highlight, `Box Pill`), draggable canvas positioning, and **Saved Brand Kits**.
- **Creator Framing & Retention Tools:** Dynamic Face-Tracking Auto-Reframe, Cover vs. Blur-Fill (`_build_blur_fill_filter`), Dead Air Silence Removal (`silencedetect`), Retention Auto-Zoom Punch-Ins, Top Hook Banner, Completion Progress Bar, and Audio Waveform Visualizer (`showwaves`).
- **Audio Studio:** Master clip volume, **1-Click Voice Studio Enhance** (`highpass=f=85` + `acompressor` + `-14 LUFS loudnorm`), **Auto-Duck Music** (`sidechaincompress`), custom audio track upload with per-clip Fade In/Out, and a built-in **6-SFX synthesized WAV pack** (`Fast Whoosh`, `Bubble Pop`, `Tension Riser`, `Sparkle Ding`, `Camera Shutter`, `Sub Bass Hit`).
- **AI Depth Effects & 180° 3D B-Roll:**
  - **Studio Background Bokeh** & **Text Behind Person** powered by `Depth-Anything-V2` masks.
  - **3D Frame Studio ([`Frame3DModal.tsx`](frontend/src/components/Frame3DModal.tsx)):** Interactive mouse-tilt HTML5 parallax preview + Inferno depth map + 4 camera presets (`Studio Orbit`, `3D Push-In`, `Wide Curved Arc`, `Handheld Parallax`) rendered via CUDA/CPU PyTorch `grid_sample` + 5 Telea-inpainted depth layers.
  - **Custom Depth Studio ([`CustomDepthStudioModal.tsx`](frontend/src/components/CustomDepthStudioModal.tsx)):** Blender-inspired **Three.js** 3D viewport with camera keyframing (`locX/Y/Z`, `rotX/Y/Z`, `fov` mm, cosine easing) and 4 instant path templates.
- **Creator Template Library ([`TemplateLibraryModal.tsx`](frontend/src/components/TemplateLibraryModal.tsx)):** 8 ready-made templates with live **Demo** previews and non-destructive **Use** insertion.
- **Library & Batch Export Queue:** Persist all clips, switch A/B titles inline, rename & download cleanly via [`DownloadModal.tsx`](frontend/src/components/DownloadModal.tsx), or batch re-render multiple Library clips sequentially.

### 4. Standalone A–Z Creator Tools Hub ([`ToolsHubPage.tsx`](frontend/src/components/ToolsHubPage.tsx))
Accessible directly inside the app via **Tools session**:

1. **Dark Obsidian ShortLoom Thumbnail Studio ([`ThumbnailStudioTool.tsx`](frontend/src/components/ThumbnailStudioTool.tsx)):**
   - Opens fullscreen in-tab with zero outer scrollbars and 10 integrated studio views in an electric-blue obsidian UI:
     - **Canvas & Size:** Quick Templates (`Keep photo` preservation), platform presets (`YouTube 1280×720`, `Shorts/Reels 1080×1920`, `Podcast 1400×1400`, `Twitter/X 1600×900`), custom locked dimensions, transparent toggle, Rule-of-Thirds grid, YouTube `08:42` safe-area overlay, center snapping, and pixel rulers.
     - **Text Overlay:** Visual A–Z font library (`Anton`, `Bebas Neue`, `Inter Bold`, `Montserrat Black`, `Oswald`, `Plus Jakarta Sans`, `Impact`, `Audiowide`, `Saira Stencil One`), 2×2 text style presets, letter spacing, line height, transforms, **Curved Arc Text**, multi-stop text gradients, 3D extrusion, outer glow, stroke, and drop shadow controls.
     - **Image & Media + Background Editor:** Interactive drag/8-handle resize/rotate bounding boxes, `Uploads | Stock | Studio Gen`, shape masks (`circle`, `square`, `triangle`, `star`, `rounded`), multi-stop gradient builder, procedural dark studio textures (`bokeh`, `grid`, `grunge`, `noise`), OpenCV `HDR`, `Super Sharp`, `Denoise`, `2x/4x Scale`, and Object Erase inpainting.
     - **Elements, Effects & Layers:** Searchable shapes (`hexagon`, `curved_arrow`, badges `NEW`, `VS`, `2026`, `TOP 5`, `100%`, `FREE`), 2×3 LUT/FX presets, Blend Modes, layer grouping (`Group: Headline Block`), visibility/lock switches.
     - **Local Smart Optimizer + Export Modal ([`ThumbnailExportModal.tsx`](frontend/src/components/ThumbnailExportModal.tsx)):** Real-time **CTR & Readability Score** gauge, Desktop/Mobile/Dark Mode feed previews, **PNG / JPG / WEBP / PDF** export ([`pdfExport.ts`](frontend/src/utils/pdfExport.ts)), clipboard PNG copy, and live YouTube **< 2 MB** byte-size validation.
2. **Background Remover ([`BackgroundRemoverTool.tsx`](frontend/src/components/BackgroundRemoverTool.tsx)):**
   - Offline **Hybrid Depth Matte + GrabCut** or **Chroma Key**, Undo/Redo brush refinement (Keep/Remove strokes), transparent PNG output, or solid/blur backdrop replacement + sticker border stroke.
3. **Voice Changer & Offline TTS Templates ([`VoiceTemplateTool.tsx`](frontend/src/components/VoiceTemplateTool.tsx)):**
   - Zero cloud AI: upload audio **or** record live via browser mic **or** type script for offline Windows SAPI5 TTS, then transform into **7 creator voice templates** (`Podcast Deep`, `Trailer Epic`, `Bright Narrator`, `Studio Clean`, `Crisp Documentary`, `Fast Energetic`, `Warm Chill`) with direct drop onto Studio audio or Main Track replacement.

---

## AI Models, Offline CV & Scraping Stack

- **Gemini + Gemma Cascade (`GEMINI_API_KEY`):**
  - Default **`auto`** cascade: `gemini-3.5-flash-lite` (`15 RPM | 500 RPD`) → `gemini-3.1-flash-lite` (`15 RPM | 500 RPD`) → `gemma-4-31b-it` (`30 RPM | 14.4K RPD`) → `gemma-4-26b-a4b-it` (`30 RPM | 14.4K RPD`) → `gemini-2.5-flash-lite` (`10 RPM | 20 RPD`), plus optional `gemini-3-flash-preview` (`5 RPM | 20 RPD`) and offline/HF fallbacks.
- **Apify Live Trends & Reference Matching (`APIFY_API_TOKEN`):**
  - Scrapes live YouTube Shorts (`streamers~youtube-scraper`), TikTok (`clockworks~tiktok-hashtag-scraper`), and Instagram Reels (`apify~instagram-hashtag-scraper`) cached in SQLite (`trend_cache` — 6h niche / 12h reference) with `yt_dlp` & Google Autocomplete fallbacks.
- **Local Vision, Audio & Depth Engines:**
  - `Depth-Anything-V2` (`Base` / `Small` local HF cache, CUDA/CPU) + OpenCV structural fallback
  - `Vosk` (`vosk-model-small-en-us-0.15`), `spaCy` (`en_core_web_sm`), `PySceneDetect`, `face_recognition`, `OpenCV` (`Telea` inpaint, `Haar`, `PyrLK`), `PyTorch`, `MoviePy`, and `FFmpeg`.

---

## Backend REST API Summary

- **Auth & Plans:** `/register`, `/login`, `/demo-login`, `/refresh-token`, `/forgot-password`, `/reset-password`, `/auth/me`, `/upgrade-plan`, `/health`
- **Ingestion & Clips:** `/upload`, `/youtube-upload`, `/job-status/<job_id>`, `/my-clips`, `/clips/<clip_id>`, `/clips/<clip_id>/metadata`
- **Studio NLE & Rendering:** `/clip-project/<filename>`, `/transcribe-clip`, `/render-clip`, `/upload-bg-music`, `/sfx-library`, `/upload-overlay`, `/create-freeze-frame`, `/detect-silences`, `/templates/<template_id>/asset`, `/brand-kits`
- **Depth & 3D Frame:** `/estimate-depth-map`, `/estimate-depth-mask`, `/generate-3d-frame`
- **Thumbnails, Cutouts & Voice Tools:** `/generate-thumbnail`, `/save-thumbnail-image`, `/remove-background`, `/inpaint-object`, `/enhance-image`, `/voice-templates`, `/voice-system-voices`, `/convert-voice`
- **AI & Live Trends:** `/ai-models`, `/trends/live`, `/generate-metadata`

---

## Quick Start (Local Setup)

### 1. Environment Variables (`backend/.env`)
Create `backend/.env` with your keys (never commit this file):
```env
GEMINI_API_KEY=your_google_ai_studio_key
APIFY_API_TOKEN=your_apify_token
JWT_SECRET_KEY=your_jwt_secret
HUGGING_FACE_API_KEY=optional_fallback_key
```

### 2. Backend (`http://localhost:5000`)
See [DEPLOYMENT.md](DEPLOYMENT.md) for Python virtualenv, `requirements.txt`, `en_core_web_sm`, and `vosk-model-small-en-us-0.15` setup, then run:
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
Open **`http://localhost:5173`** in your browser (or use **Demo Login** for instant access).
