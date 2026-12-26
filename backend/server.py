#!/usr/bin/env python3
"""
ShortLoom Backend - AI-Powered Video Shorts Generator
Detects faces, motion, and energy to create viral-ready short clips
"""

import os
import sys
import math
import cv2
import numpy as np
from flask import Flask, request, jsonify, send_from_directory, g
from flask_cors import CORS
from werkzeug.utils import secure_filename
from moviepy.editor import VideoFileClip, ImageClip, CompositeVideoClip
import tempfile
import shutil
from datetime import datetime, timedelta, timezone
try:
    from zoneinfo import ZoneInfo
    IST_TZ = ZoneInfo("Asia/Kolkata")
except Exception:
    IST_TZ = timezone(timedelta(hours=5, minutes=30))
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from vosk import Model, KaldiRecognizer
import wave
import json
import yt_dlp
import uuid
import re
from scenedetect import VideoManager, SceneManager
from scenedetect.detectors import ContentDetector
import spacy
import sqlite3
import subprocess
import hmac
import hashlib
import secrets
import csv
import io
from collections import Counter, defaultdict
import imageio_ffmpeg
from support_xlsx import build_support_xlsx_bytes, build_waitlist_xlsx_bytes
from media_guard import MAX_CAPTION_DURATION_SEC, validate_uploaded_media_file

from werkzeug.security import generate_password_hash, check_password_hash
# JWT imports
import jwt
from functools import wraps

# New imports for AI functionality
import requests
from dotenv import load_dotenv
from googletrans import Translator
from captions_engine import (
    SUPPORTED_CAPTION_LANGUAGES,
    analyze_and_transcribe_audio,
    burn_captions_video,
    compute_export_dimensions,
    normalize_cue_timings,
    translate_cues,
    transliterate_cues_phonetic,
    write_captions_ass,
    write_captions_srt,
    write_captions_txt,
    write_captions_vtt,
)

# --- Step 2: Load environment variables right after imports ---
load_dotenv()
HUGGING_FACE_API_KEY = os.getenv("HUGGING_FACE_API_KEY")
API_URL = "https://router.huggingface.co/hf-inference/models/mistralai/Mistral-7B-Instruct-v0.2"
GEMINI_API_KEY = (os.getenv("GEMINI_API_KEY") or "").strip()
APIFY_API_TOKEN = (os.getenv("APIFY_API_TOKEN") or "").strip()

AI_MODEL_CATALOG = [
    {
        "id": "auto",
        "label": "Auto Quota Cascade (Recommended)",
        "provider": "gemini",
        "rpm": 30,
        "tpm": "250K",
        "rpd": "15,400+",
        "tier": "Free Cascade",
        "description": "Tries Gemini 3.5 Flash Lite -> 3.1 Flash Lite -> Gemma 4 31B -> Gemma 4 26B automatically on 429.",
    },
    {
        "id": "gemini-3.5-flash-lite",
        "label": "Gemini 3.5 Flash Lite",
        "provider": "gemini",
        "rpm": 15,
        "tpm": "250K",
        "rpd": "500",
        "tier": "Free Fast",
        "description": "Best speed + JSON reliability (15 RPM | 250K TPM | 500 RPD free).",
    },
    {
        "id": "gemini-3.1-flash-lite",
        "label": "Gemini 3.1 Flash Lite",
        "provider": "gemini",
        "rpm": 15,
        "tpm": "250K",
        "rpd": "500",
        "tier": "Free Fast",
        "description": "High-quota fast backup (15 RPM | 250K TPM | 500 RPD free).",
    },
    {
        "id": "gemma-4-31b-it",
        "label": "Gemma 4 31B",
        "provider": "gemma",
        "rpm": 30,
        "tpm": "16K",
        "rpd": "14.4K",
        "tier": "Free Bulk",
        "description": "Massive daily quota, slower reasoning (30 RPM | 16K TPM | 14.4K RPD free).",
    },
    {
        "id": "gemma-4-26b-a4b-it",
        "label": "Gemma 4 26B",
        "provider": "gemma",
        "rpm": 30,
        "tpm": "16K",
        "rpd": "14.4K",
        "tier": "Free Bulk",
        "description": "Massive daily quota MoE model (30 RPM | 16K TPM | 14.4K RPD free).",
    },
    {
        "id": "gemini-3-flash-preview",
        "label": "Gemini 3 Flash",
        "provider": "gemini",
        "rpm": 5,
        "tpm": "250K",
        "rpd": "20",
        "tier": "Free Low-Cap",
        "description": "Flagship quality, strict daily cap (5 RPM | 250K TPM | 20 RPD free).",
    },
    {
        "id": "gemini-2.5-flash-lite",
        "label": "Gemini 2.5 Flash Lite",
        "provider": "gemini",
        "rpm": 10,
        "tpm": "250K",
        "rpd": "20",
        "tier": "Free Low-Cap",
        "description": "Legacy lite fallback (10 RPM | 250K TPM | 20 RPD free).",
    },
]
GEMINI_CASCADE_ORDER = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemma-4-31b-it",
    "gemma-4-26b-a4b-it",
    "gemini-2.5-flash-lite",
]

# Lazy-loaded models
_whisper_model = None
_text_gen = None
_vosk_model = None
_vosk_lock = threading.Lock()
translator = Translator()


def _get_ffmpeg_location():
    """Return path to bundled imageio-ffmpeg binary if system ffmpeg is unavailable."""
    if shutil.which("ffmpeg"):
        return None
    try:
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return None


# --- Step 3: Initialize the Flask App ---

app = Flask(__name__)
_raw_origins = (os.getenv("ALLOWED_ORIGINS") or "").strip()
_cors_origins = (
    [o.strip() for o in _raw_origins.split(",") if o.strip()]
    if _raw_origins
    else ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:3000"]
)
CORS(
    app,
    origins=_cors_origins,
    supports_credentials=True,
    allow_headers=["Content-Type", "Authorization", "X-Private-Token", "Idempotency-Key"],
    expose_headers=["Authorization"],
)  # Enable CORS for frontend communication

# Secret key for JWT (supports either SECRET_KEY or JWT_SECRET_KEY)
app.config['SECRET_KEY'] = os.getenv('SECRET_KEY') or os.getenv('JWT_SECRET_KEY') or 'shortloom_dev_secret_change_in_prod'
PRIVATE_WORKSPACE_PASSWORD_HASH = (os.getenv('PRIVATE_WORKSPACE_PASSWORD_HASH') or '').strip()
PRIVATE_WORKSPACE_PASSWORD_ENV = (os.getenv('PRIVATE_WORKSPACE_PASSWORD') or '').strip()
PRIVATE_SESSION_EXPIRY = 60 * 60 * 4  # 4 hours
PRIVATE_COOKIE_NAME = 'eh_private_session'


def _verify_private_workspace_password(candidate):
    if not candidate:
        return False
    if PRIVATE_WORKSPACE_PASSWORD_HASH:
        try:
            return check_password_hash(PRIVATE_WORKSPACE_PASSWORD_HASH, candidate)
        except Exception:
            return False
    if PRIVATE_WORKSPACE_PASSWORD_ENV:
        return hmac.compare_digest(candidate.encode('utf-8'), PRIVATE_WORKSPACE_PASSWORD_ENV.encode('utf-8'))
    return False


def _is_private_workspace_authorized():
    priv_token = (request.headers.get('X-Private-Token') or '').strip()
    if not priv_token:
        priv_token = (request.cookies.get(PRIVATE_COOKIE_NAME) or '').strip()
    if not priv_token:
        return False
    try:
        data = jwt.decode(priv_token, app.config['SECRET_KEY'], algorithms=["HS256"])
        return bool(
            data.get('token_type') == 'private_access'
            and data.get('private_workspace') is True
        )
    except Exception:
        return False


def private_workspace_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if not _is_private_workspace_authorized():
            return jsonify({
                'error': 'Private workspace authorization required. Restricted tools are not publicly accessible.',
                'private_required': True,
            }), 403
        return f(*args, **kwargs)
    return decorated


ACCESS_COOKIE_NAME = 'eh_access_session'
MEDIA_TOKEN_EXPIRY = 60 * 30  # 30 minutes


def _resolve_authenticated_user(conn, email_raw: str, expected_user_id: str = None):
    """Fetch authoritative user row from SQLite by email; returns sqlite3.Row or None."""
    email_key = (email_raw or '').strip().lower()
    if not email_key:
        return None
    row = conn.execute(
        """
        SELECT id, user_id, email, full_name, plan, clips_generated,
               account_status, email_verified, email_verified_at,
               created_at, last_login_at, last_activity_at,
               COALESCE(token_version, 1) AS token_version
        FROM users
        WHERE LOWER(TRIM(email)) = ?
        LIMIT 1
        """,
        (email_key,),
    ).fetchone()
    if not row:
        return None
    if expected_user_id and row['user_id'] and row['user_id'] != expected_user_id:
        return None
    return row


def _attach_access_cookie(response, access_token: str):
    """Attach HttpOnly access session cookie so authenticated HTML media elements can authorize same-site."""
    is_https = bool(request.is_secure or os.getenv('COOKIE_SECURE', '').lower() == 'true')
    response.set_cookie(
        ACCESS_COOKIE_NAME,
        access_token,
        max_age=ACCESS_TOKEN_EXPIRY,
        httponly=True,
        samesite='None' if is_https else 'Lax',
        secure=is_https,
        path='/',
    )
    return response


def _clear_access_cookie(response):
    is_https = bool(request.is_secure or os.getenv('COOKIE_SECURE', '').lower() == 'true')
    response.set_cookie(
        ACCESS_COOKIE_NAME,
        '',
        max_age=0,
        expires=0,
        httponly=True,
        samesite='None' if is_https else 'Lax',
        secure=is_https,
        path='/',
    )
    return response


def _generate_media_token(email: str, user_id: str, filename: str, parent_jti: str = '', token_version: int = 1) -> str:
    """Mint short-lived, single-asset, session-bound JWT for authenticated media playback/thumbnails."""
    now_ts = datetime.now(timezone.utc).timestamp()
    payload = {
        'email': (email or '').strip().lower(),
        'user_id': user_id or '',
        'filename': filename,
        'parent_jti': parent_jti or '',
        'tv': int(token_version or 1),
        'token_type': 'media_asset',
        'jti': uuid.uuid4().hex,
        'iat': now_ts,
        'exp': now_ts + MEDIA_TOKEN_EXPIRY,
    }
    return jwt.encode(payload, app.config['SECRET_KEY'], algorithm="HS256")


def _touch_user_activity(conn, email_key: str, current_last_activity: str = None, min_interval_sec: int = 0):
    """Update users.last_activity_at cleanly using UTC ISO timestamps."""
    now_dt = datetime.now(timezone.utc)
    now_iso = now_dt.strftime('%Y-%m-%dT%H:%M:%SZ')
    if min_interval_sec > 0 and current_last_activity:
        try:
            prev_dt = _parse_utc_timestamp(current_last_activity)
            if (now_dt - prev_dt).total_seconds() < min_interval_sec:
                return
        except Exception:
            pass
    try:
        conn.execute(
            "UPDATE users SET last_activity_at = ? WHERE LOWER(TRIM(email)) = ?",
            (now_iso, email_key),
        )
        conn.commit()
    except Exception:
        pass


def _verify_request_token_and_user(conn, token: str, expected_filename: str = None):
    """
    Validate an access JWT or single-asset media_asset JWT against revoked_tokens,
    user existence, token_version, and account suspension.
    Returns (user_row, payload, error_tuple_or_None).
    """
    if not token:
        return None, None, (jsonify({'error': 'Token is missing!'}), 401)
    try:
        data = jwt.decode(token, app.config['SECRET_KEY'], algorithms=["HS256"])
    except Exception:
        return None, None, (jsonify({'error': 'Token is invalid!'}), 401)

    tok_type = data.get('token_type')
    if expected_filename is None:
        if tok_type != 'access':
            return None, None, (jsonify({'error': 'Invalid token type for API access!'}), 401)
    else:
        if tok_type not in ('access', 'media_asset'):
            return None, None, (jsonify({'error': 'Invalid token type for media access!'}), 401)
        if tok_type == 'media_asset' and data.get('filename') != expected_filename:
            return None, None, (jsonify({'error': 'Media token is not valid for this file.', 'code': 'FORBIDDEN_ASSET'}), 403)

    token_jti = (data.get('jti') or '').strip() or None
    parent_jti = (data.get('parent_jti') or '').strip() or None
    for check_jti in (token_jti, parent_jti):
        if check_jti:
            rev = conn.execute("SELECT 1 FROM revoked_tokens WHERE jti = ? LIMIT 1", (check_jti,)).fetchone()
            if rev:
                return None, None, (jsonify({
                    'error': 'Session has been logged out. Please sign in again.',
                    'code': 'SESSION_REVOKED',
                }), 401)

    token_email = (data.get('email') or '').strip().lower()
    token_uid = (data.get('user_id') or '').strip() or None
    user_row = _resolve_authenticated_user(conn, token_email, expected_user_id=token_uid)
    if not user_row:
        return None, None, (jsonify({'error': 'Authenticated account no longer exists.'}), 401)

    if data.get('tv') is not None and int(data.get('tv') or 1) != int(user_row['token_version'] or 1):
        return None, None, (jsonify({
            'error': 'Session invalidated after credential change. Please sign in again.',
            'code': 'SESSION_REVOKED',
        }), 401)

    acct_status = (user_row['account_status'] or 'Active').strip()
    if acct_status.lower() == 'suspended':
        return None, None, (jsonify({
            'error': 'Your account has been suspended. Please contact support.',
            'code': 'ACCOUNT_SUSPENDED',
        }), 403)

    return user_row, data, None


def token_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        token = None
        if 'Authorization' in request.headers:
            auth_header = request.headers['Authorization']
            if auth_header.startswith('Bearer '):
                token = auth_header.split(' ', 1)[1].strip()
        if not token:
            return jsonify({'error': 'Token is missing!'}), 401

        conn = None
        try:
            conn = get_db_connection()
            user_row, data, err = _verify_request_token_and_user(conn, token)
            if err is not None:
                return err

            canonical_email = user_row['email']
            g.current_user_id = user_row['user_id']
            g.current_user_email = canonical_email
            g.current_user_status = (user_row['account_status'] or 'Active').strip()
            g.current_token_version = int(user_row['token_version'] or 1)
            g.current_token_jti = (data.get('jti') or '').strip() or None
            g.current_token_exp = data.get('exp')

            is_poll = request.path.startswith('/job-status/')
            _touch_user_activity(
                conn,
                canonical_email.lower(),
                current_last_activity=user_row['last_activity_at'],
                min_interval_sec=15 if is_poll else 0,
            )
        finally:
            if conn:
                conn.close()

        return f(canonical_email, *args, **kwargs)
    return decorated

# Configuration
UPLOAD_FOLDER = 'uploads'
STATIC_FOLDER = 'static/clips'
MUSIC_FOLDER = 'static/music'
SFX_FOLDER = 'static/sfx'
OVERLAY_FOLDER = 'static/overlays'
CAPTIONS_FOLDER = 'static/captions_tool'
SUPPORT_FOLDER = 'static/support_attachments'
ALLOWED_EXTENSIONS = {'mp4', 'avi', 'mov', 'mkv', 'wmv', 'flv', 'webm'}
ALLOWED_AUDIO_EXTENSIONS = {'mp3', 'wav', 'm4a', 'aac', 'ogg'}
ALLOWED_OVERLAY_EXTENSIONS = {'png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'mov', 'webm'}
ALLOWED_SUPPORT_ATTACHMENT_EXTENSIONS = {'png', 'jpg', 'jpeg', 'webp', 'gif', 'pdf', 'txt', 'log', 'json', 'mp4', 'mov', 'webm'}
MAX_SUPPORT_ATTACHMENT_BYTES = 15 * 1024 * 1024  # 15 MB
MAX_CONTENT_LENGTH = 500 * 1024 * 1024  # 500MB max file size

app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
app.config['MAX_CONTENT_LENGTH'] = MAX_CONTENT_LENGTH

# Ensure directories exist
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
os.makedirs(STATIC_FOLDER, exist_ok=True)
os.makedirs(MUSIC_FOLDER, exist_ok=True)
os.makedirs(SFX_FOLDER, exist_ok=True)
os.makedirs(OVERLAY_FOLDER, exist_ok=True)
os.makedirs(CAPTIONS_FOLDER, exist_ok=True)
os.makedirs(SUPPORT_FOLDER, exist_ok=True)

_SFX_CATALOG = [
    {"id": "whoosh", "name": "Fast Whoosh", "category": "Transition", "filename": "whoosh.wav", "duration": 0.55},
    {"id": "pop", "name": "Bubble Pop", "category": "Text / UI", "filename": "pop.wav", "duration": 0.22},
    {"id": "riser", "name": "Tension Riser", "category": "Build-Up", "filename": "riser.wav", "duration": 1.35},
    {"id": "ding", "name": "Sparkle Ding", "category": "Highlight", "filename": "ding.wav", "duration": 0.70},
    {"id": "shutter", "name": "Camera Shutter", "category": "Freeze / Cut", "filename": "shutter.wav", "duration": 0.28},
    {"id": "bass_drop", "name": "Sub Bass Hit", "category": "Impact", "filename": "bass_drop.wav", "duration": 0.85},
]


def _write_wav_mono(path, samples, sr=44100):
    pcm = np.clip(samples * 32767.0, -32767, 32767).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def _ensure_sfx_pack():
    """Generate clean royalty-free WAV creator sound effects locally if missing."""
    sr = 44100
    rng = np.random.default_rng(42)
    for item in _SFX_CATALOG:
        out_p = os.path.join(SFX_FOLDER, item["filename"])
        if os.path.exists(out_p) and os.path.getsize(out_p) > 256:
            continue
        dur = item["duration"]
        n = int(sr * dur)
        t = np.linspace(0.0, dur, n, endpoint=False)
        sid = item["id"]
        if sid == "whoosh":
            noise = rng.normal(0.0, 1.0, n)
            env = np.sin(np.pi * (t / dur)) ** 1.6
            # Simple moving-average smoothing swept over time for warm air whoosh
            sig = np.convolve(noise, np.ones(18) / 18.0, mode="same") * env * 0.65
        elif sid == "pop":
            freq = 220.0 + 520.0 * np.exp(-t * 28.0)
            phase = 2.0 * np.pi * np.cumsum(freq) / sr
            env = np.exp(-t * 22.0) * np.minimum(1.0, t / 0.008)
            sig = np.sin(phase) * env * 0.8
        elif sid == "riser":
            freq = 120.0 * (2.0 ** (3.2 * (t / dur)))
            phase = 2.0 * np.pi * np.cumsum(freq) / sr
            env = (t / dur) ** 1.4 * (1.0 - np.maximum(0.0, (t - (dur - 0.08)) / 0.08))
            shimmer = rng.normal(0.0, 0.25, n) * (t / dur) ** 2.0
            sig = (0.6 * np.sin(phase) + shimmer) * env * 0.65
        elif sid == "ding":
            env = np.exp(-t * 5.2) * np.minimum(1.0, t / 0.005)
            sig = (0.65 * np.sin(2 * np.pi * 1318.5 * t) + 0.35 * np.sin(2 * np.pi * 2637.0 * t)) * env * 0.7
        elif sid == "shutter":
            click1 = np.exp(-((t - 0.03) / 0.012) ** 2) * rng.normal(0.0, 1.0, n)
            click2 = np.exp(-((t - 0.14) / 0.014) ** 2) * rng.normal(0.0, 0.9, n)
            body = np.sin(2 * np.pi * 420.0 * t) * (np.exp(-((t - 0.03) / 0.02) ** 2) + np.exp(-((t - 0.14) / 0.02) ** 2))
            sig = np.tanh((click1 + click2) * 0.7 + body * 0.4) * 0.7
        else:  # bass_drop
            freq = 140.0 * np.exp(-t * 6.5) + 44.0
            phase = 2.0 * np.pi * np.cumsum(freq) / sr
            env = np.exp(-t * 3.8) * np.minimum(1.0, t / 0.01)
            punch = np.sin(phase) * env
            sig = np.tanh(punch * 1.45) * 0.85
        _write_wav_mono(out_p, sig, sr=sr)


_ensure_sfx_pack()

# Simple thread-safe in-memory rate limiter
_rate_buckets = defaultdict(list)
_rate_lock = threading.Lock()


def rate_limit(max_calls=20, window_seconds=60):
    def decorator(f):
        @wraps(f)
        def wrapped(*args, **kwargs):
            client_ip = request.headers.get('X-Forwarded-For', request.remote_addr or 'local').split(',')[0].strip()
            key = f"{client_ip}:{request.endpoint}"
            now = time.time()
            with _rate_lock:
                calls = [t for t in _rate_buckets[key] if now - t < window_seconds]
                if len(calls) >= max_calls:
                    return jsonify({'error': 'Too many requests. Please wait a moment and try again.'}), 429
                calls.append(now)
                _rate_buckets[key] = calls
            return f(*args, **kwargs)
        return wrapped
    return decorator


# Load SpaCy model for NLP tasks
nlp = spacy.load("en_core_web_sm")


# --- User Management & Library: SQLite Setup ---
DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "shortloom_users.db")
FREE_DAY_ODD_QUOTA = 3   # Day 1, Day 3, Day 5... (1-indexed)
FREE_DAY_EVEN_QUOTA = 1  # Day 2, Day 4, Day 6...
PRO_DAILY_QUOTA = 1000
PLAN_QUOTAS = {"free": FREE_DAY_ODD_QUOTA, "pro": PRO_DAILY_QUOTA}


def get_db_connection():
    conn = sqlite3.connect(DB_PATH, timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout = 30000")
    return conn


def _is_pid_alive(pid) -> bool:
    """Safely check if a process ID is currently alive on Windows or POSIX without sending signals."""
    try:
        pid_int = int(pid or 0)
    except (TypeError, ValueError):
        return False
    if pid_int <= 0:
        return False
    if os.name == 'nt':
        try:
            import ctypes
            k32 = ctypes.windll.kernel32
            h = k32.OpenProcess(0x1000, False, pid_int)
            if not h:
                return False
            try:
                exit_code = ctypes.c_ulong()
                ok = k32.GetExitCodeProcess(h, ctypes.byref(exit_code))
                return bool(ok and exit_code.value == 259)  # STILL_ACTIVE
            finally:
                k32.CloseHandle(h)
        except Exception:
            return False
    try:
        os.kill(pid_int, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except Exception:
        return False


def _recover_interrupted_jobs_and_locks(conn, now_ts: float, now_iso: str, orphan_age_sec: int = 300) -> int:
    """
    Recover any 'queued' or 'processing' jobs whose worker PID has died (e.g. backend restart)
    or whose heartbeat is stale, releasing their quota reservations exactly once.
    """
    my_pid = os.getpid()
    for ul in conn.execute("SELECT user_email, worker_pid, heartbeat_at, expires_at FROM upload_locks").fetchall():
        wpid = int(ul['worker_pid'] or 0)
        if (
            float(ul['expires_at'] or 0) < now_ts
            or wpid == my_pid
            or (wpid > 0 and not _is_pid_alive(wpid))
            or (float(ul['heartbeat_at'] or 0) > 0 and float(ul['heartbeat_at']) < now_ts - 150)
        ):
            conn.execute("DELETE FROM upload_locks WHERE user_email = ?", (ul['user_email'],))

    recovered = 0
    rows = conn.execute(
        "SELECT job_id, worker_pid, heartbeat_at FROM video_jobs WHERE status IN ('queued', 'processing')"
    ).fetchall()
    for row in rows:
        wpid = int(row['worker_pid'] or 0)
        hb = float(row['heartbeat_at'] or 0)
        dead_worker = (wpid == 0) or (wpid == my_pid) or (not _is_pid_alive(wpid))
        stale_hb = hb > 0 and hb < (now_ts - orphan_age_sec)
        if dead_worker or stale_hb:
            jid = row['job_id']
            upd = conn.execute(
                """
                UPDATE video_jobs
                SET status = 'failed',
                    stage = 'failed',
                    stage_label = 'Interrupted by server restart',
                    error_message = COALESCE(error_message, 'Interrupted by server restart'),
                    completed_at = ?
                WHERE job_id = ? AND status IN ('queued', 'processing')
                """,
                (now_iso, jid),
            )
            if upd.rowcount > 0:
                conn.execute(
                    "UPDATE quota_reservations SET status = 'released', updated_at = ? WHERE job_id = ? AND status = 'reserved'",
                    (now_iso, jid),
                )
                recovered += 1
    return recovered


def init_db():
    conn = get_db_connection()
    try:
        try:
            conn.execute("PRAGMA journal_mode=WAL")
        except sqlite3.OperationalError:
            pass
        c = conn.cursor()
        c.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT UNIQUE,
                email TEXT UNIQUE NOT NULL,
                full_name TEXT DEFAULT '',
                password_hash TEXT NOT NULL,
                plan TEXT DEFAULT 'free',
                clips_generated INTEGER DEFAULT 0,
                account_status TEXT DEFAULT 'Active',
                email_verified INTEGER DEFAULT 0,
                email_verified_at TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                last_login_at TEXT,
                last_activity_at TEXT
            )
        """)
        existing_cols = {row[1] for row in c.execute("PRAGMA table_info(users)").fetchall()}
        if "user_id" not in existing_cols:
            c.execute("ALTER TABLE users ADD COLUMN user_id TEXT")
        if "full_name" not in existing_cols:
            c.execute("ALTER TABLE users ADD COLUMN full_name TEXT DEFAULT ''")
        if "plan" not in existing_cols:
            c.execute("ALTER TABLE users ADD COLUMN plan TEXT DEFAULT 'free'")
        if "clips_generated" not in existing_cols:
            c.execute("ALTER TABLE users ADD COLUMN clips_generated INTEGER DEFAULT 0")
        if "account_status" not in existing_cols:
            c.execute("ALTER TABLE users ADD COLUMN account_status TEXT DEFAULT 'Active'")
        if "email_verified" not in existing_cols:
            c.execute("ALTER TABLE users ADD COLUMN email_verified INTEGER DEFAULT 0")
        if "email_verified_at" not in existing_cols:
            c.execute("ALTER TABLE users ADD COLUMN email_verified_at TEXT")
        if "last_login_at" not in existing_cols:
            c.execute("ALTER TABLE users ADD COLUMN last_login_at TEXT")
        if "last_activity_at" not in existing_cols:
            c.execute("ALTER TABLE users ADD COLUMN last_activity_at TEXT")
        if "token_version" not in existing_cols:
            c.execute("ALTER TABLE users ADD COLUMN token_version INTEGER DEFAULT 1")

        # Non-destructive backfill for existing accounts (preserve id, email, password_hash, created_at, plan, clips_generated)
        missing_uid_rows = c.execute(
            "SELECT id FROM users WHERE user_id IS NULL OR TRIM(user_id) = ''"
        ).fetchall()
        for urow in missing_uid_rows:
            c.execute(
                "UPDATE users SET user_id = ? WHERE id = ?",
                (f"usr_{uuid.uuid4().hex[:12]}", urow['id']),
            )
        c.execute(
            "UPDATE users SET account_status = 'Active' WHERE account_status IS NULL OR TRIM(account_status) = ''"
        )
        c.execute(
            "UPDATE users SET email_verified = 0 WHERE email_verified IS NULL"
        )
        c.execute(
            "UPDATE users SET token_version = 1 WHERE token_version IS NULL OR token_version < 1"
        )
        c.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_user_id ON users(user_id)")
        try:
            c.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users(LOWER(TRIM(email)))")
        except sqlite3.IntegrityError:
            pass

        c.execute("""
            CREATE TABLE IF NOT EXISTS revoked_tokens (
                jti TEXT PRIMARY KEY,
                user_email TEXT,
                token_type TEXT,
                expires_at REAL NOT NULL,
                revoked_at TEXT NOT NULL
            )
        """)
        c.execute("CREATE INDEX IF NOT EXISTS idx_revoked_tokens_exp ON revoked_tokens(expires_at)")

        c.execute("""
            CREATE TABLE IF NOT EXISTS email_verifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_email TEXT NOT NULL,
                code_hash TEXT NOT NULL,
                expires_at REAL NOT NULL,
                verified INTEGER DEFAULT 0,
                failed_attempts INTEGER DEFAULT 0,
                created_at TEXT NOT NULL
            )
        """)
        ev_cols = {row[1] for row in c.execute("PRAGMA table_info(email_verifications)").fetchall()}
        if "failed_attempts" not in ev_cols:
            c.execute("ALTER TABLE email_verifications ADD COLUMN failed_attempts INTEGER DEFAULT 0")
        c.execute("CREATE INDEX IF NOT EXISTS idx_email_verif_user ON email_verifications(user_email, verified)")

        c.execute("""
            CREATE TABLE IF NOT EXISTS captions_assets (
                filename TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                user_email TEXT NOT NULL,
                file_size INTEGER DEFAULT 0,
                duration REAL DEFAULT 0,
                created_at TEXT NOT NULL
            )
        """)
        c.execute("CREATE INDEX IF NOT EXISTS idx_captions_assets_user ON captions_assets(user_email)")

        c.execute("""
            CREATE TABLE IF NOT EXISTS clips (
                id TEXT PRIMARY KEY,
                user_email TEXT NOT NULL,
                base_filename TEXT NOT NULL,
                rendered_filename TEXT NOT NULL,
                url TEXT NOT NULL,
                srt_url TEXT,
                thumbnail_url TEXT,
                title TEXT,
                description TEXT,
                hashtags_json TEXT,
                ai_meta_json TEXT,
                category TEXT DEFAULT 'general',
                platform TEXT DEFAULT 'tiktok',
                aspect_ratio TEXT DEFAULT '9:16',
                quality TEXT DEFAULT '1080p',
                emotion_filter TEXT DEFAULT 'all',
                duration REAL DEFAULT 0,
                score REAL DEFAULT 0,
                captions_added INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        c.execute("""
            CREATE TABLE IF NOT EXISTS trend_cache (
                cache_key TEXT PRIMARY KEY,
                platform TEXT NOT NULL,
                category TEXT NOT NULL,
                query TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                updated_at REAL NOT NULL
            )
        """)
        try:
            c.execute("ALTER TABLE clips ADD COLUMN ai_meta_json TEXT")
        except sqlite3.OperationalError:
            pass
        clip_cols = {row[1] for row in c.execute("PRAGMA table_info(clips)").fetchall()}
        if "thumbnail_url" not in clip_cols:
            c.execute("ALTER TABLE clips ADD COLUMN thumbnail_url TEXT")

        c.execute("""
            CREATE TABLE IF NOT EXISTS brand_kits (
                id TEXT PRIMARY KEY,
                user_email TEXT NOT NULL,
                name TEXT NOT NULL,
                config_json TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        c.execute("""
            CREATE TABLE IF NOT EXISTS password_resets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT NOT NULL,
                code TEXT NOT NULL,
                code_hash TEXT DEFAULT '',
                expires_at REAL NOT NULL,
                used INTEGER DEFAULT 0,
                failed_attempts INTEGER DEFAULT 0
            )
        """)
        pr_cols = {row[1] for row in c.execute("PRAGMA table_info(password_resets)").fetchall()}
        if "code_hash" not in pr_cols:
            c.execute("ALTER TABLE password_resets ADD COLUMN code_hash TEXT DEFAULT ''")
        if "failed_attempts" not in pr_cols:
            c.execute("ALTER TABLE password_resets ADD COLUMN failed_attempts INTEGER DEFAULT 0")

        c.execute("""
            CREATE TABLE IF NOT EXISTS pro_waitlist (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                waitlist_id TEXT UNIQUE NOT NULL,
                user_id TEXT,
                email TEXT NOT NULL,
                name TEXT DEFAULT '',
                requested_features TEXT DEFAULT '[]',
                feature_notes TEXT DEFAULT '',
                source TEXT NOT NULL DEFAULT 'account_modal',
                consent_given INTEGER NOT NULL DEFAULT 1,
                status TEXT NOT NULL DEFAULT 'Waiting',
                admin_notes TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)
        c.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_pro_waitlist_email_unique ON pro_waitlist(LOWER(TRIM(email)))")
        c.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_pro_waitlist_user_id_unique ON pro_waitlist(user_id) WHERE user_id IS NOT NULL AND TRIM(user_id) != ''"
        )
        c.execute("CREATE INDEX IF NOT EXISTS idx_pro_waitlist_status ON pro_waitlist(status)")
        c.execute("CREATE INDEX IF NOT EXISTS idx_pro_waitlist_created ON pro_waitlist(created_at)")

        c.execute("""
            CREATE TABLE IF NOT EXISTS support_tickets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ticket_id TEXT UNIQUE NOT NULL,
                user_email TEXT,
                name TEXT NOT NULL,
                email TEXT NOT NULL,
                category TEXT NOT NULL,
                subject TEXT NOT NULL,
                message TEXT NOT NULL,
                rating INTEGER,
                attachment_path TEXT,
                status TEXT NOT NULL DEFAULT 'New',
                internal_notes TEXT DEFAULT '',
                consent_given INTEGER NOT NULL DEFAULT 1,
                dedup_hash TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)
        c.execute("CREATE INDEX IF NOT EXISTS idx_support_tickets_tid ON support_tickets(ticket_id)")
        c.execute("CREATE INDEX IF NOT EXISTS idx_support_tickets_cat ON support_tickets(category)")
        c.execute("CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets(status)")
        c.execute("CREATE INDEX IF NOT EXISTS idx_support_tickets_created ON support_tickets(created_at)")
        c.execute("CREATE INDEX IF NOT EXISTS idx_support_tickets_dedup ON support_tickets(dedup_hash, created_at)")

        c.execute("""
            CREATE TABLE IF NOT EXISTS platform_ratings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                feedback_id TEXT UNIQUE NOT NULL,
                user_email TEXT,
                name TEXT,
                email TEXT,
                rating INTEGER NOT NULL,
                feedback_text TEXT DEFAULT '',
                source TEXT DEFAULT 'support_center',
                created_at TEXT NOT NULL
            )
        """)
        c.execute("CREATE INDEX IF NOT EXISTS idx_platform_ratings_created ON platform_ratings(created_at)")

        c.execute("""
            CREATE TABLE IF NOT EXISTS upload_locks (
                user_email TEXT PRIMARY KEY,
                lock_id TEXT NOT NULL,
                filename TEXT,
                worker_pid INTEGER DEFAULT 0,
                heartbeat_at REAL DEFAULT 0,
                started_at REAL NOT NULL,
                expires_at REAL NOT NULL
            )
        """)
        ul_cols = {row[1] for row in c.execute("PRAGMA table_info(upload_locks)").fetchall()}
        if "worker_pid" not in ul_cols:
            c.execute("ALTER TABLE upload_locks ADD COLUMN worker_pid INTEGER DEFAULT 0")
        if "heartbeat_at" not in ul_cols:
            c.execute("ALTER TABLE upload_locks ADD COLUMN heartbeat_at REAL DEFAULT 0")

        c.execute("""
            CREATE TABLE IF NOT EXISTS video_jobs (
                job_id TEXT PRIMARY KEY,
                user_email TEXT NOT NULL,
                source_filename TEXT,
                video_duration REAL DEFAULT 0,
                file_size INTEGER DEFAULT 0,
                status TEXT NOT NULL,
                progress INTEGER DEFAULT 0,
                stage TEXT DEFAULT '',
                stage_label TEXT DEFAULT '',
                error_message TEXT,
                idempotency_key TEXT,
                worker_pid INTEGER DEFAULT 0,
                heartbeat_at REAL DEFAULT 0,
                result_json TEXT,
                created_at TEXT NOT NULL,
                started_at TEXT,
                completed_at TEXT,
                processing_duration_sec REAL
            )
        """)
        vj_cols = {row[1] for row in c.execute("PRAGMA table_info(video_jobs)").fetchall()}
        if "user_id" not in vj_cols:
            c.execute("ALTER TABLE video_jobs ADD COLUMN user_id TEXT DEFAULT ''")
        if "idempotency_key" not in vj_cols:
            c.execute("ALTER TABLE video_jobs ADD COLUMN idempotency_key TEXT")
        if "worker_pid" not in vj_cols:
            c.execute("ALTER TABLE video_jobs ADD COLUMN worker_pid INTEGER DEFAULT 0")
        if "heartbeat_at" not in vj_cols:
            c.execute("ALTER TABLE video_jobs ADD COLUMN heartbeat_at REAL DEFAULT 0")
        if "result_json" not in vj_cols:
            c.execute("ALTER TABLE video_jobs ADD COLUMN result_json TEXT")

        c.execute("CREATE INDEX IF NOT EXISTS idx_video_jobs_user_status ON video_jobs(user_email, status)")
        c.execute("CREATE INDEX IF NOT EXISTS idx_video_jobs_user_id ON video_jobs(user_id)")
        c.execute("CREATE INDEX IF NOT EXISTS idx_video_jobs_created ON video_jobs(created_at)")

        c.execute("""
            CREATE TABLE IF NOT EXISTS quota_reservations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                reservation_id TEXT UNIQUE NOT NULL,
                job_id TEXT UNIQUE NOT NULL,
                user_email TEXT NOT NULL,
                quota_date_ist TEXT NOT NULL,
                idempotency_key TEXT,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)
        c.execute("CREATE INDEX IF NOT EXISTS idx_quota_res_user_date ON quota_reservations(user_email, quota_date_ist, status)")
        c.execute("CREATE INDEX IF NOT EXISTS idx_quota_res_idem ON quota_reservations(user_email, quota_date_ist, idempotency_key)")

        c.execute("""
            CREATE TABLE IF NOT EXISTS app_settings (
                setting_key TEXT PRIMARY KEY,
                setting_value TEXT NOT NULL,
                value_type TEXT NOT NULL DEFAULT 'string',
                description TEXT DEFAULT '',
                updated_at TEXT NOT NULL,
                updated_by TEXT DEFAULT ''
            )
        """)
        default_settings_now = datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ')
        for s_key, s_val, s_type, s_desc in (
            ('max_upload_duration_sec', str(int(MAX_CAPTION_DURATION_SEC)), 'number', 'Maximum allowed video duration in seconds (Locked launch policy: 90s)'),
            ('free_day_odd_quota', str(FREE_DAY_ODD_QUOTA), 'number', 'Free tier daily generation quota on Day 1, 3, 5... IST (Locked launch policy: 3)'),
            ('free_day_even_quota', str(FREE_DAY_EVEN_QUOTA), 'number', 'Free tier daily generation quota on Day 2, 4, 6... IST (Locked launch policy: 1)'),
            ('allow_cloud_asr', 'false', 'boolean', 'Allow optional cloud ASR audio fallback (false = zero-API-cost local Whisper)'),
            ('waitlist_enabled', 'true', 'boolean', 'Allow new Pro waitlist registrations'),
            ('support_enabled', 'true', 'boolean', 'Allow Support Center ticket and rating submissions'),
            ('job_timeout_sec', '600', 'number', 'Maximum execution timeout in seconds for background caption jobs (60-1800)'),
        ):
            c.execute(
                """
                INSERT OR IGNORE INTO app_settings (setting_key, setting_value, value_type, description, updated_at, updated_by)
                VALUES (?, ?, ?, ?, ?, 'system')
                """,
                (s_key, s_val, s_type, s_desc, default_settings_now),
            )

        # Multi-process & restart-safe recovery using PID liveness + heartbeat staleness
        now_ts = time.time()
        now_iso = datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ')
        _recover_interrupted_jobs_and_locks(conn, now_ts, now_iso, orphan_age_sec=300)
        conn.commit()
    finally:
        conn.close()

# Always initialize DB at startup
init_db()


@app.errorhandler(413)
def handle_request_entity_too_large(e):
    return jsonify({'error': f'Uploaded file exceeds maximum allowed size ({MAX_CONTENT_LENGTH // (1024 * 1024)} MB).'}), 413


def _acquire_upload_lock(user_email: str, filename: str, ttl_sec: int = 120):
    """Atomically reserve one active upload lock per account; returns lock_id or None."""
    email_key = (user_email or '').strip().lower()
    if not email_key:
        return None
    lock_id = uuid.uuid4().hex
    now = time.time()
    conn = None
    try:
        conn = get_db_connection()
        conn.execute("BEGIN IMMEDIATE")
        conn.execute("DELETE FROM upload_locks WHERE expires_at < ?", (now,))
        existing = conn.execute("SELECT lock_id FROM upload_locks WHERE user_email = ?", (email_key,)).fetchone()
        if existing:
            conn.rollback()
            return None
        conn.execute(
            """
            INSERT INTO upload_locks (user_email, lock_id, filename, worker_pid, heartbeat_at, started_at, expires_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (email_key, lock_id, (filename or '')[:200], os.getpid(), now, now, now + ttl_sec),
        )
        conn.commit()
        return lock_id
    except sqlite3.OperationalError:
        if conn:
            conn.rollback()
        return None
    finally:
        if conn:
            conn.close()


def _start_upload_lock_heartbeat(user_email: str, lock_id: str, ttl_sec: int = 120, interval_sec: int = 25):
    """Keep active upload lock alive during long slow uploads without dropping ownership."""
    stop_event = threading.Event()
    email_key = (user_email or '').strip().lower()

    def _beat():
        while not stop_event.wait(interval_sec):
            conn = None
            try:
                now = time.time()
                conn = get_db_connection()
                conn.execute(
                    "UPDATE upload_locks SET heartbeat_at = ?, expires_at = ? WHERE user_email = ? AND lock_id = ?",
                    (now, now + ttl_sec, email_key, lock_id),
                )
                conn.commit()
            except Exception:
                pass
            finally:
                if conn:
                    conn.close()

    threading.Thread(target=_beat, daemon=True).start()
    return stop_event


def _release_upload_lock(user_email: str, lock_id: str):
    if not user_email or not lock_id:
        return
    conn = None
    try:
        conn = get_db_connection()
        conn.execute("DELETE FROM upload_locks WHERE user_email = ? AND lock_id = ?", (user_email.strip().lower(), lock_id))
        conn.commit()
    except Exception:
        pass
    finally:
        if conn:
            conn.close()


def _parse_utc_timestamp(raw_ts) -> datetime:
    if isinstance(raw_ts, datetime):
        return raw_ts.replace(tzinfo=timezone.utc) if raw_ts.tzinfo is None else raw_ts.astimezone(timezone.utc)
    s = str(raw_ts or '').strip()
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%dT%H:%M:%S.%fZ", "%Y-%m-%d"):
        try:
            return datetime.strptime(s, fmt).replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
    except Exception:
        return datetime.now(timezone.utc)


def _compute_user_daily_quota(conn, user_email: str, now_utc: datetime = None) -> dict:
    """
    Compute exact Asia/Kolkata alternating daily quota anchored to account creation date:
    Day 1 (created day) = 3, Day 2 = 1, Day 3 = 3, Day 4 = 1, ...
    """
    email_key = (user_email or '').strip().lower()
    now_ref = (now_utc or datetime.now(timezone.utc)).astimezone(timezone.utc)
    now_ist = now_ref.astimezone(IST_TZ)
    today_ist = now_ist.date()

    row = conn.execute(
        "SELECT plan, clips_generated, created_at FROM users WHERE LOWER(email) = ?",
        (email_key,),
    ).fetchone()

    plan = (row["plan"] or "free").lower() if row else "free"
    total_lifetime = int(row["clips_generated"] or 0) if row else 0
    created_utc = _parse_utc_timestamp(row["created_at"] if row else now_ref)
    created_ist_date = created_utc.astimezone(IST_TZ).date()

    day_index = max(0, (today_ist - created_ist_date).days)
    day_number = day_index + 1

    if plan == "pro":
        daily_limit = PRO_DAILY_QUOTA
    else:
        daily_limit = FREE_DAY_ODD_QUOTA if (day_index % 2 == 0) else FREE_DAY_EVEN_QUOTA

    today_str = today_ist.isoformat()
    counts = conn.execute(
        """
        SELECT
            SUM(CASE WHEN status = 'consumed' THEN 1 ELSE 0 END) AS consumed_cnt,
            SUM(CASE WHEN status = 'reserved' THEN 1 ELSE 0 END) AS reserved_cnt
        FROM quota_reservations
        WHERE LOWER(user_email) = ? AND quota_date_ist = ?
        """,
        (email_key, today_str),
    ).fetchone()

    daily_consumed = int((counts["consumed_cnt"] if counts else 0) or 0)
    daily_reserved = int((counts["reserved_cnt"] if counts else 0) or 0)
    daily_used = daily_consumed + daily_reserved
    daily_remaining = max(0, daily_limit - daily_used)

    next_reset_dt = datetime.combine(today_ist + timedelta(days=1), datetime.min.time(), tzinfo=IST_TZ)
    return {
        "email": email_key,
        "plan": plan,
        "day_number": day_number,
        "day_index": day_index,
        "quota_date_ist": today_str,
        "created_date_ist": created_ist_date.isoformat(),
        "daily_limit": daily_limit,
        "daily_consumed": daily_consumed,
        "daily_reserved": daily_reserved,
        "daily_used": daily_used,
        "daily_remaining": daily_remaining,
        "next_reset_ist": next_reset_dt.isoformat(),
        "clips_generated": total_lifetime,
        "quota_limit": daily_limit,
        "allowed": daily_remaining > 0,
    }


def _reserve_generation_slot(
    job_id: str,
    user_email: str,
    source_filename: str,
    video_duration: float,
    file_size: int,
    idempotency_key: str = None,
    now_utc: datetime = None,
):
    """
    Atomically check idempotency, active-job concurrency lock, and alternating IST daily quota,
    creating both `video_jobs` and `quota_reservations` ('reserved') in one SQLite transaction.
    Returns (outcome, payload, message):
      outcome in {'reserved', 'idempotent_replay', 'concurrent_conflict', 'quota_exceeded', 'error'}
    """
    email_key = (user_email or '').strip().lower()
    now_ref = (now_utc or datetime.now(timezone.utc)).astimezone(timezone.utc)
    now_iso = now_ref.strftime('%Y-%m-%dT%H:%M:%SZ')
    today_ist_str = now_ref.astimezone(IST_TZ).date().isoformat()
    idem = (idempotency_key or '').strip()[:128] or None

    conn = None
    try:
        conn = get_db_connection()
        conn.execute("BEGIN IMMEDIATE")

        if idem:
            existing = conn.execute(
                """
                SELECT vj.job_id, vj.status, vj.progress, vj.stage, vj.stage_label, vj.result_json, qr.status AS res_status
                FROM quota_reservations qr
                JOIN video_jobs vj ON vj.job_id = qr.job_id
                WHERE LOWER(qr.user_email) = ?
                  AND qr.quota_date_ist = ?
                  AND qr.idempotency_key = ?
                  AND vj.status IN ('queued', 'processing', 'completed')
                ORDER BY qr.id DESC
                LIMIT 1
                """,
                (email_key, today_ist_str, idem),
            ).fetchone()
            if existing:
                conn.rollback()
                payload = {
                    "job_id": existing["job_id"],
                    "status": existing["status"],
                    "progress": existing["progress"],
                    "stage": existing["stage"],
                    "stage_label": existing["stage_label"],
                    "idempotent_replay": True,
                }
                if existing["result_json"]:
                    try:
                        payload["result"] = json.loads(existing["result_json"])
                    except Exception:
                        pass
                return "idempotent_replay", payload, None

        active = conn.execute(
            "SELECT job_id FROM video_jobs WHERE LOWER(user_email) = ? AND status IN ('queued', 'processing') LIMIT 1",
            (email_key,),
        ).fetchone()
        if active:
            conn.rollback()
            return (
                "concurrent_conflict",
                None,
                "Your previous video is still being processed. Please wait until it finishes before starting another generation.",
            )

        quota_info = _compute_user_daily_quota(conn, email_key, now_utc=now_ref)
        if quota_info["daily_remaining"] <= 0:
            conn.rollback()
            return (
                "quota_exceeded",
                quota_info,
                f"Daily generation limit reached ({quota_info['daily_used']}/{quota_info['daily_limit']} used today). Your quota resets at 12:00 AM IST.",
            )

        uid_row = conn.execute("SELECT user_id FROM users WHERE LOWER(TRIM(email)) = ? LIMIT 1", (email_key,)).fetchone()
        job_user_id = (uid_row['user_id'] if uid_row and uid_row['user_id'] else '')
        res_id = f"res_{uuid.uuid4().hex[:16]}"
        conn.execute(
            """
            INSERT INTO video_jobs (
                job_id, user_id, user_email, source_filename, video_duration, file_size,
                status, progress, stage, stage_label, idempotency_key, worker_pid, heartbeat_at, created_at, started_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'queued', 4, 'queued', 'Queued for caption worker...', ?, ?, ?, ?, ?)
            """,
            (
                job_id,
                job_user_id,
                email_key,
                (source_filename or '')[:240],
                float(video_duration or 0.0),
                int(file_size or 0),
                idem,
                os.getpid(),
                time.time(),
                now_iso,
                now_iso,
            ),
        )
        conn.execute(
            """
            INSERT INTO quota_reservations (
                reservation_id, job_id, user_email, quota_date_ist, idempotency_key, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 'reserved', ?, ?)
            """,
            (res_id, job_id, email_key, today_ist_str, idem, now_iso, now_iso),
        )
        conn.commit()
        return "reserved", quota_info, None
    except Exception as exc:
        if conn:
            conn.rollback()
        return "error", None, str(exc)
    finally:
        if conn:
            conn.close()


def _heartbeat_video_job_db(job_id: str, progress: int, stage: str, stage_label: str):
    conn = None
    try:
        conn = get_db_connection()
        conn.execute(
            "UPDATE video_jobs SET status = 'processing', progress = ?, stage = ?, stage_label = ?, heartbeat_at = ? WHERE job_id = ? AND status IN ('queued', 'processing')",
            (int(progress), stage, stage_label, time.time(), job_id),
        )
        conn.commit()
    except Exception:
        pass
    finally:
        if conn:
            conn.close()


def _finalize_video_job_and_quota(
    job_id: str,
    status: str,
    progress: int = 100,
    stage: str = '',
    stage_label: str = '',
    error_message: str = None,
    processing_duration_sec: float = None,
    result_payload: dict = None,
) -> bool:
    """Atomically finalize job status and consume or release its quota reservation."""
    now_iso = datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ')
    res_json_str = None
    if result_payload is not None:
        try:
            res_json_str = json.dumps(result_payload, ensure_ascii=False)
        except Exception:
            res_json_str = None

    conn = None
    try:
        conn = get_db_connection()
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute(
            "SELECT user_email, status FROM video_jobs WHERE job_id = ?",
            (job_id,),
        ).fetchone()
        if not row:
            conn.rollback()
            return False
        # Terminal states are strictly immutable: a late/timed-out/cancelled worker cannot overwrite completed, failed, or cancelled
        if row["status"] in ("completed", "failed", "cancelled"):
            conn.rollback()
            return False

        upd_job = conn.execute(
            """
            UPDATE video_jobs
            SET status = ?, progress = ?, stage = ?, stage_label = ?,
                error_message = ?,
                result_json = COALESCE(?, result_json),
                completed_at = CASE WHEN ? IN ('completed', 'failed', 'cancelled') THEN ? ELSE completed_at END,
                processing_duration_sec = COALESCE(?, processing_duration_sec),
                heartbeat_at = ?
            WHERE job_id = ? AND status IN ('queued', 'processing')
            """,
            (status, int(progress), stage, stage_label, error_message, res_json_str, status, now_iso, processing_duration_sec, time.time(), job_id),
        )
        if upd_job.rowcount == 0:
            conn.rollback()
            return False

        if status == 'completed':
            cur_upd = conn.execute(
                "UPDATE quota_reservations SET status = 'consumed', updated_at = ? WHERE job_id = ? AND status = 'reserved'",
                (now_iso, job_id),
            )
            if cur_upd.rowcount > 0:
                conn.execute(
                    "UPDATE users SET clips_generated = COALESCE(clips_generated, 0) + 1 WHERE LOWER(email) = ?",
                    ((row["user_email"] or "").lower(),),
                )
        elif status in ('failed', 'cancelled'):
            conn.execute(
                "UPDATE quota_reservations SET status = 'released', updated_at = ? WHERE job_id = ? AND status = 'reserved'",
                (now_iso, job_id),
            )

        conn.commit()
        return True
    except Exception:
        if conn:
            conn.rollback()
        return False
    finally:
        if conn:
            conn.close()


def _build_clip_ai_meta_payload(clip):
    return {
        "titles": clip.get("titles") or ([clip["title"]] if clip.get("title") else []),
        "hook_line": clip.get("hook_line") or "",
        "pinned_comment": clip.get("pinned_comment") or "",
        "ai_model": clip.get("ai_model") or "",
        "tone": clip.get("tone") or "viral",
        "video_context": clip.get("video_context") or "",
        "reference_url": clip.get("reference_url") or "",
        "trend_insights": clip.get("trend_insights"),
        "reference_style": clip.get("reference_style"),
    }


def _save_clips_to_db(user_email, clip_list, category='general', platform='tiktok'):
    if not user_email or not clip_list:
        return
    conn = None
    try:
        conn = get_db_connection()
        c = conn.cursor()
        for clip in clip_list:
            clip_id = clip.get("id") or uuid.uuid4().hex[:12]
            clip["id"] = clip_id
            ai_meta_payload = _build_clip_ai_meta_payload(clip)
            c.execute(
                """
                INSERT OR REPLACE INTO clips (
                    id, user_email, base_filename, rendered_filename, url, srt_url,
                    title, description, hashtags_json, ai_meta_json, category, platform,
                    aspect_ratio, quality, emotion_filter, duration, score, captions_added
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    clip_id,
                    user_email,
                    clip.get("base_filename") or clip.get("filename"),
                    clip.get("filename"),
                    clip.get("url"),
                    clip.get("srtUrl"),
                    clip.get("title"),
                    clip.get("description"),
                    json.dumps(clip.get("hashtags") or []),
                    json.dumps(ai_meta_payload),
                    category,
                    platform,
                    clip.get("aspect_ratio", "9:16"),
                    clip.get("quality", "1080p"),
                    clip.get("emotion_filter", "all"),
                    float(clip.get("duration") or 0),
                    float(clip.get("score") or 0),
                    1 if clip.get("captions_added") else 0,
                ),
            )
        c.execute(
            "UPDATE users SET clips_generated = COALESCE(clips_generated, 0) + ? WHERE LOWER(email) = ?",
            (len(clip_list), user_email.lower()),
        )
        conn.commit()
    except Exception as e:
        if conn:
            conn.rollback()
        print(f"⚠️ Failed saving clips to DB: {e}")
    finally:
        if conn:
            conn.close()


def _check_user_quota(user_email):
    conn = None
    try:
        conn = get_db_connection()
        q = _compute_user_daily_quota(conn, user_email)
        return q["allowed"], q["plan"], q["daily_used"], q["daily_limit"]
    finally:
        if conn:
            conn.close()

_trend_cache = {}
_trend_lock = threading.Lock()


def fetch_trending_keywords(category='general', topic_hint='', transcript=''):
    """Fetch live search suggestions from YouTube Autocomplete with short session caching."""
    topic = (topic_hint or '').strip()
    if not topic and transcript:
        try:
            doc = nlp(transcript[:500])
            nouns = [tok.lemma_.lower() for tok in doc if tok.pos_ in ('NOUN', 'PROPN') and len(tok.text) > 3]
            if nouns:
                topic = " ".join([w for w, _ in Counter(nouns).most_common(2)])
        except Exception:
            pass
    cat_clean = (category or 'general').strip().lower()
    query = f"{cat_clean if cat_clean != 'general' else ''} {topic} shorts".strip()
    cache_key = query.lower()
    now = time.time()
    with _trend_lock:
        cached = _trend_cache.get(cache_key)
        if cached and now - cached[0] < 900:
            return cached[1]

    suggestions = []
    try:
        resp = requests.get(
            "https://suggestqueries.google.com/complete/search",
            params={"client": "firefox", "ds": "yt", "q": query},
            timeout=3,
        )
        if resp.ok:
            data = resp.json()
            if isinstance(data, list) and len(data) > 1 and isinstance(data[1], list):
                suggestions = [str(s).strip() for s in data[1][:6] if str(s).strip()]
    except Exception:
        suggestions = []

    with _trend_lock:
        _trend_cache[cache_key] = (now, suggestions)
    return suggestions


def generate_title(transcript, category='general', topic_hint=''):
    """Generate a relevant title from transcript keywords, category, and topic hint."""
    if topic_hint and topic_hint.strip():
        return f"{topic_hint.strip().title()} — Top {category.title() if category != 'general' else 'Highlight'} Moment"
    words = [w for w in re.findall(r'[a-zA-Z]{4,}', transcript.lower()) if w not in {'this', 'that', 'with', 'from', 'have', 'they', 'what', 'when', 'your', 'just', 'like'}]
    common = Counter(words).most_common(3)
    if common:
        title = " ".join(w[0].capitalize() for w in common)
        return f"{title} ({category.title()})" if category != 'general' else f"{title} Highlight"
    return f"{category.title()} Highlight Clip" if category != 'general' else "Best Video Moment"


def generate_hashtags(transcript, category='general', platform='tiktok', topic_hint='', trends=None):
    """Generate category, transcript, and live-trend hashtags."""
    tags = []
    cat_map = {
        'education': ['#education', '#learning', '#study', '#explained'],
        'dance': ['#dance', '#choreography', '#dancereels', '#moves'],
        'songs': ['#music', '#song', '#vocals', '#musicclip'],
        'comedy': ['#comedy', '#funny', '#humor', '#laugh'],
        'tech': ['#tech', '#coding', '#innovation', '#ai'],
        'gaming': ['#gaming', '#gameplay', '#gamer', '#clips'],
        'fitness': ['#fitness', '#workout', '#gym', '#training'],
        'vlog': ['#vlog', '#lifestyle', '#daily', '#creator'],
    }
    tags.extend(cat_map.get((category or '').lower(), ['#highlights', '#creator']))
    if platform == 'youtube':
        tags.extend(['#shorts', '#youtubeshorts'])
    elif platform == 'instagram':
        tags.extend(['#reels', '#instagramreels'])
    else:
        tags.extend(['#tiktok', '#fyp'])

    for t in (trends or []):
        clean = re.sub(r'[^a-zA-Z0-9]', '', t.title())
        if 3 <= len(clean) <= 24:
            tags.append(f"#{clean}")

    if topic_hint:
        for w in re.findall(r'[a-zA-Z0-9]{3,}', topic_hint):
            tags.append(f"#{w.lower()}")

    if transcript:
        try:
            doc = nlp(transcript[:600])
            for tok in doc:
                if tok.pos_ in ('NOUN', 'PROPN') and len(tok.text) > 3:
                    tags.append(f"#{tok.lemma_.lower()}")
        except Exception:
            pass

    deduped = []
    seen = set()
    for tg in tags:
        low = tg.lower()
        if low not in seen:
            seen.add(low)
            deduped.append(tg)
    return deduped[:8]


TREND_CACHE_TTL_SECONDS = 6 * 3600
REF_CACHE_TTL_SECONDS = 12 * 3600


def _extract_hashtags_from_text(text):
    if not text or not isinstance(text, str):
        return []
    found = re.findall(r"#([A-Za-z0-9_]{2,40})", text)
    seen = set()
    out = []
    for tag in found:
        low = f"#{tag.lower()}"
        if low not in seen:
            seen.add(low)
            out.append(low)
    return out


def _read_trend_cache(cache_key, ttl_seconds):
    conn = None
    try:
        conn = get_db_connection()
        row = conn.execute(
            "SELECT payload_json, updated_at FROM trend_cache WHERE cache_key = ?",
            (cache_key,),
        ).fetchone()
        if row and (time.time() - float(row["updated_at"])) < ttl_seconds:
            payload = json.loads(row["payload_json"])
            payload["cached"] = True
            return payload
    except Exception as e:
        print(f"⚠️ trend_cache read error: {e}")
    finally:
        if conn:
            conn.close()
    return None


def _write_trend_cache(cache_key, platform, category, query, payload):
    conn = None
    try:
        conn = get_db_connection()
        conn.execute(
            """
            INSERT OR REPLACE INTO trend_cache (cache_key, platform, category, query, payload_json, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (cache_key, platform, category, query, json.dumps(payload), time.time()),
        )
        conn.commit()
    except Exception as e:
        print(f"⚠️ trend_cache write error: {e}")
    finally:
        if conn:
            conn.close()


def _normalize_apify_tag_slug(text):
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "", (text or "").lower())
    return cleaned or "viral"


def _fetch_apify_niche_trends(platform='youtube', category='general', topic_hint='', force_refresh=False):
    """Fetch live viral hooks & niche hashtags from Apify Actors, cached in SQLite."""
    plat = (platform or 'youtube').strip().lower()
    if plat not in ('youtube', 'tiktok', 'instagram'):
        plat = 'youtube'
    cat = (category or 'general').strip().lower()
    hint = (topic_hint or '').strip()
    search_query = hint or (cat if cat != 'general' else 'viral tips')
    tag_slug = _normalize_apify_tag_slug(hint.split(',')[0] if hint else (cat if cat != 'general' else 'viral'))
    cache_key = f"trends::{plat}::{cat}::{search_query.lower()}"

    if not force_refresh:
        cached = _read_trend_cache(cache_key, TREND_CACHE_TTL_SECONDS)
        if cached:
            return cached

    top_hooks = []
    tag_counts = {}
    examples = []
    actor_used = None
    source = "google_suggest_fallback"

    if APIFY_API_TOKEN:
        try:
            if plat == 'youtube':
                actor_used = "streamers~youtube-scraper"
                payload = {
                    "searchQueries": [search_query],
                    "maxResults": 0,
                    "maxResultsShorts": 6,
                    "maxResultStreams": 0,
                }
            elif plat == 'tiktok':
                actor_used = "clockworks~tiktok-hashtag-scraper"
                payload = {
                    "hashtags": [tag_slug],
                    "resultsPerPage": 8,
                }
            else:
                actor_used = "apify~instagram-hashtag-scraper"
                payload = {
                    "hashtags": [tag_slug],
                    "resultsType": "reels",
                    "resultsLimit": 8,
                }

            endpoint = f"https://api.apify.com/v2/acts/{actor_used}/run-sync-get-dataset-items?token={APIFY_API_TOKEN}&timeout=55"
            resp = requests.post(endpoint, json=payload, timeout=65)
            if resp.status_code in (200, 201):
                items = resp.json()
                if isinstance(items, list) and items:
                    source = "apify_live"
                    for item in items[:8]:
                        raw_title = (item.get("title") or "").strip()
                        raw_desc = (item.get("text") or item.get("caption") or item.get("description") or "").strip()
                        hook_text = raw_title or (raw_desc.splitlines()[0] if raw_desc else "")
                        clean_hook = re.sub(r"#\S+", "", hook_text).strip(" |-–—:")
                        if clean_hook and clean_hook not in top_hooks and len(top_hooks) < 6:
                            top_hooks.append(clean_hook[:110])

                        # Collect hashtags from explicit field or caption/title
                        item_tags = []
                        raw_tags = item.get("hashtags")
                        if isinstance(raw_tags, list):
                            for ht in raw_tags:
                                name = ht.get("name") if isinstance(ht, dict) else str(ht)
                                slug = re.sub(r"[^a-zA-Z0-9_]", "", (name or "").lstrip("#")).lower()
                                if slug:
                                    item_tags.append(f"#{slug}")
                        for ht in _extract_hashtags_from_text(f"{raw_title} {raw_desc}"):
                            item_tags.append(ht)
                        for ht in dict.fromkeys(item_tags):
                            tag_counts[ht] = tag_counts.get(ht, 0) + 1

                        views = item.get("viewCount") or item.get("playCount") or item.get("videoViewCount") or 0
                        likes = item.get("likes") or item.get("diggCount") or item.get("likesCount") or 0
                        author = (
                            item.get("channelName")
                            or item.get("ownerUsername")
                            or ((item.get("authorMeta") or {}).get("name") if isinstance(item.get("authorMeta"), dict) else "")
                            or ""
                        )
                        if len(examples) < 5 and (clean_hook or item.get("url")):
                            examples.append({
                                "title": clean_hook[:95] or raw_desc[:95],
                                "url": item.get("url") or item.get("webVideoUrl") or "",
                                "views": int(views) if isinstance(views, (int, float)) else 0,
                                "likes": int(likes) if isinstance(likes, (int, float)) else 0,
                                "author": str(author)[:40],
                            })
        except Exception as e:
            print(f"⚠️ Apify live trends error ({actor_used}): {e}")

    ranked_tags = [k for k, _ in sorted(tag_counts.items(), key=lambda kv: (-kv[1], kv[0]))][:12]
    if not ranked_tags:
        suggest_kw = fetch_trending_keywords(cat, hint, "")
        ranked_tags = []
        for kw in suggest_kw:
            slug = re.sub(r"[^a-zA-Z0-9]+", "", kw.lower())
            if slug:
                ranked_tags.append(f"#{slug}")
        ranked_tags = ranked_tags[:10]

    result = {
        "platform": plat,
        "category": cat,
        "query": search_query,
        "source": source,
        "actor": actor_used,
        "top_hooks": top_hooks,
        "trending_hashtags": ranked_tags,
        "examples": examples,
        "cached": False,
        "updated_at": int(time.time()),
    }
    if source == "apify_live" or top_hooks or ranked_tags:
        _write_trend_cache(cache_key, plat, cat, search_query, result)
    return result


def _scrape_apify_reference_video(reference_url, force_refresh=False):
    """Scrape a competitor/reference Short, Reel, or TikTok to mirror its formatting & hashtag mix."""
    ref_url = (reference_url or "").strip()
    if not ref_url or not re.match(r"^https?://", ref_url, re.IGNORECASE):
        return None

    cache_key = f"ref::{ref_url}"
    if not force_refresh:
        cached = _read_trend_cache(cache_key, REF_CACHE_TTL_SECONDS)
        if cached:
            return cached

    low = ref_url.lower()
    if "instagram.com" in low:
        plat = "instagram"
        actor = "apify~instagram-reel-scraper"
        payload = {"username": [ref_url], "resultsLimit": 1}
    elif "tiktok.com" in low:
        plat = "tiktok"
        actor = "clockworks~tiktok-scraper"
        payload = {"postURLs": [ref_url], "resultsPerPage": 1}
    else:
        plat = "youtube"
        actor = "streamers~youtube-scraper"
        payload = {"startUrls": [{"url": ref_url}], "maxResults": 1, "maxResultsShorts": 1, "maxResultStreams": 0}

    item = None
    source = "unavailable"
    if APIFY_API_TOKEN:
        try:
            endpoint = f"https://api.apify.com/v2/acts/{actor}/run-sync-get-dataset-items?token={APIFY_API_TOKEN}&timeout=55"
            resp = requests.post(endpoint, json=payload, timeout=65)
            if resp.status_code in (200, 201):
                items = resp.json()
                if isinstance(items, list) and items:
                    item = items[0]
                    source = "apify_reference"
        except Exception as e:
            print(f"⚠️ Apify reference scrape error ({actor}): {e}")

    # Graceful YouTube fallback with yt_dlp metadata-only if Apify had no result
    if item is None and plat == "youtube":
        try:
            with yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True, "skip_download": True}) as ydl:
                info = ydl.extract_info(ref_url, download=False)
                if info:
                    item = {
                        "title": info.get("title") or "",
                        "text": info.get("description") or "",
                        "channelName": info.get("uploader") or info.get("channel") or "",
                        "viewCount": info.get("view_count") or 0,
                        "likes": info.get("like_count") or 0,
                        "hashtags": info.get("tags") or [],
                    }
                    source = "ytdlp_metadata_fallback"
        except Exception as e:
            print(f"⚠️ yt-dlp metadata fallback error: {e}")

    if not item:
        return None

    raw_title = (item.get("title") or "").strip()
    raw_caption = (item.get("text") or item.get("caption") or item.get("description") or "").strip()
    tags = []
    if isinstance(item.get("hashtags"), list):
        for ht in item["hashtags"]:
            name = ht.get("name") if isinstance(ht, dict) else str(ht)
            slug = re.sub(r"[^a-zA-Z0-9_]", "", (name or "").lstrip("#")).lower()
            if slug:
                tags.append(f"#{slug}")
    tags.extend(_extract_hashtags_from_text(f"{raw_title} {raw_caption}"))
    tags = list(dict.fromkeys(tags))[:12]

    headline = raw_title or (raw_caption.splitlines()[0][:110] if raw_caption else "")
    cta_hints = []
    combined_low = f"{raw_title}\n{raw_caption}".lower()
    if "?" in raw_title:
        cta_hints.append("question hook in title")
    if "|" in raw_title or "•" in raw_title:
        cta_hints.append("pipe/divider formatting")
    if any(w in combined_low for w in ("comment", "follow", "subscribe", "save", "share", "link in bio")):
        cta_hints.append("direct comment/follow CTA")
    if tags:
        cta_hints.append(f"{len(tags)} niche hashtags")

    ref_data = {
        "platform": plat,
        "url": ref_url,
        "source": source,
        "actor": actor if source == "apify_reference" else None,
        "title": headline[:140],
        "caption_preview": raw_caption[:320],
        "hashtags": tags,
        "author": str(
            item.get("channelName")
            or item.get("ownerUsername")
            or ((item.get("authorMeta") or {}).get("name") if isinstance(item.get("authorMeta"), dict) else "")
            or ""
        )[:50],
        "views": int(item.get("viewCount") or item.get("playCount") or 0),
        "likes": int(item.get("likes") or item.get("diggCount") or item.get("likesCount") or 0),
        "style_summary": ", ".join(cta_hints) if cta_hints else "concise hook + clean tags",
        "cached": False,
        "updated_at": int(time.time()),
    }
    _write_trend_cache(cache_key, plat, "reference", ref_url, ref_data)
    return ref_data


def _extract_gemini_response_text(resp_json):
    """Extract clean output text from Gemini or Gemma 4 responses (skipping thinking parts)."""
    candidates = resp_json.get("candidates") or []
    if not candidates:
        return ""
    parts = ((candidates[0].get("content") or {}).get("parts")) or []
    if not parts:
        return ""
    non_thought = [p.get("text", "") for p in parts if isinstance(p, dict) and not p.get("thought") and p.get("text")]
    if non_thought:
        # Prefer the last part that contains JSON braces if multiple parts exist
        for txt in reversed(non_thought):
            if "{" in txt and "}" in txt:
                return txt
        return "\n".join(non_thought)
    return "\n".join(p.get("text", "") for p in parts if isinstance(p, dict) and p.get("text"))


def _resolve_gemini_model_chain(requested_model='auto'):
    req = (requested_model or 'auto').strip()
    valid_ids = {m["id"] for m in AI_MODEL_CATALOG if m["id"] != "auto"}
    if req in valid_ids:
        chain = [req] + [m for m in GEMINI_CASCADE_ORDER if m != req]
        return chain
    return list(GEMINI_CASCADE_ORDER)


def _call_gemini_generate(prompt, model_id='auto'):
    """Call Gemini/Gemma REST API with automatic quota-cascade fallback. Returns (parsed_dict, model_used)."""
    if not GEMINI_API_KEY:
        return None, None
    chain = _resolve_gemini_model_chain(model_id)
    for idx, mid in enumerate(chain):
        is_gemini = mid.startswith("gemini-")
        timeout_sec = 25 if is_gemini else 45
        gen_cfg = {
            "temperature": 0.72,
            "maxOutputTokens": 900 if is_gemini else 1400,
        }
        if is_gemini:
            gen_cfg["responseMimeType"] = "application/json"

        url = f"https://generativelanguage.googleapis.com/v1beta/models/{mid}:generateContent?key={GEMINI_API_KEY}"
        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": gen_cfg,
        }
        try:
            resp = requests.post(url, json=payload, timeout=timeout_sec)
            if resp.status_code in (429, 503, 500, 404):
                print(f"⚠️ Gemini model {mid} HTTP {resp.status_code}, cascading...")
                continue
            resp.raise_for_status()
            text = _extract_gemini_response_text(resp.json())
            parsed = parse_ai_response(text)
            if parsed and parsed.get("title") and parsed.get("title") not in ("AI Generation Failed", "AI Parsing Failed"):
                return parsed, mid
            print(f"⚠️ Gemini model {mid} returned unparseable output, trying next...")
        except Exception as e:
            print(f"⚠️ Gemini model {mid} failed ({e}), trying next..." if idx < len(chain) - 1 else f"⚠️ Gemini cascade exhausted ({e})")
    return None, None


def _call_gemini_json_raw(prompt, model_id='auto', temperature=0.15, max_output_tokens=4096):
    """Generic Gemini/Gemma JSON helper for structured tasks like phonetic transliteration & translation."""
    if not GEMINI_API_KEY:
        return None, None
    chain = _resolve_gemini_model_chain(model_id)
    for idx, mid in enumerate(chain):
        is_gemini = mid.startswith("gemini-")
        timeout_sec = 30 if is_gemini else 45
        gen_cfg = {
            "temperature": temperature,
            "maxOutputTokens": max_output_tokens,
        }
        if is_gemini:
            gen_cfg["responseMimeType"] = "application/json"

        url = f"https://generativelanguage.googleapis.com/v1beta/models/{mid}:generateContent?key={GEMINI_API_KEY}"
        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": gen_cfg,
        }
        try:
            resp = requests.post(url, json=payload, timeout=timeout_sec)
            if resp.status_code in (429, 503, 500, 404):
                continue
            resp.raise_for_status()
            text = _extract_gemini_response_text(resp.json())
            if not text:
                continue
            cleaned = text.strip()
            cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
            cleaned = re.sub(r"\s*```$", "", cleaned)
            m = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
            if m:
                cleaned = m.group(0)
            parsed = json.loads(cleaned)
            if isinstance(parsed, dict):
                return parsed, mid
        except Exception as e:
            if idx == len(chain) - 1:
                print(f"⚠️ Gemini raw JSON cascade exhausted ({e})")
    return None, None


def _call_gemini_audio_json(audio_bytes, mime_type, prompt, model_id='auto'):
    """Call Gemini multimodal audio models (excluding text-only Gemma) with inline audio bytes."""
    if not GEMINI_API_KEY:
        return None, None
    import base64
    b64_data = base64.b64encode(audio_bytes).decode('ascii')
    chain = [m for m in _resolve_gemini_model_chain(model_id) if m.startswith("gemini-")]
    if not chain:
        chain = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-2.5-flash-lite"]
    for idx, mid in enumerate(chain):
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{mid}:generateContent?key={GEMINI_API_KEY}"
        payload = {
            "contents": [{
                "parts": [
                    {"text": prompt},
                    {"inlineData": {"mimeType": mime_type, "data": b64_data}},
                ]
            }],
            "generationConfig": {
                "temperature": 0.1,
                "maxOutputTokens": 8192,
                "responseMimeType": "application/json",
            },
        }
        try:
            resp = requests.post(url, json=payload, timeout=60)
            if resp.status_code in (429, 503, 500, 404):
                continue
            resp.raise_for_status()
            text = _extract_gemini_response_text(resp.json())
            if not text:
                continue
            cleaned = text.strip()
            cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
            cleaned = re.sub(r"\s*```$", "", cleaned)
            m = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
            if m:
                cleaned = m.group(0)
            parsed = json.loads(cleaned)
            if isinstance(parsed, dict):
                return parsed, mid
        except Exception as e:
            if idx == len(chain) - 1:
                print(f"⚠️ Gemini audio cascade exhausted ({e})")
    return None, None


def _normalize_ai_metadata_result(
    raw,
    transcript='',
    category='general',
    platform='tiktok',
    topic_hint='',
    video_context='',
    reference_url='',
    tone='viral',
    ai_model='',
    trend_insights=None,
    reference_style=None,
):
    raw = raw if isinstance(raw, dict) else {}
    trend_tags = (trend_insights or {}).get("trending_hashtags") or []
    base_hashtags = generate_hashtags(transcript, category, platform, topic_hint, [])

    raw_titles = raw.get("titles") if isinstance(raw.get("titles"), list) else []
    titles = [str(t).strip()[:100] for t in raw_titles if str(t).strip()]
    primary_title = str(raw.get("title") or "").strip()[:100]
    if not primary_title and titles:
        primary_title = titles[0]
    if not primary_title:
        primary_title = generate_title(transcript or video_context, category, topic_hint)
    if primary_title not in titles:
        titles.insert(0, primary_title)
    titles = titles[:3]

    raw_tags = raw.get("hashtags") if isinstance(raw.get("hashtags"), list) else []
    cleaned_tags = []
    seen_tags = set()
    for tag in raw_tags + trend_tags + base_hashtags:
        slug = re.sub(r"[^a-zA-Z0-9_]", "", str(tag).lstrip("#")).lower()
        if not slug:
            continue
        formatted = f"#{slug}"
        if formatted not in seen_tags:
            seen_tags.add(formatted)
            cleaned_tags.append(formatted)
        if len(cleaned_tags) >= 10:
            break

    hook_line = str(raw.get("hook_line") or "").strip()[:60]
    if not hook_line:
        hook_words = re.sub(r"[^\w\s!?'-]", "", primary_title).split()[:5]
        hook_line = " ".join(hook_words).upper() if hook_words else "WAIT FOR THIS!"

    description = str(raw.get("description") or "").strip()
    if not description:
        context_snippet = (video_context or transcript or topic_hint or f"{category} highlight").strip()
        description = f"{context_snippet[:180]} Watch till the end & drop your thoughts below!"

    pinned_comment = str(raw.get("pinned_comment") or "").strip()[:180]
    if not pinned_comment:
        pinned_comment = "What part caught you off guard? Let me know below!"

    return {
        "title": primary_title,
        "titles": titles,
        "hook_line": hook_line,
        "description": description,
        "hashtags": cleaned_tags,
        "pinned_comment": pinned_comment,
        "ai_model": ai_model or "local-fallback",
        "tone": tone,
        "video_context": video_context,
        "reference_url": reference_url,
        "trend_insights": trend_insights,
        "reference_style": reference_style,
    }


def generate_ai_content(
    transcript,
    platform,
    category='general',
    topic_hint='',
    video_context='',
    reference_url='',
    model_id='auto',
    tone='viral',
    use_apify_trends=True,
    force_refresh_trends=False,
    preloaded_trends=None,
    preloaded_ref=None,
):
    """Generate Gemini + Apify trend-backed viral titles, hook line, description, hashtags, and pinned comment."""
    trend_insights = preloaded_trends
    if trend_insights is None and use_apify_trends:
        trend_insights = _fetch_apify_niche_trends(
            platform=platform,
            category=category,
            topic_hint=topic_hint,
            force_refresh=force_refresh_trends,
        )

    reference_style = preloaded_ref
    if reference_style is None and reference_url:
        reference_style = _scrape_apify_reference_video(reference_url, force_refresh=force_refresh_trends)

    prompt = create_ai_prompt(
        transcript=transcript,
        platform=platform,
        category=category,
        topic_hint=topic_hint,
        video_context=video_context,
        tone=tone,
        trend_insights=trend_insights,
        reference_style=reference_style,
    )

    parsed_gemini, used_model = _call_gemini_generate(prompt, model_id=model_id)
    if parsed_gemini:
        return _normalize_ai_metadata_result(
            parsed_gemini,
            transcript=transcript,
            category=category,
            platform=platform,
            topic_hint=topic_hint,
            video_context=video_context,
            reference_url=reference_url,
            tone=tone,
            ai_model=used_model,
            trend_insights=trend_insights,
            reference_style=reference_style,
        )

    # Optional HF legacy fallback if Gemini isn't available
    if HUGGING_FACE_API_KEY:
        try:
            response = requests.post(
                API_URL,
                headers={"Authorization": f"Bearer {HUGGING_FACE_API_KEY}"},
                json={"inputs": f"[INST] {prompt} [/INST]", "parameters": {"max_new_tokens": 300, "temperature": 0.7, "return_full_text": False}},
                timeout=12,
            )
            response.raise_for_status()
            rj = response.json()
            gen_txt = rj[0]["generated_text"] if isinstance(rj, list) and rj and "generated_text" in rj[0] else (rj.get("generated_text", "") if isinstance(rj, dict) else "")
            if gen_txt:
                parsed_hf = parse_ai_response(gen_txt)
                if parsed_hf and parsed_hf.get("title") not in (None, "AI Generation Failed", "AI Parsing Failed"):
                    return _normalize_ai_metadata_result(
                        parsed_hf,
                        transcript=transcript,
                        category=category,
                        platform=platform,
                        topic_hint=topic_hint,
                        video_context=video_context,
                        reference_url=reference_url,
                        tone=tone,
                        ai_model="hf-mistral-fallback",
                        trend_insights=trend_insights,
                        reference_style=reference_style,
                    )
        except Exception as e:
            print(f"⚠️ HF fallback failed ({e})")

    return _normalize_ai_metadata_result(
        {},
        transcript=transcript,
        category=category,
        platform=platform,
        topic_hint=topic_hint,
        video_context=video_context,
        reference_url=reference_url,
        tone=tone,
        ai_model="deterministic-fallback",
        trend_insights=trend_insights,
        reference_style=reference_style,
    )


def create_ai_prompt(
    transcript,
    platform,
    category='general',
    topic_hint='',
    video_context='',
    tone='viral',
    trend_insights=None,
    reference_style=None,
):
    """Build structured Gemini prompt combining user's video summary, Vosk transcript, live Apify niche trends, and optional reference creator formatting."""
    plat = (platform or 'youtube').lower()
    if plat == 'tiktok':
        plat_rules = "TikTok Shorts style: punchy curiosity title (<80 chars), short crisp caption with fast hook, 6-8 mix of broad + niche hashtags."
    elif plat == 'instagram':
        plat_rules = "Instagram Reels style: thumb-stopping title (<85 chars), conversational story/value caption with save/share CTA, 7-10 targeted hashtags."
    else:
        plat_rules = "YouTube Shorts style: high-CTR searchable title (<85 chars), 2-sentence keyword-rich description + subscribe CTA, 5-7 relevant hashtags."

    trend_hooks = (trend_insights or {}).get("top_hooks") or []
    trend_tags = (trend_insights or {}).get("trending_hashtags") or []

    ref_block = "None provided."
    if reference_style:
        ref_block = (
            f"Reference URL ({reference_style.get('platform', plat)} by {reference_style.get('author') or 'creator'}):\n"
            f"- Title format example: {reference_style.get('title') or 'N/A'}\n"
            f"- Caption/CTA excerpt: {reference_style.get('caption_preview') or 'N/A'}\n"
            f"- Observed traits: {reference_style.get('style_summary') or 'N/A'}\n"
            f"- Reference hashtags: {', '.join(reference_style.get('hashtags') or []) or 'N/A'}\n"
            "INSTRUCTION: Mirror the pacing, structural cadence, punctuation, CTA style, and hashtag mix of this reference for the user's OWN video content (do NOT copy unrelated proper nouns from the reference)."
        )

    return f"""You are an expert short-form video strategist writing metadata for YouTube Shorts, Instagram Reels, and TikTok.

CREATOR'S VIDEO DETAILS:
- Category: {category or 'general'}
- Target Platform: {plat} ({plat_rules})
- Desired Tone: {tone or 'viral'}
- Topic / Song / Keyword Hint: {topic_hint or 'N/A'}
- What This Video Is About (Creator Description): {video_context.strip() if video_context else 'Not specified'}
- Spoken Audio / Vosk Captions Transcript: "{(transcript or '').strip()[:1200] or 'No spoken dialogue detected (visual/music/dance clip)'}"

LIVE NICHE TRENDS (Apify real-time scrape for this niche):
- Top-performing hooks right now: {' | '.join(trend_hooks[:6]) if trend_hooks else 'None'}
- Co-occurring viral hashtags: {', '.join(trend_tags[:12]) if trend_tags else 'None'}

CREATOR / REFERENCE STYLE TO MATCH:
{ref_block}

OUTPUT REQUIREMENTS:
Return ONLY valid JSON (no markdown fences, no commentary) with exact keys:
{{
  "title": "best single scroll-stopping title under 85 chars",
  "titles": ["option 1 curiosity hook", "option 2 bold statement", "option 3 search/SEO title"],
  "hook_line": "3 to 6 UPPERCASE words for an on-screen 0-3s hook banner",
  "description": "engaging platform-native description with CTA referencing what happens in THIS video",
  "hashtags": ["#tag1", "#tag2", "#tag3", "#tag4", "#tag5", "#tag6", "#tag7"],
  "pinned_comment": "short engaging question/CTA to pin in comments to boost replies"
}}"""


def parse_ai_response(text):
    """Parses the JSON string from Gemini / Gemma / HF responses robustly."""
    if not text or not isinstance(text, str):
        return {"title": "AI Generation Failed", "description": "", "hashtags": []}
    cleaned = re.sub(r"```(?:json)?\s*", "", text, flags=re.IGNORECASE).replace("```", "").strip()
    try:
        return json.loads(cleaned)
    except Exception:
        pass
    try:
        json_match = re.search(r'\{.*\}', cleaned, re.DOTALL)
        if json_match:
            return json.loads(json_match.group(0))
        print("⚠️ AI response was not valid JSON.")
        return {"title": "AI Generation Failed", "description": cleaned[:300], "hashtags": []}
    except json.JSONDecodeError:
        print("⚠️ Failed to decode AI JSON response.")
        return {"title": "AI Parsing Failed", "description": cleaned[:300], "hashtags": []}

def allowed_file(filename):
    """Check if uploaded file has allowed extension"""
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

class VideoAnalyzer:
    """Content-aware video analysis combining category weights, scene cuts, and speech pauses."""

    def __init__(self, category='general', emotion_filter='all'):
        self.face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
        self.category = (category or 'general').lower()
        self.emotion_filter = (emotion_filter or 'all').lower()
        self.min_clip_duration = 15
        self.max_clip_duration = 55
        self.target_clips = 5

    def _get_speech_pause_boundaries(self, video_path):
        """Extract natural phrase/pause timestamps using Vosk if audio exists."""
        tmp_wav = os.path.join(tempfile.gettempdir(), f"shortloom_ana_{uuid.uuid4().hex}.wav")
        try:
            extract_audio(video_path, tmp_wav)
            words, _ = transcribe_words_vosk(tmp_wav)
            boundaries = []
            for i in range(len(words) - 1):
                gap = words[i + 1]["start"] - words[i]["end"]
                if gap >= 0.45:
                    boundaries.append((words[i]["end"] + gap / 2.0))
            if words:
                boundaries.insert(0, max(0.0, words[0]["start"] - 0.3))
                boundaries.append(words[-1]["end"] + 0.4)
            return sorted(set(boundaries))
        except Exception:
            return []
        finally:
            if os.path.exists(tmp_wav):
                try:
                    os.remove(tmp_wav)
                except OSError:
                    pass

    def analyze_video(self, video_path):
        print(f"🎬 Analyzing video ({self.category}): {video_path}")
        cap = cv2.VideoCapture(video_path)
        if not cap.isOpened():
            raise ValueError("Could not open video file")
        fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        if fps <= 0:
            fps = 30.0
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        duration = total_frames / fps
        print(f"📊 Video stats: {duration:.1f}s, {fps:.1f} FPS, {total_frames} frames")
        frame_scores, prev_gray, frame_count = [], None, 0
        sample_rate = max(1, int(fps // 4))
        while True:
            ret, frame = cap.read()
            if not ret:
                break
            frame_count += 1
            if frame_count % sample_rate != 0:
                continue
            height, width = frame.shape[:2]
            scale = min(640 / width, 480 / height)
            frame_resized = cv2.resize(frame, (int(width * scale), int(height * scale)))
            gray = cv2.cvtColor(frame_resized, cv2.COLOR_BGR2GRAY)
            score = self.calculate_frame_score(frame_resized, gray, prev_gray)
            frame_scores.append((frame_count / fps, score))
            prev_gray = gray
        cap.release()
        print(f"✅ Analysis complete! Processed {len(frame_scores)} sample frames")
        return self.find_best_segments(frame_scores, duration, video_path)

    def calculate_frame_score(self, frame, gray, prev_gray):
        face_weight = 1.3 if self.category in ('education', 'tech', 'comedy', 'vlog') else 0.7
        motion_weight = 1.6 if self.category in ('dance', 'songs', 'gaming', 'fitness') else 1.0
        score = 0.0
        faces = self.face_cascade.detectMultiScale(gray, 1.1, 5, minSize=(30, 30))
        if len(faces) > 0:
            score += 35 * face_weight
            if len(faces) > 1:
                score += 15 * face_weight
            for (x, y, w, h) in faces:
                score += min(cv2.Laplacian(gray[y:y+h, x:x+w], cv2.CV_64F).var() / 100, 18) * face_weight
        if prev_gray is not None:
            pts = np.array(
                [[x, y] for x in range(0, gray.shape[1], 24) for y in range(0, gray.shape[0], 24)],
                dtype=np.float32,
            ).reshape(-1, 1, 2)
            flow = cv2.calcOpticalFlowPyrLK(prev_gray, gray, pts, None)[0]
            if flow is not None:
                score += min(np.mean(np.linalg.norm(flow.reshape(-1, 2), axis=1)) * 2.2, 32) * motion_weight
        score += min(cv2.Laplacian(gray, cv2.CV_64F).var() / 50, 20)
        if 50 < np.mean(gray) < 200:
            score += 5
        if np.std(gray) > 30:
            score += 5
        return score

    def _snap_to_boundary(self, target_t, boundaries, min_t, max_t):
        candidates = [b for b in boundaries if min_t <= b <= max_t]
        if not candidates:
            return target_t
        return min(candidates, key=lambda b: abs(b - target_t))

    def find_best_segments(self, frame_scores, total_duration, video_path):
        if not frame_scores:
            return []
        if total_duration <= 22:
            avg_score = float(np.mean([s[1] for s in frame_scores]))
            return [(0.0, round(total_duration, 2), max(75.0, avg_score))]

        # Collect natural scene cuts + speech pauses
        scene_boundaries = []
        try:
            for s_start, s_end in detect_scenes(video_path):
                scene_boundaries.extend([s_start, s_end])
        except Exception:
            pass
        speech_boundaries = self._get_speech_pause_boundaries(video_path)
        all_boundaries = sorted(set([0.0, total_duration] + scene_boundaries + speech_boundaries))

        timestamps = np.array([s[0] for s in frame_scores])
        scores = np.array([s[1] for s in frame_scores])
        window_size = min(max(1, len(scores) // 10), 5)
        smoothed_scores = np.convolve(scores, np.ones(window_size)/window_size, 'same') if window_size > 1 else scores

        from scipy.signal import find_peaks
        try:
            min_distance = max(1, len(smoothed_scores) // (self.target_clips * 2))
            peaks, _ = find_peaks(smoothed_scores, height=np.percentile(smoothed_scores, 60), distance=min_distance)
        except Exception:
            peaks = [int(np.argmax(smoothed_scores))]

        if len(peaks) == 0:
            peaks = [int(np.argmax(smoothed_scores))]

        segments, used_ranges = [], []
        for peak_idx in peaks:
            if peak_idx >= len(timestamps):
                continue
            center_time, peak_score = float(timestamps[peak_idx]), float(smoothed_scores[peak_idx])
            base_dur = 35.0 if peak_score >= 75 else 25.0
            raw_start = max(0.0, center_time - base_dur * 0.45)
            raw_end = min(total_duration, raw_start + base_dur)

            # Snap start/end to nearby speech pauses or scene cuts
            snapped_start = self._snap_to_boundary(raw_start, all_boundaries, max(0.0, raw_start - 5.0), min(center_time - 4.0, raw_start + 5.0))
            snapped_end = self._snap_to_boundary(raw_end, all_boundaries, max(snapped_start + self.min_clip_duration, raw_end - 6.0), min(total_duration, snapped_start + self.max_clip_duration))
            if snapped_end - snapped_start < 8.0:
                snapped_start = raw_start
                snapped_end = raw_end
            if any(not (snapped_end <= s or snapped_start >= e) for s, e in used_ranges):
                continue
            if snapped_end - snapped_start >= 8.0:
                segments.append((round(snapped_start, 2), round(snapped_end, 2), min(99.0, max(55.0, peak_score))))
                used_ranges.append((snapped_start, snapped_end))

        segments.sort(key=lambda x: x[2], reverse=True)
        segments = segments[:self.target_clips]
        segments.sort(key=lambda x: x[0])
        return segments

def create_clip(video_path, start_time, end_time, output_path, quality='1080p'):
    temp_audio = os.path.join(tempfile.gettempdir(), f"shortloom_audio_{uuid.uuid4().hex}.m4a")
    try:
        print(f"✂️  Creating clip: {start_time:.1f}s - {end_time:.1f}s ({quality})")
        target_short = {'720p': 720, '1080p': 1080, '4k': 2160}.get((quality or '1080p').lower(), 1080)
        with VideoFileClip(video_path) as video:
            with video.subclip(start_time, end_time) as clip:
                w, h = clip.size
                if min(w, h) != target_short and min(w, h) > 0:
                    scale_ratio = target_short / min(w, h)
                    new_w = max(2, int(round(w * scale_ratio)) - (int(round(w * scale_ratio)) % 2))
                    new_h = max(2, int(round(h * scale_ratio)) - (int(round(h * scale_ratio)) % 2))
                    final_clip = clip.resize((new_w, new_h))
                    try:
                        final_clip.write_videofile(output_path, codec='libx264', audio_codec='aac', temp_audiofile=temp_audio, remove_temp=True, verbose=False, logger=None)
                    finally:
                        final_clip.close()
                else:
                    clip.write_videofile(output_path, codec='libx264', audio_codec='aac', temp_audiofile=temp_audio, remove_temp=True, verbose=False, logger=None)
        print(f"✅ Clip saved: {output_path}")
        return True
    except Exception as e:
        print(f"❌ Error creating clip: {e}")
        return False
    finally:
        if os.path.exists(temp_audio):
            try:
                os.remove(temp_audio)
            except OSError:
                pass


def add_watermark(input_path, output_path, logo_path="shortloom_watermark.png", pos=("right", "bottom")):
    resolved_logo = logo_path if os.path.isabs(logo_path) else os.path.join(os.path.dirname(os.path.abspath(__file__)), logo_path)
    if not os.path.exists(resolved_logo):
        print(f"⚠️ Watermark image not found at {resolved_logo}; skipping watermark.")
        shutil.copyfile(input_path, output_path)
        return
    temp_audio = os.path.join(tempfile.gettempdir(), f"shortloom_wm_{uuid.uuid4().hex}.m4a")
    try:
        with VideoFileClip(input_path) as video:
            logo = (ImageClip(resolved_logo).set_duration(video.duration).resize(height=max(24, int(video.h * 0.05))).margin(right=30, bottom=30, opacity=0).set_pos(pos).set_opacity(0.7))
            try:
                with CompositeVideoClip([video, logo]) as final:
                    final.write_videofile(output_path, codec="libx264", audio_codec="aac", temp_audiofile=temp_audio, remove_temp=True, verbose=False, logger=None)
            finally:
                logo.close()
    finally:
        if os.path.exists(temp_audio):
            try:
                os.remove(temp_audio)
            except OSError:
                pass


def extract_audio(video_path, audio_path):
    """Extract 16kHz mono 16-bit PCM WAV audio pinned to container t=0.000s for exact AV sync."""
    ffmpeg_exe = _get_ffmpeg_location() or "ffmpeg"
    cmd = [
        ffmpeg_exe, "-y", "-i", video_path,
        "-vn", "-af", "aresample=async=1:first_pts=0",
        "-ac", "1", "-ar", "16000", "-acodec", "pcm_s16le", audio_path
    ]
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=120)
    if proc.returncode != 0 or not os.path.exists(audio_path):
        print(f"⚠️  Could not extract audio track: {proc.stderr[-300:] if proc.stderr else 'unknown error'}")
        open(audio_path, "wb").close()


def _get_wav_duration(wav_path):
    try:
        with wave.open(wav_path, "rb") as wf:
            sr = wf.getframerate() or 16000
            return round(wf.getnframes() / float(sr), 2)
    except Exception:
        return 0.0


def _get_vosk_model(model_path="vosk-model-small-en-us-0.15"):
    """Load and cache the offline English Vosk model."""
    global _vosk_model
    if _vosk_model is not None:
        return _vosk_model
    resolved_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), model_path)
    if not os.path.exists(resolved_path):
        print(f"Vosk model not found at {resolved_path}. Please download and extract it.")
        return None
    with _vosk_lock:
        if _vosk_model is None:
            _vosk_model = Model(resolved_path)
    return _vosk_model


def transcribe_words_vosk(audio_path, model_path="vosk-model-small-en-us-0.15"):
    """Transcribe English speech from a 16kHz mono WAV into word timestamps."""
    if not os.path.exists(audio_path) or os.path.getsize(audio_path) == 0:
        return [], ""
    model = _get_vosk_model(model_path)
    if model is None:
        return [], ""
    words = []
    with wave.open(audio_path, "rb") as wf:
        if wf.getnframes() == 0:
            return [], ""
        rec = KaldiRecognizer(model, wf.getframerate())
        rec.SetWords(True)
        results = []
        while True:
            data = wf.readframes(4000)
            if len(data) == 0:
                break
            if rec.AcceptWaveform(data):
                results.append(json.loads(rec.Result()))
        results.append(json.loads(rec.FinalResult()))
    for res in results:
        for w in res.get("result", []):
            word_text = (w.get("word") or "").strip()
            if word_text:
                words.append({
                    "word": word_text,
                    "start": float(w["start"]),
                    "end": float(w["end"]),
                })
    transcript = " ".join(w["word"] for w in words)
    return words, transcript


def _group_caption_cues(words, max_words=4, max_chars=28, max_gap=0.75):
    """Group word timestamps into readable short-form English caption phrases (preserving word timings)."""
    if not words:
        return []
    cues = []
    buf = []

    def flush(items):
        return {
            "start": items[0]["start"],
            "end": max(items[-1]["end"], items[0]["start"] + 0.2),
            "text": " ".join(item["word"] for item in items),
            "words": [
                {"word": item["word"], "start": round(item["start"], 2), "end": round(item["end"], 2)}
                for item in items
            ],
        }

    for w in words:
        if buf:
            candidate_text = " ".join([item["word"] for item in buf] + [w["word"]])
            gap = w["start"] - buf[-1]["end"]
            if len(buf) >= max_words or len(candidate_text) > max_chars or gap > max_gap:
                cues.append(flush(buf))
                buf = []
        buf.append(w)
    if buf:
        cues.append(flush(buf))
    return cues


def format_vtt_time(seconds):
    h, rem = divmod(max(0.0, seconds), 3600)
    m, s = divmod(rem, 60)
    return f"{int(h):02}:{int(m):02}:{int(s):02}.{int((s - int(s)) * 1000):03}"


def format_ass_time(seconds):
    h, rem = divmod(max(0.0, seconds), 3600)
    m, s = divmod(rem, 60)
    cs = int(round((s - int(s)) * 100))
    if cs >= 100:
        cs = 99
    return f"{int(h)}:{int(m):02}:{int(s):02}.{cs:02}"


def write_vtt_subtitles(cues, vtt_path):
    with open(vtt_path, "w", encoding="utf-8") as f:
        f.write("WEBVTT\n\n")
        for idx, cue in enumerate(cues, 1):
            f.write(f"{idx}\n{format_vtt_time(cue['start'])} --> {format_vtt_time(cue['end'])}\n{cue['text']}\n\n")


# --- Clip Project & ASS Styling Helpers ---
ALLOWED_FONT_FAMILIES = {
    "Arial",
    "Impact",
    "Verdana",
    "Georgia",
    "Trebuchet MS",
    "Courier New",
}


def default_caption_style(video_w=1080, video_h=1920):
    return {
        "preset": "classic",
        "fontFamily": "Arial",
        "fontSize": max(24, round(min(video_w, video_h) * 0.055)),
        "textColor": "#FFFFFF",
        "highlightColor": "#FACC15",
        "outlineColor": "#000000",
        "outlineWidth": 4,
        "bgColor": "#000000",
        "bgOpacity": 0.0,
        "bold": True,
        "italic": False,
        "underline": False,
        "uppercase": True,
        "align": "center",
        "xPercent": 50,
        "yPercent": 82,
        "animation": "none",
    }


def hex_to_ass_color(hex_color, opacity=1.0):
    """Convert #RRGGBB + opacity (0..1) into ASS &HAABBGGRR (AA=00 opaque, FF transparent)."""
    cleaned = (hex_color or "#FFFFFF").strip().lstrip("#")
    if len(cleaned) == 3:
        cleaned = "".join(c * 2 for c in cleaned)
    if len(cleaned) != 6 or not re.match(r"^[0-9a-fA-F]{6}$", cleaned):
        cleaned = "FFFFFF"
    r = cleaned[0:2].upper()
    g = cleaned[2:4].upper()
    b = cleaned[4:6].upper()
    clamped_op = max(0.0, min(1.0, float(opacity)))
    alpha = int(round((1.0 - clamped_op) * 255))
    return f"&H{alpha:02X}{b}{g}{r}"


def _resolve_static_clip_path(filename):
    """Safely resolve a clip filename strictly inside STATIC_FOLDER."""
    safe_name = os.path.basename((filename or "").strip())
    if not safe_name or safe_name != (filename or "").strip():
        return None, None
    full_path = os.path.abspath(os.path.join(STATIC_FOLDER, safe_name))
    static_root = os.path.abspath(STATIC_FOLDER)
    if not full_path.startswith(static_root + os.sep):
        return None, None
    return safe_name, full_path


def _project_json_path(base_filename):
    stem = os.path.splitext(base_filename)[0]
    if stem.endswith("_cc"):
        stem = stem[:-3]
    return os.path.join(STATIC_FOLDER, f"{stem}.project.json")


def _get_video_info(video_path):
    w, h, cv_dur = 1080, 1920, 0.0
    cap = cv2.VideoCapture(video_path)
    if cap.isOpened():
        try:
            w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)) or 1080
            h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)) or 1920
            fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
            frames = cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0
            cv_dur = round(frames / fps, 2) if fps > 0 and frames > 0 else 0.0
        finally:
            cap.release()

    # Cross-check container duration via FFmpeg header to prevent VFR/WebM OpenCV drift
    try:
        ffmpeg_exe = _get_ffmpeg_location() or "ffmpeg"
        proc = subprocess.run([ffmpeg_exe, "-i", video_path], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", proc.stderr or "")
        if m:
            ff_dur = round(int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)), 2)
            if ff_dur > 0.1:
                return w, h, ff_dur
    except Exception:
        pass
    return w, h, cv_dur


def _parse_subtitle_file(sub_path):
    """Parse an existing VTT or SRT file into [{id, start, end, text}]."""
    if not sub_path or not os.path.exists(sub_path):
        return []
    cues = []
    time_re = re.compile(r"(\d+:\d{2}:\d{2}[.,]\d{3})\s*-->\s*(\d+:\d{2}:\d{2}[.,]\d{3})")

    def to_sec(ts):
        ts = ts.replace(",", ".")
        h, m, s = ts.split(":")
        return int(h) * 3600 + int(m) * 60 + float(s)

    with open(sub_path, "r", encoding="utf-8", errors="ignore") as f:
        lines = [line.rstrip("\r\n") for line in f]

    i = 0
    while i < len(lines):
        m = time_re.search(lines[i])
        if m:
            start_s = to_sec(m.group(1))
            end_s = to_sec(m.group(2))
            i += 1
            text_lines = []
            while i < len(lines) and lines[i].strip():
                text_lines.append(lines[i].strip())
                i += 1
            text = " ".join(text_lines).strip()
            if text:
                cues.append({
                    "id": f"cue_{len(cues) + 1}",
                    "start": round(start_s, 2),
                    "end": round(max(end_s, start_s + 0.2), 2),
                    "text": text,
                })
        i += 1
    return cues


def write_ass_subtitles(cues, ass_path, video_w=1080, video_h=1920, style=None, hook_banner=None):
    """Write stylized ASS subtitles (including word-level karaoke highlighting and optional Hook Banner)."""
    cfg = default_caption_style(video_w, video_h)
    if isinstance(style, dict):
        cfg.update(style)

    font_family = cfg.get("fontFamily", "Arial")
    if font_family not in ALLOWED_FONT_FAMILIES:
        font_family = "Arial"
    font_size = max(14, min(160, int(cfg.get("fontSize", 48))))
    animation = cfg.get("animation", "none")

    base_text_ass = hex_to_ass_color(cfg.get("textColor", "#FFFFFF"), 1.0)
    highlight_ass = hex_to_ass_color(cfg.get("highlightColor", "#FACC15"), 1.0)
    # In ASS karaoke (\kf), SecondaryColour is before sweep and PrimaryColour is highlighted
    primary_color = highlight_ass if animation == "karaoke" else base_text_ass
    secondary_color = base_text_ass if animation == "karaoke" else "&H000000FF"

    outline_color = hex_to_ass_color(cfg.get("outlineColor", "#000000"), 1.0)
    bg_opacity = max(0.0, min(1.0, float(cfg.get("bgOpacity", 0.0))))
    bg_color = hex_to_ass_color(cfg.get("bgColor", "#000000"), bg_opacity if bg_opacity > 0.05 else 0.5)
    outline_w = max(0.0, min(12.0, float(cfg.get("outlineWidth", 4))))
    border_style = 3 if bg_opacity > 0.05 else 1
    effective_outline = max(6, int(round(font_size * 0.18))) if border_style == 3 else outline_w
    shadow_depth = 0 if border_style == 3 else 2

    bold_flag = -1 if cfg.get("bold", True) else 0
    italic_flag = -1 if cfg.get("italic", False) else 0
    underline_flag = -1 if cfg.get("underline", False) else 0
    uppercase = bool(cfg.get("uppercase", False))

    align_mode = cfg.get("align", "center")
    # Preview centers caption box at (xPercent, yPercent) with translate(-50%, -50%), so anchor ASS at center (5)
    ass_align = 5 if align_mode in ("left", "center", "right") else 5
    x_pct = max(2.0, min(98.0, float(cfg.get("xPercent", 50))))
    y_pct = max(2.0, min(98.0, float(cfg.get("yPercent", 82))))
    x_px = int(round((x_pct / 100.0) * video_w))
    y_px = int(round((y_pct / 100.0) * video_h))

    margin_lr = max(24, int(video_w * 0.05))
    margin_v = max(24, int(video_h * 0.05))

    hb = hook_banner if isinstance(hook_banner, dict) else {}
    hb_text = (hb.get("text") or "").strip()
    hb_enabled = bool(hb.get("enabled") and hb_text)
    hb_size = max(22, min(96, int(round(video_h * 0.032))))
    hb_fg = hex_to_ass_color(hb.get("textColor", "#FFFFFF"), 1.0)
    hb_bg = hex_to_ass_color(hb.get("bgColor", "#FF5C35"), 0.92)

    header = (
        "[Script Info]\n"
        "ScriptType: v4.00+\n"
        f"PlayResX: {video_w}\n"
        f"PlayResY: {video_h}\n"
        "WrapStyle: 0\n\n"
        "[V4+ Styles]\n"
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
        "Alignment, MarginL, MarginR, MarginV, Encoding\n"
        f"Style: Default,{font_family},{font_size},{primary_color},{secondary_color},{outline_color},{bg_color},"
        f"{bold_flag},{italic_flag},{underline_flag},0,100,100,0,0,{border_style},{effective_outline},{shadow_depth},"
        f"{ass_align},{margin_lr},{margin_lr},{margin_v},1\n"
        f"Style: HookBanner,{font_family},{hb_size},{hb_fg},{hb_fg},{hb_bg},{hb_bg},"
        f"-1,0,0,0,100,100,0,0,3,{max(10, int(hb_size * 0.25))},0,8,{margin_lr},{margin_lr},{margin_v},1\n\n"
        "[Events]\n"
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
    )

    def _escape_ass(txt):
        return txt.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}").replace("\n", "\\N")

    with open(ass_path, "w", encoding="utf-8") as f:
        f.write(header)
        if hb_enabled:
            hb_dur = max(1.5, min(3.8, float(hb.get("duration", 3.5))))
            hb_y = max(40, int(round(video_h * 0.08)))
            f.write(
                f"Dialogue: 2,{format_ass_time(0.0)},{format_ass_time(hb_dur)},HookBanner,,0,0,0,,"
                f"{{\\an8\\pos({video_w // 2},{hb_y})\\fad(120,180)}}{_escape_ass(hb_text)}\n"
            )
        for cue in cues:
            raw_text = (cue.get("text") or "").strip()
            if not raw_text:
                continue
            anim_tag = ""
            if animation == "fade":
                anim_tag = r"\fad(140,140)"
            elif animation == "pop":
                anim_tag = r"\t(0,110,\fscx112\fscy112)\t(110,220,\fscx100\fscy100)"

            if animation == "karaoke":
                cue_words = cue.get("words") or []
                tokens = raw_text.split()
                if cue_words and len(cue_words) == len(tokens):
                    parts = []
                    for idx, w_obj in enumerate(cue_words):
                        w_txt = tokens[idx].upper() if uppercase else tokens[idx]
                        dur_cs = max(8, int(round((float(w_obj["end"]) - float(w_obj["start"])) * 100)))
                        parts.append(f"{{\\kf{dur_cs}}}{_escape_ass(w_txt)}")
                    body_text = " ".join(parts)
                else:
                    total_cs = max(15, int(round((float(cue["end"]) - float(cue["start"])) * 100)))
                    per_cs = max(8, total_cs // max(1, len(tokens)))
                    parts = [
                        f"{{\\kf{per_cs}}}{_escape_ass(tok.upper() if uppercase else tok)}"
                        for tok in tokens
                    ]
                    body_text = " ".join(parts)
            else:
                body_text = _escape_ass(raw_text.upper() if uppercase else raw_text)

            override = f"{{\\an{ass_align}\\pos({x_px},{y_px}){anim_tag}}}"
            f.write(f"Dialogue: 0,{format_ass_time(cue['start'])},{format_ass_time(cue['end'])},Default,,0,0,0,,{override}{body_text}\n")


def _get_video_dimensions(video_path):
    w, h, _ = _get_video_info(video_path)
    return w, h


def _has_audio_stream(video_path):
    ffmpeg_exe = _get_ffmpeg_location() or "ffmpeg"
    proc = subprocess.run([ffmpeg_exe, "-i", video_path], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    return "Audio:" in (proc.stderr or "")


def _compute_aspect_dimensions(vid_w, vid_h, aspect_ratio):
    ratios = {"9:16": 9 / 16, "16:9": 16 / 9, "1:1": 1.0}
    target = ratios.get(aspect_ratio)
    if not target or not vid_w or not vid_h:
        return vid_w, vid_h, None
    cur = vid_w / vid_h
    if abs(cur - target) < 0.02:
        return vid_w, vid_h, None
    if cur > target:
        out_h = vid_h - (vid_h % 2)
        out_w = int(round(out_h * target))
        out_w -= out_w % 2
    else:
        out_w = vid_w - (vid_w % 2)
        out_h = int(round(out_w / target))
        out_h -= out_h % 2
    out_w = max(2, out_w)
    out_h = max(2, out_h)
    return out_w, out_h, f"crop={out_w}:{out_h}:(iw-{out_w})/2:(ih-{out_h})/2"


def _detect_two_subjects_centers(video_path, vid_w, vid_h):
    """Detect left and right prominent speaker centers for two-face split-screen stacking."""
    if not video_path or not os.path.exists(video_path) or not vid_w or not vid_h:
        return None
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return None
    try:
        total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
        cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
        left_pts = []
        right_pts = []
        for idx in np.linspace(0, max(0, total - 1), num=min(8, max(1, total)), dtype=int):
            cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
            ret, frame = cap.read()
            if not ret:
                continue
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            faces = cascade.detectMultiScale(gray, 1.1, 4, minSize=(30, 30))
            if len(faces) >= 2:
                sorted_faces = sorted(faces, key=lambda r: r[2] * r[3], reverse=True)[:3]
                l_f = min(sorted_faces, key=lambda r: r[0])
                r_f = max(sorted_faces, key=lambda r: r[0])
                lx = l_f[0] + l_f[2] / 2.0
                rx = r_f[0] + r_f[2] / 2.0
                if rx - lx >= vid_w * 0.22:
                    left_pts.append((lx, l_f[1] + l_f[3] / 2.0))
                    right_pts.append((rx, r_f[1] + r_f[3] / 2.0))
        if not left_pts or not right_pts:
            return None
        lx_med = float(np.median([p[0] for p in left_pts]))
        ly_med = float(np.median([p[1] for p in left_pts]))
        rx_med = float(np.median([p[0] for p in right_pts]))
        ry_med = float(np.median([p[1] for p in right_pts]))
        return lx_med, ly_med, rx_med, ry_med
    finally:
        cap.release()


def _build_split_screen_filter(vid_w, vid_h, centers, out_w=1080, out_h=1920):
    """Build FFmpeg stacked top/bottom split-screen crop filter from two detected speaker centers."""
    lx, ly, rx, ry = centers
    half_h = (out_h // 2) - ((out_h // 2) % 2)
    tile_ratio = out_w / max(1, half_h)
    tile_h = vid_h - (vid_h % 2)
    tile_w = int(round(tile_h * tile_ratio))
    if tile_w > vid_w:
        tile_w = vid_w - (vid_w % 2)
        tile_h = int(round(tile_w / tile_ratio))
        tile_h -= tile_h % 2
    tile_w = max(2, tile_w - (tile_w % 2))
    tile_h = max(2, tile_h - (tile_h % 2))

    x1 = int(max(0, min(vid_w - tile_w, round(lx - tile_w / 2.0))))
    x2 = int(max(0, min(vid_w - tile_w, round(rx - tile_w / 2.0))))
    y1 = int(max(0, min(vid_h - tile_h, round(ly - tile_h * 0.45))))
    y2 = int(max(0, min(vid_h - tile_h, round(ry - tile_h * 0.45))))
    return (
        f"split[sp_top][sp_bot];"
        f"[sp_top]crop={tile_w}:{tile_h}:{x1}:{y1},scale={out_w}:{half_h},setsar=1[sp_t1];"
        f"[sp_bot]crop={tile_w}:{tile_h}:{x2}:{y2},scale={out_w}:{half_h},setsar=1[sp_b1];"
        f"[sp_t1][sp_b1]vstack=inputs=2"
    )


_CACHED_DEPTH_PIPE = "unset"
_CACHED_DEPTH_NAME = None
_DEPTH_LOAD_LOCK = threading.Lock()
_DEPTH_INFER_LOCK = threading.Lock()


def _load_neural_depth_pipeline():
    """Load Depth-Anything-V2 strictly from local HuggingFace cache once (thread-safe, offline-safe)."""
    global _CACHED_DEPTH_PIPE, _CACHED_DEPTH_NAME
    if _CACHED_DEPTH_PIPE != "unset":
        return _CACHED_DEPTH_PIPE, _CACHED_DEPTH_NAME

    with _DEPTH_LOAD_LOCK:
        if _CACHED_DEPTH_PIPE != "unset":
            return _CACHED_DEPTH_PIPE, _CACHED_DEPTH_NAME

        prev_offline = os.environ.get("HF_HUB_OFFLINE")
        os.environ["HF_HUB_OFFLINE"] = "1"
        try:
            import torch
            from transformers import AutoImageProcessor, AutoModelForDepthEstimation, pipeline as hf_pipeline
            device_arg = 0 if torch.cuda.is_available() else -1
            for model_id in (
                "depth-anything/Depth-Anything-V2-Base-hf",
                "depth-anything/Depth-Anything-V2-Small-hf",
                "LiheYoung/depth-anything-small-hf",
            ):
                try:
                    proc = AutoImageProcessor.from_pretrained(model_id, local_files_only=True)
                    mdl = AutoModelForDepthEstimation.from_pretrained(model_id, local_files_only=True)
                    _CACHED_DEPTH_PIPE = hf_pipeline(
                        "depth-estimation",
                        model=mdl,
                        image_processor=proc,
                        device=device_arg,
                    )
                    _CACHED_DEPTH_NAME = f"{model_id.split('/')[-1]} ({'CUDA GPU' if device_arg == 0 else 'CPU'})"
                    return _CACHED_DEPTH_PIPE, _CACHED_DEPTH_NAME
                except Exception:
                    continue
        except Exception:
            pass
        finally:
            if prev_offline is None:
                os.environ.pop("HF_HUB_OFFLINE", None)
            else:
                os.environ["HF_HUB_OFFLINE"] = prev_offline

        _CACHED_DEPTH_PIPE = None
        _CACHED_DEPTH_NAME = None
        return None, None


def _estimate_depth_map(img_bgr):
    """Estimate smooth float32 depth map [0=far background .. 1=near foreground] and engine label."""
    h, w = img_bgr.shape[:2]
    pipe, engine_name = _load_neural_depth_pipeline()

    if pipe is not None:
        try:
            from PIL import Image as PILImage
            rgb = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB)
            with _DEPTH_INFER_LOCK:
                res = pipe(PILImage.fromarray(rgb))
            d_arr = np.array(res["depth"], dtype=np.float32)
            d_min, d_max = float(d_arr.min()), float(d_arr.max())
            if d_max > d_min + 1e-5:
                d_norm = (d_arr - d_min) / (d_max - d_min)
                depth_full = cv2.resize(d_norm, (w, h), interpolation=cv2.INTER_CUBIC).astype(np.float32)
                depth_full = cv2.bilateralFilter(depth_full, 5, 0.05, 5.0)
                return np.clip(depth_full, 0.0, 1.0).astype(np.float32), (engine_name or "Depth-Anything-V2")
        except Exception as e:
            print(f"⚠️ Neural depth inference fallback: {e}")

    # Fast CPU studio depth heuristic fallback when neural model is not cached
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    y_norm = yy / max(1, h - 1)
    x_norm = xx / max(1, w - 1)

    radial_dist = np.sqrt(((x_norm - 0.5) * 1.15) ** 2 + ((y_norm - 0.55) * 0.95) ** 2)
    base_depth = np.clip(0.55 * y_norm + 0.35 * (1.0 - np.clip(radial_dist, 0.0, 1.0)), 0.05, 0.72)

    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    grad_mag = cv2.GaussianBlur(np.sqrt(gx * gx + gy * gy), (31, 31), 0)
    if float(grad_mag.max()) > 1e-5:
        grad_mag = grad_mag / float(grad_mag.max())
    depth = np.clip(base_depth + 0.25 * grad_mag, 0.0, 0.88).astype(np.float32)

    try:
        cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
        small_w = min(480, w)
        scale_f = small_w / float(w)
        small_gray = cv2.resize((gray * 255).astype(np.uint8), (small_w, max(2, int(h * scale_f))))
        faces = cascade.detectMultiScale(small_gray, 1.1, 4, minSize=(24, 24))
        for fx, fy, fw, fh in faces:
            cx = (fx + fw * 0.5) / scale_f
            cy = (fy + fh * 0.95) / scale_f
            rx = max(40.0, (fw * 1.45) / scale_f)
            ry = max(60.0, (fh * 2.2) / scale_f)
            blob = np.exp(-(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2))
            depth = np.maximum(depth, np.clip(0.35 + 0.65 * blob, 0.0, 1.0))
    except Exception:
        pass

    depth = cv2.GaussianBlur(depth.astype(np.float32), (21, 21), 0)
    d_min, d_max = float(depth.min()), float(depth.max())
    if d_max > d_min + 1e-5:
        depth = (depth - d_min) / (d_max - d_min)
    return depth.astype(np.float32), "OpenCV Structure Heuristic"


def _build_layered_depth_planes(frame_rgb, depth, bokeh_strength=0.0):
    """Decompose image + depth into 5 ordered strata with clean background disocclusion inpainting."""
    h, w = frame_rgb.shape[:2]
    far_frame = frame_rgb
    b_val = max(0.0, min(1.0, float(bokeh_strength)))
    if b_val > 0.04:
        k = int(round(3 + b_val * 12)) | 1
        blurred = cv2.GaussianBlur(frame_rgb, (k, k), 0)
        far_weight = np.clip((0.42 - depth) / 0.42, 0.0, 1.0)[..., None] * min(0.85, b_val * 0.85)
        far_frame = np.clip(frame_rgb.astype(np.float32) * (1.0 - far_weight) + blurred.astype(np.float32) * far_weight, 0, 255).astype(np.uint8)

    q1, q2, q3, q4 = np.percentile(depth, [22, 44, 66, 84]).tolist()
    cuts = [
        (-0.05, q1, 0.10),
        (q1, q2, 0.33),
        (q2, q3, 0.55),
        (q3, q4, 0.75),
        (q4, 1.05, 0.93),
    ]

    layers = []
    for idx, (lo, hi, rep_z) in enumerate(cuts):
        raw_mask = ((depth >= lo) & (depth <= hi)).astype(np.uint8) if idx > 0 else np.ones((h, w), dtype=np.uint8)
        src_img = far_frame if idx == 0 else frame_rgb

        if idx < len(cuts) - 1:
            occ_mask = (depth > hi).astype(np.uint8) * 255
            occ_mask = cv2.dilate(occ_mask, np.ones((7, 7), np.uint8), iterations=1)
            if int(occ_mask.sum()) > 0:
                sw, sh = max(64, w // 2), max(64, h // 2)
                small_img = cv2.resize(src_img, (sw, sh), interpolation=cv2.INTER_AREA)
                small_mask = cv2.resize(occ_mask, (sw, sh), interpolation=cv2.INTER_NEAREST)
                small_inp = cv2.inpaint(small_img, small_mask, 5, cv2.INPAINT_TELEA)
                inpainted_up = cv2.resize(small_inp, (w, h), interpolation=cv2.INTER_CUBIC)
                layer_bgr = np.where(occ_mask[..., None] > 0, inpainted_up, src_img)
            else:
                layer_bgr = src_img.copy()
            layer_alpha = np.ones((h, w), dtype=np.float32) if idx == 0 else cv2.GaussianBlur(
                ((depth >= lo)).astype(np.float32), (5, 5), 0
            )
        else:
            layer_bgr = src_img.copy()
            layer_alpha = cv2.GaussianBlur(raw_mask.astype(np.float32), (3, 3), 0)

        layers.append({
            "bgr": layer_bgr,
            "alpha": np.clip(layer_alpha, 0.0, 1.0).astype(np.float32),
            "z": float(rep_z),
        })
    return layers


def _interpolate_custom_keyframes(keyframes, t_sec, duration, easing="smooth"):
    """Interpolate Blender-style 180-deg camera keyframes at timestamp t_sec."""
    sorted_kfs = sorted(keyframes, key=lambda k: float(k.get("time", 0.0)))
    if len(sorted_kfs) == 1:
        k = sorted_kfs[0]
        return (
            float(k.get("locX", 0.0)),
            float(k.get("locY", 0.0)),
            float(k.get("locZ", 0.0)),
            float(k.get("rotX", 0.0)),
            float(k.get("rotY", 0.0)),
            float(k.get("rotZ", 0.0)),
            float(k.get("fov", 35.0)),
        )

    t_clamped = max(0.0, min(float(duration), float(t_sec)))
    k0 = sorted_kfs[0]
    k1 = sorted_kfs[-1]
    u = 0.0
    if t_clamped <= float(k0.get("time", 0.0)):
        k1 = k0
        u = 0.0
    elif t_clamped >= float(k1.get("time", duration)):
        k0 = k1
        u = 0.0
    else:
        for i in range(len(sorted_kfs) - 1):
            t_a = float(sorted_kfs[i].get("time", 0.0))
            t_b = float(sorted_kfs[i + 1].get("time", duration))
            if t_a <= t_clamped <= t_b:
                k0 = sorted_kfs[i]
                k1 = sorted_kfs[i + 1]
                span = max(1e-4, t_b - t_a)
                u = (t_clamped - t_a) / span
                break

    if easing == "smooth":
        u = 0.5 - 0.5 * math.cos(math.pi * max(0.0, min(1.0, u)))

    def _lerp(field, default):
        v0 = float(k0.get(field, default))
        v1 = float(k1.get(field, default))
        return v0 + (v1 - v0) * u

    return (
        _lerp("locX", 0.0),
        _lerp("locY", 0.0),
        _lerp("locZ", 0.0),
        _lerp("rotX", 0.0),
        _lerp("rotY", 0.0),
        _lerp("rotZ", 0.0),
        _lerp("fov", 35.0),
    )


def _render_3d_parallax_video(
    img_bgr,
    out_path,
    mode="orbit",
    angle_deg=35.0,
    depth_strength=0.75,
    duration=3.0,
    target_w=1080,
    target_h=1920,
    fps=60,
    bokeh_strength=0.0,
    clarity=0.22,
    custom_keyframes=None,
    easing="smooth",
):
    """Render high-clarity 5-layer 3D Camera MP4 using GPU bicubic grid_sample and optional Blender keyframes."""
    ih, iw = img_bgr.shape[:2]
    target_ratio = target_w / float(max(1, target_h))
    cur_ratio = iw / float(max(1, ih))
    if cur_ratio > target_ratio:
        crop_w = int(round(ih * target_ratio))
        x0 = max(0, (iw - crop_w) // 2)
        base_img = img_bgr[:, x0:x0 + crop_w]
    else:
        crop_h = int(round(iw / target_ratio))
        y0 = max(0, (ih - crop_h) // 2)
        base_img = img_bgr[y0:y0 + crop_h, :]

    frame_rgb = cv2.resize(base_img, (target_w, target_h), interpolation=cv2.INTER_LANCZOS4)
    c_val = max(0.0, min(0.6, float(clarity)))
    if c_val > 0.01:
        soft = cv2.GaussianBlur(frame_rgb, (0, 0), sigmaX=1.1)
        frame_rgb = cv2.addWeighted(frame_rgb, 1.0 + c_val, soft, -c_val, 0)

    depth, engine_name = _estimate_depth_map(frame_rgb)
    layers = _build_layered_depth_planes(frame_rgb, depth, bokeh_strength=bokeh_strength)

    angle_factor = max(0.2, min(1.5, float(angle_deg) / 40.0))
    strength = max(0.2, min(1.6, float(depth_strength))) * angle_factor
    total_frames = max(24, min(480, int(round(float(duration) * fps))))

    ffmpeg_exe = _get_ffmpeg_location() or "ffmpeg"
    work_dir = os.path.dirname(os.path.abspath(out_path))
    cmd = [
        ffmpeg_exe, "-y", "-loglevel", "error",
        "-f", "rawvideo", "-pix_fmt", "bgr24",
        "-s", f"{target_w}x{target_h}", "-r", str(int(fps)),
        "-i", "pipe:0",
        "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo",
        "-t", f"{total_frames / float(fps):.3f}",
        "-c:v", "libx264", "-preset", "medium", "-crf", "14", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-shortest",
        os.path.basename(out_path),
    ]
    proc = subprocess.Popen(cmd, cwd=work_dir, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    use_cuda = False
    try:
        import torch
        import torch.nn.functional as F
        if torch.cuda.is_available():
            use_cuda = True
    except Exception:
        use_cuda = False

    max_disp_x = 0.055 * strength
    max_disp_y = 0.032 * strength
    has_kfs = isinstance(custom_keyframes, list) and len(custom_keyframes) > 0

    def _pose(idx_f):
        t_val = idx_f / float(max(1, total_frames - 1))
        if has_kfs:
            t_sec = t_val * float(duration)
            lx, ly, lz, rx, ry, rz, fov = _interpolate_custom_keyframes(custom_keyframes, t_sec, duration, easing=easing)
            yaw = max(-1.6, min(1.6, lx * 1.15 - (rz / 45.0) * 0.75))
            pitch = max(-1.4, min(1.4, -lz * 1.05 + (rx / 30.0) * 0.65))
            roll_rad = math.radians(max(-20.0, min(20.0, ry)))
            lens_zoom = max(1.06, min(1.9, (fov / 35.0) + max(0.0, ly) * 0.35))
            return yaw, pitch, roll_rad, lens_zoom, 0.0
        if mode == "dolly":
            ease = 0.5 - 0.5 * math.cos(math.pi * t_val)
            yaw = 0.25 * math.sin(math.pi * t_val)
            pitch = -0.35 * ease
            zoom_s = 1.07 + 0.16 * ease * min(1.3, strength)
            arc_curve = 0.0
        elif mode == "arc":
            sweep = math.sin((t_val - 0.5) * math.pi)
            yaw = 1.35 * sweep
            pitch = 0.28 * math.cos(math.pi * t_val)
            zoom_s = 1.11 + 0.05 * (1.0 - abs(sweep))
            arc_curve = 0.065 * abs(sweep)
        elif mode == "handheld":
            yaw = 0.75 * math.sin(2.0 * math.pi * t_val) + 0.22 * math.sin(4.0 * math.pi * t_val)
            pitch = 0.55 * math.cos(2.0 * math.pi * t_val)
            zoom_s = 1.09 + 0.04 * math.sin(math.pi * t_val)
            arc_curve = 0.0
        else:
            sweep = math.sin((t_val - 0.5) * math.pi)
            yaw = sweep
            pitch = 0.25 * math.cos(math.pi * t_val)
            zoom_s = 1.09 + 0.035 * (1.0 - abs(sweep))
            arc_curve = 0.025 * abs(sweep)
        return yaw, pitch, 0.0, zoom_s, arc_curve

    try:
        if use_cuda:
            dev = torch.device("cuda")
            yy_t = torch.linspace(-1.0, 1.0, target_h, device=dev, dtype=torch.float32)
            xx_t = torch.linspace(-1.0, 1.0, target_w, device=dev, dtype=torch.float32)
            grid_y, grid_x = torch.meshgrid(yy_t, xx_t, indexing="ij")
            depth_t = torch.from_numpy(depth).to(dev)

            gpu_layers = []
            for lyr in layers:
                bgr_t = torch.from_numpy(lyr["bgr"].astype(np.float32) / 255.0).permute(2, 0, 1)
                a_t = torch.from_numpy(lyr["alpha"]).unsqueeze(0)
                packed = torch.cat([bgr_t, a_t], dim=0).unsqueeze(0).to(dev)
                gpu_layers.append((packed, lyr["z"]))

            with torch.no_grad():
                for idx in range(total_frames):
                    yaw, pitch, roll_rad, zoom_s, arc_curve = _pose(idx)
                    curve_zoom = 1.0 + arc_curve * (1.0 - grid_x * grid_x)
                    eff_zoom = zoom_s * curve_zoom

                    if abs(roll_rad) > 1e-4:
                        cr, sr = math.cos(roll_rad), math.sin(roll_rad)
                        rx_g = grid_x * cr - grid_y * sr
                        ry_g = grid_x * sr + grid_y * cr
                    else:
                        rx_g, ry_g = grid_x, grid_y

                    out_bgr = None
                    for l_idx, (packed, rep_z) in enumerate(gpu_layers):
                        local_z = (0.65 * rep_z + 0.35 * depth_t) - 0.40
                        gx = (rx_g / eff_zoom) + yaw * (max_disp_x * 2.0 * local_z + 0.042)
                        gy = (ry_g / eff_zoom) + pitch * (max_disp_y * 2.0 * local_z + 0.025)
                        grid = torch.stack([gx, gy], dim=-1).unsqueeze(0).clamp(-1.0, 1.0)
                        warped = F.grid_sample(packed, grid, mode="bicubic", padding_mode="border", align_corners=True)[0]
                        wbgr = warped[:3].clamp(0.0, 1.0)
                        wa = warped[3:4].clamp(0.0, 1.0)
                        if out_bgr is None or l_idx == 0:
                            out_bgr = wbgr
                        else:
                            out_bgr = wbgr * wa + out_bgr * (1.0 - wa)

                    frame_u8 = (out_bgr.clamp(0.0, 1.0).permute(1, 2, 0) * 255.0).to(torch.uint8).cpu().numpy()
                    proc.stdin.write(frame_u8.tobytes())
        else:
            yy, xx = np.mgrid[0:target_h, 0:target_w].astype(np.float32)
            cx = (target_w - 1) / 2.0
            cy = (target_h - 1) / 2.0
            nx = (xx - cx) / max(1.0, target_w / 2.0)

            for idx in range(total_frames):
                yaw, pitch, roll_rad, zoom_s, arc_curve = _pose(idx)
                curve_zoom = 1.0 + arc_curve * (1.0 - nx * nx)
                eff_zoom = zoom_s * curve_zoom

                comp = None
                for l_idx, lyr in enumerate(layers):
                    local_z = (0.65 * lyr["z"] + 0.35 * depth) - 0.40
                    sx = np.clip(cx + (xx - cx) / eff_zoom + yaw * target_w * (max_disp_x * local_z + 0.021), 0.0, float(target_w - 1)).astype(np.float32)
                    sy = np.clip(cy + (yy - cy) / eff_zoom + pitch * target_h * (max_disp_y * local_z + 0.013), 0.0, float(target_h - 1)).astype(np.float32)
                    wbgr = cv2.remap(lyr["bgr"], sx, sy, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
                    if comp is None or l_idx == 0:
                        comp = wbgr
                    else:
                        wa = cv2.remap(lyr["alpha"], sx, sy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)[..., None]
                        comp = wbgr * wa + comp * (1.0 - wa)
                proc.stdin.write(np.clip(comp, 0, 255).astype(np.uint8).tobytes())
    finally:
        if proc.stdin:
            proc.stdin.close()
        proc.wait()

    if proc.returncode != 0 or not os.path.exists(out_path):
        return None, False, engine_name

    depth_vis = cv2.applyColorMap((np.clip(depth, 0, 1) * 255).astype(np.uint8), cv2.COLORMAP_INFERNO)
    depth_path = out_path.replace(".mp4", "_depth.jpg")
    cv2.imwrite(depth_path, depth_vis, [int(cv2.IMWRITE_JPEG_QUALITY), 90])
    return depth_path, True, engine_name


def _detect_audio_silences(video_path, min_silence=0.35, noise_db=-34):
    """Run FFmpeg silencedetect to return non-silent keep segments [{srcStart, srcEnd}]."""
    _, _, total_dur = _get_video_info(video_path)
    if total_dur <= 0.5:
        return [], 0, 0.0
    if not _has_audio_stream(video_path):
        return [{"srcStart": 0.0, "srcEnd": round(total_dur, 2)}], 0, 0.0

    ffmpeg_exe = _get_ffmpeg_location() or "ffmpeg"
    cmd = [
        ffmpeg_exe, "-i", video_path,
        "-af", f"silencedetect=noise={int(noise_db)}dB:d={float(min_silence):.2f}",
        "-f", "null", "-",
    ]
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=120)
    stderr_txt = proc.stderr or ""

    starts = [float(x) for x in re.findall(r"silence_start:\s*([0-9.]+)", stderr_txt)]
    ends = [float(x) for x in re.findall(r"silence_end:\s*([0-9.]+)", stderr_txt)]
    silences = []
    for idx, st in enumerate(starts):
        en = ends[idx] if idx < len(ends) else total_dur
        if en - st >= min_silence:
            silences.append((max(0.0, st), min(total_dur, en)))

    if not silences:
        return [{"srcStart": 0.0, "srcEnd": round(total_dur, 2)}], 0, 0.0

    pad = 0.07
    keeps = []
    cursor = 0.0
    saved = 0.0
    for s_start, s_end in silences:
        k_end = max(cursor, min(total_dur, s_start + pad))
        if k_end - cursor >= 0.25:
            keeps.append({"srcStart": round(cursor, 2), "srcEnd": round(k_end, 2)})
        next_cursor = max(cursor, s_end - pad)
        saved += max(0.0, next_cursor - k_end)
        cursor = next_cursor
    if total_dur - cursor >= 0.25:
        keeps.append({"srcStart": round(cursor, 2), "srcEnd": round(total_dur, 2)})

    if not keeps:
        return [{"srcStart": 0.0, "srcEnd": round(total_dur, 2)}], 0, 0.0
    return keeps, len(silences), round(saved, 2)


def _render_cover_thumbnail(video_path, timestamp, out_jpg_path, headline="", text_color="#FFFFFF", accent_color="#FF5C35"):
    """Extract a crisp frame at timestamp and overlay optional creator cover headline."""
    from PIL import Image as PILImage, ImageDraw, ImageFont

    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return False
    try:
        fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
        target_frame = max(0, min(total_frames - 1, int(round(max(0.0, float(timestamp)) * fps))))
        cap.set(cv2.CAP_PROP_POS_FRAMES, target_frame)
        ret, frame = cap.read()
        if not ret:
            cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
            ret, frame = cap.read()
        if not ret:
            return False
    finally:
        cap.release()

    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
    img = PILImage.fromarray(rgb).convert("RGBA")
    w, h = img.size

    clean_title = (headline or "").strip()
    if clean_title:
        overlay = PILImage.new("RGBA", (w, h), (0, 0, 0, 0))
        draw = ImageDraw.Draw(overlay)
        # Subtle dark bottom & top gradient band for readability
        draw.rectangle([0, int(h * 0.68), w, h], fill=(7, 8, 12, 165))
        draw.rectangle([int(w * 0.06), int(h * 0.72), int(w * 0.06) + 8, int(h * 0.88)], fill=accent_color)

        font_size = max(24, min(72, int(h * 0.045)))
        font = None
        for f_name in ("arialbd.ttf", "arial.ttf", "DejaVuSans-Bold.ttf"):
            try:
                font = ImageFont.truetype(f_name, font_size)
                break
            except Exception:
                continue
        if font is None:
            font = ImageFont.load_default()

        # Word-wrap title cleanly
        words = clean_title.split()
        lines = []
        cur_line = []
        for wd in words:
            trial = " ".join(cur_line + [wd])
            if len(trial) > 22 and cur_line:
                lines.append(" ".join(cur_line))
                cur_line = [wd]
            else:
                cur_line.append(wd)
        if cur_line:
            lines.append(" ".join(cur_line))

        y_txt = int(h * 0.72)
        x_txt = int(w * 0.095)
        for line in lines[:3]:
            draw.text((x_txt + 2, y_txt + 2), line, font=font, fill=(0, 0, 0, 220))
            draw.text((x_txt, y_txt), line, font=font, fill=text_color)
            y_txt += int(font_size * 1.2)
        img = PILImage.alpha_composite(img, overlay)

    img.convert("RGB").save(out_jpg_path, "JPEG", quality=92)
    return os.path.exists(out_jpg_path)


def _compute_aspect_crop_box(vid_w, vid_h, out_w, out_h):
    """Return source crop dimensions (crop_w, crop_h) matching out_w/out_h inside vid_w x vid_h."""
    target = out_w / max(1.0, float(out_h))
    cur = vid_w / max(1.0, float(vid_h))
    if cur > target:
        ch = vid_h - (vid_h % 2)
        cw = int(round(ch * target))
        cw -= cw % 2
    else:
        cw = vid_w - (vid_w % 2)
        ch = int(round(cw / target))
        ch -= ch % 2
    return max(2, min(vid_w, cw)), max(2, min(vid_h, ch))


def _build_blur_fill_filter(out_w, out_h):
    """Fit any aspect inside out_w x out_h over a matching Gaussian-blurred background."""
    return (
        f"split[bf_bg][bf_fg];"
        f"[bf_bg]scale={out_w}:{out_h}:force_original_aspect_ratio=increase,crop={out_w}:{out_h},boxblur=24:6,setsar=1[bf_b];"
        f"[bf_fg]scale={out_w}:{out_h}:force_original_aspect_ratio=decrease,setsar=1[bf_f];"
        f"[bf_b][bf_f]overlay=(W-w)/2:(H-h)/2"
    )


def _build_face_track_crop_filter(video_path, vid_w, vid_h, out_w, out_h):
    """Detect active speaker face across timeline and emit smooth dynamic FFmpeg crop expression."""
    if not video_path or not os.path.exists(video_path) or not vid_w or not vid_h:
        return None
    cw, ch = _compute_aspect_crop_box(vid_w, vid_h, out_w, out_h)
    max_x = max(0, vid_w - cw)
    max_y = max(0, vid_h - ch)
    if max_x < 8 and max_y < 8:
        return f"scale={out_w}:{out_h},setsar=1"

    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return None
    pts = []
    try:
        fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        total_f = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
        dur = total_f / max(1.0, fps)
        num_samples = max(4, min(14, int(round(dur * 1.2))))
        cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
        ema_x = (vid_w - cw) / 2.0
        ema_y = (vid_h - ch) / 2.0
        for f_idx in np.linspace(0, max(0, total_f - 1), num=num_samples, dtype=int):
            cap.set(cv2.CAP_PROP_POS_FRAMES, int(f_idx))
            ret, frame = cap.read()
            if not ret:
                continue
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            faces = cascade.detectMultiScale(gray, 1.12, 4, minSize=(28, 28))
            if len(faces) > 0:
                best = max(faces, key=lambda r: r[2] * r[3])
                tx = max(0.0, min(float(max_x), (best[0] + best[2] / 2.0) - cw / 2.0))
                ty = max(0.0, min(float(max_y), (best[1] + best[3] * 0.45) - ch / 2.0))
                ema_x = 0.55 * ema_x + 0.45 * tx
                ema_y = 0.65 * ema_y + 0.35 * ty
            pts.append((float(f_idx) / max(1.0, fps), int(round(ema_x)), int(round(ema_y))))
    finally:
        cap.release()

    if len(pts) < 2:
        x0 = pts[0][1] if pts else max_x // 2
        y0 = pts[0][2] if pts else max_y // 2
        return f"crop={cw}:{ch}:{x0}:{y0},scale={out_w}:{out_h},setsar=1"

    def _piecewise_expr(coord_idx):
        expr = str(pts[-1][coord_idx])
        for i in range(len(pts) - 2, -1, -1):
            t0, c0 = pts[i][0], pts[i][coord_idx]
            t1, c1 = pts[i + 1][0], pts[i + 1][coord_idx]
            dt = max(0.05, t1 - t0)
            seg_expr = f"{c0}+({c1 - c0})*(t-{t0:.2f})/{dt:.2f}" if c1 != c0 else str(c0)
            expr = f"if(lt(t,{t1:.2f}),{seg_expr},{expr})"
        return expr

    x_expr = _piecewise_expr(1) if max_x >= 8 else "0"
    y_expr = _piecewise_expr(2) if max_y >= 8 else "0"
    return f"crop={cw}:{ch}:x='{x_expr}':y='{y_expr}',scale={out_w}:{out_h},setsar=1"


def _load_pil_font(size_px, bold=True):
    from PIL import ImageFont
    candidates = (
        ["arialbd.ttf", "DejaVuSans-Bold.ttf", "arial.ttf"]
        if bold
        else ["arial.ttf", "DejaVuSans.ttf", "arialbd.ttf"]
    )
    for f_name in candidates:
        try:
            return ImageFont.truetype(f_name, int(max(12, size_px)))
        except Exception:
            continue
    return ImageFont.load_default()


def _hex_to_rgb_tuple(hex_str, default=(255, 255, 255)):
    try:
        s = (hex_str or "").strip().lstrip("#")
        if len(s) == 3:
            s = "".join(c * 2 for c in s)
        return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))
    except Exception:
        return default


def _render_pil_text_callout_png(ov, canvas_w, canvas_h, out_png_path):
    """Render an independent text callout/badge/sticker with rounded box & drop shadow to RGBA PNG."""
    from PIL import Image as PILImage, ImageDraw

    raw_text = (ov.get("text") or "").strip()
    if not raw_text:
        return False
    font_size = max(18, min(140, int(round(float(ov.get("fontSize", 42)) * (canvas_h / 960.0)))))
    bold = bool(ov.get("bold", True))
    font = _load_pil_font(font_size, bold=bold)
    badge_style = (ov.get("badgeStyle") or "pill").strip().lower()
    fg_rgb = _hex_to_rgb_tuple(ov.get("textColor"), (255, 255, 255))
    bg_rgb = _hex_to_rgb_tuple(ov.get("bgColor"), (17, 24, 39))
    bg_op = max(0.0, min(1.0, float(ov.get("bgOpacity", 0.85))))

    dummy = PILImage.new("RGBA", (10, 10))
    d0 = ImageDraw.Draw(dummy)
    lines = raw_text.split("\n")[:4]
    line_boxes = [d0.textbbox((0, 0), ln, font=font) for ln in lines]
    max_tw = max((b[2] - b[0] for b in line_boxes), default=40)
    line_h = max((b[3] - b[1] for b in line_boxes), default=font_size) + int(font_size * 0.25)

    pad_x = int(font_size * 0.65)
    pad_y = int(font_size * 0.42)
    box_w = min(canvas_w - 20, max_tw + pad_x * 2 + 16)
    box_h = line_h * len(lines) + pad_y * 2 + 12
    box_w += box_w % 2
    box_h += box_h % 2

    img = PILImage.new("RGBA", (max(4, box_w), max(4, box_h)), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    rect = [4, 4, box_w - 5, box_h - 5]

    if bg_op > 0.04 or badge_style in ("pill", "neon", "callout"):
        alpha_bg = int(round(max(0.75 if badge_style in ("pill", "callout") else 0.0, bg_op) * 255))
        radius = box_h // 2 if badge_style == "pill" else max(10, int(font_size * 0.3))
        draw.rounded_rectangle(rect, radius=radius, fill=(*bg_rgb, alpha_bg))
        if badge_style == "neon":
            draw.rounded_rectangle(rect, radius=radius, outline=(*fg_rgb, 230), width=3)
        elif badge_style == "callout":
            draw.rounded_rectangle(rect, radius=radius, outline=(255, 255, 255, 160), width=2)

    cur_y = 4 + pad_y
    for idx_l, ln in enumerate(lines):
        bw = line_boxes[idx_l][2] - line_boxes[idx_l][0]
        tx = max(6, (box_w - bw) // 2)
        draw.text((tx + 2, cur_y + 2), ln, font=font, fill=(0, 0, 0, 195))
        draw.text((tx, cur_y), ln, font=font, fill=(*fg_rgb, 255))
        cur_y += line_h

    img.save(out_png_path, "PNG")
    return True


def _render_pil_text_behind_rgba(tb_cfg, out_w, out_h):
    """Render bold Text-Behind-Person RGBA layer matching canvas dimensions."""
    from PIL import Image as PILImage, ImageDraw

    text = (tb_cfg.get("text") or "").strip()
    if not text:
        return None
    font_size = max(36, min(260, int(round(float(tb_cfg.get("fontSize", 110)) * (out_h / 1080.0)))))
    font = _load_pil_font(font_size, bold=True)
    fg_rgb = _hex_to_rgb_tuple(tb_cfg.get("color"), (255, 255, 255))
    opacity = max(0.15, min(1.0, float(tb_cfg.get("opacity", 0.95))))
    y_pct = max(10.0, min(90.0, float(tb_cfg.get("yPercent", 30.0))))

    canvas = PILImage.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    lines = text.upper().split("\n")[:2]
    total_h = len(lines) * int(font_size * 1.05)
    start_y = int(round((y_pct / 100.0) * out_h - total_h / 2.0))
    alpha = int(round(opacity * 255))
    for i, ln in enumerate(lines):
        bbox = draw.textbbox((0, 0), ln, font=font)
        tw = bbox[2] - bbox[0]
        tx = (out_w - tw) // 2
        ty = start_y + i * int(font_size * 1.05)
        draw.text((tx + 4, ty + 6), ln, font=font, fill=(0, 0, 0, int(alpha * 0.45)))
        draw.text((tx, ty), ln, font=font, fill=(*fg_rgb, alpha))
    return np.array(canvas)  # RGBA uint8


def _apply_depth_compositing_pass(
    in_video_path,
    out_video_path,
    depth_blur=0.0,
    blur_threshold=0.45,
    text_behind=None,
    bg_removal=None,
):
    """Apply CUDA Depth-Anything-V2 Studio Background Blur, Depth Cutout Removal/Replacement, and/or Text-Behind-Person."""
    cap = cv2.VideoCapture(in_video_path)
    if not cap.isOpened():
        return False
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    vid_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    vid_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
    vid_w -= vid_w % 2
    vid_h -= vid_h % 2

    bgr_cfg = bg_removal if isinstance(bg_removal, dict) and bg_removal.get("enabled") and (bg_removal.get("method") or "depth") == "depth" else None
    effective_thresh = float(bgr_cfg.get("threshold", blur_threshold)) if bgr_cfg else float(blur_threshold or 0.45)

    custom_bg_frame = None
    if bgr_cfg:
        bmode = (bgr_cfg.get("bgMode") or "solid").strip().lower()
        c1 = _hex_to_rgb_tuple(bgr_cfg.get("bgColor"), (16, 20, 34))
        c2 = _hex_to_rgb_tuple(bgr_cfg.get("bgColor2"), (58, 28, 96))
        if bmode == "image" and bgr_cfg.get("bgImageFilename"):
            img_p = os.path.join(OVERLAY_FOLDER, os.path.basename(str(bgr_cfg["bgImageFilename"])))
            if os.path.exists(img_p):
                loaded_bg = cv2.imread(img_p)
                if loaded_bg is not None:
                    custom_bg_frame = cv2.resize(loaded_bg, (vid_w, vid_h), interpolation=cv2.INTER_LANCZOS4).astype(np.float32)
        if custom_bg_frame is None and bmode == "gradient":
            grad = np.zeros((vid_h, vid_w, 3), dtype=np.float32)
            for ci, bgr_i in enumerate((2, 1, 0)):
                grad[:, :, ci] = np.linspace(float(c1[bgr_i]), float(c2[bgr_i]), vid_h, dtype=np.float32)[:, None]
            custom_bg_frame = grad
        elif custom_bg_frame is None and bmode in ("solid", "black"):
            fill_rgb = (0, 0, 0) if bmode == "black" else c1
            custom_bg_frame = np.full((vid_h, vid_w, 3), (fill_rgb[2], fill_rgb[1], fill_rgb[0]), dtype=np.float32)

    tb_cfg = text_behind if isinstance(text_behind, dict) and text_behind.get("enabled") and (text_behind.get("text") or "").strip() else None
    tb_rgba = _render_pil_text_behind_rgba(tb_cfg, vid_w, vid_h) if tb_cfg else None
    tb_rgb_bgr = tb_rgba[:, :, :3][:, :, ::-1].astype(np.float32) if tb_rgba is not None else None
    tb_alpha = (tb_rgba[:, :, 3:4].astype(np.float32) / 255.0) if tb_rgba is not None else None
    tb_s = max(0.0, float(tb_cfg.get("start", 0.0))) if tb_cfg else 0.0
    tb_e = float(tb_cfg.get("end", 9999.0)) if tb_cfg else 0.0

    # Sample keyframe depth maps on GPU cleanly with temporal interpolation & EMA smoothing
    step = 3
    key_indices = sorted(set(list(range(0, total_frames, step)) + [total_frames - 1]))
    depth_small_w = 256
    depth_small_h = max(64, int(round(depth_small_w * vid_h / max(1.0, float(vid_w)))))

    key_depths = {}
    ema_depth = None
    try:
        for k_idx in key_indices:
            cap.set(cv2.CAP_PROP_POS_FRAMES, int(k_idx))
            ret, fr = cap.read()
            if not ret:
                continue
            small_fr = cv2.resize(fr, (depth_small_w, depth_small_h), interpolation=cv2.INTER_AREA)
            d_raw, _ = _estimate_depth_map(small_fr)
            d_f32 = np.clip(d_raw.astype(np.float32), 0.0, 1.0)
            ema_depth = d_f32 if ema_depth is None else (0.35 * ema_depth + 0.65 * d_f32)
            key_depths[k_idx] = ema_depth.copy()

        cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
        ffmpeg_exe = _get_ffmpeg_location() or "ffmpeg"
        cmd = [
            ffmpeg_exe, "-y",
            "-f", "rawvideo", "-vcodec", "rawvideo", "-pix_fmt", "bgr24",
            "-s", f"{vid_w}x{vid_h}", "-r", f"{fps:.3f}", "-i", "-",
            "-i", os.path.basename(in_video_path),
            "-map", "0:v", "-map", "1:a?",
            "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-pix_fmt", "yuv420p",
            "-c:a", "copy",
            os.path.basename(out_video_path),
        ]
        work_dir = os.path.dirname(os.path.abspath(out_video_path))
        proc = subprocess.Popen(cmd, cwd=work_dir, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

        eff_blur = max(float(depth_blur or 0.0), 0.72 if (bgr_cfg and (bgr_cfg.get("bgMode") == "blur")) else 0.0)
        blur_k = max(5, int(round(11 + eff_blur * 38)) | 1)
        sorted_keys = sorted(key_depths.keys())
        k_ptr = 0
        try:
            for f_idx in range(total_frames):
                ret, frame = cap.read()
                if not ret:
                    break
                if frame.shape[1] != vid_w or frame.shape[0] != vid_h:
                    frame = frame[:vid_h, :vid_w]

                if not sorted_keys:
                    proc.stdin.write(frame.tobytes())
                    continue

                while k_ptr + 1 < len(sorted_keys) and sorted_keys[k_ptr + 1] < f_idx:
                    k_ptr += 1
                k0 = sorted_keys[k_ptr]
                k1 = sorted_keys[min(len(sorted_keys) - 1, k_ptr + 1)]
                if k1 == k0:
                    d_cur_small = key_depths[k0]
                else:
                    w = (f_idx - k0) / float(k1 - k0)
                    d_cur_small = (1.0 - w) * key_depths[k0] + w * key_depths[k1]

                depth_full = cv2.resize(d_cur_small, (vid_w, vid_h), interpolation=cv2.INTER_LINEAR)
                fg_span = 0.09
                fg_alpha = np.clip((depth_full - (effective_thresh - fg_span * 0.5)) / fg_span, 0.0, 1.0)
                fg_alpha = cv2.GaussianBlur(fg_alpha, (7, 7), 0)[..., None]

                frame_f = frame.astype(np.float32)
                if custom_bg_frame is not None:
                    bg_layer = custom_bg_frame
                elif eff_blur > 0.02:
                    blurred_bg = cv2.GaussianBlur(frame, (blur_k, blur_k), 0).astype(np.float32)
                    bg_weight = np.clip((effective_thresh + 0.06 - depth_full) / 0.25, 0.0, 1.0)[..., None] * min(1.0, eff_blur * 1.15)
                    bg_layer = frame_f * (1.0 - bg_weight) + blurred_bg * bg_weight
                else:
                    bg_layer = frame_f

                t_sec = f_idx / max(1.0, fps)
                if tb_rgb_bgr is not None and tb_s <= t_sec <= tb_e:
                    behind_comp = bg_layer * (1.0 - tb_alpha) + tb_rgb_bgr * tb_alpha
                    final_f = behind_comp * (1.0 - fg_alpha) + frame_f * fg_alpha
                elif custom_bg_frame is not None or eff_blur > 0.02:
                    final_f = bg_layer * (1.0 - fg_alpha) + frame_f * fg_alpha
                else:
                    final_f = frame_f

                proc.stdin.write(np.clip(final_f, 0, 255).astype(np.uint8).tobytes())
        finally:
            if proc.stdin:
                proc.stdin.close()
            proc.wait()
        return proc.returncode == 0 and os.path.exists(out_video_path)
    finally:
        cap.release()


def render_project_ffmpeg(
    input_path,
    segments,
    ass_path,
    output_path,
    volume=1.0,
    filter_preset="none",
    adjustments=None,
    crop_filter=None,
    bg_music_path=None,
    music_volume=0.25,
    duck_music=True,
    audio_segments=None,
    voice_enhance=False,
    auto_zoom=False,
    out_w=None,
    out_h=None,
    fit_mode="cover",
    text_overlays=None,
    media_overlays=None,
    retention_overlays=None,
    depth_blur=0.0,
    depth_threshold=0.45,
    text_behind=None,
    bg_removal=None,
    replace_audio_path=None,
):
    """Full creator NLE render: multi-source cuts, transitions, 2D transforms, face-track/blur-fill, chroma/depth BG removal, CUDA depth bokeh & text-behind-person, media/text/retention overlays, replaced voiceover, SFX + BG music."""
    ffmpeg_exe = _get_ffmpeg_location() or "ffmpeg"
    work_dir = os.path.dirname(os.path.abspath(input_path))
    adj = adjustments or {}
    brightness = max(-0.5, min(0.5, float(adj.get("brightness", 0.0))))
    contrast = max(0.5, min(1.8, float(adj.get("contrast", 1.0))))
    saturation = max(0.0, min(2.0, float(adj.get("saturation", 1.0))))
    vol = max(0.0, min(2.0, float(volume)))
    m_vol = max(0.0, min(1.5, float(music_volume)))

    base_w, base_h, _ = _get_video_info(input_path)
    norm_w = (out_w or base_w or 1080)
    norm_h = (out_h or base_h or 1920)
    norm_w -= norm_w % 2
    norm_h -= norm_h % 2

    bgr_cfg = bg_removal if isinstance(bg_removal, dict) and bg_removal.get("enabled") else None
    need_chroma_bg = bool(bgr_cfg and bgr_cfg.get("method") == "chroma")
    need_depth_pass = (float(depth_blur or 0.0) > 0.02) or (
        isinstance(text_behind, dict) and bool(text_behind.get("enabled")) and bool((text_behind.get("text") or "").strip())
    ) or bool(bgr_cfg and (bgr_cfg.get("method") or "depth") == "depth")

    # Register unique video input sources across segments (base clip + 3D Frame + Freeze Frame)
    video_inputs = [os.path.abspath(input_path)]
    video_idx_map = {video_inputs[0]: 0}
    has_audio_map = {0: _has_audio_stream(video_inputs[0])}
    for seg in segments:
        sf = seg.get("srcFilename")
        if sf:
            cand = os.path.abspath(os.path.join(work_dir, os.path.basename(sf)))
            if os.path.exists(cand) and cand not in video_idx_map:
                vidx = len(video_inputs)
                video_inputs.append(cand)
                video_idx_map[cand] = vidx
                has_audio_map[vidx] = _has_audio_stream(cand)

    has_any_voice_audio = any(has_audio_map.values())
    filter_parts = []
    v_labels = []
    a_labels = []
    seg_durs = []

    for idx, seg in enumerate(segments):
        s = max(0.0, float(seg["srcStart"]))
        e = max(s + 0.1, float(seg["srcEnd"]))
        spd = max(0.5, min(2.0, float(seg.get("speed", 1.0))))
        seg_dur = (e - s) / spd
        seg_durs.append(seg_dur)

        sf = seg.get("srcFilename")
        cand = os.path.abspath(os.path.join(work_dir, os.path.basename(sf))) if sf else video_inputs[0]
        v_inp = video_idx_map.get(cand, 0)

        v_raw_lbl = f"[vraw{idx}]"
        v_seg = f"[{v_inp}:v]trim=start={s:.3f}:end={e:.3f},setpts=(PTS-STARTPTS)/{spd:.4f},fps=30,format=yuv420p"
        if v_inp == 0 and crop_filter:
            if ";" in crop_filter:
                filter_parts.append(f"{v_seg}{v_raw_lbl}")
                filter_parts.append(f"{v_raw_lbl}{crop_filter},scale={norm_w}:{norm_h},setsar=1[vfit{idx}]")
            else:
                filter_parts.append(f"{v_seg},{crop_filter},scale={norm_w}:{norm_h},setsar=1[vfit{idx}]")
        else:
            if fit_mode == "blur_fill":
                filter_parts.append(f"{v_seg}{v_raw_lbl}")
                filter_parts.append(f"{v_raw_lbl}{_build_blur_fill_filter(norm_w, norm_h)}[vfit{idx}]")
            else:
                filter_parts.append(
                    f"{v_seg},scale={norm_w}:{norm_h}:force_original_aspect_ratio=increase,crop={norm_w}:{norm_h},setsar=1[vfit{idx}]"
                )

        # Apply per-segment 2D Transform (scale, panX, panY, rotate)
        z_scale = max(0.5, min(2.5, float(seg.get("scale", 1.0))))
        pan_x = max(-50.0, min(50.0, float(seg.get("panX", 0.0))))
        pan_y = max(-50.0, min(50.0, float(seg.get("panY", 0.0))))
        rot_deg = max(-45.0, min(45.0, float(seg.get("rotate", 0.0))))

        xform_chain = []
        if abs(z_scale - 1.0) > 0.01 or abs(pan_x) > 0.2 or abs(pan_y) > 0.2:
            sw = max(2, int(round(norm_w * z_scale)) & ~1)
            sh = max(2, int(round(norm_h * z_scale)) & ~1)
            pw = max(norm_w, sw)
            ph = max(norm_h, sh)
            cx = int(max(0, min(pw - norm_w, round((pw - norm_w) / 2.0 - (pan_x / 100.0) * norm_w))))
            cy = int(max(0, min(ph - norm_h, round((ph - norm_h) / 2.0 - (pan_y / 100.0) * norm_h))))
            xform_chain.append(f"scale={sw}:{sh},pad={pw}:{ph}:(ow-iw)/2:(oh-ih)/2:black,crop={norm_w}:{norm_h}:{cx}:{cy}")
        if abs(rot_deg) > 0.2:
            xform_chain.append(f"rotate={math.radians(rot_deg):.4f}:ow={norm_w}:oh={norm_h}:c=black")

        if xform_chain:
            filter_parts.append(f"[vfit{idx}]{','.join(xform_chain)},setsar=1[v{idx}]")
        else:
            filter_parts.append(f"[vfit{idx}]null[v{idx}]")
        v_labels.append(f"[v{idx}]")

        if has_any_voice_audio:
            if has_audio_map.get(v_inp, False):
                filter_parts.append(
                    f"[{v_inp}:a]atrim=start={s:.3f}:end={e:.3f},asetpts=PTS-STARTPTS,atempo={spd:.4f},aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[a{idx}]"
                )
            else:
                filter_parts.append(
                    f"anullsrc=r=44100:cl=stereo:d={seg_dur:.3f},aformat=sample_fmts=fltp:channel_layouts=stereo[a{idx}]"
                )
            a_labels.append(f"[a{idx}]")

    # Join segments with optional transitions (xfade + acrossfade)
    n = len(segments)
    xf_map = {
        "fade": "fade",
        "flash": "fadewhite",
        "slide": "smoothleft",
        "zoom": "circleopen",
    }
    has_transitions = n > 1 and any((segments[i].get("transition") or "none") in xf_map for i in range(1, n))

    if n == 1:
        v_cur = "[v0]"
        a_cur = "[a0]" if has_any_voice_audio else None
        total_dur = seg_durs[0]
    elif not has_transitions:
        filter_parts.append(f"{''.join(v_labels)}concat=n={n}:v=1:a=0[vcat]")
        v_cur = "[vcat]"
        total_dur = sum(seg_durs)
        if has_any_voice_audio:
            filter_parts.append(f"{''.join(a_labels)}concat=n={n}:v=0:a=1[acat]")
            a_cur = "[acat]"
        else:
            a_cur = None
    else:
        v_acc = v_labels[0]
        a_acc = a_labels[0] if has_any_voice_audio else None
        cur_dur = seg_durs[0]
        for i in range(1, n):
            tr = (segments[i].get("transition") or "none").strip().lower()
            td = max(0.15, min(0.75, float(segments[i].get("transitionDur", 0.35)), seg_durs[i] * 0.42, cur_dur * 0.42))
            v_next_out = f"[vx{i}]"
            if tr in xf_map and cur_dur > 0.3 and seg_durs[i] > 0.3:
                off = max(0.05, cur_dur - td)
                filter_parts.append(f"{v_acc}{v_labels[i]}xfade=transition={xf_map[tr]}:duration={td:.3f}:offset={off:.3f}{v_next_out}")
                if has_any_voice_audio:
                    a_next_out = f"[ax{i}]"
                    filter_parts.append(f"{a_acc}{a_labels[i]}acrossfade=d={td:.3f}:c1=tri:c2=tri{a_next_out}")
                    a_acc = a_next_out
                cur_dur = cur_dur + seg_durs[i] - td
            else:
                filter_parts.append(f"{v_acc}{v_labels[i]}concat=n=2:v=1:a=0{v_next_out}")
                if has_any_voice_audio:
                    a_next_out = f"[ax{i}]"
                    filter_parts.append(f"{a_acc}{a_labels[i]}concat=n=2:v=0:a=1{a_next_out}")
                    a_acc = a_next_out
                cur_dur += seg_durs[i]
            v_acc = v_next_out
        v_cur = v_acc
        a_cur = a_acc
        total_dur = cur_dur

    # Global video look: retention auto-zoom, color filter preset, color adjustments
    v_chain = []
    if auto_zoom:
        v_chain.append(
            f"crop=w='iw/(1+0.07*gte(mod(t,5),2.5))':h='ih/(1+0.07*gte(mod(t,5),2.5))',scale={norm_w}:{norm_h}:flags=lanczos"
        )
    preset_map = {
        "warm": "eq=saturation=1.22,colorbalance=rs=0.05:gs=0.01:bs=-0.05",
        "cool": "eq=saturation=1.10,colorbalance=rs=-0.05:gs=0.01:bs=0.07",
        "vivid": "eq=contrast=1.14:saturation=1.40",
        "cinematic": "eq=contrast=1.16:saturation=0.84:brightness=-0.03",
        "bw": "eq=saturation=0.0:contrast=1.14",
    }
    if filter_preset in preset_map:
        v_chain.append(preset_map[filter_preset])
    if abs(brightness) > 0.005 or abs(contrast - 1.0) > 0.01 or abs(saturation - 1.0) > 0.01:
        v_chain.append(f"eq=brightness={brightness:.3f}:contrast={contrast:.3f}:saturation={saturation:.3f}")

    if v_chain:
        filter_parts.append(f"{v_cur}{','.join(v_chain)}[vbase]")
        v_cur = "[vbase]"

    # Prepare temp files cleaned up in finally
    temp_files = []
    try:
        # Optional Pass 1 -> Depth Compositing (Studio Blur / Text-Behind-Person)
        base_for_top_path = None
        if need_depth_pass:
            tmp_pre = os.path.join(work_dir, f"_tmp_pre_{uuid.uuid4().hex[:6]}.mp4")
            tmp_post = os.path.join(work_dir, f"_tmp_post_{uuid.uuid4().hex[:6]}.mp4")
            temp_files.extend([tmp_pre, tmp_post])
            cmd_p1 = [ffmpeg_exe, "-y"]
            for vp in video_inputs:
                cmd_p1.extend(["-i", os.path.basename(vp)])
            cmd_p1.extend(["-filter_complex", ";".join(filter_parts), "-map", v_cur])
            if a_cur:
                cmd_p1.extend(["-map", a_cur, "-c:a", "aac"])
            cmd_p1.extend(["-c:v", "libx264", "-preset", "fast", "-crf", "16", os.path.basename(tmp_pre)])
            p1 = subprocess.run(cmd_p1, cwd=work_dir, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
            if p1.returncode != 0 or not os.path.exists(tmp_pre):
                print(f"⚠️ Depth pre-pass FFmpeg failed: {p1.stderr[-400:] if p1.stderr else ''}")
                return False

            ok_dp = _apply_depth_compositing_pass(
                tmp_pre,
                tmp_post,
                depth_blur=float(depth_blur or 0.0),
                blur_threshold=float(depth_threshold or 0.45),
                text_behind=text_behind,
                bg_removal=bgr_cfg,
            )
            base_for_top_path = tmp_post if ok_dp else tmp_pre

            # Reset filter graph to operate directly on depth-composited video for final top pass
            video_inputs = [os.path.abspath(base_for_top_path)]
            has_any_voice_audio = _has_audio_stream(base_for_top_path)
            filter_parts = []
            v_cur = "[0:v]"
            a_cur = "[0:a]" if has_any_voice_audio else None

        extra_inputs = []
        next_inp_idx = len(video_inputs)

        # Optional Pure Zero-AI Chroma Key Background Replacement
        if need_chroma_bg:
            c_key = (bgr_cfg.get("chromaColor") or "#00FF00").strip().lstrip("#")
            sim = max(0.03, min(0.55, float(bgr_cfg.get("similarity", 0.18))))
            bld = max(0.0, min(0.35, float(bgr_cfg.get("blend", 0.08))))
            bmode = (bgr_cfg.get("bgMode") or "solid").strip().lower()
            c_bg = (bgr_cfg.get("bgColor") or "#101422").strip().lstrip("#")
            bg_img_path = (
                os.path.join(OVERLAY_FOLDER, os.path.basename(str(bgr_cfg.get("bgImageFilename") or "")))
                if bgr_cfg.get("bgImageFilename")
                else None
            )
            bg_idx = next_inp_idx
            next_inp_idx += 1
            if bmode == "image" and bg_img_path and os.path.exists(bg_img_path):
                rel_bg = os.path.relpath(os.path.abspath(bg_img_path), work_dir)
                extra_inputs.append(["-loop", "1", "-t", f"{max(0.4, total_dur):.3f}", "-i", rel_bg])
                filter_parts.append(f"[{bg_idx}:v]scale={norm_w}:{norm_h}:force_original_aspect_ratio=increase,crop={norm_w}:{norm_h},setsar=1[cbg_base]")
            elif bmode == "blur":
                filter_parts.append(f"{v_cur}split[ck_orig][ck_tmp];[ck_tmp]boxblur=24:6[cbg_base]")
                v_cur = "[ck_orig]"
                next_inp_idx -= 1
            else:
                fill_hex = "000000" if bmode == "black" else c_bg
                extra_inputs.append(["-f", "lavfi", "-t", f"{max(0.4, total_dur):.3f}", "-i", f"color=c=0x{fill_hex}:s={norm_w}x{norm_h}:r=30"])
                filter_parts.append(f"[{bg_idx}:v]setsar=1[cbg_base]")
            filter_parts.append(f"{v_cur}format=rgba,colorkey=0x{c_key}:{sim:.2f}:{bld:.2f}[ck_fg]")
            filter_parts.append("[cbg_base][ck_fg]overlay=0:0:shortest=1[vchroma]")
            v_cur = "[vchroma]"

        # Optional Main Spoken Audio Replacement (from Voice Template Converter)
        if replace_audio_path and os.path.exists(replace_audio_path):
            rep_idx = next_inp_idx
            next_inp_idx += 1
            rel_rep = os.path.relpath(os.path.abspath(replace_audio_path), work_dir)
            extra_inputs.append(["-i", rel_rep])
            filter_parts.append(
                f"[{rep_idx}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur={max(0.4, total_dur):.3f},atrim=duration={max(0.4, total_dur):.3f}[areplaced]"
            )
            a_cur = "[areplaced]"
            has_any_voice_audio = True

        # Top Audio Mixing (voice + BG music + SFX clips)
        resolved_audio_segs = []
        if audio_segments is not None:
            for aseg in audio_segments:
                ap = aseg.get("path")
                if not ap or not os.path.exists(ap):
                    continue
                tl_s = max(0.0, float(aseg.get("tlStart", 0.0)))
                s_s = max(0.0, float(aseg.get("srcStart", 0.0)))
                s_e = max(s_s + 0.05, float(aseg.get("srcEnd", total_dur)))
                if tl_s >= total_dur - 0.05:
                    continue
                seg_dur = min(s_e - s_s, total_dur - tl_s)
                if seg_dur < 0.05:
                    continue
                resolved_audio_segs.append({
                    "path": ap,
                    "tlStart": tl_s,
                    "srcStart": s_s,
                    "srcEnd": s_s + seg_dur,
                    "volume": max(0.0, min(2.0, float(aseg.get("volume", 1.0)))),
                    "fadeIn": max(0.0, min(3.0, float(aseg.get("fadeIn", 0.0)))),
                    "fadeOut": max(0.0, min(3.0, float(aseg.get("fadeOut", 0.0)))),
                    "source": aseg.get("source", "music"),
                })
        elif bg_music_path and os.path.exists(bg_music_path):
            resolved_audio_segs.append({
                "path": bg_music_path,
                "tlStart": 0.0,
                "srcStart": 0.0,
                "srcEnd": max(0.4, total_dur),
                "volume": 1.0,
                "fadeIn": 0.0,
                "fadeOut": 0.0,
                "source": "music",
            })

        # BG Audio + Extra Inputs continue cleanly from next_inp_idx above

        bg_labels = []
        effective_mvol = m_vol * (0.55 if (duck_music and has_any_voice_audio and a_cur) else 1.0)
        for k, aseg in enumerate(resolved_audio_segs):
            inp_idx = next_inp_idx
            next_inp_idx += 1
            rel_audio = os.path.relpath(os.path.abspath(aseg["path"]), work_dir)
            if aseg.get("source") == "sfx":
                extra_inputs.append(["-i", rel_audio])
            else:
                extra_inputs.append(["-stream_loop", "-1", "-i", rel_audio])
            seg_dur = max(0.05, aseg["srcEnd"] - aseg["srcStart"])
            delay_ms = int(round(aseg["tlStart"] * 1000))
            base_gain = 1.0 if aseg.get("source") == "sfx" else effective_mvol
            seg_vol = base_gain * aseg["volume"]
            chain = f"[{inp_idx}:a]atrim=start={aseg['srcStart']:.3f}:end={aseg['srcEnd']:.3f},asetpts=PTS-STARTPTS,aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,volume={seg_vol:.3f}"
            if aseg["fadeIn"] > 0.05:
                fi = min(aseg["fadeIn"], seg_dur * 0.48)
                chain += f",afade=t=in:ss=0:d={fi:.2f}"
            if aseg["fadeOut"] > 0.05:
                fo = min(aseg["fadeOut"], seg_dur * 0.48)
                st = max(0.0, seg_dur - fo)
                chain += f",afade=t=out:st={st:.2f}:d={fo:.2f}"
            if delay_ms > 0:
                chain += f",adelay=delays={delay_ms}:all=1"
            chain += f"[am{k}]"
            filter_parts.append(chain)
            bg_labels.append(f"[am{k}]")

        abg_lbl = None
        if len(bg_labels) == 1:
            abg_lbl = bg_labels[0]
        elif len(bg_labels) > 1:
            filter_parts.append(f"{''.join(bg_labels)}amix=inputs={len(bg_labels)}:duration=longest:normalize=0[abg]")
            abg_lbl = "[abg]"

        a_out = None
        if has_any_voice_audio and a_cur:
            voice_filters = []
            if abs(vol - 1.0) > 0.01:
                voice_filters.append(f"volume={vol:.2f}")
            if voice_enhance:
                voice_filters.append("highpass=f=85,acompressor=threshold=-20dB:ratio=3.5:attack=10:release=120,loudnorm=I=-14:TP=-1.5:LRA=11")
            if voice_filters:
                filter_parts.append(f"{a_cur}{','.join(voice_filters)}[avoice]")
                voice_lbl = "[avoice]"
            else:
                voice_lbl = a_cur

            if abg_lbl:
                filter_parts.append(f"{voice_lbl}{abg_lbl}amix=inputs=2:duration=first:normalize=0:dropout_transition=2[aout]")
                a_out = "[aout]"
            else:
                a_out = voice_lbl
        elif abg_lbl:
            filter_parts.append(f"{abg_lbl}apad=whole_dur={max(0.4, total_dur):.3f},atrim=duration={max(0.4, total_dur):.3f}[aout]")
            a_out = "[aout]"

        # Top Layers: (1) Media Overlays (PiP screenshots/videos), (2) Independent Text Callouts, (3) ASS Subtitles + Hook Banner, (4) Viral Retention Overlays
        v_top = v_cur
        ov_counter = 0

        for mov in (media_overlays or []):
            fpath = mov.get("path")
            if not fpath or not os.path.exists(fpath):
                continue
            ov_s = max(0.0, float(mov.get("start", 0.0)))
            ov_e = min(total_dur, float(mov.get("end", ov_s + 3.0)))
            if ov_e - ov_s < 0.1:
                continue
            ov_dur = ov_e - ov_s
            x_pct = max(5.0, min(95.0, float(mov.get("xPercent", 50.0))))
            y_pct = max(5.0, min(95.0, float(mov.get("yPercent", 30.0))))
            scale_pct = max(12.0, min(100.0, float(mov.get("scalePercent", 45.0))))
            op = max(0.1, min(1.0, float(mov.get("opacity", 1.0))))
            ov_w = max(32, int(round(norm_w * scale_pct / 100.0)) & ~1)

            inp_idx = next_inp_idx
            next_inp_idx += 1
            rel_ov = os.path.relpath(os.path.abspath(fpath), work_dir)
            is_vid = mov.get("mediaType") == "video"
            if is_vid:
                extra_inputs.append(["-stream_loop", "-1", "-t", f"{ov_dur:.3f}", "-i", rel_ov])
                ov_f = f"[{inp_idx}:v]trim=0:{ov_dur:.3f},setpts=PTS-STARTPTS+{ov_s:.3f}/TB,scale={ov_w}:-2,format=rgba"
            else:
                extra_inputs.append(["-loop", "1", "-t", f"{ov_e:.3f}", "-i", rel_ov])
                ov_f = f"[{inp_idx}:v]scale={ov_w}:-2,format=rgba"
            if op < 0.99:
                ov_f += f",colorchannelmixer=aa={op:.2f}"
            ov_lbl = f"[mov{ov_counter}]"
            next_v = f"[vm{ov_counter}]"
            filter_parts.append(f"{ov_f}{ov_lbl}")
            cx_px = int(round((x_pct / 100.0) * norm_w))
            cy_px = int(round((y_pct / 100.0) * norm_h))
            filter_parts.append(
                f"{v_top}{ov_lbl}overlay=x={cx_px}-w/2:y={cy_px}-h/2:eof_action=pass:enable='between(t,{ov_s:.3f},{ov_e:.3f})'{next_v}"
            )
            v_top = next_v
            ov_counter += 1

        for idx_t, tov in enumerate(text_overlays or []):
            t_s = max(0.0, float(tov.get("start", 0.0)))
            t_e = min(total_dur, float(tov.get("end", t_s + 2.5)))
            if t_e - t_s < 0.1 or not (tov.get("text") or "").strip():
                continue
            png_path = os.path.join(work_dir, f"_tmp_txtov_{uuid.uuid4().hex[:6]}.png")
            if not _render_pil_text_callout_png(tov, norm_w, norm_h, png_path):
                continue
            temp_files.append(png_path)
            inp_idx = next_inp_idx
            next_inp_idx += 1
            extra_inputs.append(["-loop", "1", "-t", f"{t_e:.3f}", "-i", os.path.basename(png_path)])
            cx_px = int(round((max(5.0, min(95.0, float(tov.get("xPercent", 50.0)))) / 100.0) * norm_w))
            cy_px = int(round((max(5.0, min(95.0, float(tov.get("yPercent", 24.0)))) / 100.0) * norm_h))
            next_v = f"[vt{idx_t}]"
            filter_parts.append(
                f"{v_top}[{inp_idx}:v]overlay=x={cx_px}-w/2:y={cy_px}-h/2:eof_action=pass:enable='between(t,{t_s:.3f},{t_e:.3f})'{next_v}"
            )
            v_top = next_v

        if ass_path and os.path.exists(ass_path):
            next_v = "[vass]"
            filter_parts.append(f"{v_top}ass={os.path.basename(ass_path)}{next_v}")
            v_top = next_v

        # Viral Retention Overlays: Progress Bar & Live Waveform
        ret_cfg = retention_overlays if isinstance(retention_overlays, dict) else {}
        pbar = ret_cfg.get("progressBar") if isinstance(ret_cfg.get("progressBar"), dict) else {}
        if pbar.get("enabled"):
            bar_h = max(4, min(20, int(pbar.get("heightPx", 8))))
            bar_h += bar_h % 2
            bar_col = (pbar.get("color") or "#FF5C35").strip().lstrip("#")
            bar_y = 0 if pbar.get("position", "bottom") == "top" else max(0, norm_h - bar_h)
            inp_idx = next_inp_idx
            next_inp_idx += 1
            extra_inputs.append(["-f", "lavfi", "-t", f"{max(0.4, total_dur):.3f}", "-i", f"color=c=0x{bar_col}:s={norm_w}x{bar_h}:r=30"])
            next_v = "[vpbar]"
            filter_parts.append(
                f"{v_top}[{inp_idx}:v]overlay=x='-W+W*min(1,t/{max(0.4, total_dur):.3f})':y={bar_y}:shortest=1{next_v}"
            )
            v_top = next_v

        wbar = ret_cfg.get("waveformBar") if isinstance(ret_cfg.get("waveformBar"), dict) else {}
        if wbar.get("enabled") and a_out:
            w_col = (wbar.get("color") or "#38BDF8").strip().lstrip("#")
            wy_pct = max(8.0, min(92.0, float(wbar.get("yPercent", 88.0))))
            ww = max(180, int(round(norm_w * 0.56)) & ~1)
            wh = max(42, int(round(norm_h * 0.06)) & ~1)
            wy_px = int(round((wy_pct / 100.0) * norm_h - wh / 2.0))
            filter_parts.append(f"{a_out}asplit[a_final][a_wave]")
            a_out = "[a_final]"
            filter_parts.append(
                f"[a_wave]showwaves=s={ww}x{wh}:mode=cline:colors=0x{w_col}:rate=30,format=rgba,colorkey=0x000000:0.12:0.15[wvis]"
            )
            next_v = "[vwave]"
            filter_parts.append(f"{v_top}[wvis]overlay=x=(W-w)/2:y={wy_px}:shortest=1{next_v}")
            v_top = next_v

        cmd = [ffmpeg_exe, "-y"]
        for vp in video_inputs:
            cmd.extend(["-i", os.path.basename(vp)])
        for ex_args in extra_inputs:
            cmd.extend(ex_args)

        if filter_parts:
            if v_top.startswith("[") and not v_top.endswith(":v]"):
                v_out = v_top
            else:
                filter_parts.append(f"{v_top}null[vout]")
                v_out = "[vout]"
            cmd.extend(["-filter_complex", ";".join(filter_parts), "-map", v_out])
        else:
            cmd.extend(["-map", "0:v"])

        if a_out:
            cmd.extend(["-map", a_out, "-c:a", "aac"])
        cmd.extend(["-c:v", "libx264", "-preset", "fast", "-crf", "17", "-pix_fmt", "yuv420p", os.path.basename(output_path)])

        proc = subprocess.run(cmd, cwd=work_dir, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        if proc.returncode != 0 or not os.path.exists(output_path):
            print(f"⚠️ Failed to render project via FFmpeg: {proc.stderr[-600:] if proc.stderr else 'unknown error'}")
            return False
        return True
    finally:
        for tf in temp_files:
            if tf and os.path.exists(tf):
                try:
                    os.remove(tf)
                except OSError:
                    pass


def burn_subtitles_ffmpeg(input_path, ass_path, output_path, trim_start=0.0, trim_end=None, volume=1.0):
    """Render an MP4 clip with optional trim, volume adjustment, and ASS caption burn-in."""
    ffmpeg_exe = _get_ffmpeg_location() or "ffmpeg"
    work_dir = os.path.dirname(os.path.abspath(input_path))
    cmd = [ffmpeg_exe, "-y"]
    if trim_start and trim_start > 0:
        cmd.extend(["-ss", f"{trim_start:.3f}"])
    cmd.extend(["-i", os.path.basename(input_path)])
    if trim_end is not None and trim_end > (trim_start or 0.0):
        cmd.extend(["-t", f"{trim_end - (trim_start or 0.0):.3f}"])

    if ass_path and os.path.exists(ass_path):
        cmd.extend(["-vf", f"ass={os.path.basename(ass_path)}"])

    vol = max(0.0, min(2.0, float(volume)))
    cmd.extend(["-c:v", "libx264", "-preset", "fast"])
    if abs(vol - 1.0) > 0.01:
        cmd.extend(["-af", f"volume={vol:.2f}", "-c:a", "aac"])
    elif (trim_start and trim_start > 0) or trim_end is not None:
        cmd.extend(["-c:a", "aac"])
    else:
        cmd.extend(["-c:a", "copy"])

    cmd.append(os.path.basename(output_path))
    proc = subprocess.run(cmd, cwd=work_dir, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0 or not os.path.exists(output_path):
        print(f"⚠️ Failed to render clip via FFmpeg: {proc.stderr[-400:] if proc.stderr else 'unknown error'}")
        return False
    return True


def generate_subtitles(audio_path, subtitle_path, model_path="vosk-model-small-en-us-0.15"):
    """Generate WebVTT (.vtt) English subtitles using Vosk."""
    words, _ = transcribe_words_vosk(audio_path, model_path)
    cues = _group_caption_cues(words)
    if not cues:
        return False
    write_vtt_subtitles(cues, subtitle_path)
    return True

def _detect_subject_x_center(video_path, default_w):
    """Sample frames to find median horizontal subject/face center for smart cropping."""
    if not video_path or not os.path.exists(video_path):
        return default_w / 2.0
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return default_w / 2.0
    try:
        total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
        cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
        centers = []
        for idx in np.linspace(0, max(0, total - 1), num=min(8, max(1, total)), dtype=int):
            cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
            ret, frame = cap.read()
            if not ret:
                continue
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            faces = cascade.detectMultiScale(gray, 1.1, 4, minSize=(30, 30))
            if len(faces) > 0:
                best = max(faces, key=lambda r: r[2] * r[3])
                centers.append(best[0] + best[2] / 2.0)
        return float(np.median(centers)) if centers else default_w / 2.0
    finally:
        cap.release()


def crop_aspect_ratio(clip, aspect_ratio='9:16', source_path=None):
    w, h = clip.size
    ratios = {'9:16': 9/16, '16:9': 16/9, '1:1': 1}
    target_ratio = ratios.get(aspect_ratio, w/h)
    new_w, new_h = (int(h * target_ratio), h) if w/h > target_ratio else (w, int(w / target_ratio))
    raw_xc = _detect_subject_x_center(source_path, w) if source_path and new_w < w else w / 2.0
    x_center = max(new_w / 2.0, min(w - new_w / 2.0, raw_xc))
    return clip.crop(x_center=x_center, y_center=h/2, width=new_w, height=new_h)


def _get_runtime_setting(key: str, default_val: str = '') -> str:
    """Safely read an operational setting from SQLite app_settings with fallback."""
    conn = None
    try:
        conn = get_db_connection()
        row = conn.execute(
            "SELECT setting_value FROM app_settings WHERE setting_key = ? LIMIT 1",
            (key,),
        ).fetchone()
        return str(row['setting_value']) if row else str(default_val)
    except Exception:
        return str(default_val)
    finally:
        if conn:
            conn.close()


def _is_runtime_setting_true(key: str, default_bool: bool = False) -> bool:
    raw = _get_runtime_setting(key, 'true' if default_bool else 'false')
    return str(raw).strip().lower() in ('true', '1', 'yes')


def _get_runtime_setting_int(key: str, default_int: int, min_val: int, max_val: int) -> int:
    try:
        val = int(_get_runtime_setting(key, str(default_int)))
        return max(min_val, min(max_val, val))
    except Exception:
        return default_int


def _run_maintenance_sweep(temp_ttl_sec: int = 3600, orphan_age_sec: int = 600) -> dict:
    """
    Safely recover stalled/orphaned jobs, purge expired DB auth locks/tokens,
    and remove abandoned temp WAV / unreferenced old files while protecting active jobs.
    """
    now = time.time()
    now_iso = datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ')
    stats = {
        'expired_revoked_tokens': 0,
        'expired_upload_locks': 0,
        'old_password_resets': 0,
        'old_email_verifications': 0,
        'recovered_orphan_jobs': 0,
        'deleted_temp_files': 0,
        'deleted_stale_files': 0,
    }
    protected = set()
    active_job_files = set()
    active_job_ids = set()

    conn = None
    try:
        conn = get_db_connection()
        stats['expired_revoked_tokens'] = conn.execute("DELETE FROM revoked_tokens WHERE expires_at < ?", (now,)).rowcount
        stats['expired_upload_locks'] = conn.execute("DELETE FROM upload_locks WHERE expires_at < ?", (now,)).rowcount
        stats['old_password_resets'] = conn.execute("DELETE FROM password_resets WHERE expires_at < ? AND used = 1", (now - 86400,)).rowcount
        stats['old_email_verifications'] = conn.execute("DELETE FROM email_verifications WHERE expires_at < ?", (now - 86400,)).rowcount

        # Recover stalled jobs whose heartbeat stopped for > orphan_age_sec
        orphan_cutoff = now - max(300, int(orphan_age_sec))
        orphan_rows = conn.execute(
            """
            SELECT job_id FROM video_jobs
            WHERE status IN ('queued', 'processing')
              AND heartbeat_at > 0 AND heartbeat_at < ?
            """,
            (orphan_cutoff,),
        ).fetchall()
        for oj in orphan_rows:
            jid = oj['job_id']
            conn.execute(
                """
                UPDATE video_jobs
                SET status = 'failed',
                    stage = 'failed',
                    stage_label = 'Timed out or interrupted during processing',
                    error_message = COALESCE(error_message, 'Timed out or interrupted during processing'),
                    completed_at = ?
                WHERE job_id = ? AND status IN ('queued', 'processing')
                """,
                (now_iso, jid),
            )
            conn.execute(
                "UPDATE quota_reservations SET status = 'released', updated_at = ? WHERE job_id = ? AND status = 'reserved'",
                (now_iso, jid),
            )
            stats['recovered_orphan_jobs'] += 1
        conn.commit()

        for r in conn.execute("SELECT base_filename, rendered_filename FROM clips").fetchall():
            if r["base_filename"]:
                protected.add(r["base_filename"])
            if r["rendered_filename"]:
                protected.add(r["rendered_filename"])
        for r in conn.execute(
            "SELECT job_id, source_filename FROM video_jobs WHERE status IN ('uploaded', 'queued', 'processing')"
        ).fetchall():
            if r["job_id"]:
                active_job_ids.add(r["job_id"])
            if r["source_filename"]:
                active_job_files.add(r["source_filename"])
        for r in conn.execute("SELECT filename FROM upload_locks WHERE filename IS NOT NULL").fetchall():
            if r["filename"]:
                active_job_files.add(r["filename"])
    except Exception:
        pass
    finally:
        if conn:
            conn.close()

    for folder in [UPLOAD_FOLDER, STATIC_FOLDER, CAPTIONS_FOLDER]:
        if not os.path.isdir(folder):
            continue
        for filename in os.listdir(folder):
            if filename in protected or any(filename.startswith(os.path.splitext(p)[0]) for p in protected):
                continue
            if filename in active_job_files or any(filename.startswith(os.path.splitext(a)[0]) for a in active_job_files):
                continue
            # Never remove a live job's temp WAV file
            if any(jid in filename for jid in active_job_ids):
                continue
            file_path = os.path.join(folder, filename)
            if not os.path.isfile(file_path):
                continue
            is_temp_wav = filename.startswith(("_tmp_", "_seg_")) and filename.endswith(".wav")
            ttl = temp_ttl_sec if is_temp_wav else 86400
            try:
                if os.path.getmtime(file_path) < now - ttl:
                    os.remove(file_path)
                    if is_temp_wav:
                        stats['deleted_temp_files'] += 1
                    else:
                        stats['deleted_stale_files'] += 1
            except OSError:
                pass
    return stats


def cleanup_old_files():
    while True:
        time.sleep(900)
        _run_maintenance_sweep()


# --- Async Job Queue ---
_jobs = {}
_jobs_lock = threading.Lock()
_CAPTION_JOB_EXECUTOR = ThreadPoolExecutor(max_workers=2, thread_name_prefix="caption_worker")


def _update_job(job_id, **fields):
    with _jobs_lock:
        if job_id in _jobs:
            _jobs[job_id].update(fields)


# --- Step 5: Define Flask Routes ---

@app.route('/')
def home():
    return jsonify({"status": "ShortLoom Backend is running! 🚀", "version": "1.1.0"})


def _generate_clips_from_video(
    source_video_path,
    prefix,
    aspect_ratio='9:16',
    quality='1080p',
    emotion_filter='all',
    platform='tiktok',
    add_captions=False,
    category='general',
    topic_hint='',
    split_screen=False,
    video_context='',
    reference_url='',
    ai_model='auto',
    tone='viral',
    use_apify_trends=True,
    user_email=None,
    progress_cb=None,
):
    """Smart content-aware crop (plus optional two-face split-screen), scene/speech analysis, and metadata."""
    def _report(pct, stage, label):
        if progress_cb:
            progress_cb(pct, stage, label)

    cropped_video_path = f"{os.path.splitext(source_video_path)[0]}_cropped.mp4"
    temp_crop_audio = os.path.join(tempfile.gettempdir(), f"shortloom_crop_{uuid.uuid4().hex}.m4a")
    try:
        _report(15, 'cropping', 'Framing & cropping around subject...')
        used_split = False
        if split_screen and aspect_ratio == '9:16':
            src_w, src_h, _ = _get_video_info(source_video_path)
            centers = _detect_two_subjects_centers(source_video_path, src_w, src_h)
            if centers and src_w and src_h:
                split_flt = _build_split_screen_filter(src_w, src_h, centers, out_w=1080, out_h=1920)
                ffmpeg_exe = _get_ffmpeg_location() or "ffmpeg"
                sp_cmd = [
                    ffmpeg_exe, "-y", "-i", source_video_path,
                    "-filter_complex", f"[0:v]{split_flt}[vout]",
                    "-map", "[vout]",
                ]
                if _has_audio_stream(source_video_path):
                    sp_cmd.extend(["-map", "0:a", "-c:a", "aac"])
                sp_cmd.extend(["-c:v", "libx264", "-preset", "fast", cropped_video_path])
                sp_proc = subprocess.run(sp_cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
                if sp_proc.returncode == 0 and os.path.exists(cropped_video_path):
                    used_split = True

        if not used_split:
            with VideoFileClip(source_video_path) as clip:
                with crop_aspect_ratio(clip, aspect_ratio, source_path=source_video_path) as cropped_clip:
                    cropped_clip.write_videofile(cropped_video_path, codec='libx264', audio_codec='aac', temp_audiofile=temp_crop_audio, remove_temp=True, verbose=False, logger=None)

        _report(35, 'analyzing', f'Detecting best {category} moments & pauses...')
        segments = VideoAnalyzer(category=category, emotion_filter=emotion_filter).analyze_video(cropped_video_path)
        if not segments:
            return None, "Could not find any suitable segments in the video. Try a video with more action or faces."

        clip_urls = []
        total_segs = len(segments)
        for i, (start, end, score) in enumerate(segments, 1):
            try:
                pct = 45 + int((i - 1) / max(1, total_segs) * 40)
                _report(pct, 'clipping', f'Creating & captioning clip {i} of {total_segs}...')
                clip_path = os.path.join(STATIC_FOLDER, f"{prefix}_clip_{i}.mp4")
                if create_clip(cropped_video_path, start, end, clip_path, quality=quality):
                    watermarked_path = clip_path.replace('.mp4', '_wm.mp4')
                    add_watermark(clip_path, watermarked_path)
                    if os.path.exists(clip_path):
                        os.remove(clip_path)

                    final_clip_path = watermarked_path
                    vtt_path = watermarked_path.replace('.mp4', '.vtt')
                    has_subs = False
                    captions_burned = False
                    vid_w, vid_h, clip_dur = _get_video_info(watermarked_path)
                    clip_style = default_caption_style(vid_w, vid_h)
                    clip_cues = []
                    clip_transcript = ""

                    if add_captions:
                        audio_path = watermarked_path.replace('.mp4', '.wav')
                        ass_path = watermarked_path.replace('.mp4', '.ass')
                        captioned_path = watermarked_path.replace('.mp4', '_cc.mp4')
                        try:
                            extract_audio(watermarked_path, audio_path)
                            words, clip_transcript = transcribe_words_vosk(audio_path)
                            raw_cues = _group_caption_cues(words)
                            clip_cues = [
                                {
                                    "id": f"cue_{idx}",
                                    "start": round(c["start"], 2),
                                    "end": round(c["end"], 2),
                                    "text": c["text"],
                                    "words": c.get("words", []),
                                }
                                for idx, c in enumerate(raw_cues, 1)
                            ]
                            if clip_cues:
                                write_vtt_subtitles(clip_cues, vtt_path)
                                has_subs = True
                                write_ass_subtitles(clip_cues, ass_path, vid_w, vid_h, clip_style)
                                if burn_subtitles_ffmpeg(watermarked_path, ass_path, captioned_path):
                                    final_clip_path = captioned_path
                                    captions_burned = True
                        finally:
                            for tmp in (audio_path, ass_path):
                                if os.path.exists(tmp):
                                    try:
                                        os.remove(tmp)
                                    except OSError:
                                        pass
                    else:
                        # Still capture lightweight speech transcript for AI metadata without burning captions
                        audio_path = watermarked_path.replace('.mp4', '_ai.wav')
                        try:
                            extract_audio(watermarked_path, audio_path)
                            _, clip_transcript = transcribe_words_vosk(audio_path)
                        except Exception:
                            clip_transcript = ""
                        finally:
                            if os.path.exists(audio_path):
                                try:
                                    os.remove(audio_path)
                                except OSError:
                                    pass

                    if 'job_trends' not in locals():
                        job_trends = (
                            _fetch_apify_niche_trends(platform=platform, category=category, topic_hint=topic_hint)
                            if use_apify_trends
                            else None
                        )
                    if 'job_ref_style' not in locals():
                        job_ref_style = _scrape_apify_reference_video(reference_url) if reference_url else None

                    _report(min(92, pct + 6), 'metadata', f'Generating Gemini + Apify metadata for clip {i}...')
                    clip_meta = generate_ai_content(
                        clip_transcript.strip(),
                        platform,
                        category=category,
                        topic_hint=topic_hint,
                        video_context=video_context,
                        reference_url=reference_url,
                        model_id=ai_model,
                        tone=tone,
                        use_apify_trends=use_apify_trends,
                        preloaded_trends=job_trends,
                        preloaded_ref=job_ref_style,
                    )

                    base_name = os.path.basename(watermarked_path)
                    actual_dur = clip_dur or round(end - start, 2)
                    project_data = {
                        "base_filename": base_name,
                        "rendered_filename": os.path.basename(final_clip_path),
                        "width": vid_w,
                        "height": vid_h,
                        "duration": actual_dur,
                        "aspect_ratio": aspect_ratio,
                        "cues": clip_cues,
                        "style": clip_style,
                        "trim": {"start": 0.0, "end": actual_dur},
                        "segments": [{"id": "seg_1", "srcStart": 0.0, "srcEnd": actual_dur, "speed": 1.0}],
                        "filter": "none",
                        "adjustments": {"brightness": 0.0, "contrast": 1.0, "saturation": 1.0},
                        "volume": 1.0,
                        "bg_music": None,
                        "music_volume": 0.25,
                        "duck_music": True,
                    }
                    with open(_project_json_path(base_name), "w", encoding="utf-8") as pf:
                        json.dump(project_data, pf)

                    clip_urls.append({
                        "id": uuid.uuid4().hex[:12],
                        "url": f"/static/clips/{os.path.basename(final_clip_path)}",
                        "filename": os.path.basename(final_clip_path),
                        "base_filename": base_name,
                        "start_time": round(start, 1),
                        "end_time": round(end, 1),
                        "duration": round(end - start, 1),
                        "score": round(score, 1),
                        "aspect_ratio": aspect_ratio,
                        "quality": quality,
                        "emotion_filter": emotion_filter,
                        "category": category,
                        "platform": platform,
                        "captions_added": captions_burned,
                        "srtUrl": f"/static/clips/{os.path.basename(vtt_path)}" if has_subs else None,
                        **clip_meta,
                    })
            except Exception as e:
                print(f"⚠️ Error processing clip {i}: {e}")
                continue

        if not clip_urls:
            return None, "Failed to generate any clips from the video. Please try again with a different video."

        if user_email:
            _save_clips_to_db(user_email, clip_urls, category=category, platform=platform)

        _report(100, 'completed', 'All clips ready!')
        first_meta = {
            "title": clip_urls[0].get("title"),
            "titles": clip_urls[0].get("titles", []),
            "hook_line": clip_urls[0].get("hook_line"),
            "description": clip_urls[0].get("description"),
            "hashtags": clip_urls[0].get("hashtags", []),
            "pinned_comment": clip_urls[0].get("pinned_comment"),
            "ai_model": clip_urls[0].get("ai_model"),
            "trend_insights": clip_urls[0].get("trend_insights"),
            "reference_style": clip_urls[0].get("reference_style"),
        }
        return {"success": True, "clips": clip_urls, **first_meta}, None
    finally:
        for p in (cropped_video_path, temp_crop_audio):
            if os.path.exists(p):
                try:
                    os.remove(p)
                except OSError:
                    pass


@app.route('/job-status/<job_id>', methods=['GET'])
@token_required
def get_job_status(current_user, job_id):
    with _jobs_lock:
        job = _jobs.get(job_id)
        if job and job.get('user_email', '').lower() == current_user.lower():
            return jsonify(dict(job))
    conn = None
    try:
        conn = get_db_connection()
        row = conn.execute(
            "SELECT job_id, user_email, status, progress, stage, stage_label, error_message, result_json FROM video_jobs WHERE job_id = ?",
            (job_id,),
        ).fetchone()
        if not row or (row['user_email'] or '').lower() != current_user.lower():
            return jsonify({'error': 'Job not found'}), 404
        out = {
            'job_id': row['job_id'],
            'user_email': row['user_email'],
            'status': row['status'],
            'progress': row['progress'],
            'stage': row['stage'],
            'stage_label': row['stage_label'],
            'error': row['error_message'],
        }
        if row['result_json']:
            try:
                out['result'] = json.loads(row['result_json'])
            except Exception:
                pass
        return jsonify(out)
    finally:
        if conn:
            conn.close()


@app.route('/upload', methods=['POST'])
@token_required
@private_workspace_required
@rate_limit(max_calls=15, window_seconds=60)
def upload_video(current_user):
    allowed, plan, used, limit = _check_user_quota(current_user)
    if not allowed:
        return jsonify({"error": f"Quota reached ({used}/{limit} clips on {plan} plan). Upgrade in Account settings."}), 403

    if 'video' not in request.files:
        return jsonify({"error": "No video file provided"}), 400
    file = request.files['video']
    if file.filename == '' or not allowed_file(file.filename):
        return jsonify({"error": "File not selected or type not allowed"}), 400

    filename = secure_filename(file.filename)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    video_path = os.path.join(app.config['UPLOAD_FOLDER'], f"{timestamp}_{filename}")
    file.save(video_path)

    aspect_ratio = request.form.get('aspect_ratio', '9:16')
    quality = request.form.get('quality', '1080p')
    emotion_filter = request.form.get('emotion_filter', 'all')
    platform = request.form.get('platform', 'tiktok')
    category = request.form.get('category', 'general')
    topic_hint = request.form.get('topic_hint', '')
    video_context = request.form.get('video_context', '')
    reference_url = request.form.get('reference_url', '')
    ai_model = request.form.get('ai_model', 'auto')
    tone = request.form.get('tone', 'viral')
    use_apify_trends = request.form.get('use_apify_trends', 'true').lower() in ('true', '1', 'yes')
    add_captions = request.form.get('add_captions', 'false').lower() in ('true', '1', 'yes')
    split_screen = request.form.get('split_screen', 'false').lower() in ('true', '1', 'yes')
    run_async = request.form.get('async', 'false').lower() in ('true', '1', 'yes')

    if run_async:
        job_id = uuid.uuid4().hex[:12]
        with _jobs_lock:
            _jobs[job_id] = {
                "job_id": job_id,
                "user_email": current_user,
                "status": "queued",
                "progress": 5,
                "stage_label": "Upload received, starting analysis...",
                "result": None,
                "error": None,
            }

        def _worker():
            try:
                result, err_msg = _generate_clips_from_video(
                    video_path, timestamp, aspect_ratio, quality, emotion_filter, platform,
                    add_captions=add_captions, category=category, topic_hint=topic_hint,
                    split_screen=split_screen, video_context=video_context,
                    reference_url=reference_url, ai_model=ai_model, tone=tone,
                    use_apify_trends=use_apify_trends, user_email=current_user,
                    progress_cb=lambda pct, st, lbl: _update_job(job_id, status=st, progress=pct, stage_label=lbl),
                )
                if err_msg:
                    _update_job(job_id, status="failed", progress=100, stage_label="Failed", error=err_msg)
                else:
                    _update_job(job_id, status="completed", progress=100, stage_label="Done!", result=result)
            except Exception as e:
                _update_job(job_id, status="failed", progress=100, stage_label="Error", error=str(e))
            finally:
                if os.path.exists(video_path):
                    try:
                        os.remove(video_path)
                    except OSError:
                        pass

        threading.Thread(target=_worker, daemon=True).start()
        return jsonify({"success": True, "job_id": job_id}), 202

    try:
        result, err_msg = _generate_clips_from_video(
            video_path, timestamp, aspect_ratio, quality, emotion_filter, platform,
            add_captions=add_captions, category=category, topic_hint=topic_hint,
            split_screen=split_screen, video_context=video_context,
            reference_url=reference_url, ai_model=ai_model, tone=tone,
            use_apify_trends=use_apify_trends, user_email=current_user,
        )
        if err_msg:
            return jsonify({"error": err_msg}), 400
        return jsonify(result)
    except Exception as e:
        print(f"❌ Error processing video: {e}")
        return jsonify({"error": f"Processing failed: {str(e)}"}), 500
    finally:
        if os.path.exists(video_path):
            try:
                os.remove(video_path)
            except OSError:
                pass


@app.route('/youtube-upload', methods=['POST'])
@token_required
@private_workspace_required
@rate_limit(max_calls=15, window_seconds=60)
def youtube_upload(current_user):
    allowed, plan, used, limit = _check_user_quota(current_user)
    if not allowed:
        return jsonify({"error": f"Quota reached ({used}/{limit} clips on {plan} plan). Upgrade in Account settings."}), 403

    body = request.get_json(silent=True) or {}
    url = body.get('url')
    aspect_ratio = body.get('aspect_ratio', '9:16')
    quality = body.get('quality', '1080p')
    platform = body.get('platform', 'youtube')
    category = body.get('category', 'general')
    topic_hint = body.get('topic_hint', '')
    video_context = body.get('video_context', '')
    reference_url = body.get('reference_url', '')
    ai_model = body.get('ai_model', 'auto')
    tone = body.get('tone', 'viral')
    use_apify_trends = bool(body.get('use_apify_trends', True))
    add_captions = bool(body.get('add_captions', False))
    split_screen = bool(body.get('split_screen', False))
    run_async = bool(body.get('async', False))
    if not url:
        return jsonify({'error': 'No URL provided'}), 400

    # Validate YouTube URL
    if not re.match(r'^(https?://)?(www\.)?(youtube\.com|youtu\.be)/.+$', url):
        return jsonify({'error': 'Invalid YouTube URL'}), 400

    def _download_and_process(progress_cb=None):
        dl_id = uuid.uuid4().hex[:10]
        temp_prefix = os.path.join(UPLOAD_FOLDER, f"yt_{dl_id}")
        temp_video_path = None
        try:
            if progress_cb:
                progress_cb(8, 'downloading', 'Downloading YouTube video...')
            ffmpeg_loc = _get_ffmpeg_location()
            attempt_configs = [
                {
                    'format': 'bv*[height<=1080][ext=mp4]+ba[ext=m4a]/bv*[height<=1080]+ba/b[ext=mp4]/b',
                    'extractor_args': None,
                },
                {
                    'format': 'bv*[height<=1080][ext=mp4]+ba[ext=m4a]/bv*[height<=1080]+ba/b[ext=mp4]/b',
                    'extractor_args': {'youtube': {'player_client': ['android_vr', 'tv', 'android', 'web']}},
                },
                {
                    'format': 'bv*+ba/b',
                    'extractor_args': {'youtube': {'player_client': ['ios', 'android', 'web']}},
                },
                {
                    'format': 'best',
                    'extractor_args': None,
                },
            ]
            last_err = None
            info = None
            for cfg in attempt_configs:
                ydl_opts = {
                    'format': cfg['format'],
                    'outtmpl': f"{temp_prefix}.%(ext)s",
                    'merge_output_format': 'mp4',
                    'quiet': True,
                    'no_warnings': True,
                    'noplaylist': True,
                }
                if cfg.get('extractor_args'):
                    ydl_opts['extractor_args'] = cfg['extractor_args']
                if ffmpeg_loc:
                    ydl_opts['ffmpeg_location'] = ffmpeg_loc
                try:
                    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                        info = ydl.extract_info(url, download=True)
                    if info:
                        break
                except yt_dlp.utils.DownloadError as dl_err:
                    last_err = dl_err
                    continue

            if not info:
                return None, f'YouTube download failed: {last_err or "No playable format returned"}'

            import glob
            candidates = sorted(
                glob.glob(f"{temp_prefix}.*"),
                key=lambda p: os.path.getsize(p) if os.path.isfile(p) else 0,
                reverse=True,
            )
            candidates = [p for p in candidates if os.path.splitext(p)[1].lower() in ('.mp4', '.mkv', '.webm', '.mov', '.avi', '.flv')]
            if not candidates:
                return None, 'Download completed but video file not found'
            temp_video_path = candidates[0]

            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            return _generate_clips_from_video(
                temp_video_path, f"yt_{timestamp}", aspect_ratio, quality, 'all', platform,
                add_captions=add_captions, category=category, topic_hint=topic_hint,
                split_screen=split_screen, video_context=video_context,
                reference_url=reference_url, ai_model=ai_model, tone=tone,
                use_apify_trends=use_apify_trends, user_email=current_user,
                progress_cb=progress_cb,
            )
        finally:
            import glob
            for leftover in glob.glob(f"{temp_prefix}*"):
                try:
                    if os.path.isfile(leftover):
                        os.remove(leftover)
                except OSError:
                    pass

    if run_async:
        job_id = uuid.uuid4().hex[:12]
        with _jobs_lock:
            _jobs[job_id] = {
                "job_id": job_id,
                "user_email": current_user,
                "status": "downloading",
                "progress": 5,
                "stage_label": "Starting YouTube import...",
                "result": None,
                "error": None,
            }

        def _yt_worker():
            try:
                result, err_msg = _download_and_process(
                    progress_cb=lambda pct, st, lbl: _update_job(job_id, status=st, progress=pct, stage_label=lbl)
                )
                if err_msg:
                    _update_job(job_id, status="failed", progress=100, stage_label="Failed", error=err_msg)
                else:
                    _update_job(job_id, status="completed", progress=100, stage_label="Done!", result=result)
            except Exception as e:
                _update_job(job_id, status="failed", progress=100, stage_label="Failed", error=str(e))

        threading.Thread(target=_yt_worker, daemon=True).start()
        return jsonify({"success": True, "job_id": job_id}), 202

    try:
        result, err_msg = _download_and_process()
        if err_msg:
            return jsonify({"error": err_msg}), 400
        return jsonify(result)
    except yt_dlp.utils.DownloadError as e:
        return jsonify({'error': f'YouTube download failed: {str(e)}'}), 400
    except Exception as e:
        print(f"❌ Error processing YouTube video: {str(e)}")
        return jsonify({'error': f'Failed to import video: {str(e)}'}), 500


def _is_clip_asset_owner(conn, filename: str, user_email: str) -> bool:
    """Verify ownership of private clip assets in STATIC_FOLDER (fail closed)."""
    email_key = (user_email or '').strip().lower()
    if not filename or not email_key:
        return False
    # Synthesized Creator Template showcase clips require Private Workspace authorization
    if filename.startswith("tpl_"):
        return _is_private_workspace_authorized()

    stem = os.path.splitext(filename)[0]
    if stem.endswith(".project"):
        stem = os.path.splitext(stem)[0]
    row = conn.execute(
        """
        SELECT user_email FROM clips
        WHERE rendered_filename = ? OR base_filename = ?
           OR rendered_filename LIKE ? OR base_filename LIKE ?
        LIMIT 1
        """,
        (filename, filename, f"{stem}.%", f"{stem}.%"),
    ).fetchone()
    if row:
        return (row['user_email'] or '').strip().lower() == email_key
    return False


@app.route('/static/clips/<path:filename>')
def serve_clip(filename):
    safe_name = os.path.basename((filename or "").strip())
    if not safe_name or safe_name != (filename or "").strip():
        return jsonify({'error': 'Invalid clip filename'}), 400
    full_path = os.path.abspath(os.path.join(STATIC_FOLDER, safe_name))
    root = os.path.abspath(STATIC_FOLDER)
    if not full_path.startswith(root + os.sep):
        return jsonify({'error': 'Invalid clip path'}), 400

    token = None
    auth_header = request.headers.get('Authorization', '')
    if auth_header.startswith('Bearer '):
        token = auth_header.split(' ', 1)[1].strip()
    elif request.args.get('mt'):
        token = request.args.get('mt', '').strip()
    elif request.cookies.get(ACCESS_COOKIE_NAME):
        token = request.cookies.get(ACCESS_COOKIE_NAME, '').strip()

    if not token:
        return jsonify({'error': 'Authentication required to access private clip media.', 'code': 'AUTH_REQUIRED'}), 401

    conn = None
    try:
        conn = get_db_connection()
        user_row, _, err = _verify_request_token_and_user(conn, token, expected_filename=safe_name)
        if err is not None:
            return err

        if not _is_clip_asset_owner(conn, safe_name, user_row['email']):
            return jsonify({'error': 'Access denied: you do not own this clip asset.', 'code': 'FORBIDDEN_ASSET'}), 403

        _touch_user_activity(
            conn,
            user_row['email'].lower(),
            current_last_activity=user_row['last_activity_at'],
            min_interval_sec=30,
        )
    finally:
        if conn:
            conn.close()

    if not os.path.exists(full_path):
        return jsonify({'error': 'Clip not found'}), 404

    if request.args.get('download') == '1':
        raw_name = (request.args.get('name') or safe_name).strip()
        safe_dl = secure_filename(raw_name) or safe_name
        if not safe_dl.lower().endswith('.mp4'):
            safe_dl = f"{os.path.splitext(safe_dl)[0]}.mp4"
        resp = send_from_directory(
            STATIC_FOLDER,
            safe_name,
            as_attachment=True,
            download_name=safe_dl,
        )
    else:
        resp = send_from_directory(STATIC_FOLDER, safe_name)
    resp.headers['Cache-Control'] = 'private, no-store'
    return resp


@app.route('/static/music/<path:filename>')
def serve_music(filename):
    return send_from_directory(MUSIC_FOLDER, filename)


@app.route('/static/sfx/<path:filename>')
def serve_sfx(filename):
    return send_from_directory(SFX_FOLDER, filename)


@app.route('/sfx-library', methods=['GET'])
@token_required
@private_workspace_required
def list_sfx_library(current_user):
    _ensure_sfx_pack()
    items = [{**item, "url": f"/static/sfx/{item['filename']}"} for item in _SFX_CATALOG]
    return jsonify({"success": True, "sfx": items})


@app.route('/static/overlays/<path:filename>')
def serve_overlay(filename):
    return send_from_directory(OVERLAY_FOLDER, filename)


@app.route('/static/captions_tool/<path:filename>')
def serve_captions_tool_asset(filename):
    safe_name, full_path = _resolve_captions_tool_path(filename)
    if not safe_name:
        return jsonify({'error': 'Invalid media filename'}), 400

    token = None
    auth_header = request.headers.get('Authorization', '')
    if auth_header.startswith('Bearer '):
        token = auth_header.split(' ', 1)[1].strip()
    elif request.args.get('mt'):
        token = request.args.get('mt', '').strip()
    elif request.cookies.get(ACCESS_COOKIE_NAME):
        token = request.cookies.get(ACCESS_COOKIE_NAME, '').strip()

    if not token:
        return jsonify({'error': 'Authentication required to access private media.', 'code': 'AUTH_REQUIRED'}), 401

    conn = None
    try:
        conn = get_db_connection()
        user_row, _, err = _verify_request_token_and_user(conn, token, expected_filename=safe_name)
        if err is not None:
            return err

        if not _is_captions_asset_owner(safe_name, user_row['email'], fail_closed=True):
            return jsonify({'error': 'Access denied: you do not own this media asset.', 'code': 'FORBIDDEN_ASSET'}), 403

        _touch_user_activity(
            conn,
            user_row['email'].lower(),
            current_last_activity=user_row['last_activity_at'],
            min_interval_sec=30,
        )
    finally:
        if conn:
            conn.close()

    if not os.path.exists(full_path):
        return jsonify({'error': 'Media file not found'}), 404

    if request.args.get('download') == '1':
        raw_name = (request.args.get('name') or safe_name).strip()
        safe_dl = secure_filename(raw_name) or safe_name
        resp = send_from_directory(
            CAPTIONS_FOLDER,
            safe_name,
            as_attachment=True,
            download_name=safe_dl,
        )
    else:
        resp = send_from_directory(CAPTIONS_FOLDER, safe_name)
    resp.headers['Cache-Control'] = 'private, no-store'
    return resp


def _register_captions_asset(filename: str, user_id: str, user_email: str, file_size: int = 0, duration: float = 0.0):
    """Record authoritative owner for an uploaded captions asset."""
    if not filename or not user_email:
        return
    now_iso = datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ')
    conn = None
    try:
        conn = get_db_connection()
        conn.execute(
            """
            INSERT OR REPLACE INTO captions_assets (filename, user_id, user_email, file_size, duration, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (filename, user_id or '', user_email.strip().lower(), int(file_size or 0), float(duration or 0.0), now_iso),
        )
        conn.commit()
    except Exception:
        pass
    finally:
        if conn:
            conn.close()


def _is_captions_asset_owner(filename: str, user_email: str, fail_closed: bool = True) -> bool:
    """Enforce fail-closed cross-user ownership on captions assets tracked in captions_assets or video_jobs."""
    email_key = (user_email or '').strip().lower()
    if not filename or not email_key:
        return False
    conn = None
    try:
        conn = get_db_connection()
        row = conn.execute(
            "SELECT user_email FROM captions_assets WHERE filename = ?",
            (filename,),
        ).fetchone()
        if row:
            return (row['user_email'] or '').strip().lower() == email_key
        job_row = conn.execute(
            "SELECT user_email FROM video_jobs WHERE source_filename = ? ORDER BY created_at DESC LIMIT 1",
            (filename,),
        ).fetchone()
        if job_row:
            return (job_row['user_email'] or '').strip().lower() == email_key
        return False if fail_closed else True
    except Exception:
        return False
    finally:
        if conn:
            conn.close()


def _resolve_captions_tool_path(filename):
    """Safely resolve a file strictly inside CAPTIONS_FOLDER."""
    safe_name = os.path.basename((filename or "").strip())
    if not safe_name or safe_name != (filename or "").strip():
        return None, None
    full_path = os.path.abspath(os.path.join(CAPTIONS_FOLDER, safe_name))
    root = os.path.abspath(CAPTIONS_FOLDER)
    if not full_path.startswith(root + os.sep):
        return None, None
    return safe_name, full_path


@app.route('/captions-tool/languages', methods=['GET'])
def captions_tool_languages():
    return jsonify({"success": True, "languages": SUPPORTED_CAPTION_LANGUAGES})


@app.route('/captions-tool/upload', methods=['POST'])
@token_required
@rate_limit(max_calls=20, window_seconds=60)
def captions_tool_upload(current_user):
    """Upload a standalone video into CAPTIONS_FOLDER with single-upload lock & strict <=90s media validation."""
    if 'video' not in request.files:
        return jsonify({'error': 'No video file provided'}), 400
    f = request.files['video']
    if not f or not f.filename:
        return jsonify({'error': 'Empty video file'}), 400

    ext = os.path.splitext(f.filename)[1].lower().lstrip('.')
    if ext not in {'mp4', 'mov', 'webm', 'avi', 'mkv'}:
        return jsonify({'error': 'Unsupported video format. Allowed: MP4, MOV, WebM, AVI, MKV'}), 400

    lock_id = _acquire_upload_lock(current_user, f.filename)
    if not lock_id:
        return jsonify({
            'error': 'Another video upload is already in progress for your account. Please wait until it finishes.',
            'code': 'CONCURRENT_UPLOAD',
        }), 409

    lock_hb_stop = _start_upload_lock_heartbeat(current_user, lock_id)
    safe_orig = secure_filename(f.filename) or f"video.{ext}"
    uid = uuid.uuid4().hex[:8]
    saved_name = f"cap_{uid}_{safe_orig}"
    video_path = os.path.join(CAPTIONS_FOLDER, saved_name)

    try:
        f.save(video_path)
        meta = validate_uploaded_media_file(
            video_path,
            original_filename=f.filename,
            claimed_mimetype=(f.mimetype or ''),
            max_duration_sec=MAX_CAPTION_DURATION_SEC,
            max_bytes=MAX_CONTENT_LENGTH,
            ffmpeg_exe=_get_ffmpeg_location() or "ffmpeg",
        )

        w = meta['width']
        h = meta['height']
        duration = meta['duration']
        fps = meta['fps']
        has_audio = meta['has_audio']
        file_size = meta['file_size']
        _register_captions_asset(
            saved_name,
            getattr(g, 'current_user_id', '') or '',
            current_user,
            file_size=file_size,
            duration=duration,
        )

        cap = cv2.VideoCapture(video_path)
        thumb_name = f"cap_{uid}_thumb.jpg"
        thumb_path = os.path.join(CAPTIONS_FOLDER, thumb_name)
        thumb_url = None
        if cap.isOpened():
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
            target_frame = min(max(0, total_frames // 5), max(0, total_frames - 1))
            if target_frame > 0:
                cap.set(cv2.CAP_PROP_POS_FRAMES, target_frame)
            ok, frame = cap.read()
            if not ok:
                cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                ok, frame = cap.read()
            if ok and frame is not None:
                cv2.imwrite(thumb_path, frame, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
                thumb_url = f"/static/captions_tool/{thumb_name}"
                _register_captions_asset(
                    thumb_name,
                    getattr(g, 'current_user_id', '') or '',
                    current_user,
                    file_size=os.path.getsize(thumb_path) if os.path.exists(thumb_path) else 0,
                    duration=0.0,
                )
            cap.release()

        uid_val = getattr(g, 'current_user_id', '') or ''
        sess_jti = getattr(g, 'current_token_jti', '') or ''
        tok_ver = getattr(g, 'current_token_version', 1)
        vid_mt = _generate_media_token(current_user, uid_val, saved_name, parent_jti=sess_jti, token_version=tok_ver)
        thumb_mt = (
            _generate_media_token(current_user, uid_val, thumb_name, parent_jti=sess_jti, token_version=tok_ver)
            if thumb_url
            else None
        )

        return jsonify({
            'success': True,
            'filename': saved_name,
            'url': f"/static/captions_tool/{saved_name}",
            'media_token': vid_mt,
            'thumbnail_url': thumb_url,
            'thumbnail_media_token': thumb_mt,
            'width': w,
            'height': h,
            'duration': duration,
            'fps': fps,
            'has_audio': has_audio,
            'file_size': file_size,
            'max_duration_limit': MAX_CAPTION_DURATION_SEC,
        })
    except ValueError as ve:
        if os.path.exists(video_path):
            try:
                os.remove(video_path)
            except OSError:
                pass
        msg = str(ve)
        return jsonify({
            'error': msg,
            'code': 'DURATION_EXCEEDED' if '90-second limit' in msg else 'INVALID_MEDIA',
        }), 400
    except Exception as e:
        if os.path.exists(video_path):
            try:
                os.remove(video_path)
            except OSError:
                pass
        return jsonify({'error': f'Failed to inspect uploaded video: {str(e)}'}), 500
    finally:
        lock_hb_stop.set()
        _release_upload_lock(current_user, lock_id)


@app.route('/captions-tool/generate', methods=['POST'])
@token_required
@rate_limit(max_calls=20, window_seconds=60)
def captions_tool_generate(current_user):
    """Run async Whisper speech recognition + phonetic transliteration with strict <=90s & single-job lock."""
    body = request.get_json(silent=True) or {}
    safe_name, video_path = _resolve_captions_tool_path(body.get('filename', ''))
    if not safe_name or not os.path.exists(video_path):
        return jsonify({'error': 'Uploaded video not found'}), 404
    if not _is_captions_asset_owner(safe_name, current_user):
        return jsonify({'error': 'Access denied: you do not own this video asset.', 'code': 'FORBIDDEN_ASSET'}), 403

    # Independently re-validate media before starting transcription (never trust client metadata)
    try:
        media_meta = validate_uploaded_media_file(
            video_path,
            original_filename=safe_name,
            max_duration_sec=MAX_CAPTION_DURATION_SEC,
            max_bytes=MAX_CONTENT_LENGTH,
            ffmpeg_exe=_get_ffmpeg_location() or "ffmpeg",
        )
    except ValueError as ve:
        return jsonify({'error': str(ve)}), 400

    mode = (body.get('mode') or 'transliteration').strip().lower()
    if mode not in ('transliteration', 'original', 'translation'):
        mode = 'transliteration'
    language = (body.get('language') or 'auto').strip().lower()
    target_language = (body.get('target_language') or 'en').strip().lower()
    max_chars_per_line = max(16, min(72, int(body.get('max_chars_per_line') or 38)))
    idempotency_key = (body.get('idempotency_key') or request.headers.get('Idempotency-Key') or '').strip()

    job_id = uuid.uuid4().hex
    outcome, payload, msg = _reserve_generation_slot(
        job_id,
        current_user,
        safe_name,
        media_meta['duration'],
        media_meta['file_size'],
        idempotency_key=idempotency_key,
    )
    if outcome == 'idempotent_replay':
        return jsonify({'success': True, **payload}), (200 if payload.get('status') == 'completed' else 202)
    if outcome == 'concurrent_conflict':
        return jsonify({'error': msg, 'code': 'CONCURRENT_GENERATION'}), 409
    if outcome == 'quota_exceeded':
        return jsonify({'error': msg, 'code': 'QUOTA_EXCEEDED', 'quota': payload}), 429
    if outcome != 'reserved':
        return jsonify({'error': msg or 'Could not reserve generation slot.'}), 500

    with _jobs_lock:
        _jobs[job_id] = {
            'job_id': job_id,
            'user_email': current_user,
            'status': 'queued',
            'progress': 4,
            'stage': 'queued',
            'stage_label': 'Queued for caption worker...',
            'result': None,
            'error': None,
        }

    def _is_cancelled():
        with _jobs_lock:
            j = _jobs.get(job_id)
            if j and j.get('status') in ('cancelled', 'failed', 'completed'):
                return True
        c_chk = None
        try:
            c_chk = get_db_connection()
            r_chk = c_chk.execute("SELECT status FROM video_jobs WHERE job_id = ? LIMIT 1", (job_id,)).fetchone()
            return bool(r_chk and r_chk['status'] in ('cancelled', 'failed', 'completed'))
        except Exception:
            return False
        finally:
            if c_chk:
                c_chk.close()

    job_timeout_sec = _get_runtime_setting_int('job_timeout_sec', 600, 60, 1800)
    cloud_asr_fn = _call_gemini_audio_json if _is_runtime_setting_true('allow_cloud_asr', False) else None

    def _run():
        t_start = time.time()
        wav_path = os.path.join(CAPTIONS_FOLDER, f"_tmp_{job_id}.wav")
        try:
            if _is_cancelled():
                raise RuntimeError("Generation cancelled by user.")
            source_duration = media_meta['duration']
            _update_job(job_id, status='processing', progress=14, stage='extracting_audio', stage_label='Extracting 16 kHz synchronized audio track...')
            _heartbeat_video_job_db(job_id, 14, 'extracting_audio', 'Extracting 16 kHz synchronized audio track...')
            extract_audio(video_path, wav_path)
            if _is_cancelled():
                raise RuntimeError("Generation cancelled by user.")
            if (time.time() - t_start) > job_timeout_sec:
                raise TimeoutError("Caption generation exceeded maximum processing time.")
            if not os.path.exists(wav_path) or os.path.getsize(wav_path) < 128:
                raise RuntimeError("Audio extraction returned empty audio.")

            wav_dur = _get_wav_duration(wav_path)
            if source_duration >= 2.0 and wav_dur > 0.0 and (source_duration - wav_dur) > max(2.5, source_duration * 0.15):
                print(f"⚠️ Audio duration mismatch: source={source_duration}s vs wav={wav_dur}s")

            def _cb(pct, label):
                if _is_cancelled():
                    raise RuntimeError("Generation cancelled by user.")
                if (time.time() - t_start) > job_timeout_sec:
                    raise TimeoutError("Caption generation exceeded maximum processing time.")
                _update_job(job_id, progress=pct, stage='transcribing', stage_label=label)
                _heartbeat_video_job_db(job_id, pct, 'transcribing', label)

            res = analyze_and_transcribe_audio(
                wav_path,
                language=language,
                mode=mode,
                target_language=target_language,
                max_chars_per_line=max_chars_per_line,
                gemini_json_fn=_call_gemini_json_raw,
                gemini_audio_fn=cloud_asr_fn,
                google_translator=translator,
                progress_cb=_cb,
                source_duration=source_duration,
            )

            if _is_cancelled():
                raise RuntimeError("Generation cancelled by user.")

            validation = res.get('validation') or {}
            if not validation.get('is_complete', True):
                issues_list = validation.get('issues') or ['Transcription completeness validation failed']
                raise RuntimeError(f"Incomplete caption generation: {'; '.join(issues_list)}")

            proc_sec = round(time.time() - t_start, 2)
            full_result = {'success': True, **res}
            committed = _finalize_video_job_and_quota(
                job_id,
                status='completed',
                progress=100,
                stage='completed',
                stage_label='Captions synchronized & validated!',
                processing_duration_sec=proc_sec,
                result_payload=full_result,
            )
            if committed:
                _update_job(
                    job_id,
                    status='completed',
                    progress=100,
                    stage='completed',
                    stage_label='Captions synchronized & validated!',
                    result=full_result,
                )
        except BaseException as exc:
            proc_sec = round(time.time() - t_start, 2)
            is_cancel = _is_cancelled() or 'cancelled' in str(exc).lower()
            final_st = 'cancelled' if is_cancel else 'failed'
            print(f"❌ Captions job {job_id} {final_st}: {exc}")
            committed_err = _finalize_video_job_and_quota(
                job_id,
                status=final_st,
                progress=100,
                stage=final_st,
                stage_label='Generation cancelled' if is_cancel else 'Caption generation failed',
                error_message=str(exc)[:500],
                processing_duration_sec=proc_sec,
            )
            if committed_err:
                _update_job(
                    job_id,
                    status=final_st,
                    progress=100,
                    stage=final_st,
                    stage_label='Generation cancelled' if is_cancel else 'Caption generation failed',
                    error=str(exc),
                )
        finally:
            if os.path.exists(wav_path):
                try:
                    os.remove(wav_path)
                except OSError:
                    pass
            # Prune expired completed/failed/cancelled job records (> 2 hours)
            cutoff = time.time() - 7200
            with _jobs_lock:
                if job_id in _jobs:
                    _jobs[job_id].setdefault('finished_at', time.time())
                stale = [jid for jid, jv in _jobs.items() if jv.get('finished_at', time.time()) < cutoff]
                for jid in stale:
                    _jobs.pop(jid, None)

    _CAPTION_JOB_EXECUTOR.submit(_run)
    return jsonify({'success': True, 'job_id': job_id, 'status': 'queued'}), 202


@app.route('/captions-tool/cancel/<job_id>', methods=['POST'])
@token_required
def captions_tool_cancel(current_user, job_id):
    """Cancel an active generation job cleanly and release its daily quota reservation."""
    conn = None
    try:
        conn = get_db_connection()
        row = conn.execute(
            "SELECT user_email, status FROM video_jobs WHERE job_id = ?",
            (job_id,),
        ).fetchone()
        if not row or (row['user_email'] or '').lower() != current_user.lower():
            return jsonify({'error': 'Job not found'}), 404
        if row['status'] in ('completed', 'failed', 'cancelled'):
            return jsonify({'success': True, 'status': row['status'], 'quota_released': False})
    finally:
        if conn:
            conn.close()

    _update_job(job_id, status='cancelled', stage='cancelled', stage_label='Generation cancelled', error='Generation cancelled by user.')
    _finalize_video_job_and_quota(
        job_id,
        status='cancelled',
        progress=100,
        stage='cancelled',
        stage_label='Generation cancelled',
        error_message='Generation cancelled by user.',
    )
    return jsonify({'success': True, 'status': 'cancelled', 'quota_released': True})


@app.route('/captions-tool/convert-mode', methods=['POST'])
@token_required
@rate_limit(max_calls=30, window_seconds=60)
def captions_tool_convert_mode(current_user):
    """Switch existing cues between Phonetic Transliteration, Original Script, and Translation without re-transcribing."""
    body = request.get_json(silent=True) or {}
    cues = body.get('cues') or []
    mode = (body.get('mode') or 'transliteration').strip().lower()
    source_lang = (body.get('source_language') or 'auto').strip().lower()
    target_language = (body.get('target_language') or 'en').strip().lower()

    if not isinstance(cues, list) or not cues:
        return jsonify({'error': 'No caption cues provided'}), 400

    normalized = normalize_cue_timings(cues)
    if mode == 'original':
        out = []
        for c in normalized:
            item = dict(c)
            orig = (item.get('original_text') or item.get('text') or '').strip()
            item['text'] = orig
            if item.get('original_words'):
                item['words'] = item['original_words']
            out.append(item)
        return jsonify({'success': True, 'mode': 'original', 'engine': 'original-script', 'cues': out})

    if mode == 'translation':
        translated, eng = translate_cues(
            normalized,
            target_language=target_language,
            source_lang=source_lang,
            gemini_json_fn=_call_gemini_json_raw,
            google_translator=translator,
        )
        return jsonify({'success': True, 'mode': 'translation', 'engine': eng, 'cues': translated})

    # Default: Phonetic Transliteration (Mode A)
    translit, eng = transliterate_cues_phonetic(
        normalized,
        source_lang=source_lang,
        gemini_json_fn=_call_gemini_json_raw,
    )
    return jsonify({'success': True, 'mode': 'transliteration', 'engine': eng, 'cues': translit})


@app.route('/captions-tool/regenerate-segment', methods=['POST'])
@token_required
@rate_limit(max_calls=25, window_seconds=60)
def captions_tool_regenerate_segment(current_user):
    """Re-transcribe a single [start, end] cue using accurate sample seek + acoustic context padding."""
    body = request.get_json(silent=True) or {}
    safe_name, video_path = _resolve_captions_tool_path(body.get('filename', ''))
    if not safe_name or not os.path.exists(video_path):
        return jsonify({'error': 'Video not found'}), 404
    if not _is_captions_asset_owner(safe_name, current_user):
        return jsonify({'error': 'Access denied: you do not own this video asset.', 'code': 'FORBIDDEN_ASSET'}), 403

    _, _, total_vid_dur = _get_video_info(video_path)
    start_s = max(0.0, float(body.get('start', 0.0)))
    end_s = max(start_s + 0.3, float(body.get('end', start_s + 2.0)))
    if total_vid_dur > 0:
        end_s = min(total_vid_dur, end_s)

    # Pad +/-1.5s acoustic context so short 1-2s cues aren't truncated by Whisper/Gemini windowing
    pad_s = 1.5
    ctx_start = max(0.0, start_s - pad_s)
    ctx_end = (min(total_vid_dur, end_s + pad_s) if total_vid_dur > 0 else end_s + pad_s)
    language = (body.get('language') or 'auto').strip().lower()
    mode = (body.get('mode') or 'transliteration').strip().lower()
    target_language = (body.get('target_language') or 'en').strip().lower()

    wav_path = os.path.join(CAPTIONS_FOLDER, f"_seg_{uuid.uuid4().hex[:8]}.wav")
    try:
        exe = _get_ffmpeg_location() or "ffmpeg"
        # Post-input -ss ensures sample-exact trim synced with container audio PTS (not keyframe snapped)
        cmd = [
            exe, "-y",
            "-i", video_path,
            "-ss", f"{ctx_start:.3f}",
            "-t", f"{max(0.4, ctx_end - ctx_start):.3f}",
            "-vn", "-af", "aresample=async=1:first_pts=0",
            "-ac", "1", "-ar", "16000", "-acodec", "pcm_s16le",
            wav_path,
        ]
        subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False, timeout=180)
        if not os.path.exists(wav_path) or os.path.getsize(wav_path) < 128:
            return jsonify({'error': 'Could not extract audio for selected segment'}), 400

        cloud_asr_fn = _call_gemini_audio_json if _is_runtime_setting_true('allow_cloud_asr', False) else None
        res = analyze_and_transcribe_audio(
            wav_path,
            language=language,
            mode=mode,
            target_language=target_language,
            gemini_json_fn=_call_gemini_json_raw,
            gemini_audio_fn=cloud_asr_fn,
            google_translator=translator,
            source_duration=(ctx_end - ctx_start),
        )
        seg_cues = res.get('cues') or []
        if not seg_cues:
            return jsonify({'error': 'No speech detected in selected time range'}), 400

        # Filter returned cues back to the target [start_s, end_s] window using context offset
        selected_cues = []
        for c in seg_cues:
            abs_c_start = ctx_start + float(c.get('start', 0.0))
            abs_c_end = ctx_start + float(c.get('end', 0.0))
            cue_len = max(0.1, abs_c_end - abs_c_start)
            overlap = min(end_s, abs_c_end) - max(start_s, abs_c_start)
            if overlap >= min(0.35, cue_len * 0.4):
                selected_cues.append(c)
        if not selected_cues:
            selected_cues = seg_cues

        combined_text = " ".join(c.get('text', '').strip() for c in selected_cues if c.get('text', '').strip()).strip()
        combined_orig = " ".join(c.get('original_text', '').strip() for c in selected_cues if c.get('original_text', '').strip()).strip()
        combined_rom = " ".join(c.get('transliterated_text', '').strip() for c in selected_cues if c.get('transliterated_text', '').strip()).strip()
        combined_words = []
        for c in selected_cues:
            for w in (c.get('words') or []):
                ws = ctx_start + float(w['start'])
                we = ctx_start + float(w['end'])
                clamped_s = round(max(start_s, min(end_s - 0.04, ws)), 2)
                clamped_e = round(min(end_s, max(clamped_s + 0.04, we)), 2)
                combined_words.append({
                    'word': w['word'],
                    'start': clamped_s,
                    'end': clamped_e,
                })

        return jsonify({
            'success': True,
            'detected_language': res.get('detected_language'),
            'engine': res.get('engine'),
            'cue': {
                'text': combined_text,
                'original_text': combined_orig or combined_text,
                'transliterated_text': combined_rom or combined_text,
                'words': combined_words,
            },
        })
    except Exception as e:
        return jsonify({'error': f'Segment regeneration failed: {str(e)}'}), 500
    finally:
        if os.path.exists(wav_path):
            try:
                os.remove(wav_path)
            except OSError:
                pass


@app.route('/captions-tool/export', methods=['POST'])
@token_required
@rate_limit(max_calls=15, window_seconds=60)
def captions_tool_export(current_user):
    """Burn customized captions into MP4 (preserving original audio) and export SRT, VTT, TXT & Romanized TXT."""
    body = request.get_json(silent=True) or {}
    safe_name, video_path = _resolve_captions_tool_path(body.get('filename', ''))
    if not safe_name or not os.path.exists(video_path):
        return jsonify({'error': 'Source video not found'}), 404
    if not _is_captions_asset_owner(safe_name, current_user):
        return jsonify({'error': 'Access denied: you do not own this video asset.', 'code': 'FORBIDDEN_ASSET'}), 403

    cues = body.get('cues') or []
    if not isinstance(cues, list) or not cues:
        return jsonify({'error': 'No captions to export'}), 400

    style = body.get('style') if isinstance(body.get('style'), dict) else {}
    resolution = (body.get('resolution') or 'original').strip().lower()
    if resolution not in ('original', '1080p', '720p'):
        resolution = 'original'
    quality = (body.get('quality') or 'high').strip().lower()
    if quality not in ('high', 'balanced', 'compact'):
        quality = 'high'

    max_chars = max(16, min(72, int(style.get('maxCharsPerLine') or 38)))
    normalized_cues = normalize_cue_timings(cues)

    stem = os.path.splitext(safe_name)[0]
    tag = uuid.uuid4().hex[:6]
    ass_path = os.path.join(CAPTIONS_FOLDER, f"{stem}_{tag}.ass")
    srt_name = f"{stem}_subtitles_{tag}.srt"
    vtt_name = f"{stem}_subtitles_{tag}.vtt"
    txt_name = f"{stem}_transcript_{tag}.txt"
    rom_txt_name = f"{stem}_romanized_{tag}.txt"
    out_mp4_name = f"{stem}_captioned_{tag}.mp4"

    srt_path = os.path.join(CAPTIONS_FOLDER, srt_name)
    vtt_path = os.path.join(CAPTIONS_FOLDER, vtt_name)
    txt_path = os.path.join(CAPTIONS_FOLDER, txt_name)
    rom_txt_path = os.path.join(CAPTIONS_FOLDER, rom_txt_name)
    out_mp4_path = os.path.join(CAPTIONS_FOLDER, out_mp4_name)

    try:
        src_w, src_h, src_dur = _get_video_info(video_path)
        has_audio = _has_audio_stream(video_path)
        aspect_ratio = (body.get('aspect_ratio') or 'original').strip()
        fit_mode = (body.get('fit_mode') or 'crop').strip().lower()
        if fit_mode not in ('crop', 'blur_fill', 'pad'):
            fit_mode = 'crop'
        custom_w = int(body.get('custom_ratio_w') or 9)
        custom_h = int(body.get('custom_ratio_h') or 16)

        out_w, out_h = compute_export_dimensions(
            src_w,
            src_h,
            aspect_ratio=aspect_ratio,
            resolution=resolution,
            custom_w=custom_w,
            custom_h=custom_h,
        )

        write_captions_srt(normalized_cues, srt_path, max_chars_per_line=max_chars)
        write_captions_vtt(normalized_cues, vtt_path, max_chars_per_line=max_chars)
        write_captions_txt(normalized_cues, txt_path, field='text')
        write_captions_txt(normalized_cues, rom_txt_path, field='transliterated_text')
        write_captions_ass(normalized_cues, ass_path, video_w=out_w, video_h=out_h, style=style)

        burn_captions_video(
            video_path,
            ass_path,
            out_mp4_path,
            ffmpeg_exe=_get_ffmpeg_location() or "ffmpeg",
            resolution=resolution,
            quality=quality,
            src_w=src_w,
            src_h=src_h,
            out_w=out_w,
            out_h=out_h,
            aspect_ratio=aspect_ratio,
            fit_mode=fit_mode,
            has_audio=has_audio,
            cues=normalized_cues,
            style=style,
            duration=src_dur,
        )
        size_bytes = os.path.getsize(out_mp4_path) if os.path.exists(out_mp4_path) else 0
        uid_val = getattr(g, 'current_user_id', '') or ''
        sess_jti = getattr(g, 'current_token_jti', '') or ''
        tok_ver = getattr(g, 'current_token_version', 1)
        for gen_fn, gen_path in (
            (out_mp4_name, out_mp4_path),
            (srt_name, srt_path),
            (vtt_name, vtt_path),
            (txt_name, txt_path),
            (rom_txt_name, rom_txt_path),
        ):
            _register_captions_asset(
                gen_fn,
                uid_val,
                current_user,
                file_size=os.path.getsize(gen_path) if os.path.exists(gen_path) else 0,
                duration=src_dur if gen_fn == out_mp4_name else 0.0,
            )

        return jsonify({
            'success': True,
            'video_filename': out_mp4_name,
            'video_url': f"/static/captions_tool/{out_mp4_name}",
            'video_size_bytes': size_bytes,
            'export_width': out_w,
            'export_height': out_h,
            'aspect_ratio': aspect_ratio,
            'srt_url': f"/static/captions_tool/{srt_name}",
            'vtt_url': f"/static/captions_tool/{vtt_name}",
            'txt_url': f"/static/captions_tool/{txt_name}",
            'romanized_txt_url': f"/static/captions_tool/{rom_txt_name}",
            'media_tokens': {
                'video': _generate_media_token(current_user, uid_val, out_mp4_name, parent_jti=sess_jti, token_version=tok_ver),
                'srt': _generate_media_token(current_user, uid_val, srt_name, parent_jti=sess_jti, token_version=tok_ver),
                'vtt': _generate_media_token(current_user, uid_val, vtt_name, parent_jti=sess_jti, token_version=tok_ver),
                'txt': _generate_media_token(current_user, uid_val, txt_name, parent_jti=sess_jti, token_version=tok_ver),
                'romanized_txt': _generate_media_token(current_user, uid_val, rom_txt_name, parent_jti=sess_jti, token_version=tok_ver),
            },
        })
    except Exception as e:
        for partial_p in (out_mp4_path, srt_path, vtt_path, txt_path, rom_txt_path):
            if partial_p and os.path.exists(partial_p):
                try:
                    os.remove(partial_p)
                except OSError:
                    pass
        return jsonify({'error': f'Export failed: {str(e)}'}), 500
    finally:
        if os.path.exists(ass_path):
            try:
                os.remove(ass_path)
            except OSError:
                pass


@app.route('/static/branding/logo-animation.mp4')
def serve_logo_animation():
    backend_dir = os.path.dirname(os.path.abspath(__file__))
    return send_from_directory(
        backend_dir,
        'ShortLoom.ai_logo_animation_video_1080p.mp4',
        mimetype='video/mp4',
    )


@app.route('/upload-overlay', methods=['POST'])
@token_required
@private_workspace_required
def upload_overlay_endpoint(current_user):
    file = request.files.get('file') or request.files.get('overlay')
    if not file or not file.filename:
        return jsonify({'error': 'No overlay file provided'}), 400
    ext = file.filename.rsplit('.', 1)[1].lower() if '.' in file.filename else ''
    if ext not in ALLOWED_OVERLAY_EXTENSIONS:
        return jsonify({'error': 'Unsupported overlay format (png, jpg, webp, gif, mp4, mov, webm)'}), 400
    safe_name = f"ov_{uuid.uuid4().hex[:8]}_{secure_filename(file.filename)}"
    save_path = os.path.join(OVERLAY_FOLDER, safe_name)
    file.save(save_path)
    is_video = ext in {'mp4', 'mov', 'webm'}
    w, h, dur = (0, 0, 3.0)
    if is_video:
        w, h, dur = _get_video_info(save_path)
    else:
        img = cv2.imread(save_path, cv2.IMREAD_UNCHANGED)
        if img is not None:
            h, w = img.shape[:2]
    return jsonify({
        'success': True,
        'filename': safe_name,
        'url': f"/static/overlays/{safe_name}",
        'mediaType': 'video' if is_video else 'image',
        'width': w,
        'height': h,
        'duration': round(float(dur or 3.0), 2),
    })


@app.route('/create-freeze-frame', methods=['POST'])
@token_required
@private_workspace_required
def create_freeze_frame_endpoint(current_user):
    body = request.get_json(silent=True) or {}
    target_src = body.get('srcFilename') or body.get('filename')
    safe_name, src_path = _resolve_static_clip_path(target_src)
    if not safe_name or not os.path.exists(src_path):
        return jsonify({'error': 'Source clip not found'}), 404
    timestamp = max(0.0, float(body.get('timestamp', 0.0)))
    duration = max(0.4, min(5.0, float(body.get('duration', 1.5))))
    vid_w, vid_h, _ = _get_video_info(src_path)
    cap = cv2.VideoCapture(src_path)
    if not cap.isOpened():
        return jsonify({'error': 'Could not read source video'}), 500
    try:
        fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        total_f = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
        target_f = max(0, min(total_f - 1, int(round(timestamp * fps))))
        cap.set(cv2.CAP_PROP_POS_FRAMES, target_f)
        ret, frame = cap.read()
        if not ret:
            cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
            ret, frame = cap.read()
        if not ret:
            return jsonify({'error': 'Failed to extract frame'}), 500
    finally:
        cap.release()

    stem = os.path.splitext(safe_name)[0]
    tag = uuid.uuid4().hex[:6]
    tmp_jpg = os.path.join(STATIC_FOLDER, f"{stem}_frz_{tag}.jpg")
    out_filename = f"{stem}_freeze_{tag}.mp4"
    out_path = os.path.join(STATIC_FOLDER, out_filename)
    cv2.imwrite(tmp_jpg, frame, [int(cv2.IMWRITE_JPEG_QUALITY), 95])
    ffmpeg_exe = _get_ffmpeg_location() or "ffmpeg"
    try:
        cmd = [
            ffmpeg_exe, "-y",
            "-loop", "1", "-i", os.path.basename(tmp_jpg),
            "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo",
            "-t", f"{duration:.2f}",
            "-vf", f"scale={vid_w - (vid_w % 2)}:{vid_h - (vid_h % 2)},fps=30,format=yuv420p",
            "-c:v", "libx264", "-preset", "fast", "-crf", "16",
            "-c:a", "aac", "-shortest", os.path.basename(out_path),
        ]
        proc = subprocess.run(cmd, cwd=STATIC_FOLDER, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        if proc.returncode != 0 or not os.path.exists(out_path):
            return jsonify({'error': 'Failed to build freeze frame MP4'}), 500
    finally:
        if os.path.exists(tmp_jpg):
            try:
                os.remove(tmp_jpg)
            except OSError:
                pass
    return jsonify({
        'success': True,
        'filename': out_filename,
        'url': f"/static/clips/{out_filename}",
        'duration': round(duration, 2),
    })


@app.route('/estimate-depth-mask', methods=['POST'])
@token_required
@private_workspace_required
def estimate_depth_mask_endpoint(current_user):
    """Return foreground & inverse background alpha masks + depth map for flicker-free Text-Behind-Person & Studio Blur preview."""
    import base64
    img_bgr, _, params = _read_3d_source_image()
    if img_bgr is None:
        return jsonify({'error': 'Could not read source frame or image'}), 400
    threshold = max(0.15, min(0.88, float(params.get('threshold', 0.45))))
    aspect_ratio = (params.get('aspect_ratio') or '9:16').strip()
    fit_mode = (params.get('fit_mode') or 'cover').strip().lower()
    ratio_map = {'9:16': 9 / 16, '16:9': 16 / 9, '1:1': 1.0}
    t_ratio = ratio_map.get(aspect_ratio, 9 / 16)
    ih, iw = img_bgr.shape[:2]
    if fit_mode == 'blur_fill':
        # Do not center-crop away edges when video is letterboxed/pillarboxed via object-contain
        t_ratio = iw / float(max(1, ih))
        cropped = img_bgr
    elif iw / float(max(1, ih)) > t_ratio:
        cw = int(round(ih * t_ratio))
        x0 = max(0, (iw - cw) // 2)
        cropped = img_bgr[:, x0:x0 + cw]
    else:
        ch = int(round(iw / t_ratio))
        y0 = max(0, (ih - ch) // 2)
        cropped = img_bgr[y0:y0 + ch, :]

    small_w = 360
    small_h = max(64, int(round(small_w / t_ratio)))
    small_bgr = cv2.resize(cropped, (small_w, small_h), interpolation=cv2.INTER_AREA)
    depth, engine = _estimate_depth_map(small_bgr)

    # Soft feathered foreground alpha mask: pixels >= threshold belong to subject
    span = 0.08
    fg_alpha = np.clip((depth - (threshold - span * 0.5)) / span, 0.0, 1.0)
    fg_alpha = cv2.GaussianBlur(fg_alpha.astype(np.float32), (5, 5), 0)
    fg_u8 = (fg_alpha * 255.0).astype(np.uint8)
    bg_u8 = (255 - fg_u8).astype(np.uint8)
    fg_rgba = np.dstack([small_bgr[:, :, 0], small_bgr[:, :, 1], small_bgr[:, :, 2], fg_u8])
    bg_mask_rgba = np.dstack([
        np.full_like(bg_u8, 255),
        np.full_like(bg_u8, 255),
        np.full_like(bg_u8, 255),
        bg_u8,
    ])
    ok_fg, fg_buf = cv2.imencode('.png', fg_rgba)
    ok_bg, bg_buf = cv2.imencode('.png', bg_mask_rgba)
    ok_dp, dp_buf = cv2.imencode('.png', (np.clip(depth, 0, 1) * 255).astype(np.uint8))
    if not ok_fg or not ok_bg or not ok_dp:
        return jsonify({'error': 'Mask encoding failed'}), 500

    return jsonify({
        'success': True,
        'fg_mask_data_url': f"data:image/png;base64,{base64.b64encode(fg_buf.tobytes()).decode('ascii')}",
        'bg_mask_data_url': f"data:image/png;base64,{base64.b64encode(bg_buf.tobytes()).decode('ascii')}",
        'depth_data_url': f"data:image/png;base64,{base64.b64encode(dp_buf.tobytes()).decode('ascii')}",
        'engine': engine,
    })


_TEMPLATE_BLUEPRINTS = {
    "tech_depth_hook": {
        "title": "AI Depth Hook",
        "accent": "#FF5C35",
        "bgTop": (17, 24, 39),
        "bgBot": (9, 10, 15),
        "behindText": "AI DEPTH",
        "headline": "3x MORE RETENTION",
        "badge": "KEY INSIGHT",
        "sfx": "bass_drop.wav",
        "duration": 3.5,
    },
    "podcast_split": {
        "title": "Podcast Split + Wave",
        "accent": "#38BDF8",
        "bgTop": (15, 23, 42),
        "bgBot": (7, 10, 18),
        "behindText": "PODCAST",
        "headline": "WAIT FOR HIS ANSWER",
        "badge": "2-FACE SPLIT",
        "sfx": "pop.wav",
        "duration": 3.5,
    },
    "flash_hook_intro": {
        "title": "3s Flash Hook Intro",
        "accent": "#FACC15",
        "bgTop": (30, 20, 16),
        "bgBot": (10, 8, 12),
        "behindText": "STOP",
        "headline": "WATCH BEFORE SCROLLING",
        "badge": "FLASH CUT",
        "sfx": "whoosh.wav",
        "duration": 3.0,
    },
    "edu_pip_explainer": {
        "title": "Explainer PiP Callout",
        "accent": "#34D399",
        "bgTop": (12, 30, 26),
        "bgBot": (8, 11, 14),
        "behindText": "EXPLAINED",
        "headline": "HOW THIS ACTUALLY WORKS",
        "badge": "PRO TIP 💡",
        "sfx": "ding.wav",
        "duration": 3.5,
    },
    "product_freeze_whip": {
        "title": "Freeze Frame Whip Cut",
        "accent": "#A78BFA",
        "bgTop": (28, 18, 42),
        "bgBot": (10, 9, 16),
        "behindText": "FREEZE",
        "headline": "SPOT THE DIFFERENCE",
        "badge": "1.5s HOLD",
        "sfx": "shutter.wav",
        "duration": 3.0,
    },
    "studio_bokeh_vlog": {
        "title": "Cinema Studio Bokeh",
        "accent": "#FB7185",
        "bgTop": (32, 16, 24),
        "bgBot": (9, 9, 13),
        "behindText": "CINEMA",
        "headline": "DSLR DEPTH BLUR",
        "badge": "STUDIO 55%",
        "sfx": "riser.wav",
        "duration": 3.5,
    },
    "viral_quote_progress": {
        "title": "Viral Quote + Progress",
        "accent": "#FBBF24",
        "bgTop": (24, 24, 30),
        "bgBot": (8, 9, 12),
        "behindText": "MINDSET",
        "headline": "SAVE THIS FOR LATER",
        "badge": "🔥 MUST WATCH",
        "sfx": "bass_drop.wav",
        "duration": 3.5,
    },
    "cta_outro_closer": {
        "title": "Follow CTA Outro",
        "accent": "#FF5C35",
        "bgTop": (28, 14, 14),
        "bgBot": (9, 10, 14),
        "behindText": "PART 2",
        "headline": "FOLLOW FOR DAILY TIPS",
        "badge": "🚀 SUBSCRIBE",
        "sfx": "ding.wav",
        "duration": 3.0,
    },
}


def _ensure_template_video(template_id):
    """Synthesize and cache a crisp 9:16 MP4 showcase clip with real SFX + depth-layered visual demo."""
    bp = _TEMPLATE_BLUEPRINTS.get(template_id)
    if not bp:
        return None
    out_filename = f"tpl_{template_id}.mp4"
    out_path = os.path.join(STATIC_FOLDER, out_filename)
    if os.path.exists(out_path) and os.path.getsize(out_path) > 4096:
        return out_filename

    from PIL import Image as PILImage, ImageDraw
    w, h, fps = 540, 960, 30
    dur = float(bp["duration"])
    total_f = int(round(dur * fps))
    font_big = _load_pil_font(96, bold=True)
    font_med = _load_pil_font(28, bold=True)
    font_sm = _load_pil_font(22, bold=True)
    acc = _hex_to_rgb_tuple(bp["accent"], (255, 92, 53))
    top_c = bp["bgTop"]
    bot_c = bp["bgBot"]

    # Pre-build smooth vertical gradient backdrop
    grad = np.zeros((h, w, 3), dtype=np.uint8)
    for ch_i in range(3):
        grad[:, :, ch_i] = np.linspace(top_c[ch_i], bot_c[ch_i], h, dtype=np.uint8)[:, None]

    ffmpeg_exe = _get_ffmpeg_location() or "ffmpeg"
    _ensure_sfx_pack()
    sfx_path = os.path.join(SFX_FOLDER, bp["sfx"])
    cmd = [
        ffmpeg_exe, "-y",
        "-f", "rawvideo", "-vcodec", "rawvideo", "-pix_fmt", "bgr24",
        "-s", f"{w}x{h}", "-r", str(fps), "-i", "-",
    ]
    if os.path.exists(sfx_path):
        cmd.extend(["-i", os.path.abspath(sfx_path), "-af", f"aresample=44100,aformat=channel_layouts=stereo,apad=whole_dur={dur:.2f}"])
    else:
        cmd.extend(["-f", "lavfi", "-i", f"anullsrc=r=44100:cl=stereo:d={dur:.2f}"])
    cmd.extend([
        "-t", f"{dur:.2f}",
        "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        os.path.basename(out_path),
    ])
    proc = subprocess.Popen(cmd, cwd=STATIC_FOLDER, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for f_i in range(total_f):
            t_norm = f_i / max(1.0, float(total_f - 1))
            canvas = PILImage.fromarray(grad.copy()).convert("RGBA")
            draw = ImageDraw.Draw(canvas)

            # Soft ambient spotlight glow behind subject
            glow_r = 220 + int(18 * math.sin(t_norm * math.pi * 2))
            draw.ellipse([w // 2 - glow_r, h // 2 - glow_r - 30, w // 2 + glow_r, h // 2 + glow_r - 30], fill=(*acc, 36))

            # Layer 1: Text-Behind-Person
            bt = bp["behindText"]
            bbox = draw.textbbox((0, 0), bt, font=font_big)
            bw = bbox[2] - bbox[0]
            draw.text(((w - bw) // 2, int(h * 0.30)), bt, font=font_big, fill=(255, 255, 255, 235))

            # Layer 2: Stylized Foreground Creator Silhouette (in front of behindText)
            dx = int(12 * math.sin(t_norm * math.pi * 2))
            # Shoulders
            draw.ellipse([w // 2 - 145 + dx, int(h * 0.50), w // 2 + 145 + dx, int(h * 0.96)], fill=(26, 30, 42, 255), outline=(*acc, 180), width=4)
            # Head
            draw.ellipse([w // 2 - 76 + dx, int(h * 0.25), w // 2 + 76 + dx, int(h * 0.44)], fill=(34, 40, 56, 255), outline=(255, 255, 255, 200), width=3)

            # Layer 3: Opening Hook Banner + Callout Badge
            draw.rounded_rectangle([54, 62, w - 54, 118], radius=14, fill=(*acc, 238))
            hb_box = draw.textbbox((0, 0), bp["headline"], font=font_sm)
            draw.text(((w - (hb_box[2] - hb_box[0])) // 2, 76), bp["headline"], font=font_sm, fill=(255, 255, 255, 255))

            # Floating callout pill
            py = int(h * 0.67 - 8 * math.sin(t_norm * math.pi * 2))
            draw.rounded_rectangle([120, py, w - 120, py + 52], radius=26, fill=(15, 18, 26, 230), outline=(*acc, 240), width=3)
            bg_box = draw.textbbox((0, 0), bp["badge"], font=font_med)
            draw.text(((w - (bg_box[2] - bg_box[0])) // 2, py + 11), bp["badge"], font=font_med, fill=(255, 255, 255, 255))

            # Layer 4: Live Audio Waveform bars + Bottom Progress Bar
            bx0 = 135
            for b_i in range(22):
                amp = 8 + int(22 * abs(math.sin(t_norm * 12.0 + b_i * 0.6)))
                bx = bx0 + b_i * 12
                draw.rounded_rectangle([bx, int(h * 0.85) - amp // 2, bx + 7, int(h * 0.85) + amp // 2], radius=3, fill=(*acc, 230))

            draw.rectangle([0, h - 10, int(w * min(1.0, t_norm)), h], fill=(*acc, 255))

            bgr_frame = cv2.cvtColor(np.array(canvas.convert("RGB")), cv2.COLOR_RGB2BGR)
            proc.stdin.write(bgr_frame.tobytes())
    finally:
        if proc.stdin:
            proc.stdin.close()
        proc.wait()
    if proc.returncode != 0 or not os.path.exists(out_path):
        return None
    return out_filename


@app.route('/templates/<template_id>/asset', methods=['GET', 'POST'])
@token_required
@private_workspace_required
def get_template_video_asset(current_user, template_id):
    safe_id = re.sub(r'[^a-zA-Z0-9_]', '', template_id or '')
    fname = _ensure_template_video(safe_id)
    if not fname:
        return jsonify({'error': 'Template not found or render failed'}), 404
    _, _, dur = _get_video_info(os.path.join(STATIC_FOLDER, fname))
    return jsonify({
        'success': True,
        'template_id': safe_id,
        'filename': fname,
        'url': f"/static/clips/{fname}",
        'duration': round(float(dur or 3.0), 2),
    })


@app.route('/upload-bg-music', methods=['POST'])
@token_required
@private_workspace_required
def upload_bg_music(current_user):
    if 'audio' not in request.files:
        return jsonify({'error': 'No audio file provided'}), 400
    file = request.files['audio']
    if not file.filename or '.' not in file.filename or file.filename.rsplit('.', 1)[1].lower() not in ALLOWED_AUDIO_EXTENSIONS:
        return jsonify({'error': 'Invalid audio format (supported: mp3, wav, m4a, aac, ogg)'}), 400
    safe_name = f"bgm_{uuid.uuid4().hex[:8]}_{secure_filename(file.filename)}"
    save_path = os.path.join(MUSIC_FOLDER, safe_name)
    file.save(save_path)
    return jsonify({
        'success': True,
        'bg_music': safe_name,
        'bg_music_url': f"/static/music/{safe_name}",
    })


@app.route('/clip-project/<path:filename>', methods=['GET'])
@token_required
@private_workspace_required
def get_clip_project(current_user, filename):
    safe_name, full_path = _resolve_static_clip_path(filename)
    if not safe_name or not os.path.exists(full_path):
        return jsonify({'error': 'Clip not found'}), 404

    proj_path = _project_json_path(safe_name)
    if os.path.exists(proj_path):
        try:
            with open(proj_path, "r", encoding="utf-8") as f:
                project = json.load(f)
            base_name = project.get("base_filename") or safe_name
            _, base_full = _resolve_static_clip_path(base_name)
            if not base_full or not os.path.exists(base_full):
                base_name = safe_name
                base_full = full_path
                project["base_filename"] = base_name
            rendered_name = project.get("rendered_filename") or base_name
            _, rendered_full = _resolve_static_clip_path(rendered_name)
            if not rendered_full or not os.path.exists(rendered_full):
                rendered_name = base_name
            project["base_url"] = f"/static/clips/{base_name}"
            project["rendered_url"] = f"/static/clips/{rendered_name}"
            if not project.get("segments"):
                t_start = float((project.get("trim") or {}).get("start", 0.0))
                t_end = float((project.get("trim") or {}).get("end", project.get("duration", 0.0)))
                project["segments"] = [{"id": "seg_1", "srcStart": t_start, "srcEnd": max(t_start + 0.5, t_end), "speed": 1.0}]
            project.setdefault("filter", "none")
            project.setdefault("adjustments", {"brightness": 0.0, "contrast": 1.0, "saturation": 1.0})
            return jsonify({"success": True, "project": project})
        except Exception as e:
            print(f"⚠️ Failed to load project JSON: {e}")

    # Bootstrap a project on the fly for older clips
    vid_w, vid_h, duration = _get_video_info(full_path)
    stem = os.path.splitext(safe_name)[0]
    cues = []
    for ext in (".vtt", ".srt"):
        sub_candidate = os.path.join(STATIC_FOLDER, f"{stem}{ext}")
        if os.path.exists(sub_candidate):
            cues = _parse_subtitle_file(sub_candidate)
            break

    ratio_val = vid_w / vid_h if vid_h else 9 / 16
    aspect_ratio = "9:16" if ratio_val < 0.8 else ("1:1" if ratio_val < 1.2 else "16:9")
    project = {
        "base_filename": safe_name,
        "rendered_filename": safe_name,
        "base_url": f"/static/clips/{safe_name}",
        "rendered_url": f"/static/clips/{safe_name}",
        "width": vid_w,
        "height": vid_h,
        "duration": duration,
        "aspect_ratio": aspect_ratio,
        "cues": cues,
        "style": default_caption_style(vid_w, vid_h),
        "trim": {"start": 0.0, "end": duration},
        "segments": [{"id": "seg_1", "srcStart": 0.0, "srcEnd": duration, "speed": 1.0}],
        "filter": "none",
        "adjustments": {"brightness": 0.0, "contrast": 1.0, "saturation": 1.0},
        "volume": 1.0,
    }
    with open(proj_path, "w", encoding="utf-8") as f:
        json.dump(project, f)
    return jsonify({"success": True, "project": project})


@app.route('/transcribe-clip', methods=['POST'])
@token_required
@private_workspace_required
def transcribe_clip_endpoint(current_user):
    body = request.get_json(silent=True) or {}
    safe_name, full_path = _resolve_static_clip_path(body.get('filename'))
    if not safe_name or not os.path.exists(full_path):
        return jsonify({'error': 'Clip not found'}), 404

    audio_path = os.path.join(tempfile.gettempdir(), f"shortloom_tr_{uuid.uuid4().hex}.wav")
    try:
        extract_audio(full_path, audio_path)
        words, transcript = transcribe_words_vosk(audio_path)
        raw_cues = _group_caption_cues(words)
        cues = [
            {
                "id": f"cue_{idx}",
                "start": round(c["start"], 2),
                "end": round(c["end"], 2),
                "text": c["text"],
                "words": c.get("words", []),
            }
            for idx, c in enumerate(raw_cues, 1)
        ]
        return jsonify({"success": True, "cues": cues, "transcript": transcript})
    except Exception as e:
        print(f"❌ Transcribe clip error: {e}")
        return jsonify({'error': f'Transcription failed: {str(e)}'}), 500
    finally:
        if os.path.exists(audio_path):
            try:
                os.remove(audio_path)
            except OSError:
                pass


@app.route('/render-clip', methods=['POST'])
@token_required
@private_workspace_required
def render_clip_endpoint(current_user):
    body = request.get_json(silent=True) or {}
    safe_name, base_path = _resolve_static_clip_path(body.get('filename'))
    if not safe_name or not os.path.exists(base_path):
        return jsonify({'error': 'Base clip not found'}), 404

    cues_in = body.get('cues') or []
    style_in = body.get('style') or {}
    trim_in = body.get('trim') or {}
    segments_in = body.get('segments') or []
    filter_preset = (body.get('filter') or 'none').strip().lower()
    adjustments = body.get('adjustments') or {"brightness": 0.0, "contrast": 1.0, "saturation": 1.0}
    target_aspect = body.get('aspect_ratio')
    volume = max(0.0, min(2.0, float(body.get('volume', 1.0))))
    voice_enhance = bool(body.get('voice_enhance', False))
    auto_zoom = bool(body.get('auto_zoom', False))
    crop_layout = (body.get('crop_layout') or 'auto').strip().lower()
    fit_mode = (body.get('fit_mode') or 'cover').strip().lower()
    if fit_mode not in ('cover', 'blur_fill'):
        fit_mode = 'cover'
    depth_blur = max(0.0, min(1.0, float(body.get('depth_blur', 0.0))))
    depth_threshold = max(0.15, min(0.88, float(body.get('depth_threshold', 0.45))))
    bg_removal_raw = body.get('bg_removal') if isinstance(body.get('bg_removal'), dict) else {}
    bg_removal = {
        "enabled": bool(bg_removal_raw.get("enabled", False)),
        "method": "chroma" if bg_removal_raw.get("method") == "chroma" else "depth",
        "bgMode": (bg_removal_raw.get("bgMode") or "solid").strip().lower(),
        "bgColor": (bg_removal_raw.get("bgColor") or "#101422").strip(),
        "bgColor2": (bg_removal_raw.get("bgColor2") or "#3A1C60").strip(),
        "bgImageFilename": os.path.basename((bg_removal_raw.get("bgImageFilename") or "").strip()) if bg_removal_raw.get("bgImageFilename") else None,
        "chromaColor": (bg_removal_raw.get("chromaColor") or "#00FF00").strip(),
        "similarity": max(0.03, min(0.55, float(bg_removal_raw.get("similarity", 0.18)))),
        "blend": max(0.0, min(0.35, float(bg_removal_raw.get("blend", 0.08)))),
        "threshold": max(0.15, min(0.88, float(bg_removal_raw.get("threshold", depth_threshold)))),
    }
    replace_audio_name = os.path.basename((body.get('replace_audio_filename') or '').strip()) if body.get('replace_audio_filename') else None
    replace_audio_path = os.path.join(MUSIC_FOLDER, replace_audio_name) if replace_audio_name and os.path.exists(os.path.join(MUSIC_FOLDER, replace_audio_name)) else None
    text_behind_raw = body.get('text_behind') if isinstance(body.get('text_behind'), dict) else {}
    text_behind = {
        "enabled": bool(text_behind_raw.get("enabled", False)),
        "text": (text_behind_raw.get("text") or "").strip(),
        "start": max(0.0, float(text_behind_raw.get("start", 0.0))),
        "end": max(0.2, float(text_behind_raw.get("end", 999.0))),
        "yPercent": max(10.0, min(90.0, float(text_behind_raw.get("yPercent", 30.0)))),
        "fontSize": max(36, min(220, int(text_behind_raw.get("fontSize", 110)))),
        "color": (text_behind_raw.get("color") or "#FFFFFF").strip(),
        "opacity": max(0.15, min(1.0, float(text_behind_raw.get("opacity", 0.92)))),
    }
    retention_raw = body.get('retention_overlays') if isinstance(body.get('retention_overlays'), dict) else {}
    pbar_raw = retention_raw.get('progressBar') if isinstance(retention_raw.get('progressBar'), dict) else {}
    wbar_raw = retention_raw.get('waveformBar') if isinstance(retention_raw.get('waveformBar'), dict) else {}
    retention_overlays = {
        "progressBar": {
            "enabled": bool(pbar_raw.get("enabled", False)),
            "position": "top" if pbar_raw.get("position") == "top" else "bottom",
            "color": (pbar_raw.get("color") or "#FF5C35").strip(),
            "heightPx": max(4, min(20, int(pbar_raw.get("heightPx", 8)))),
        },
        "waveformBar": {
            "enabled": bool(wbar_raw.get("enabled", False)),
            "yPercent": max(8.0, min(92.0, float(wbar_raw.get("yPercent", 88.0)))),
            "color": (wbar_raw.get("color") or "#38BDF8").strip(),
        },
    }

    hook_banner = body.get('hook_banner') if isinstance(body.get('hook_banner'), dict) else {"enabled": False, "text": "", "bgColor": "#FF5C35", "textColor": "#FFFFFF"}
    bg_music_name = os.path.basename((body.get('bg_music') or '').strip()) if body.get('bg_music') else None
    bg_music_path = os.path.join(MUSIC_FOLDER, bg_music_name) if bg_music_name else None
    music_volume = max(0.0, min(1.5, float(body.get('music_volume', 0.25))))
    duck_music = bool(body.get('duck_music', True))

    has_audio_segments_field = 'audio_segments' in body and isinstance(body.get('audio_segments'), list)
    sanitized_audio_segments = []
    ffmpeg_audio_segments = None
    if has_audio_segments_field:
        ffmpeg_audio_segments = []
        for idx, aseg in enumerate(body.get('audio_segments') or [], 1):
            source_kind = (aseg.get('source') or 'music').strip().lower()
            fname = os.path.basename((aseg.get('filename') or ('' if source_kind == 'sfx' else (bg_music_name or ''))).strip())
            if not fname:
                continue
            if source_kind == 'sfx':
                apath = os.path.join(SFX_FOLDER, fname)
            else:
                apath = os.path.join(MUSIC_FOLDER, fname)
                if not os.path.exists(apath):
                    cand_sfx = os.path.join(SFX_FOLDER, fname)
                    if os.path.exists(cand_sfx):
                        apath = cand_sfx
                        source_kind = 'sfx'
            if not os.path.exists(apath):
                continue
            tl_s = max(0.0, float(aseg.get('tlStart', 0.0)))
            s_s = max(0.0, float(aseg.get('srcStart', 0.0)))
            s_e = max(s_s + 0.05, float(aseg.get('srcEnd', s_s + 5.0)))
            seg_vol = max(0.0, min(2.0, float(aseg.get('volume', 1.0))))
            f_in = max(0.0, min(3.0, float(aseg.get('fadeIn', 0.0))))
            f_out = max(0.0, min(3.0, float(aseg.get('fadeOut', 0.0))))
            seg_obj = {
                "id": aseg.get('id') or f"aud_{idx}",
                "filename": fname,
                "source": source_kind,
                "label": (aseg.get('label') or fname)[:40],
                "tlStart": round(tl_s, 2),
                "srcStart": round(s_s, 2),
                "srcEnd": round(s_e, 2),
                "volume": round(seg_vol, 2),
                "fadeIn": round(f_in, 2),
                "fadeOut": round(f_out, 2),
            }
            sanitized_audio_segments.append(seg_obj)
            ffmpeg_audio_segments.append({**seg_obj, "path": apath})
        if sanitized_audio_segments and not bg_music_name:
            first_music = next((a for a in sanitized_audio_segments if a.get('source') != 'sfx'), None)
            if first_music:
                bg_music_name = first_music["filename"]

    vid_w, vid_h, duration = _get_video_info(base_path)
    out_w, out_h, crop_filter = _compute_aspect_dimensions(vid_w, vid_h, target_aspect)
    if crop_layout == 'split_two' and (target_aspect == '9:16' or (out_w < out_h)):
        centers = _detect_two_subjects_centers(base_path, vid_w, vid_h)
        if centers and vid_w and vid_h:
            split_w = (out_w or 1080) - ((out_w or 1080) % 2)
            split_h = (out_h or 1920) - ((out_h or 1920) % 2)
            crop_filter = _build_split_screen_filter(vid_w, vid_h, centers, out_w=split_w, out_h=split_h)
            out_w, out_h = split_w, split_h
    elif crop_layout == 'face_track' and vid_w and vid_h:
        ft_filter = _build_face_track_crop_filter(base_path, vid_w, vid_h, out_w or vid_w, out_h or vid_h)
        if ft_filter:
            crop_filter = ft_filter
    elif fit_mode == 'blur_fill' and crop_filter is not None and out_w and out_h:
        crop_filter = _build_blur_fill_filter(out_w, out_h)

    # Normalize multi-segment timeline (supports base clip, 3D B-roll, freeze frames, 2D transforms & transitions)
    sanitized_segments = []
    if segments_in:
        for idx, seg in enumerate(segments_in, 1):
            src_fname = None
            seg_max_dur = duration
            if seg.get('srcFilename'):
                cand_name, cand_path = _resolve_static_clip_path(seg.get('srcFilename'))
                if cand_name and cand_path and os.path.exists(cand_path):
                    src_fname = cand_name
                    _, _, cand_dur = _get_video_info(cand_path)
                    seg_max_dur = cand_dur
            s_start = max(0.0, float(seg.get('srcStart', 0.0)))
            s_end = min(seg_max_dur, float(seg.get('srcEnd', seg_max_dur))) if seg_max_dur > 0 else float(seg.get('srcEnd', 0.0))
            if s_end - s_start < 0.2:
                continue
            spd = max(0.5, min(2.0, float(seg.get('speed', 1.0))))
            tr = (seg.get('transition') or 'none').strip().lower()
            if tr not in ('none', 'fade', 'flash', 'slide', 'zoom'):
                tr = 'none'
            seg_item = {
                "id": seg.get('id') or f"seg_{idx}",
                "srcStart": round(s_start, 2),
                "srcEnd": round(s_end, 2),
                "speed": round(spd, 2),
                "scale": round(max(0.5, min(2.5, float(seg.get('scale', 1.0)))), 2),
                "panX": round(max(-50.0, min(50.0, float(seg.get('panX', 0.0)))), 1),
                "panY": round(max(-50.0, min(50.0, float(seg.get('panY', 0.0)))), 1),
                "rotate": round(max(-45.0, min(45.0, float(seg.get('rotate', 0.0)))), 1),
                "transition": tr if idx > 1 else 'none',
                "transitionDur": round(max(0.15, min(0.75, float(seg.get('transitionDur', 0.35)))), 2),
            }
            if seg.get('label'):
                seg_item["label"] = str(seg.get('label'))[:32]
            if src_fname and src_fname != safe_name:
                seg_item["srcFilename"] = src_fname
            sanitized_segments.append(seg_item)
    else:
        t_start = max(0.0, float(trim_in.get('start', 0.0)))
        raw_end = trim_in.get('end', duration)
        t_end = min(duration, float(raw_end)) if duration > 0 else float(raw_end or 0.0)
        if t_end - t_start >= 0.5:
            sanitized_segments.append({"id": "seg_1", "srcStart": round(t_start, 2), "srcEnd": round(t_end, 2), "speed": 1.0})

    if not sanitized_segments:
        return jsonify({'error': 'At least one video segment (>= 0.2s) is required'}), 400

    # Calculate exact timeline duration including xfade transition overlaps
    seg_raw_durs = [(seg["srcEnd"] - seg["srcStart"]) / seg["speed"] for seg in sanitized_segments]
    total_timeline_dur = seg_raw_durs[0]
    for idx in range(1, len(sanitized_segments)):
        tr = sanitized_segments[idx].get("transition", "none")
        td = min(sanitized_segments[idx].get("transitionDur", 0.35), seg_raw_durs[idx] * 0.42, total_timeline_dur * 0.42) if tr != "none" else 0.0
        total_timeline_dur += seg_raw_durs[idx] - td
    if total_timeline_dur < 0.4:
        return jsonify({'error': 'Total edited duration must be at least 0.4 seconds'}), 400

    # Sanitize independent text overlays & PiP media overlays
    sanitized_text_overlays = []
    for idx, tov in enumerate(body.get('text_overlays') or [], 1):
        txt = (tov.get('text') or '').strip()
        if not txt:
            continue
        ts = max(0.0, float(tov.get('start', 0.0)))
        te = min(total_timeline_dur, max(ts + 0.2, float(tov.get('end', ts + 2.5))))
        sanitized_text_overlays.append({
            "id": tov.get('id') or f"txt_{idx}",
            "text": txt[:120],
            "start": round(ts, 2),
            "end": round(te, 2),
            "xPercent": round(max(5.0, min(95.0, float(tov.get('xPercent', 50.0)))), 1),
            "yPercent": round(max(5.0, min(95.0, float(tov.get('yPercent', 24.0)))), 1),
            "fontSize": max(16, min(96, int(tov.get('fontSize', 36)))),
            "textColor": (tov.get('textColor') or '#FFFFFF').strip(),
            "bgColor": (tov.get('bgColor') or '#111827').strip(),
            "bgOpacity": round(max(0.0, min(1.0, float(tov.get('bgOpacity', 0.85)))), 2),
            "bold": bool(tov.get('bold', True)),
            "badgeStyle": (tov.get('badgeStyle') or 'pill').strip().lower(),
        })

    sanitized_media_overlays = []
    ffmpeg_media_overlays = []
    for idx, mov in enumerate(body.get('media_overlays') or [], 1):
        fname = os.path.basename((mov.get('filename') or '').strip())
        mpath = os.path.join(OVERLAY_FOLDER, fname) if fname else None
        if not fname or not mpath or not os.path.exists(mpath):
            continue
        ms = max(0.0, float(mov.get('start', 0.0)))
        me = min(total_timeline_dur, max(ms + 0.2, float(mov.get('end', ms + 3.0))))
        m_item = {
            "id": mov.get('id') or f"mov_{idx}",
            "filename": fname,
            "mediaType": "video" if mov.get('mediaType') == 'video' else "image",
            "label": (mov.get('label') or fname)[:32],
            "start": round(ms, 2),
            "end": round(me, 2),
            "xPercent": round(max(5.0, min(95.0, float(mov.get('xPercent', 50.0)))), 1),
            "yPercent": round(max(5.0, min(95.0, float(mov.get('yPercent', 28.0)))), 1),
            "scalePercent": round(max(12.0, min(100.0, float(mov.get('scalePercent', 45.0)))), 1),
            "opacity": round(max(0.1, min(1.0, float(mov.get('opacity', 1.0)))), 2),
        }
        sanitized_media_overlays.append(m_item)
        ffmpeg_media_overlays.append({**m_item, "path": mpath})

    # Cues are already in edited timeline coordinates (0 .. total_timeline_dur)
    timeline_cues = []
    sanitized_cues = []
    for idx, cue in enumerate(cues_in, 1):
        text = (cue.get('text') or '').strip()
        if not text:
            continue
        c_start = max(0.0, float(cue.get('start', 0.0)))
        c_end = max(c_start + 0.15, float(cue.get('end', c_start + 1.0)))
        cue_words = cue.get('words') or []
        sanitized_cues.append({
            "id": cue.get('id') or f"cue_{idx}",
            "start": round(c_start, 2),
            "end": round(c_end, 2),
            "text": text,
            "words": cue_words,
        })
        if c_start < total_timeline_dur and c_end > 0.05:
            timeline_cues.append({
                "start": c_start,
                "end": min(total_timeline_dur, c_end),
                "text": text,
                "words": cue_words,
            })

    stem = os.path.splitext(safe_name)[0]
    if stem.endswith("_cc"):
        stem = stem[:-3]
    render_tag = uuid.uuid4().hex[:6]
    out_filename = f"{stem}_edited_{render_tag}.mp4"
    out_path = os.path.join(STATIC_FOLDER, out_filename)
    vtt_filename = f"{stem}_edited_{render_tag}.vtt"
    vtt_path = os.path.join(STATIC_FOLDER, vtt_filename)
    ass_path = os.path.join(STATIC_FOLDER, f"{stem}_render_{render_tag}.ass")

    merged_style = default_caption_style(out_w, out_h)
    if isinstance(style_in, dict):
        merged_style.update(style_in)

    try:
        hb_enabled = bool(hook_banner.get("enabled") and (hook_banner.get("text") or "").strip())
        has_subs = len(timeline_cues) > 0
        has_ass = has_subs or hb_enabled
        if has_subs:
            write_vtt_subtitles(timeline_cues, vtt_path)
        if has_ass:
            write_ass_subtitles(timeline_cues, ass_path, out_w, out_h, merged_style, hook_banner=hook_banner)
        ok = render_project_ffmpeg(
            base_path,
            sanitized_segments,
            ass_path if has_ass else None,
            out_path,
            volume=volume,
            filter_preset=filter_preset,
            adjustments=adjustments,
            crop_filter=crop_filter,
            bg_music_path=bg_music_path,
            music_volume=music_volume,
            duck_music=duck_music,
            audio_segments=ffmpeg_audio_segments,
            voice_enhance=voice_enhance,
            auto_zoom=auto_zoom,
            out_w=out_w,
            out_h=out_h,
            fit_mode=fit_mode,
            text_overlays=sanitized_text_overlays,
            media_overlays=ffmpeg_media_overlays,
            retention_overlays=retention_overlays,
            depth_blur=depth_blur,
            depth_threshold=depth_threshold,
            text_behind=text_behind,
            bg_removal=bg_removal,
            replace_audio_path=replace_audio_path,
        )
        if not ok:
            return jsonify({'error': 'FFmpeg render failed'}), 500

        proj_path = _project_json_path(safe_name)
        project = {
            "base_filename": safe_name,
            "rendered_filename": out_filename,
            "base_url": f"/static/clips/{safe_name}",
            "rendered_url": f"/static/clips/{out_filename}",
            "width": out_w,
            "height": out_h,
            "duration": duration,
            "aspect_ratio": target_aspect or ("9:16" if out_w < out_h else ("1:1" if out_w == out_h else "16:9")),
            "cues": sanitized_cues,
            "style": merged_style,
            "trim": {"start": sanitized_segments[0]["srcStart"], "end": sanitized_segments[-1]["srcEnd"]},
            "segments": sanitized_segments,
            "filter": filter_preset,
            "adjustments": adjustments,
            "volume": round(volume, 2),
            "voice_enhance": voice_enhance,
            "auto_zoom": auto_zoom,
            "crop_layout": crop_layout,
            "fit_mode": fit_mode,
            "depth_blur": round(depth_blur, 2),
            "depth_threshold": round(depth_threshold, 2),
            "bg_removal": bg_removal,
            "replace_audio_filename": replace_audio_name,
            "text_behind": text_behind,
            "retention_overlays": retention_overlays,
            "text_overlays": sanitized_text_overlays,
            "media_overlays": sanitized_media_overlays,
            "hook_banner": hook_banner,
            "bg_music": bg_music_name,
            "audio_segments": sanitized_audio_segments,
            "music_volume": round(music_volume, 2),
            "duck_music": duck_music,
        }
        with open(proj_path, "w", encoding="utf-8") as f:
            json.dump(project, f)

        # Update DB clip record if present
        conn = None
        try:
            conn = get_db_connection()
            conn.execute(
                """
                UPDATE clips
                SET rendered_filename = ?, url = ?, srt_url = ?, aspect_ratio = ?, duration = ?, captions_added = ?
                WHERE base_filename = ? AND LOWER(user_email) = ?
                """,
                (
                    out_filename,
                    f"/static/clips/{out_filename}",
                    f"/static/clips/{vtt_filename}" if has_subs else None,
                    project["aspect_ratio"],
                    round(total_timeline_dur, 1),
                    1 if has_subs else 0,
                    safe_name,
                    current_user.lower(),
                ),
            )
            conn.commit()
        except Exception:
            pass
        finally:
            if conn:
                conn.close()

        return jsonify({
            "success": True,
            "url": f"/static/clips/{out_filename}",
            "filename": out_filename,
            "base_filename": safe_name,
            "captions_added": has_subs,
            "srtUrl": f"/static/clips/{vtt_filename}" if has_subs else None,
            "duration": round(total_timeline_dur, 1),
            "project": project,
        })
    except Exception as e:
        print(f"❌ Render clip error: {e}")
        return jsonify({'error': f'Render failed: {str(e)}'}), 500
    finally:
        if os.path.exists(ass_path):
            try:
                os.remove(ass_path)
            except OSError:
                pass

def _read_3d_source_image():
    """Shared helper to decode uploaded image or clip frame for /estimate-depth-map and /generate-3d-frame."""
    if 'image' in request.files and request.files['image'].filename:
        raw_bytes = np.frombuffer(request.files['image'].read(), np.uint8)
        img = cv2.imdecode(raw_bytes, cv2.IMREAD_COLOR)
        stem = os.path.splitext(secure_filename(request.files['image'].filename))[0] or "studio"
        return img, stem, request.form
    body = request.get_json(silent=True) or {}
    safe_name, base_path = _resolve_static_clip_path(body.get('srcFilename') or body.get('filename'))
    if not safe_name or not os.path.exists(base_path):
        return None, None, body
    stem = os.path.splitext(safe_name)[0]
    timestamp = max(0.0, float(body.get('timestamp', 0.0)))
    cap = cv2.VideoCapture(base_path)
    if not cap.isOpened():
        return None, stem, body
    try:
        v_fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
        target_f = max(0, min(total_frames - 1, int(round(timestamp * v_fps))))
        cap.set(cv2.CAP_PROP_POS_FRAMES, target_f)
        ret, img = cap.read()
        if not ret:
            cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
            ret, img = cap.read()
        return (img if ret else None), stem, body
    finally:
        cap.release()


@app.route('/estimate-depth-map', methods=['POST'])
@token_required
@private_workspace_required
def estimate_depth_map_endpoint(current_user):
    """Return a compact grayscale depth heightmap data URL + AI engine badge for interactive 3D preview."""
    import base64
    img_bgr, _, params = _read_3d_source_image()
    if img_bgr is None:
        return jsonify({'error': 'Could not read source frame or image'}), 400
    aspect_ratio = (params.get('aspect_ratio') or '9:16').strip()
    ratio_map = {'9:16': 9 / 16, '16:9': 16 / 9, '1:1': 1.0}
    t_ratio = ratio_map.get(aspect_ratio, 9 / 16)
    ih, iw = img_bgr.shape[:2]
    if iw / float(max(1, ih)) > t_ratio:
        cw = int(round(ih * t_ratio))
        x0 = max(0, (iw - cw) // 2)
        cropped = img_bgr[:, x0:x0 + cw]
    else:
        ch = int(round(iw / t_ratio))
        y0 = max(0, (ih - ch) // 2)
        cropped = img_bgr[y0:y0 + ch, :]
    small_w = 320
    small_h = max(64, int(round(small_w / t_ratio)))
    small_rgb = cv2.resize(cropped, (small_w, small_h), interpolation=cv2.INTER_AREA)
    depth, engine = _estimate_depth_map(small_rgb)
    ok_enc, buf = cv2.imencode('.png', (np.clip(depth, 0, 1) * 255).astype(np.uint8))
    if not ok_enc:
        return jsonify({'error': 'Depth encoding failed'}), 500
    b64 = base64.b64encode(buf.tobytes()).decode('ascii')
    return jsonify({
        'success': True,
        'depth_data_url': f"data:image/png;base64,{b64}",
        'engine': engine,
    })


@app.route('/generate-3d-frame', methods=['POST'])
@token_required
@private_workspace_required
@rate_limit(max_calls=20, window_seconds=60)
def generate_3d_frame_endpoint(current_user):
    """Convert a selected clip frame or uploaded studio image into a Layered 3D Camera Sweep MP4."""
    img_bgr, stem, params = _read_3d_source_image()
    if img_bgr is None:
        return jsonify({'error': 'Could not read image frame or base clip'}), 400

    mode = (params.get('mode') or 'orbit').strip().lower()
    angle_deg = float(params.get('angle_deg', 35.0))
    depth_strength = float(params.get('depth_strength', 0.8))
    duration = max(1.5, min(8.0, float(params.get('duration', 3.0))))
    aspect_ratio = (params.get('aspect_ratio') or '9:16').strip()
    quality = (params.get('quality') or '1080p').strip().lower()
    fps = 60 if str(params.get('fps', '60')) == '60' else 30
    bokeh_strength = max(0.0, min(1.0, float(params.get('bokeh', 0.0))))
    clarity = max(0.0, min(0.6, float(params.get('clarity', 0.22))))
    easing = (params.get('easing') or 'smooth').strip().lower()
    raw_kfs = params.get('custom_keyframes')
    custom_keyframes = None
    if isinstance(raw_kfs, str) and raw_kfs.strip():
        try:
            custom_keyframes = json.loads(raw_kfs)
        except Exception:
            custom_keyframes = None
    elif isinstance(raw_kfs, list):
        custom_keyframes = raw_kfs

    dims_1080 = {'9:16': (1080, 1920), '16:9': (1920, 1080), '1:1': (1080, 1080)}
    dims_720 = {'9:16': (720, 1280), '16:9': (1280, 720), '1:1': (720, 720)}
    dims = (dims_720 if quality == '720p' else dims_1080).get(aspect_ratio, (1080, 1920))

    tag = uuid.uuid4().hex[:6]
    out_filename = f"{stem}_3d_{tag}.mp4"
    out_path = os.path.join(STATIC_FOLDER, out_filename)
    depth_path, ok, engine_name = _render_3d_parallax_video(
        img_bgr,
        out_path,
        mode=mode,
        angle_deg=angle_deg,
        depth_strength=depth_strength,
        duration=duration,
        target_w=dims[0],
        target_h=dims[1],
        fps=fps,
        bokeh_strength=bokeh_strength,
        clarity=clarity,
        custom_keyframes=custom_keyframes,
        easing=easing,
    )
    if not ok:
        return jsonify({'error': 'Failed to synthesize 3D Frame video'}), 500

    return jsonify({
        'success': True,
        'filename': out_filename,
        'url': f"/static/clips/{out_filename}",
        'depth_url': f"/static/clips/{os.path.basename(depth_path)}" if depth_path else None,
        'duration': round(duration, 2),
        'mode': mode,
        'engine': engine_name,
        'resolution': f"{dims[0]}x{dims[1]}",
        'fps': fps,
    })


@app.route('/detect-silences', methods=['POST'])
@token_required
@private_workspace_required
def detect_silences_endpoint(current_user):
    body = request.get_json(silent=True) or {}
    safe_name, base_path = _resolve_static_clip_path(body.get('srcFilename') or body.get('filename'))
    if not safe_name or not os.path.exists(base_path):
        return jsonify({'error': 'Clip not found'}), 404
    min_silence = max(0.2, min(2.0, float(body.get('min_silence', 0.35))))
    noise_db = max(-60, min(-15, int(body.get('noise_db', -34))))
    keeps, count, saved = _detect_audio_silences(base_path, min_silence=min_silence, noise_db=noise_db)
    keep_segments = [
        {"id": f"seg_{idx}", "srcStart": k["srcStart"], "srcEnd": k["srcEnd"], "speed": 1.0}
        for idx, k in enumerate(keeps, 1)
    ]
    return jsonify({
        'success': True,
        'segments': keep_segments,
        'silences_removed': count,
        'saved_seconds': saved,
    })


@app.route('/generate-thumbnail', methods=['POST'])
@token_required
@private_workspace_required
def generate_thumbnail_endpoint(current_user):
    body = request.get_json(silent=True) or {}
    safe_name, base_path = _resolve_static_clip_path(body.get('srcFilename') or body.get('filename'))
    if not safe_name or not os.path.exists(base_path):
        return jsonify({'error': 'Clip not found'}), 404
    timestamp = max(0.0, float(body.get('timestamp', 0.0)))
    headline = (body.get('headline') or '').strip()
    text_color = (body.get('text_color') or '#FFFFFF').strip()
    accent_color = (body.get('accent_color') or '#FF5C35').strip()
    stem = os.path.splitext(safe_name)[0]
    out_filename = f"{stem}_cover_{uuid.uuid4().hex[:6]}.jpg"
    out_path = os.path.join(STATIC_FOLDER, out_filename)
    ok = _render_cover_thumbnail(base_path, timestamp, out_path, headline=headline, text_color=text_color, accent_color=accent_color)
    if not ok:
        return jsonify({'error': 'Failed to extract cover frame'}), 500
    thumb_url = f"/static/clips/{out_filename}"

    conn = None
    try:
        conn = get_db_connection()
        conn.execute(
            "UPDATE clips SET thumbnail_url = ? WHERE base_filename = ? AND LOWER(user_email) = ?",
            (thumb_url, safe_name, current_user.lower()),
        )
        conn.commit()
    except Exception:
        pass
    finally:
        if conn:
            conn.close()

    return jsonify({'success': True, 'filename': out_filename, 'thumbnail_url': thumb_url})


@app.route('/save-thumbnail-image', methods=['POST'])
@token_required
@private_workspace_required
def save_thumbnail_image_endpoint(current_user):
    """Persist a custom high-res JPG/PNG exported from the A-to-Z Thumbnail Creator."""
    import base64
    out_bytes = None
    ext = 'jpg'
    clip_filename = ''

    if 'image' in request.files and request.files['image'].filename:
        f = request.files['image']
        out_bytes = f.read()
        raw_ext = os.path.splitext(f.filename)[1].lower().lstrip('.')
        if raw_ext in ('png', 'jpg', 'jpeg', 'webp'):
            ext = 'jpg' if raw_ext == 'jpeg' else raw_ext
        clip_filename = (request.form.get('clip_filename') or '').strip()
    else:
        body = request.get_json(silent=True) or {}
        clip_filename = (body.get('clip_filename') or '').strip()
        data_url = (body.get('data_url') or '').strip()
        if data_url.startswith('data:image/') and ';base64,' in data_url:
            header, b64 = data_url.split(';base64,', 1)
            if 'png' in header.lower():
                ext = 'png'
            out_bytes = base64.b64decode(b64)

    if not out_bytes:
        return jsonify({'error': 'No thumbnail image data provided'}), 400

    safe_clip, _ = _resolve_static_clip_path(clip_filename) if clip_filename else (None, None)
    stem = os.path.splitext(safe_clip)[0] if safe_clip else 'thumb'
    out_filename = f"{stem}_studio_{uuid.uuid4().hex[:6]}.{ext}"
    out_path = os.path.join(STATIC_FOLDER, out_filename)
    with open(out_path, 'wb') as out_f:
        out_f.write(out_bytes)
    thumb_url = f"/static/clips/{out_filename}"

    if safe_clip:
        conn = None
        try:
            conn = get_db_connection()
            conn.execute(
                "UPDATE clips SET thumbnail_url = ? WHERE (base_filename = ? OR rendered_filename = ?) AND LOWER(user_email) = ?",
                (thumb_url, safe_clip, safe_clip, current_user.lower()),
            )
            conn.commit()
        except Exception:
            pass
        finally:
            if conn:
                conn.close()

    return jsonify({'success': True, 'thumbnail_url': thumb_url, 'filename': out_filename})


# --- Hybrid Background Removal Engine (Depth-Anything-V2 + GrabCut + Chroma Key) ---
def _remove_image_background(
    img_bgr,
    method='auto',
    threshold=0.45,
    chroma_color='#00FF00',
    tolerance=0.22,
    spill=0.12,
    bg_mode='transparent',
    bg_color='#111827',
    bg_color2='#4C1D95',
    blur_strength=0.65,
    outline_size=0,
    outline_color='#FFFFFF',
    custom_bg_bgr=None,
):
    h, w = img_bgr.shape[:2]
    m_mode = (method or 'auto').strip().lower()
    engine_used = 'OpenCV Chroma Key'

    if m_mode == 'chroma':
        kr, kg, kb = _hex_to_rgb_tuple(chroma_color, (0, 255, 0))
        target_bgr = np.array([kb, kg, kr], dtype=np.float32)
        diff = np.linalg.norm(img_bgr.astype(np.float32) - target_bgr[None, None, :], axis=2) / 441.67
        tol = max(0.04, min(0.65, float(tolerance)))
        sp = max(0.02, min(0.30, float(spill)))
        alpha = np.clip((diff - tol) / sp, 0.0, 1.0).astype(np.float32)
        alpha = cv2.GaussianBlur(alpha, (5, 5), 0)
    elif m_mode == 'grabcut':
        engine_used = 'OpenCV GrabCut (Zero-AI)'
        scale = min(1.0, 640.0 / max(1, max(w, h)))
        sw, sh = max(32, int(round(w * scale))), max(32, int(round(h * scale)))
        small = cv2.resize(img_bgr, (sw, sh), interpolation=cv2.INTER_AREA)
        mask = np.zeros((sh, sw), np.uint8)
        bgd = np.zeros((1, 65), np.float64)
        fgd = np.zeros((1, 65), np.float64)
        rect = (max(4, int(sw * 0.08)), max(4, int(sh * 0.06)), max(16, int(sw * 0.84)), max(16, int(sh * 0.88)))
        cv2.grabCut(small, mask, rect, bgd, fgd, 4, cv2.GC_INIT_WITH_RECT)
        fg_small = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 1.0, 0.0).astype(np.float32)
        alpha = cv2.resize(fg_small, (w, h), interpolation=cv2.INTER_LINEAR)
        alpha = cv2.GaussianBlur(alpha, (5, 5), 0)
    else:
        scale = min(1.0, 640.0 / max(1, max(w, h)))
        sw, sh = max(48, int(round(w * scale))), max(48, int(round(h * scale)))
        small = cv2.resize(img_bgr, (sw, sh), interpolation=cv2.INTER_AREA)
        depth_sm, d_engine = _estimate_depth_map(small)
        engine_used = f"{d_engine} + GrabCut Edge Matte"
        thresh = max(0.18, min(0.85, float(threshold)))

        gc_mask = np.full((sh, sw), cv2.GC_PR_BGD, dtype=np.uint8)
        gc_mask[depth_sm >= min(0.95, thresh + 0.16)] = cv2.GC_FGD
        gc_mask[(depth_sm >= thresh) & (depth_sm < min(0.95, thresh + 0.16))] = cv2.GC_PR_FGD
        gc_mask[depth_sm <= max(0.05, thresh - 0.18)] = cv2.GC_BGD

        fg_counts = int(np.sum((gc_mask == cv2.GC_FGD) | (gc_mask == cv2.GC_PR_FGD)))
        bg_counts = int(np.sum((gc_mask == cv2.GC_BGD) | (gc_mask == cv2.GC_PR_BGD)))
        if fg_counts > 40 and bg_counts > 40:
            bgd = np.zeros((1, 65), np.float64)
            fgd = np.zeros((1, 65), np.float64)
            try:
                cv2.grabCut(small, gc_mask, None, bgd, fgd, 3, cv2.GC_INIT_WITH_MASK)
                fg_small = np.where((gc_mask == cv2.GC_FGD) | (gc_mask == cv2.GC_PR_FGD), 1.0, 0.0).astype(np.float32)
            except Exception:
                fg_small = np.clip((depth_sm - (thresh - 0.05)) / 0.10, 0.0, 1.0).astype(np.float32)
        else:
            fg_small = np.clip((depth_sm - (thresh - 0.05)) / 0.10, 0.0, 1.0).astype(np.float32)

        alpha = cv2.resize(fg_small, (w, h), interpolation=cv2.INTER_LINEAR)
        alpha = cv2.GaussianBlur(alpha, (5, 5), 0)

    alpha = np.clip(alpha, 0.0, 1.0).astype(np.float32)
    alpha_u8 = (alpha * 255.0).astype(np.uint8)
    cutout_bgra = np.dstack([img_bgr[:, :, 0], img_bgr[:, :, 1], img_bgr[:, :, 2], alpha_u8])

    fg_layer = img_bgr.astype(np.float32)
    fg_alpha = alpha[..., None]
    out_px = max(0, min(28, int(outline_size or 0)))
    if out_px > 0:
        or_r, or_g, or_b = _hex_to_rgb_tuple(outline_color, (255, 255, 255))
        k_sz = out_px * 2 + 1
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k_sz, k_sz))
        dil_u8 = cv2.dilate((alpha > 0.45).astype(np.uint8) * 255, kernel, iterations=1)
        dil_alpha = (cv2.GaussianBlur(dil_u8.astype(np.float32) / 255.0, (5, 5), 0))[..., None]
        outline_bgr = np.full((h, w, 3), (or_b, or_g, or_r), dtype=np.float32)
        comp_fg = outline_bgr * (1.0 - fg_alpha) + fg_layer * fg_alpha
        comb_alpha = np.maximum(fg_alpha, dil_alpha)
        cutout_bgra = np.dstack([
            np.clip(comp_fg, 0, 255).astype(np.uint8),
            np.clip(comb_alpha[:, :, 0] * 255.0, 0, 255).astype(np.uint8),
        ])
    else:
        comp_fg = fg_layer
        comb_alpha = fg_alpha

    bmode = (bg_mode or 'transparent').strip().lower()
    if bmode == 'transparent':
        return cutout_bgra, cutout_bgra, engine_used

    if bmode == 'custom_image' and custom_bg_bgr is not None:
        bg_bgr = cv2.resize(custom_bg_bgr, (w, h), interpolation=cv2.INTER_LANCZOS4).astype(np.float32)
    elif bmode == 'blur':
        bk = max(9, int(round(15 + max(0.1, min(1.0, float(blur_strength))) * 52)) | 1)
        bg_bgr = cv2.GaussianBlur(img_bgr, (bk, bk), 0).astype(np.float32)
    elif bmode == 'gradient':
        c1 = _hex_to_rgb_tuple(bg_color, (17, 24, 39))
        c2 = _hex_to_rgb_tuple(bg_color2, (76, 29, 149))
        bg_bgr = np.zeros((h, w, 3), dtype=np.float32)
        for ci, bi in enumerate((2, 1, 0)):
            bg_bgr[:, :, ci] = np.linspace(float(c1[bi]), float(c2[bi]), h, dtype=np.float32)[:, None]
    else:
        cr, cg, cb = _hex_to_rgb_tuple(bg_color, (17, 24, 39))
        bg_bgr = np.full((h, w, 3), (cb, cg, cr), dtype=np.float32)

    final_bgr = np.clip(bg_bgr * (1.0 - comb_alpha) + comp_fg * comb_alpha, 0, 255).astype(np.uint8)
    final_bgra = np.dstack([final_bgr, np.full((h, w), 255, dtype=np.uint8)])
    return final_bgra, cutout_bgra, engine_used


@app.route('/remove-background', methods=['POST'])
@token_required
@private_workspace_required
def remove_background_endpoint(current_user):
    """Remove or replace background on any uploaded image or clip video frame."""
    import base64

    custom_bg_bgr = None
    if 'bg_file' in request.files and request.files['bg_file'].filename:
        bg_raw = np.frombuffer(request.files['bg_file'].read(), np.uint8)
        custom_bg_bgr = cv2.imdecode(bg_raw, cv2.IMREAD_COLOR)

    img_bgr, _, params = _read_3d_source_image()
    if img_bgr is None:
        return jsonify({'error': 'Could not read image or video frame'}), 400

    res_bgra, cutout_bgra, engine_used = _remove_image_background(
        img_bgr,
        method=params.get('method', 'auto'),
        threshold=params.get('threshold', 0.45),
        chroma_color=params.get('chroma_color', '#00FF00'),
        tolerance=params.get('tolerance', 0.22),
        spill=params.get('spill', 0.12),
        bg_mode=params.get('bg_mode', 'transparent'),
        bg_color=params.get('bg_color', '#111827'),
        bg_color2=params.get('bg_color2', '#4C1D95'),
        blur_strength=params.get('blur_strength', 0.65),
        outline_size=params.get('outline_size', 0),
        outline_color=params.get('outline_color', '#FFFFFF'),
        custom_bg_bgr=custom_bg_bgr,
    )

    out_name = f"bgrem_{uuid.uuid4().hex[:8]}.png"
    out_path = os.path.join(OVERLAY_FOLDER, out_name)
    cv2.imwrite(out_path, res_bgra)
    ok_res, rbuf = cv2.imencode('.png', res_bgra)
    ok_cut, cbuf = cv2.imencode('.png', cutout_bgra)
    if not ok_res or not ok_cut:
        return jsonify({'error': 'Failed encoding PNG output'}), 500

    h, w = res_bgra.shape[:2]
    return jsonify({
        'success': True,
        'filename': out_name,
        'url': f"/static/overlays/{out_name}",
        'result_data_url': f"data:image/png;base64,{base64.b64encode(rbuf.tobytes()).decode('ascii')}",
        'cutout_data_url': f"data:image/png;base64,{base64.b64encode(cbuf.tobytes()).decode('ascii')}",
        'engine_used': engine_used,
        'width': int(w),
        'height': int(h),
    })


@app.route('/inpaint-object', methods=['POST'])
@token_required
@private_workspace_required
def inpaint_object_endpoint(current_user):
    """Pure OpenCV Telea object removal using a base64 PNG mask drawn by user."""
    import base64
    body = request.get_json(silent=True) or {}
    img_url = (body.get('image_data_url') or '').strip()
    mask_url = (body.get('mask_data_url') or '').strip()
    if ';base64,' not in img_url or ';base64,' not in mask_url:
        return jsonify({'error': 'Both image_data_url and mask_data_url required'}), 400
    img_bytes = base64.b64decode(img_url.split(';base64,', 1)[1])
    mask_bytes = base64.b64decode(mask_url.split(';base64,', 1)[1])
    img_bgr = cv2.imdecode(np.frombuffer(img_bytes, np.uint8), cv2.IMREAD_COLOR)
    mask_raw = cv2.imdecode(np.frombuffer(mask_bytes, np.uint8), cv2.IMREAD_UNCHANGED)
    if img_bgr is None or mask_raw is None:
        return jsonify({'error': 'Invalid image or mask payload'}), 400

    h, w = img_bgr.shape[:2]
    if mask_raw.ndim == 3 and mask_raw.shape[2] == 4:
        mask_gray = mask_raw[:, :, 3]
    elif mask_raw.ndim == 3:
        mask_gray = cv2.cvtColor(mask_raw, cv2.COLOR_BGR2GRAY)
    else:
        mask_gray = mask_raw
    mask_bin = (cv2.resize(mask_gray, (w, h), interpolation=cv2.INTER_NEAREST) > 30).astype(np.uint8) * 255
    mask_bin = cv2.dilate(mask_bin, np.ones((7, 7), np.uint8), iterations=1)
    result = cv2.inpaint(img_bgr, mask_bin, 7, cv2.INPAINT_TELEA)
    ok, out_buf = cv2.imencode('.png', result)
    if not ok:
        return jsonify({'error': 'Failed encoding result'}), 500
    return jsonify({
        'success': True,
        'result_data_url': f"data:image/png;base64,{base64.b64encode(out_buf.tobytes()).decode('ascii')}",
    })


@app.route('/enhance-image', methods=['POST'])
@token_required
@private_workspace_required
def enhance_image_endpoint(current_user):
    """Offline OpenCV Super Scale (2x/4x), Super Sharp, Remove Noise, and HDR local contrast."""
    import base64
    body = request.get_json(silent=True) or {}
    img_url = (body.get('image_data_url') or '').strip()
    mode = (body.get('mode') or 'super_sharp').strip().lower()
    if ';base64,' not in img_url:
        return jsonify({'error': 'image_data_url is required'}), 400
    img_bytes = base64.b64decode(img_url.split(';base64,', 1)[1])
    img_bgr = cv2.imdecode(np.frombuffer(img_bytes, np.uint8), cv2.IMREAD_COLOR)
    if img_bgr is None:
        return jsonify({'error': 'Could not decode image'}), 400

    h, w = img_bgr.shape[:2]
    if mode in ('scale_2x', 'scale_4x'):
        factor = 4 if mode == 'scale_4x' else 2
        nw = min(3840, w * factor)
        nh = min(3840, int(round(nw * (h / max(1.0, float(w))))))
        out_bgr = cv2.resize(img_bgr, (nw, nh), interpolation=cv2.INTER_LANCZOS4)
        blur_g = cv2.GaussianBlur(out_bgr, (0, 0), sigmaX=1.0)
        out_bgr = cv2.addWeighted(out_bgr, 1.25, blur_g, -0.25, 0)
    elif mode == 'denoise':
        out_bgr = cv2.fastNlMeansDenoisingColored(img_bgr, None, 7, 7, 7, 21)
    elif mode == 'hdr':
        lab = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2LAB)
        l_ch, a_ch, b_ch = cv2.split(lab)
        clahe = cv2.createCLAHE(clipLimit=2.4, tileGridSize=(8, 8))
        l_enh = clahe.apply(l_ch)
        out_bgr = cv2.cvtColor(cv2.merge((l_enh, a_ch, b_ch)), cv2.COLOR_LAB2BGR)
    else:  # super_sharp
        soft = cv2.GaussianBlur(img_bgr, (0, 0), sigmaX=1.3)
        out_bgr = cv2.addWeighted(img_bgr, 1.65, soft, -0.65, 0)

    ok, out_buf = cv2.imencode('.png', out_bgr)
    if not ok:
        return jsonify({'error': 'Failed encoding enhanced PNG'}), 500
    nh, nw = out_bgr.shape[:2]
    return jsonify({
        'success': True,
        'result_data_url': f"data:image/png;base64,{base64.b64encode(out_buf.tobytes()).decode('ascii')}",
        'width': int(nw),
        'height': int(nh),
    })


# --- Fixed Offline Voice Templates & Windows SAPI5 TTS (Zero Cloud AI) ---
VOICE_TEMPLATES = [
    {
        "id": "podcast_deep",
        "name": "Deep Podcast Host",
        "description": "Warm broadcast baritone with controlled studio punch.",
        "pitch": -2.4,
        "formant": 0.92,
        "speed": 1.0,
        "default_voice": "Microsoft David Desktop",
        "mode": "studio",
        "eq": "lowpass=f=12000,equalizer=f=130:t=q:w=1.2:g=4.5,equalizer=f=3200:t=q:w=1.4:g=2.0",
    },
    {
        "id": "bright_narrator",
        "name": "Crisp Female / High Presenter",
        "description": "Formant-compensated brighter vocal tone with clean presence.",
        "pitch": 3.2,
        "formant": 1.13,
        "speed": 1.02,
        "default_voice": "Microsoft Zira Desktop",
        "mode": "studio",
        "eq": "highpass=f=100,equalizer=f=4200:t=q:w=1.5:g=3.5",
    },
    {
        "id": "trailer_epic",
        "name": "Cinematic Movie Trailer",
        "description": "Deep chest resonance, weighty sub-bass & wide room aura.",
        "pitch": -4.4,
        "formant": 0.85,
        "speed": 0.96,
        "default_voice": "Microsoft David Desktop",
        "mode": "trailer",
        "eq": "equalizer=f=100:t=q:w=1.0:g=6.0,equalizer=f=2400:t=q:w=1.4:g=2.5,aecho=0.8:0.7:45:0.22",
    },
    {
        "id": "hyper_creator",
        "name": "Hyper Shorts Energy",
        "description": "Tight, crisp, upbeat 1.08x creator voice optimized for retention.",
        "pitch": 1.4,
        "formant": 1.05,
        "speed": 1.08,
        "default_voice": "Microsoft David Desktop",
        "mode": "studio",
        "eq": "highpass=f=95,equalizer=f=3500:t=q:w=1.4:g=4.0",
    },
    {
        "id": "warm_storyteller",
        "name": "Documentary Storyteller",
        "description": "Balanced relaxed narration with smooth broadcast warmth.",
        "pitch": -1.0,
        "formant": 0.96,
        "speed": 0.99,
        "default_voice": "Microsoft Hazel Desktop",
        "mode": "studio",
        "eq": "highpass=f=85,equalizer=f=180:t=q:w=1.2:g=3.0,equalizer=f=5000:t=q:w=1.5:g=1.8",
    },
    {
        "id": "lofi_radio",
        "name": "Retro Walkie / Lo-Fi Radio",
        "description": "300-2900Hz vintage radio bandpass with analog harmonic warmth.",
        "pitch": 0.0,
        "formant": 1.0,
        "speed": 1.0,
        "default_voice": "Microsoft David Desktop",
        "mode": "radio",
        "eq": "highpass=f=320,lowpass=f=2900,equalizer=f=1400:t=q:w=1.2:g=4.5",
    },
    {
        "id": "cyber_robot",
        "name": "Sci-Fi Cyber / Android",
        "description": "Metallic ring-modulation and tight robotic stereo slapback.",
        "pitch": -1.5,
        "formant": 0.95,
        "speed": 1.0,
        "default_voice": "Microsoft Zira Desktop",
        "mode": "robot",
        "eq": "highpass=f=140,aecho=0.8:0.8:18:0.45",
    },
]

_SYSTEM_VOICES_FALLBACK = [
    {"name": "Microsoft David Desktop", "gender": "Male", "culture": "en-US"},
    {"name": "Microsoft Zira Desktop", "gender": "Female", "culture": "en-US"},
    {"name": "Microsoft Hazel Desktop", "gender": "Female", "culture": "en-GB"},
]


def _list_system_voices():
    ps_cmd = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        "$s.GetInstalledVoices() | ForEach-Object { "
        "$vi = $_.VoiceInfo; Write-Output ($vi.Name + '|' + $vi.Gender + '|' + $vi.Culture.Name) }"
    )
    try:
        proc = subprocess.run(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_cmd],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=10,
        )
        voices = []
        if proc.returncode == 0 and proc.stdout:
            for line in proc.stdout.splitlines():
                parts = [p.strip() for p in line.split("|")]
                if len(parts) >= 3 and parts[0]:
                    voices.append({"name": parts[0], "gender": parts[1], "culture": parts[2]})
        return voices or list(_SYSTEM_VOICES_FALLBACK)
    except Exception:
        return list(_SYSTEM_VOICES_FALLBACK)


def _synthesize_sapi5_wav(text, out_wav_path, voice_name="", rate=0):
    clean_text = (text or "").strip()
    if not clean_text:
        return False, "Text script cannot be empty"
    rate_int = max(-6, min(6, int(rate or 0)))
    txt_tmp = out_wav_path + ".txt"
    with open(txt_tmp, "w", encoding="utf-8") as tf:
        tf.write(clean_text)

    safe_voice = (voice_name or "").replace("'", "").strip()
    select_stmt = f"try {{ $s.SelectVoice('{safe_voice}') }} catch {{}}" if safe_voice else ""
    ps_script = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        f"{select_stmt}; "
        f"$s.Rate = {rate_int}; "
        f"$t = Get-Content -Raw -Encoding UTF8 -Path '{txt_tmp}'; "
        f"$s.SetOutputToWaveFile('{out_wav_path}'); "
        "$s.Speak($t); "
        "$s.Dispose();"
    )
    try:
        proc = subprocess.run(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_script],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=45,
        )
        ok = proc.returncode == 0 and os.path.exists(out_wav_path) and os.path.getsize(out_wav_path) > 512
        return ok, (None if ok else (proc.stderr or "Windows SAPI5 synthesis failed"))
    except Exception as e:
        return False, str(e)
    finally:
        if os.path.exists(txt_tmp):
            try:
                os.remove(txt_tmp)
            except OSError:
                pass


def _apply_voice_template_dsp(in_audio_path, out_wav_path, template_id='podcast_deep', pitch_override=None, speed_override=None):
    """Apply offline formant-preserving pitch, timbre, EQ, and loudness DSP to transform any voice."""
    import librosa
    import soundfile as sf
    from scipy.signal import resample_poly

    tpl = next((t for t in VOICE_TEMPLATES if t["id"] == template_id), VOICE_TEMPLATES[0])
    target_pitch = float(pitch_override) if pitch_override is not None else float(tpl["pitch"])
    target_speed = max(0.70, min(1.45, float(speed_override) if speed_override is not None else float(tpl["speed"])))
    formant_ratio = float(tpl["formant"])
    if pitch_override is not None and abs(float(pitch_override) - float(tpl["pitch"])) > 0.1:
        formant_ratio = max(0.78, min(1.28, 2.0 ** (target_pitch / 24.0)))

    ffmpeg_exe = _get_ffmpeg_location() or "ffmpeg"
    sr = 24000
    pre_wav = out_wav_path + "_pre.wav"
    dsp_wav = out_wav_path + "_dsp.wav"
    try:
        conv = subprocess.run(
            [ffmpeg_exe, "-y", "-i", in_audio_path, "-ac", "1", "-ar", str(sr), pre_wav],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=45,
        )
        if conv.returncode != 0 or not os.path.exists(pre_wav):
            return False, "Could not decode input audio"

        y, _ = librosa.load(pre_wav, sr=sr, mono=True)
        if len(y) < 120:
            return False, "Audio recording is too short"

        y, _ = librosa.effects.trim(y, top_db=35)
        if len(y) < 120:
            return False, "No audible speech detected"

        if abs(formant_ratio - 1.0) > 0.01:
            stretched = librosa.effects.time_stretch(y, rate=1.0 / formant_ratio)
            up = max(50, int(round(1000 / formant_ratio)))
            down = 1000
            g = math.gcd(up, down)
            y = resample_poly(stretched, up // g, down // g).astype(np.float32)

        formant_semitones = 12.0 * math.log2(max(0.5, formant_ratio))
        rem_pitch = target_pitch - formant_semitones
        if abs(rem_pitch) > 0.15:
            y = librosa.effects.pitch_shift(y, sr=sr, n_steps=rem_pitch).astype(np.float32)

        if abs(target_speed - 1.0) > 0.02:
            y = librosa.effects.time_stretch(y, rate=target_speed).astype(np.float32)

        mode = tpl.get("mode", "studio")
        t_ax = np.arange(len(y), dtype=np.float32) / float(sr)
        if mode == "robot":
            carrier = np.sin(2.0 * np.pi * 68.0 * t_ax)
            y = 0.52 * y + 0.48 * (y * carrier)
        elif mode == "radio":
            y = np.tanh(y * 2.2) / 1.4

        peak = float(np.max(np.abs(y))) or 1.0
        if peak > 0.95:
            y = (y / peak) * 0.90
        sf.write(dsp_wav, y, sr)

        af_chain = f"{tpl['eq']},acompressor=threshold=-18dB:ratio=3.5:attack=8:release=110,loudnorm=I=-14:TP=-1.5:LRA=9"
        post = subprocess.run(
            [ffmpeg_exe, "-y", "-i", dsp_wav, "-af", af_chain, "-ac", "2", "-ar", "44100", out_wav_path],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=45,
        )
        ok = post.returncode == 0 and os.path.exists(out_wav_path) and os.path.getsize(out_wav_path) > 512
        return ok, (None if ok else (post.stderr[-300:] if post.stderr else "FFmpeg voice master failed"))
    except Exception as e:
        return False, str(e)
    finally:
        for tmp_p in (pre_wav, dsp_wav):
            if os.path.exists(tmp_p):
                try:
                    os.remove(tmp_p)
                except OSError:
                    pass


@app.route('/voice-templates', methods=['GET'])
@private_workspace_required
def list_voice_templates():
    return jsonify({'success': True, 'templates': VOICE_TEMPLATES})


@app.route('/voice-system-voices', methods=['GET'])
@private_workspace_required
def list_system_voices_endpoint():
    return jsonify({'success': True, 'voices': _list_system_voices()})


@app.route('/convert-voice', methods=['POST'])
@token_required
@private_workspace_required
@rate_limit(max_calls=30, window_seconds=60)
def convert_voice_endpoint(current_user):
    """Scenario 1: Recorded Audio Upload/Mic -> Fixed Voice Template; Scenario 2: Text -> Offline SAPI5 -> Fixed Voice Template."""
    tmp_in = None
    try:
        if request.content_type and 'multipart/form-data' in request.content_type:
            mode = (request.form.get('mode') or 'audio').strip().lower()
            template_id = (request.form.get('template_id') or 'podcast_deep').strip()
            text_script = (request.form.get('text') or '').strip()
            system_voice = (request.form.get('system_voice') or '').strip()
            tts_rate = int(request.form.get('tts_rate') or 0)
            p_ovr = request.form.get('pitch_semitones')
            s_ovr = request.form.get('speed')
            pitch_override = float(p_ovr) if p_ovr not in (None, '', 'null') else None
            speed_override = float(s_ovr) if s_ovr not in (None, '', 'null') else None
            audio_file = request.files.get('audio') or request.files.get('file')
            if mode == 'audio':
                if not audio_file or not audio_file.filename:
                    return jsonify({'error': 'Audio file or mic recording is required'}), 400
                ext = os.path.splitext(secure_filename(audio_file.filename))[1].lower() or '.webm'
                tmp_in = os.path.join(tempfile.gettempdir(), f"shortloom_vin_{uuid.uuid4().hex[:8]}{ext}")
                audio_file.save(tmp_in)
        else:
            body = request.get_json(silent=True) or {}
            mode = (body.get('mode') or 'tts').strip().lower()
            template_id = (body.get('template_id') or 'podcast_deep').strip()
            text_script = (body.get('text') or '').strip()
            system_voice = (body.get('system_voice') or '').strip()
            tts_rate = int(body.get('tts_rate') or 0)
            pitch_override = float(body['pitch_semitones']) if body.get('pitch_semitones') is not None else None
            speed_override = float(body['speed']) if body.get('speed') is not None else None

        tpl = next((t for t in VOICE_TEMPLATES if t["id"] == template_id), VOICE_TEMPLATES[0])
        if mode == 'tts':
            if not text_script:
                return jsonify({'error': 'Text script is required for Text-to-Voice'}), 400
            tmp_in = os.path.join(tempfile.gettempdir(), f"shortloom_tts_{uuid.uuid4().hex[:8]}.wav")
            chosen_voice = system_voice or tpl.get("default_voice", "")
            ok_tts, err_tts = _synthesize_sapi5_wav(text_script, tmp_in, voice_name=chosen_voice, rate=tts_rate)
            if not ok_tts:
                return jsonify({'error': f'Offline TTS failed: {err_tts}'}), 500

        if not tmp_in or not os.path.exists(tmp_in):
            return jsonify({'error': 'No valid input audio source'}), 400

        out_name = f"voice_{tpl['id']}_{uuid.uuid4().hex[:8]}.wav"
        out_path = os.path.join(MUSIC_FOLDER, out_name)
        ok_dsp, err_dsp = _apply_voice_template_dsp(
            tmp_in,
            out_path,
            template_id=tpl["id"],
            pitch_override=pitch_override,
            speed_override=speed_override,
        )
        if not ok_dsp:
            return jsonify({'error': f'Voice conversion failed: {err_dsp}'}), 500

        _, _, dur_s = _get_video_info(out_path)
        if not dur_s:
            try:
                with wave.open(out_path, 'rb') as wf:
                    dur_s = wf.getnframes() / float(max(1, wf.getframerate()))
            except Exception:
                dur_s = 3.0

        return jsonify({
            'success': True,
            'filename': out_name,
            'url': f"/static/music/{out_name}",
            'template_id': tpl["id"],
            'template_name': tpl["name"],
            'duration': round(float(dur_s), 2),
        })
    finally:
        if tmp_in and os.path.exists(tmp_in):
            try:
                os.remove(tmp_in)
            except OSError:
                pass


@app.route('/brand-kits', methods=['GET', 'POST'])
@token_required
@private_workspace_required
def brand_kits_endpoint(current_user):
    conn = None
    try:
        conn = get_db_connection()
        if request.method == 'GET':
            rows = conn.execute(
                "SELECT id, name, config_json, created_at FROM brand_kits WHERE LOWER(user_email) = ? ORDER BY created_at DESC",
                (current_user.lower(),),
            ).fetchall()
            kits = []
            for r in rows:
                try:
                    cfg = json.loads(r['config_json'])
                except Exception:
                    cfg = {}
                kits.append({'id': r['id'], 'name': r['name'], 'config': cfg, 'created_at': r['created_at']})
            return jsonify({'success': True, 'brand_kits': kits})

        body = request.get_json(silent=True) or {}
        name = (body.get('name') or '').strip()[:48]
        config = body.get('config')
        if not name or not isinstance(config, dict):
            return jsonify({'error': 'Brand kit name and config object are required'}), 400
        kit_id = uuid.uuid4().hex[:10]
        conn.execute(
            "INSERT INTO brand_kits (id, user_email, name, config_json) VALUES (?, ?, ?, ?)",
            (kit_id, current_user.lower(), name, json.dumps(config)),
        )
        conn.commit()
        return jsonify({'success': True, 'brand_kit': {'id': kit_id, 'name': name, 'config': config}})
    finally:
        if conn:
            conn.close()


@app.route('/brand-kits/<kit_id>', methods=['DELETE'])
@token_required
@private_workspace_required
def delete_brand_kit_endpoint(current_user, kit_id):
    conn = None
    try:
        conn = get_db_connection()
        cur = conn.execute(
            "DELETE FROM brand_kits WHERE id = ? AND LOWER(user_email) = ?",
            (kit_id, current_user.lower()),
        )
        conn.commit()
        if cur.rowcount == 0:
            return jsonify({'error': 'Brand kit not found'}), 404
        return jsonify({'success': True})
    finally:
        if conn:
            conn.close()


@app.route('/health')
def health_check():
    return jsonify({"status": "healthy", "timestamp": datetime.now().isoformat()})


def _revoke_token_jti(conn, jti: str, user_email: str, token_type: str, expires_at: float):
    if not jti:
        return
    now_iso = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    conn.execute(
        """
        INSERT OR REPLACE INTO revoked_tokens (jti, user_email, token_type, expires_at, revoked_at)
        VALUES (?, ?, ?, ?, ?)
        """,
        (jti, (user_email or '').strip().lower(), token_type or 'access', float(expires_at or (time.time() + 3600)), now_iso),
    )


def _send_verification_email_smtp(to_email: str, code: str) -> bool:
    """Send 6-digit verification code via configured SMTP server; returns True only on actual delivery."""
    smtp_host = (os.getenv('SMTP_HOST') or '').strip()
    smtp_user = (os.getenv('SMTP_USER') or '').strip()
    smtp_pass = (os.getenv('SMTP_PASS') or '').strip()
    if not (smtp_host and smtp_user and smtp_pass):
        return False
    import smtplib
    from email.message import EmailMessage
    smtp_port = int(os.getenv('SMTP_PORT') or 587)
    smtp_from = (os.getenv('SMTP_FROM') or smtp_user).strip()
    msg = EmailMessage()
    msg['Subject'] = 'EditorsHall Email Verification Code'
    msg['From'] = smtp_from
    msg['To'] = to_email
    msg.set_content(
        f"Your EditorsHall verification code is: {code}\n\n"
        "This code expires in 15 minutes. If you did not request this, you can safely ignore this email."
    )
    if smtp_port == 465:
        with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=15) as server_smtp:
            server_smtp.login(smtp_user, smtp_pass)
            server_smtp.send_message(msg)
    else:
        with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server_smtp:
            server_smtp.starttls()
            server_smtp.login(smtp_user, smtp_pass)
            server_smtp.send_message(msg)
    return True


# --- Registration Endpoint ---
@app.route('/register', methods=['POST'])
@rate_limit(max_calls=15, window_seconds=60)
def register():
    data = request.get_json(silent=True) or {}
    email = (data.get('email') or '').strip().lower()[:180]
    password = data.get('password')
    full_name = (data.get('name') or data.get('full_name') or '').strip()[:120]
    if not email or not isinstance(password, str) or not password:
        return jsonify({'error': 'Email and password required'}), 400
    if not _EMAIL_RE.match(email):
        return jsonify({'error': 'Please enter a valid email address'}), 400
    if len(password.strip()) < 6 or len(password) > 128:
        return jsonify({'error': 'Password must be between 6 and 128 characters'}), 400

    password_hash = generate_password_hash(password)
    user_id = f"usr_{uuid.uuid4().hex[:12]}"
    now_iso = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

    conn = None
    try:
        conn = get_db_connection()
        existing = conn.execute(
            "SELECT id FROM users WHERE LOWER(TRIM(email)) = ? LIMIT 1",
            (email,),
        ).fetchone()
        if existing:
            return jsonify({'error': 'Email already registered'}), 409

        conn.execute(
            """
            INSERT INTO users (
                user_id, email, full_name, password_hash, plan, clips_generated,
                account_status, email_verified, email_verified_at, created_at, last_login_at, last_activity_at
            ) VALUES (?, ?, ?, ?, 'free', 0, 'Active', 0, NULL, ?, NULL, ?)
            """,
            (user_id, email, full_name, password_hash, now_iso, now_iso),
        )
        conn.commit()
        print(f"✅ Registered user: {email} ({user_id})")
        return jsonify({
            'success': True,
            'message': 'User registered successfully',
            'user_id': user_id,
            'email': email,
            'full_name': full_name,
            'account_status': 'Active',
            'email_verified': False,
        })
    except sqlite3.IntegrityError:
        if conn:
            conn.rollback()
        print(f"⚠️ Registration failed: Email already registered: {email}")
        return jsonify({'error': 'Email already registered'}), 409
    except Exception as e:
        if conn:
            conn.rollback()
        print(f"❌ Registration error: {e}")
        return jsonify({'error': 'Registration failed'}), 500
    finally:
        if conn:
            conn.close()


# --- Login Endpoint ---
# JWT Token Configuration
ACCESS_TOKEN_EXPIRY = 60 * 60 * 24  # 24 hours in seconds
REFRESH_TOKEN_EXPIRY = 60 * 60 * 24 * 7  # 7 days in seconds


def generate_tokens(email, user_id=None, token_version=1):
    """Generate both access and refresh tokens with unique jti and token_version claims."""
    now_ts = datetime.now(timezone.utc).timestamp()
    email_key = (email or '').strip().lower()
    tv_int = int(token_version or 1)
    access_payload = {
        'email': email_key,
        'tv': tv_int,
        'iat': now_ts,
        'exp': now_ts + ACCESS_TOKEN_EXPIRY,
        'token_type': 'access',
        'jti': uuid.uuid4().hex,
    }
    refresh_payload = {
        'email': email_key,
        'tv': tv_int,
        'iat': now_ts,
        'exp': now_ts + REFRESH_TOKEN_EXPIRY,
        'token_type': 'refresh',
        'jti': uuid.uuid4().hex,
    }
    if user_id:
        access_payload['user_id'] = user_id
        refresh_payload['user_id'] = user_id
    access_token = jwt.encode(access_payload, app.config['SECRET_KEY'], algorithm="HS256")
    refresh_token = jwt.encode(refresh_payload, app.config['SECRET_KEY'], algorithm="HS256")
    return access_token, refresh_token


@app.route('/login', methods=['POST'])
@rate_limit(max_calls=20, window_seconds=60)
def login():
    data = request.get_json(silent=True) or {}
    email = (data.get('email') or '').strip().lower()
    password = data.get('password')
    if not email or not isinstance(password, str) or not password:
        return jsonify({'error': 'Email and password required'}), 400
    conn = None
    try:
        conn = get_db_connection()
        row = conn.execute(
            """
            SELECT id, user_id, email, full_name, password_hash, plan, account_status, email_verified,
                   COALESCE(token_version, 1) AS token_version
            FROM users
            WHERE LOWER(TRIM(email)) = ?
            LIMIT 1
            """,
            (email,),
        ).fetchone()
        if not row or not check_password_hash(row['password_hash'], password):
            print(f"❌ Login failed: Invalid credentials for {email}")
            return jsonify({'error': 'Invalid credentials'}), 401

        acct_status = (row['account_status'] or 'Active').strip()
        if acct_status.lower() == 'suspended':
            return jsonify({
                'error': 'Your account has been suspended. Please contact support.',
                'code': 'ACCOUNT_SUSPENDED',
            }), 403

        uid = row['user_id']
        if not uid:
            uid = f"usr_{uuid.uuid4().hex[:12]}"
            conn.execute("UPDATE users SET user_id = ? WHERE id = ?", (uid, row['id']))

        now_iso = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
        conn.execute(
            "UPDATE users SET last_login_at = ?, last_activity_at = ? WHERE id = ?",
            (now_iso, now_iso, row['id']),
        )
        conn.commit()

        access_token, refresh_token = generate_tokens(row['email'], uid, token_version=row['token_version'])
        print(f"✅ Login success: {row['email']}")
        resp = jsonify({
            'success': True,
            'message': 'Login successful',
            'access_token': access_token,
            'refresh_token': refresh_token,
            'user': {
                'user_id': uid,
                'email': row['email'],
                'full_name': row['full_name'] or '',
                'account_status': acct_status,
                'email_verified': bool(row['email_verified']),
                'plan': (row['plan'] or 'free').lower(),
            },
        })
        return _attach_access_cookie(resp, access_token)
    except Exception as e:
        print(f"❌ Login error: {e}")
        return jsonify({'error': 'Login failed'}), 500
    finally:
        if conn:
            conn.close()


# Demo login endpoint removed for production security: users authenticate via /register and /login.


@app.route('/logout', methods=['POST'])
def logout():
    """Revoke active access and refresh JWTs server-side and clear access session cookie."""
    data = request.get_json(silent=True) or {}
    tokens_to_revoke = []
    auth_header = request.headers.get('Authorization', '')
    if auth_header.startswith('Bearer '):
        tokens_to_revoke.append(auth_header.split(' ', 1)[1].strip())
    if request.cookies.get(ACCESS_COOKIE_NAME):
        tokens_to_revoke.append(request.cookies.get(ACCESS_COOKIE_NAME, '').strip())
    if data.get('refresh_token'):
        tokens_to_revoke.append(str(data.get('refresh_token')).strip())

    conn = None
    try:
        conn = get_db_connection()
        conn.execute("DELETE FROM revoked_tokens WHERE expires_at < ?", (time.time(),))
        for tok in tokens_to_revoke:
            if not tok:
                continue
            try:
                payload = jwt.decode(
                    tok,
                    app.config['SECRET_KEY'],
                    algorithms=["HS256"],
                    options={"verify_exp": False},
                )
                _revoke_token_jti(
                    conn,
                    payload.get('jti'),
                    payload.get('email'),
                    payload.get('token_type'),
                    payload.get('exp'),
                )
            except Exception:
                continue
        conn.commit()
    finally:
        if conn:
            conn.close()
    resp = jsonify({'success': True, 'message': 'Logged out successfully'})
    return _clear_access_cookie(resp)


@app.route('/forgot-password', methods=['POST'])
@rate_limit(max_calls=5, window_seconds=300)
def forgot_password():
    data = request.get_json(silent=True) or {}
    email = (data.get('email') or '').strip().lower()
    if not email or not _EMAIL_RE.match(email):
        return jsonify({'error': 'Valid email is required'}), 400
    conn = None
    try:
        conn = get_db_connection()
        c = conn.cursor()
        user = c.execute(
            "SELECT id, account_status FROM users WHERE LOWER(TRIM(email)) = ?",
            (email,),
        ).fetchone()
        if not user:
            return jsonify({'error': 'No account found for this email'}), 404
        if (user['account_status'] or 'Active').strip().lower() == 'suspended':
            return jsonify({
                'error': 'Your account has been suspended. Please contact support.',
                'code': 'ACCOUNT_SUSPENDED',
            }), 403
        # Invalidate any prior unused reset codes for this email
        c.execute("UPDATE password_resets SET used = 1 WHERE LOWER(email) = ? AND used = 0", (email,))
        code = f"{secrets.randbelow(900000) + 100000}"
        expires_at = time.time() + 900  # 15 minutes
        c.execute(
            "INSERT INTO password_resets (email, code, code_hash, expires_at, used, failed_attempts) VALUES (?, '***', ?, ?, 0, 0)",
            (email, generate_password_hash(code), expires_at),
        )
        conn.commit()
        delivered = _send_verification_email_smtp(email, code)
        allow_dev_reset = os.getenv('ALLOW_DEV_RESET_CODE', os.getenv('ALLOW_DEV_EMAIL_CODE', 'false')).lower() == 'true'
        resp = {
            'success': True,
            'message': 'Reset code sent (valid for 15 minutes).' if delivered else 'Reset code generated (valid for 15 minutes).',
        }
        if allow_dev_reset and not delivered:
            resp['dev_code'] = code
        return jsonify(resp)
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'error': f'Failed to create reset code: {str(e)}'}), 500
    finally:
        if conn:
            conn.close()


@app.route('/reset-password', methods=['POST'])
@rate_limit(max_calls=10, window_seconds=300)
def reset_password():
    data = request.get_json(silent=True) or {}
    email = (data.get('email') or '').strip().lower()
    code = (data.get('code') or '').strip()
    new_password = data.get('new_password') or ''
    if not email or not code or not isinstance(new_password, str) or len(new_password.strip()) < 6 or len(new_password) > 128:
        return jsonify({'error': 'Email, reset code, and password (6-128 chars) are required'}), 400
    conn = None
    try:
        conn = get_db_connection()
        conn.execute("BEGIN IMMEDIATE")
        c = conn.cursor()
        user = c.execute(
            "SELECT id, account_status FROM users WHERE LOWER(TRIM(email)) = ?",
            (email,),
        ).fetchone()
        if not user:
            conn.rollback()
            return jsonify({'error': 'Account not found'}), 404
        if (user['account_status'] or 'Active').strip().lower() == 'suspended':
            conn.rollback()
            return jsonify({
                'error': 'Your account has been suspended. Please contact support.',
                'code': 'ACCOUNT_SUSPENDED',
            }), 403
        row = c.execute(
            "SELECT id, code, code_hash, expires_at, used, COALESCE(failed_attempts, 0) AS failed_attempts FROM password_resets WHERE LOWER(email) = ? ORDER BY id DESC LIMIT 1",
            (email,),
        ).fetchone()
        if not row or row['used']:
            conn.rollback()
            return jsonify({'error': 'Invalid, used, or expired reset code'}), 400
        if time.time() > float(row['expires_at']):
            c.execute("UPDATE password_resets SET used = 1 WHERE id = ?", (row['id'],))
            conn.commit()
            return jsonify({'error': 'Reset code has expired. Please request a new code.'}), 400

        if int(row['failed_attempts'] or 0) >= 5:
            c.execute("UPDATE password_resets SET used = 1 WHERE id = ?", (row['id'],))
            conn.commit()
            return jsonify({'error': 'Too many invalid reset attempts. Please request a new code.'}), 429

        code_matches = False
        if row['code_hash']:
            code_matches = check_password_hash(row['code_hash'], code)
        elif row['code'] and row['code'] != '***':
            code_matches = hmac.compare_digest(str(row['code']), code)

        if not code_matches:
            next_fails = int(row['failed_attempts'] or 0) + 1
            lock_used = 1 if next_fails >= 5 else 0
            c.execute(
                "UPDATE password_resets SET failed_attempts = ?, used = ? WHERE id = ?",
                (next_fails, lock_used, row['id']),
            )
            conn.commit()
            if lock_used:
                return jsonify({'error': 'Too many invalid reset attempts. Please request a new code.'}), 429
            return jsonify({'error': 'Invalid reset code'}), 400

        now_iso = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
        # Single-use guard + increment token_version so compromised prior sessions are invalidated immediately
        upd_pr = c.execute("UPDATE password_resets SET used = 1 WHERE id = ? AND used = 0", (row['id'],))
        if upd_pr.rowcount == 0:
            conn.rollback()
            return jsonify({'error': 'Reset code has already been used.'}), 400
        c.execute(
            "UPDATE users SET password_hash = ?, token_version = COALESCE(token_version, 1) + 1, last_activity_at = ? WHERE id = ?",
            (generate_password_hash(new_password), now_iso, user['id']),
        )
        conn.commit()
        return jsonify({'success': True, 'message': 'Password updated successfully. Please log in.'})
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'error': f'Reset failed: {str(e)}'}), 500
    finally:
        if conn:
            conn.close()


@app.route('/auth/send-verification-code', methods=['POST'])
@token_required
@rate_limit(max_calls=5, window_seconds=300)
def send_email_verification_code(current_user):
    """Send a 6-digit verification code to the authenticated account's email when SMTP is configured."""
    conn = None
    try:
        conn = get_db_connection()
        user_row = _resolve_authenticated_user(conn, current_user)
        if not user_row:
            return jsonify({'error': 'Account not found'}), 404
        if bool(user_row['email_verified']):
            return jsonify({'success': True, 'already_verified': True, 'email_verified': True})

        code = f"{secrets.randbelow(900000) + 100000}"
        delivered = _send_verification_email_smtp(user_row['email'], code)
        allow_dev_code = os.getenv('ALLOW_DEV_EMAIL_CODE', 'false').lower() == 'true'
        if not delivered and not allow_dev_code:
            return jsonify({
                'success': False,
                'email_verification_available': False,
                'error': 'Email delivery service (SMTP) is not configured on this server. Your email remains Unverified.',
            }), 503

        now_iso = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
        # Invalidate prior unverified codes for this user
        conn.execute(
            "UPDATE email_verifications SET verified = -1 WHERE LOWER(user_email) = ? AND verified = 0",
            (user_row['email'].lower(),),
        )
        conn.execute(
            """
            INSERT INTO email_verifications (user_email, code_hash, expires_at, verified, failed_attempts, created_at)
            VALUES (?, ?, ?, 0, 0, ?)
            """,
            (user_row['email'].lower(), generate_password_hash(code), time.time() + 900, now_iso),
        )
        conn.commit()
        resp = {
            'success': True,
            'message': 'Verification code sent to your registered email (valid 15 minutes).' if delivered else 'Development verification code generated.',
            'email_verified': False,
        }
        if allow_dev_code and not delivered:
            resp['dev_code'] = code
        return jsonify(resp)
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'error': f'Failed to initiate email verification: {str(exc)}'}), 500
    finally:
        if conn:
            conn.close()


@app.route('/auth/verify-email', methods=['POST'])
@token_required
@rate_limit(max_calls=10, window_seconds=300)
def verify_email_code(current_user):
    """Confirm 6-digit email verification code for the authenticated account with attempt lockout."""
    data = request.get_json(silent=True) or {}
    code = (data.get('code') or '').strip()
    if not code or len(code) != 6 or not code.isdigit():
        return jsonify({'error': 'A valid 6-digit verification code is required'}), 400
    conn = None
    try:
        conn = get_db_connection()
        conn.execute("BEGIN IMMEDIATE")
        user_row = _resolve_authenticated_user(conn, current_user)
        if not user_row:
            conn.rollback()
            return jsonify({'error': 'Account not found'}), 404
        if bool(user_row['email_verified']):
            conn.rollback()
            return jsonify({'success': True, 'email_verified': True, 'email_verified_at': user_row['email_verified_at']})

        vrow = conn.execute(
            """
            SELECT id, code_hash, expires_at, verified, COALESCE(failed_attempts, 0) AS failed_attempts
            FROM email_verifications
            WHERE LOWER(user_email) = ? AND verified = 0
            ORDER BY id DESC
            LIMIT 1
            """,
            (user_row['email'].lower(),),
        ).fetchone()
        if not vrow:
            conn.rollback()
            return jsonify({'error': 'No active verification code found. Please request a new code.'}), 400
        if time.time() > float(vrow['expires_at']):
            conn.execute("UPDATE email_verifications SET verified = -1 WHERE id = ?", (vrow['id'],))
            conn.commit()
            return jsonify({'error': 'Verification code expired. Please request a new code.'}), 400

        if int(vrow['failed_attempts'] or 0) >= 5:
            conn.execute("UPDATE email_verifications SET verified = -1 WHERE id = ?", (vrow['id'],))
            conn.commit()
            return jsonify({'error': 'Too many invalid verification attempts. Please request a new code.'}), 429

        if not check_password_hash(vrow['code_hash'], code):
            next_fails = int(vrow['failed_attempts'] or 0) + 1
            expired_flag = -1 if next_fails >= 5 else 0
            conn.execute(
                "UPDATE email_verifications SET failed_attempts = ?, verified = ? WHERE id = ?",
                (next_fails, expired_flag, vrow['id']),
            )
            conn.commit()
            if expired_flag == -1:
                return jsonify({'error': 'Too many invalid verification attempts. Please request a new code.'}), 429
            return jsonify({'error': 'Invalid verification code'}), 400

        now_iso = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
        upd_ev = conn.execute("UPDATE email_verifications SET verified = 1 WHERE id = ? AND verified = 0", (vrow['id'],))
        if upd_ev.rowcount == 0:
            conn.rollback()
            return jsonify({'error': 'Verification code already used.'}), 400
        conn.execute(
            "UPDATE users SET email_verified = 1, email_verified_at = ?, last_activity_at = ? WHERE id = ?",
            (now_iso, now_iso, user_row['id']),
        )
        conn.commit()
        return jsonify({
            'success': True,
            'email_verified': True,
            'email_verified_at': now_iso,
        })
    finally:
        if conn:
            conn.close()


@app.route('/auth/me', methods=['GET'])
@token_required
def auth_me(current_user):
    conn = None
    try:
        conn = get_db_connection()
        user_row = _resolve_authenticated_user(conn, current_user)
        if not user_row:
            return jsonify({'error': 'Account not found'}), 404
        q = _compute_user_daily_quota(conn, user_row['email'])
        return jsonify({
            'user_id': user_row['user_id'],
            'email': user_row['email'],
            'full_name': user_row['full_name'] or '',
            'account_status': user_row['account_status'] or 'Active',
            'email_verified': bool(user_row['email_verified']),
            'email_verified_at': user_row['email_verified_at'],
            'created_at': user_row['created_at'],
            'last_login_at': user_row['last_login_at'],
            'last_activity_at': user_row['last_activity_at'],
            'plan': q['plan'],
            'daily_limit': q['daily_limit'],
            'daily_used': q['daily_used'],
            'daily_consumed': q['daily_consumed'],
            'daily_reserved': q['daily_reserved'],
            'daily_remaining': q['daily_remaining'],
            'day_number': q['day_number'],
            'quota_date_ist': q['quota_date_ist'],
            'next_reset_ist': q['next_reset_ist'],
            'clips_generated': q['daily_used'],
            'lifetime_generations': q['clips_generated'],
            'quota_limit': q['daily_limit'],
        })
    finally:
        if conn:
            conn.close()


@app.route('/upgrade-plan', methods=['POST'])
@token_required
@private_workspace_required
def upgrade_plan(current_user):
    """Disabled during public waitlist phase: paid plans cannot be self-granted."""
    return jsonify({
        'error': 'Paid plan upgrades are coming soon. Please register your interest on the Pro Waitlist.',
        'code': 'PRO_COMING_SOON',
    }), 403


@app.route('/my-clips', methods=['GET'])
@token_required
def my_clips(current_user):
    conn = None
    try:
        conn = get_db_connection()
        rows = conn.execute(
            "SELECT * FROM clips WHERE LOWER(user_email) = ? ORDER BY created_at DESC",
            (current_user.lower(),),
        ).fetchall()
        items = []
        for r in rows:
            try:
                tags = json.loads(r['hashtags_json'] or '[]')
            except Exception:
                tags = []
            ai_meta = {}
            if 'ai_meta_json' in r.keys() and r['ai_meta_json']:
                try:
                    ai_meta = json.loads(r['ai_meta_json']) or {}
                except Exception:
                    ai_meta = {}
            items.append({
                'id': r['id'],
                'base_filename': r['base_filename'],
                'filename': r['rendered_filename'],
                'url': r['url'],
                'srtUrl': r['srt_url'],
                'thumbnail_url': r['thumbnail_url'] if 'thumbnail_url' in r.keys() else None,
                'title': r['title'],
                'titles': ai_meta.get('titles') or ([r['title']] if r['title'] else []),
                'hook_line': ai_meta.get('hook_line') or '',
                'description': r['description'],
                'hashtags': tags,
                'pinned_comment': ai_meta.get('pinned_comment') or '',
                'ai_model': ai_meta.get('ai_model') or '',
                'tone': ai_meta.get('tone') or 'viral',
                'video_context': ai_meta.get('video_context') or '',
                'reference_url': ai_meta.get('reference_url') or '',
                'trend_insights': ai_meta.get('trend_insights'),
                'reference_style': ai_meta.get('reference_style'),
                'category': r['category'],
                'platform': r['platform'],
                'aspect_ratio': r['aspect_ratio'],
                'quality': r['quality'],
                'emotion_filter': r['emotion_filter'],
                'duration': r['duration'],
                'score': r['score'],
                'captions_added': bool(r['captions_added']),
                'created_at': r['created_at'],
            })
        return jsonify({'success': True, 'clips': items})
    finally:
        if conn:
            conn.close()


@app.route('/ai-models', methods=['GET'])
def list_ai_models():
    return jsonify({
        'success': True,
        'models': AI_MODEL_CATALOG,
        'gemini_configured': bool(GEMINI_API_KEY),
        'apify_configured': bool(APIFY_API_TOKEN),
    })


@app.route('/trends/live', methods=['POST'])
@token_required
@private_workspace_required
@rate_limit(max_calls=20, window_seconds=60)
def live_trends_preview(current_user):
    body = request.get_json(silent=True) or {}
    platform = body.get('platform', 'youtube')
    category = body.get('category', 'general')
    topic_hint = body.get('topic_hint', '')
    reference_url = (body.get('reference_url') or '').strip()
    force_refresh = bool(body.get('force_refresh', False))

    trends = _fetch_apify_niche_trends(
        platform=platform,
        category=category,
        topic_hint=topic_hint,
        force_refresh=force_refresh,
    )
    ref_style = _scrape_apify_reference_video(reference_url, force_refresh=force_refresh) if reference_url else None
    return jsonify({
        'success': True,
        'trends': trends,
        'reference_style': ref_style,
    })


@app.route('/generate-metadata', methods=['POST'])
@token_required
@private_workspace_required
@rate_limit(max_calls=30, window_seconds=60)
def regenerate_clip_metadata(current_user):
    body = request.get_json(silent=True) or {}
    clip_id = (body.get('clip_id') or '').strip()
    clip_filename = (body.get('clip_filename') or '').strip()
    platform = body.get('platform', 'youtube')
    category = body.get('category', 'general')
    topic_hint = body.get('topic_hint', '')
    video_context = body.get('video_context', '')
    reference_url = (body.get('reference_url') or '').strip()
    ai_model = body.get('ai_model', 'auto')
    tone = body.get('tone', 'viral')
    use_apify_trends = bool(body.get('use_apify_trends', True))
    force_refresh_trends = bool(body.get('force_refresh_trends', False))
    transcript = (body.get('transcript') or '').strip()

    # Auto-pull transcript from project cues or Vosk if user didn't supply one
    if not transcript and clip_filename:
        safe_name, full_path = _resolve_static_clip_path(clip_filename)
        if safe_name:
            proj_path = _project_json_path(safe_name)
            if os.path.exists(proj_path):
                try:
                    with open(proj_path, 'r', encoding='utf-8') as pf:
                        proj = json.load(pf)
                    cues = proj.get('cues') or []
                    transcript = ' '.join((c.get('text') or '').strip() for c in cues).strip()
                except Exception:
                    pass
            if not transcript and full_path and os.path.exists(full_path):
                tmp_wav = os.path.join(tempfile.gettempdir(), f"shortloom_meta_{uuid.uuid4().hex}.wav")
                try:
                    extract_audio(full_path, tmp_wav)
                    _, transcript = transcribe_words_vosk(tmp_wav)
                except Exception:
                    pass
                finally:
                    if os.path.exists(tmp_wav):
                        try:
                            os.remove(tmp_wav)
                        except OSError:
                            pass

    result = generate_ai_content(
        transcript=transcript,
        platform=platform,
        category=category,
        topic_hint=topic_hint,
        video_context=video_context,
        reference_url=reference_url,
        model_id=ai_model,
        tone=tone,
        use_apify_trends=use_apify_trends,
        force_refresh_trends=force_refresh_trends,
    )

    if clip_id:
        conn = None
        try:
            conn = get_db_connection()
            row = conn.execute(
                "SELECT id FROM clips WHERE id = ? AND LOWER(user_email) = ?",
                (clip_id, current_user.lower()),
            ).fetchone()
            if row:
                conn.execute(
                    """
                    UPDATE clips
                    SET title = ?, description = ?, hashtags_json = ?, ai_meta_json = ?, category = ?, platform = ?
                    WHERE id = ? AND LOWER(user_email) = ?
                    """,
                    (
                        result['title'],
                        result['description'],
                        json.dumps(result['hashtags']),
                        json.dumps(_build_clip_ai_meta_payload(result)),
                        category,
                        platform,
                        clip_id,
                        current_user.lower(),
                    ),
                )
                conn.commit()
        except Exception as e:
            print(f"⚠️ Failed updating clip metadata in DB: {e}")
        finally:
            if conn:
                conn.close()

    return jsonify({'success': True, 'transcript_used': transcript[:400], **result})


@app.route('/clips/<clip_id>/metadata', methods=['PATCH'])
@token_required
@private_workspace_required
def update_clip_metadata(current_user, clip_id):
    body = request.get_json(silent=True) or {}
    conn = None
    try:
        conn = get_db_connection()
        row = conn.execute(
            "SELECT * FROM clips WHERE id = ? AND LOWER(user_email) = ?",
            (clip_id, current_user.lower()),
        ).fetchone()
        if not row:
            return jsonify({'error': 'Clip not found'}), 404

        existing_meta = {}
        if 'ai_meta_json' in row.keys() and row['ai_meta_json']:
            try:
                existing_meta = json.loads(row['ai_meta_json']) or {}
            except Exception:
                existing_meta = {}

        new_title = str(body.get('title') if body.get('title') is not None else (row['title'] or '')).strip()
        new_desc = str(body.get('description') if body.get('description') is not None else (row['description'] or '')).strip()
        raw_tags = body.get('hashtags')
        if raw_tags is not None:
            if isinstance(raw_tags, str):
                raw_tags = [t.strip() for t in re.split(r'[,\s]+', raw_tags) if t.strip()]
            new_tags = []
            for t in raw_tags:
                slug = re.sub(r"[^a-zA-Z0-9_]", "", str(t).lstrip("#")).lower()
                if slug and f"#{slug}" not in new_tags:
                    new_tags.append(f"#{slug}")
        else:
            try:
                new_tags = json.loads(row['hashtags_json'] or '[]')
            except Exception:
                new_tags = []

        for k in ('titles', 'hook_line', 'pinned_comment', 'ai_model', 'tone', 'video_context', 'reference_url', 'trend_insights', 'reference_style'):
            if k in body:
                existing_meta[k] = body[k]

        conn.execute(
            """
            UPDATE clips
            SET title = ?, description = ?, hashtags_json = ?, ai_meta_json = ?
            WHERE id = ? AND LOWER(user_email) = ?
            """,
            (
                new_title,
                new_desc,
                json.dumps(new_tags),
                json.dumps(existing_meta),
                clip_id,
                current_user.lower(),
            ),
        )
        conn.commit()
        return jsonify({
            'success': True,
            'id': clip_id,
            'title': new_title,
            'description': new_desc,
            'hashtags': new_tags,
            **existing_meta,
        })
    finally:
        if conn:
            conn.close()


@app.route('/clips/<clip_id>', methods=['DELETE'])
@token_required
def delete_clip(current_user, clip_id):
    conn = None
    try:
        conn = get_db_connection()
        row = conn.execute(
            "SELECT * FROM clips WHERE id = ? AND LOWER(user_email) = ?",
            (clip_id, current_user.lower()),
        ).fetchone()
        if not row:
            return jsonify({'error': 'Clip not found'}), 404
        conn.execute("DELETE FROM clips WHERE id = ?", (clip_id,))
        conn.commit()
        for fname in {row['base_filename'], row['rendered_filename']}:
            _, fpath = _resolve_static_clip_path(fname)
            if fpath and os.path.exists(fpath):
                try:
                    os.remove(fpath)
                except OSError:
                    pass
        proj_p = _project_json_path(row['base_filename'])
        if os.path.exists(proj_p):
            try:
                os.remove(proj_p)
            except OSError:
                pass
        return jsonify({'success': True})
    finally:
        if conn:
            conn.close()
        
@app.route('/private-workspace/login', methods=['POST'])
@token_required
@rate_limit(max_calls=5, window_seconds=60)
def private_workspace_login(current_user):
    """Authenticate internal developer access to the Private Workspace using server-side password hash."""
    data = request.get_json(silent=True) or {}
    password = data.get('password') or ''
    if not PRIVATE_WORKSPACE_PASSWORD_HASH and not PRIVATE_WORKSPACE_PASSWORD_ENV:
        return jsonify({'error': 'Private workspace credential is not configured on server.'}), 503
    if not _verify_private_workspace_password(password):
        return jsonify({'error': 'Incorrect private workspace password.'}), 401

    priv_token = jwt.encode(
        {
            'email': current_user,
            'private_workspace': True,
            'token_type': 'private_access',
            'exp': time.time() + PRIVATE_SESSION_EXPIRY,
        },
        app.config['SECRET_KEY'],
        algorithm="HS256",
    )
    resp = jsonify({
        'success': True,
        'authorized': True,
        'private_token': priv_token,
        'expires_in': PRIVATE_SESSION_EXPIRY,
    })
    is_https = request.is_secure or request.headers.get('X-Forwarded-Proto', '').lower() == 'https'
    resp.set_cookie(
        PRIVATE_COOKIE_NAME,
        priv_token,
        max_age=PRIVATE_SESSION_EXPIRY,
        httponly=True,
        samesite='Lax',
        secure=is_https,
    )
    return resp


@app.route('/private-workspace/status', methods=['GET'])
@token_required
def private_workspace_status(current_user):
    return jsonify({'authorized': _is_private_workspace_authorized()})


@app.route('/private-workspace/logout', methods=['POST'])
def private_workspace_logout():
    resp = jsonify({'success': True, 'authorized': False})
    resp.delete_cookie(PRIVATE_COOKIE_NAME)
    return resp


# --- Support Center, User Ratings & Private Support Management ---

ALLOWED_SUPPORT_CATEGORIES = {
    'Report a Bug',
    'Caption Synchronization Issue',
    'Incomplete Captions',
    'Regeneration Problem',
    'Video Upload Problem',
    'Language or Transliteration Issue',
    'Feature Request',
    'General Feedback',
    'Other',
}
ALLOWED_TICKET_STATUSES = {'New', 'In Progress', 'Awaiting Information', 'Resolved', 'Closed'}
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _resolve_support_attachment_path(filename):
    safe_name = os.path.basename((filename or '').strip())
    if not safe_name or safe_name != (filename or '').strip():
        return None, None
    full_path = os.path.abspath(os.path.join(SUPPORT_FOLDER, safe_name))
    root = os.path.abspath(SUPPORT_FOLDER)
    if not full_path.startswith(root + os.sep):
        return None, None
    return safe_name, full_path


def _query_support_records(conn, args):
    q = (args.get('q') or '').strip().lower()
    category = (args.get('category') or '').strip()
    status = (args.get('status') or '').strip()
    date_from = (args.get('date_from') or '').strip()
    date_to = (args.get('date_to') or '').strip()

    where = []
    params = []
    if q:
        like_q = f"%{q}%"
        where.append("(LOWER(ticket_id) LIKE ? OR LOWER(name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(subject) LIKE ?)")
        params.extend([like_q, like_q, like_q, like_q])
    if category and category != 'All':
        where.append("category = ?")
        params.append(category)
    if status and status != 'All':
        where.append("status = ?")
        params.append(status)
    if date_from:
        where.append("substr(created_at, 1, 10) >= ?")
        params.append(date_from[:10])
    if date_to:
        where.append("substr(created_at, 1, 10) <= ?")
        params.append(date_to[:10])

    sql = "SELECT ticket_id, user_email, name, email, category, subject, message, rating, attachment_path, status, internal_notes, created_at, updated_at FROM support_tickets"
    if where:
        sql += " WHERE " + " AND ".join(where)
    sql += " ORDER BY id DESC"

    ticket_rows = conn.execute(sql, tuple(params)).fetchall()
    tickets = [dict(r) for r in ticket_rows]

    r_where = []
    r_params = []
    if q:
        like_q = f"%{q}%"
        r_where.append("(LOWER(feedback_id) LIKE ? OR LOWER(COALESCE(name, '')) LIKE ? OR LOWER(COALESCE(email, '')) LIKE ?)")
        r_params.extend([like_q, like_q, like_q])
    if date_from:
        r_where.append("substr(created_at, 1, 10) >= ?")
        r_params.append(date_from[:10])
    if date_to:
        r_where.append("substr(created_at, 1, 10) <= ?")
        r_params.append(date_to[:10])

    r_sql = "SELECT feedback_id, user_email, name, email, rating, feedback_text, source, created_at FROM platform_ratings"
    if r_where:
        r_sql += " WHERE " + " AND ".join(r_where)
    r_sql += " ORDER BY id DESC"
    ratings = [dict(r) for r in conn.execute(r_sql, tuple(r_params)).fetchall()]

    return tickets, ratings


@app.route('/support/tickets', methods=['POST'])
@token_required
@rate_limit(max_calls=10, window_seconds=60)
def submit_support_ticket(current_user):
    """Create a persistent support ticket / complaint with validation, duplicate protection, and optional attachment."""
    if not _is_runtime_setting_true('support_enabled', True):
        return jsonify({'error': 'Support ticket submissions are temporarily paused by administrator settings.'}), 503
    is_multipart = request.content_type and 'multipart/form-data' in request.content_type.lower()
    data = request.form if is_multipart else (request.get_json(silent=True) or {})

    name = (data.get('name') or '').strip()[:120]
    email = (data.get('email') or '').strip().lower()[:180]
    category = (data.get('category') or '').strip()
    subject = (data.get('subject') or '').strip()[:200]
    message = (data.get('message') or '').strip()[:6000]
    consent_raw = str(data.get('consent') or '').strip().lower()
    consent_ok = consent_raw in ('true', '1', 'yes', 'on')

    if not name or len(name) < 2:
        return jsonify({'error': 'Please enter your full name (at least 2 characters).'}), 400
    if not email or not _EMAIL_RE.match(email):
        return jsonify({'error': 'Please enter a valid email address.'}), 400
    if category not in ALLOWED_SUPPORT_CATEGORIES:
        return jsonify({'error': 'Please select a valid support category.'}), 400
    if not subject or len(subject) < 3:
        return jsonify({'error': 'Please enter a concise subject (at least 3 characters).'}), 400
    if not message or len(message) < 10:
        return jsonify({'error': 'Please describe your issue in detail (at least 10 characters).'}), 400
    if not consent_ok:
        return jsonify({'error': 'Consent is required before submitting your support request.'}), 400

    rating_val = None
    raw_rating = data.get('rating')
    if raw_rating not in (None, '', 'null'):
        try:
            r_int = int(raw_rating)
            if r_int < 1 or r_int > 5:
                return jsonify({'error': 'Rating must be between 1 and 5 stars.'}), 400
            rating_val = r_int
        except (TypeError, ValueError):
            return jsonify({'error': 'Invalid rating value.'}), 400

    # Optional validated screenshot / diagnostic attachment
    saved_attachment_name = None
    saved_attachment_disk_path = None
    if is_multipart and 'attachment' in request.files:
        f = request.files['attachment']
        if f and f.filename:
            ext = os.path.splitext(f.filename)[1].lower().lstrip('.')
            if ext not in ALLOWED_SUPPORT_ATTACHMENT_EXTENSIONS:
                return jsonify({'error': 'Unsupported attachment file type. Allowed: PNG, JPG, WEBP, GIF, PDF, TXT, LOG, JSON, MP4, MOV, WebM.'}), 400
            f.stream.seek(0, os.SEEK_END)
            f_size = f.stream.tell()
            f.stream.seek(0)
            if f_size <= 0:
                return jsonify({'error': 'Attached file is empty.'}), 400
            if f_size > MAX_SUPPORT_ATTACHMENT_BYTES:
                return jsonify({'error': 'Attachment exceeds 15 MB limit.'}), 400
            saved_attachment_name = f"att_{datetime.utcnow().strftime('%Y%m%d%H%M%S')}_{uuid.uuid4().hex[:8]}.{ext}"
            saved_attachment_disk_path = os.path.join(SUPPORT_FOLDER, saved_attachment_name)
            f.save(saved_attachment_disk_path)

    norm_dedup = f"{email}|{category}|{subject.lower()}|{re.sub(r'\\s+', ' ', message.lower())}"
    dedup_hash = hashlib.sha256(norm_dedup.encode('utf-8')).hexdigest()
    now_iso = datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ')
    recent_cutoff = (datetime.utcnow() - timedelta(minutes=10)).strftime('%Y-%m-%dT%H:%M:%SZ')
    ticket_id = f"EH-{datetime.utcnow().strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}"

    conn = None
    try:
        conn = get_db_connection()
        existing = conn.execute(
            "SELECT ticket_id FROM support_tickets WHERE dedup_hash = ? AND created_at >= ? ORDER BY id DESC LIMIT 1",
            (dedup_hash, recent_cutoff),
        ).fetchone()
        if existing:
            if saved_attachment_disk_path and os.path.exists(saved_attachment_disk_path):
                try:
                    os.remove(saved_attachment_disk_path)
                except OSError:
                    pass
            return jsonify({
                'error': f"A duplicate support request was already submitted recently (Ticket {existing['ticket_id']}).",
                'duplicate': True,
                'ticket_id': existing['ticket_id'],
            }), 409

        conn.execute(
            """
            INSERT INTO support_tickets (
                ticket_id, user_email, name, email, category, subject, message,
                rating, attachment_path, status, internal_notes, consent_given,
                dedup_hash, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'New', '', 1, ?, ?, ?)
            """,
            (
                ticket_id,
                current_user,
                name,
                email,
                category,
                subject,
                message,
                rating_val,
                saved_attachment_name,
                dedup_hash,
                now_iso,
                now_iso,
            ),
        )
        conn.commit()
        print(f"🎫 Support ticket created: {ticket_id} ({category})")
        return jsonify({
            'success': True,
            'ticket_id': ticket_id,
            'status': 'New',
            'created_at': now_iso,
        }), 201
    except Exception as exc:
        if conn:
            conn.rollback()
        if saved_attachment_disk_path and os.path.exists(saved_attachment_disk_path):
            try:
                os.remove(saved_attachment_disk_path)
            except OSError:
                pass
        print(f"❌ Failed saving support ticket: {exc}")
        return jsonify({'error': 'Failed to save support request. Please try again.'}), 500
    finally:
        if conn:
            conn.close()


@app.route('/support/ratings', methods=['POST'])
@token_required
@rate_limit(max_calls=15, window_seconds=60)
def submit_platform_rating(current_user):
    """Store standalone 5-star platform rating with optional written feedback without forcing a complaint."""
    if not _is_runtime_setting_true('support_enabled', True):
        return jsonify({'error': 'Feedback ratings are temporarily paused by administrator settings.'}), 503
    data = request.get_json(silent=True) or {}
    try:
        rating_val = int(data.get('rating'))
    except (TypeError, ValueError):
        return jsonify({'error': 'Please choose a rating between 1 and 5 stars.'}), 400
    if rating_val < 1 or rating_val > 5:
        return jsonify({'error': 'Rating must be between 1 and 5 stars.'}), 400

    name = (data.get('name') or '').strip()[:120]
    email = (data.get('email') or current_user or '').strip().lower()[:180]
    feedback_text = (data.get('feedback_text') or '').strip()[:2000]
    source = (data.get('source') or 'support_center').strip()
    if source not in ('welcome_popup', 'support_center'):
        source = 'support_center'

    feedback_id = f"FB-{datetime.utcnow().strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}"
    now_iso = datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ')

    conn = None
    try:
        conn = get_db_connection()
        conn.execute(
            """
            INSERT INTO platform_ratings (feedback_id, user_email, name, email, rating, feedback_text, source, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (feedback_id, current_user, name, email, rating_val, feedback_text, source, now_iso),
        )
        conn.commit()
        return jsonify({
            'success': True,
            'feedback_id': feedback_id,
            'rating': rating_val,
            'created_at': now_iso,
        }), 201
    except Exception as exc:
        if conn:
            conn.rollback()
        print(f"❌ Failed saving rating: {exc}")
        return jsonify({'error': 'Could not submit rating. Please try again.'}), 500
    finally:
        if conn:
            conn.close()


@app.route('/support/admin/tickets', methods=['GET'])
@token_required
@private_workspace_required
def admin_list_support_tickets(current_user):
    """Private admin endpoint returning filtered support tickets, standalone ratings & summary metrics."""
    conn = None
    try:
        conn = get_db_connection()
        tickets, ratings = _query_support_records(conn, request.args)
        all_ratings = [t['rating'] for t in tickets if t.get('rating')] + [r['rating'] for r in ratings if r.get('rating')]
        avg_rating = round(sum(all_ratings) / len(all_ratings), 2) if all_ratings else None
        status_counts = Counter(t.get('status', 'New') for t in tickets)
        return jsonify({
            'success': True,
            'tickets': tickets,
            'ratings': ratings,
            'summary': {
                'total_tickets': len(tickets),
                'total_ratings': len(all_ratings),
                'avg_rating': avg_rating,
                'status_counts': dict(status_counts),
            },
        })
    except Exception as exc:
        print(f"❌ Admin support list error: {exc}")
        return jsonify({'error': 'Failed to load support submissions'}), 500
    finally:
        if conn:
            conn.close()


@app.route('/support/admin/tickets/<ticket_id>', methods=['PATCH'])
@token_required
@private_workspace_required
def admin_update_support_ticket(current_user, ticket_id):
    """Private admin endpoint to update ticket status and internal notes."""
    data = request.get_json(silent=True) or {}
    new_status = data.get('status')
    new_notes = data.get('internal_notes')

    if new_status is not None and new_status not in ALLOWED_TICKET_STATUSES:
        return jsonify({'error': 'Invalid status value.'}), 400

    now_iso = datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ')
    conn = None
    try:
        conn = get_db_connection()
        row = conn.execute("SELECT ticket_id, status, internal_notes FROM support_tickets WHERE ticket_id = ?", (ticket_id,)).fetchone()
        if not row:
            return jsonify({'error': 'Ticket not found'}), 404

        final_status = new_status if new_status is not None else row['status']
        final_notes = (str(new_notes)[:4000] if new_notes is not None else row['internal_notes'])

        conn.execute(
            "UPDATE support_tickets SET status = ?, internal_notes = ?, updated_at = ? WHERE ticket_id = ?",
            (final_status, final_notes, now_iso, ticket_id),
        )
        conn.commit()
        updated = conn.execute(
            "SELECT ticket_id, user_email, name, email, category, subject, message, rating, attachment_path, status, internal_notes, created_at, updated_at FROM support_tickets WHERE ticket_id = ?",
            (ticket_id,),
        ).fetchone()
        return jsonify({'success': True, 'ticket': dict(updated)})
    except Exception as exc:
        if conn:
            conn.rollback()
        print(f"❌ Admin update ticket error: {exc}")
        return jsonify({'error': 'Failed to update ticket'}), 500
    finally:
        if conn:
            conn.close()


@app.route('/support/admin/attachment/<path:filename>', methods=['GET'])
@token_required
@private_workspace_required
def admin_download_support_attachment(current_user, filename):
    """Private admin endpoint to securely download/view a support ticket attachment."""
    safe_name, full_path = _resolve_support_attachment_path(filename)
    if not safe_name or not os.path.exists(full_path):
        return jsonify({'error': 'Attachment not found'}), 404
    return send_from_directory(SUPPORT_FOLDER, safe_name, as_attachment=True, download_name=safe_name)


@app.route('/support/admin/export', methods=['GET'])
@token_required
@private_workspace_required
def admin_export_support_tickets(current_user):
    """Export filtered support tickets and user ratings as Excel (.xlsx) or CSV (.csv)."""
    fmt = (request.args.get('format') or 'csv').strip().lower()
    if fmt not in ('csv', 'xlsx'):
        return jsonify({'error': 'Format must be csv or xlsx'}), 400

    conn = None
    try:
        conn = get_db_connection()
        tickets, ratings = _query_support_records(conn, request.args)
    finally:
        if conn:
            conn.close()

    stamp = datetime.utcnow().strftime('%Y%m%d_%H%M%S')
    if fmt == 'xlsx':
        xlsx_bytes = build_support_xlsx_bytes(tickets, ratings)
        return app.response_class(
            xlsx_bytes,
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            headers={
                'Content-Disposition': f'attachment; filename=editorshall_support_{stamp}.xlsx',
                'Cache-Control': 'no-store',
            },
        )

    sio = io.StringIO()
    writer = csv.writer(sio)
    writer.writerow([
        'Ticket ID', 'Name', 'Email', 'Category', 'Subject', 'Message',
        'Rating', 'Attachment', 'Status', 'Internal Notes', 'Created At', 'Updated At',
    ])
    for t in tickets:
        def _safe_csv_cell(v):
            s = '' if v is None else str(v)
            return ("'" + s) if (s and s[0] in ('=', '+', '-', '@')) else s

        writer.writerow([
            _safe_csv_cell(t.get('ticket_id')),
            _safe_csv_cell(t.get('name')),
            _safe_csv_cell(t.get('email')),
            _safe_csv_cell(t.get('category')),
            _safe_csv_cell(t.get('subject')),
            _safe_csv_cell(t.get('message')),
            t.get('rating') if t.get('rating') is not None else '',
            _safe_csv_cell(t.get('attachment_path')),
            _safe_csv_cell(t.get('status')),
            _safe_csv_cell(t.get('internal_notes')),
            _safe_csv_cell(t.get('created_at')),
            _safe_csv_cell(t.get('updated_at')),
        ])

    csv_bytes = ('\ufeff' + sio.getvalue()).encode('utf-8')
    return app.response_class(
        csv_bytes,
        mimetype='text/csv; charset=utf-8',
        headers={
            'Content-Disposition': f'attachment; filename=editorshall_support_{stamp}.csv',
            'Cache-Control': 'no-store',
        },
    )


ALLOWED_WAITLIST_STATUSES = {'Waiting', 'Contacted', 'Invited', 'Converted', 'Archived'}
_WAITLIST_FORBIDDEN_PAYMENT_KEYS = {
    'card_number', 'card', 'cvv', 'cvc', 'expiry', 'exp_month', 'exp_year',
    'payment_method', 'stripe_token', 'billing_address', 'bank_account',
}


def _query_waitlist_records(conn, args):
    clauses = []
    params = []

    q = (args.get('q') or '').strip()
    if q:
        like = f"%{q}%"
        clauses.append("(waitlist_id LIKE ? OR LOWER(email) LIKE LOWER(?) OR LOWER(name) LIKE LOWER(?) OR LOWER(requested_features) LIKE LOWER(?) OR LOWER(feature_notes) LIKE LOWER(?))")
        params.extend([like, like, like, like, like])

    status = (args.get('status') or '').strip()
    if status and status != 'All':
        clauses.append("status = ?")
        params.append(status)

    date_from = (args.get('date_from') or '').strip()
    if date_from:
        clauses.append("created_at >= ?")
        params.append(f"{date_from}T00:00:00Z")

    date_to = (args.get('date_to') or '').strip()
    if date_to:
        clauses.append("created_at <= ?")
        params.append(f"{date_to}T23:59:59Z")

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = conn.execute(
        f"""
        SELECT waitlist_id, user_id, email, name, requested_features, feature_notes,
               source, consent_given, status, admin_notes, created_at, updated_at
        FROM pro_waitlist {where_sql}
        ORDER BY created_at DESC
        """,
        tuple(params),
    ).fetchall()

    entries = []
    for r in rows:
        item = dict(r)
        try:
            item['requested_features'] = json.loads(item.get('requested_features') or '[]')
        except Exception:
            item['requested_features'] = []
        item['consent_given'] = bool(item.get('consent_given', 1))
        entries.append(item)
    return entries


@app.route('/waitlist/pro/status', methods=['GET'])
@token_required
def pro_waitlist_status(current_user):
    """Return only the authenticated user's own Pro waitlist status."""
    conn = None
    try:
        conn = get_db_connection()
        user_row = _resolve_authenticated_user(conn, current_user)
        if not user_row:
            return jsonify({'error': 'Account not found'}), 404
        row = conn.execute(
            """
            SELECT waitlist_id, user_id, email, name, requested_features, feature_notes,
                   source, consent_given, status, created_at, updated_at
            FROM pro_waitlist
            WHERE user_id = ? OR LOWER(TRIM(email)) = ?
            LIMIT 1
            """,
            (user_row['user_id'] or '', user_row['email'].lower()),
        ).fetchone()
        if not row:
            return jsonify({'registered': False, 'entry': None})
        entry = dict(row)
        try:
            entry['requested_features'] = json.loads(entry.get('requested_features') or '[]')
        except Exception:
            entry['requested_features'] = []
        entry['consent_given'] = bool(entry.get('consent_given', 1))
        return jsonify({'registered': True, 'entry': entry})
    finally:
        if conn:
            conn.close()


@app.route('/waitlist/pro', methods=['POST'])
@token_required
@rate_limit(max_calls=10, window_seconds=60)
def join_pro_waitlist(current_user):
    """Register authenticated user's interest in upcoming Pro plans (never processes payments)."""
    if not _is_runtime_setting_true('waitlist_enabled', True):
        return jsonify({'error': 'Pro waitlist registration is temporarily paused by administrator settings.'}), 503
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({'error': 'Invalid request payload'}), 400

    # Reject any accidental or injected payment/card fields
    if any(k.lower() in _WAITLIST_FORBIDDEN_PAYMENT_KEYS for k in data.keys()):
        return jsonify({'error': 'Payment collection is not active during Pro waitlist registration.'}), 400

    consent_raw = str(data.get('consent') if data.get('consent') is not None else '').strip().lower()
    if consent_raw not in ('true', '1', 'yes', 'on'):
        return jsonify({'error': 'Explicit consent is required to register your waitlist interest.'}), 400

    raw_features = data.get('requested_features') or []
    if not isinstance(raw_features, list):
        return jsonify({'error': 'requested_features must be a list of feature preferences'}), 400
    clean_features = []
    for item in raw_features[:10]:
        s = str(item or '').strip()[:60]
        if s and s not in clean_features:
            clean_features.append(s)

    feature_notes = (data.get('feature_notes') or '').strip()[:1000]
    source = (data.get('source') or 'account_modal').strip().lower()
    if source not in ('account_modal', 'pricing_section', 'captions_studio', 'homepage', 'direct'):
        source = 'account_modal'

    conn = None
    try:
        conn = get_db_connection()
        conn.execute("BEGIN IMMEDIATE")
        user_row = _resolve_authenticated_user(conn, current_user)
        if not user_row:
            conn.rollback()
            return jsonify({'error': 'Authenticated account not found'}), 404

        auth_email = user_row['email'].strip().lower()
        auth_uid = user_row['user_id'] or ''
        supplied_name = (data.get('name') if data.get('name') is not None else (user_row['full_name'] or '')).strip()[:120]

        existing = conn.execute(
            "SELECT waitlist_id, status, created_at FROM pro_waitlist WHERE user_id = ? OR LOWER(TRIM(email)) = ? LIMIT 1",
            (auth_uid, auth_email),
        ).fetchone()
        if existing:
            conn.rollback()
            return jsonify({
                'error': f"You are already registered on the Pro waitlist ({existing['waitlist_id']}).",
                'already_registered': True,
                'waitlist_id': existing['waitlist_id'],
                'status': existing['status'],
            }), 409

        waitlist_id = f"WL-{datetime.utcnow().strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}"
        now_iso = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
        conn.execute(
            """
            INSERT INTO pro_waitlist (
                waitlist_id, user_id, email, name, requested_features, feature_notes,
                source, consent_given, status, admin_notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'Waiting', '', ?, ?)
            """,
            (
                waitlist_id,
                auth_uid,
                auth_email,
                supplied_name,
                json.dumps(clean_features, ensure_ascii=False),
                feature_notes,
                source,
                now_iso,
                now_iso,
            ),
        )
        conn.commit()
        return jsonify({
            'success': True,
            'message': "Thank you! We've added your interest to our Pro launch waitlist.",
            'entry': {
                'waitlist_id': waitlist_id,
                'user_id': auth_uid,
                'email': auth_email,
                'name': supplied_name,
                'requested_features': clean_features,
                'feature_notes': feature_notes,
                'source': source,
                'consent_given': True,
                'status': 'Waiting',
                'created_at': now_iso,
            },
        }), 201
    except sqlite3.IntegrityError:
        if conn:
            conn.rollback()
        return jsonify({'error': 'You are already registered on the Pro waitlist.', 'already_registered': True}), 409
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'error': f'Failed to register waitlist interest: {str(exc)}'}), 500
    finally:
        if conn:
            conn.close()


@app.route('/support/admin/waitlist', methods=['GET'])
@token_required
@private_workspace_required
def admin_list_waitlist(current_user):
    """Private admin endpoint to inspect, search, and filter Pro waitlist entries."""
    conn = None
    try:
        conn = get_db_connection()
        entries = _query_waitlist_records(conn, request.args)
        status_counts = Counter(e.get('status', 'Waiting') for e in entries)
        return jsonify({
            'success': True,
            'entries': entries,
            'summary': {
                'total': len(entries),
                'status_counts': dict(status_counts),
            },
        })
    finally:
        if conn:
            conn.close()


@app.route('/support/admin/waitlist/<waitlist_id>', methods=['PATCH'])
@token_required
@private_workspace_required
def admin_update_waitlist_entry(current_user, waitlist_id):
    """Private admin endpoint to update Pro waitlist entry status or admin notes."""
    data = request.get_json(silent=True) or {}
    new_status = data.get('status')
    new_notes = data.get('admin_notes')
    if new_status is not None and new_status not in ALLOWED_WAITLIST_STATUSES:
        return jsonify({'error': 'Invalid waitlist status value.'}), 400

    now_iso = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    conn = None
    try:
        conn = get_db_connection()
        row = conn.execute(
            "SELECT waitlist_id, status, admin_notes FROM pro_waitlist WHERE waitlist_id = ?",
            (waitlist_id,),
        ).fetchone()
        if not row:
            return jsonify({'error': 'Waitlist record not found'}), 404

        final_status = new_status if new_status is not None else row['status']
        final_notes = (str(new_notes)[:4000] if new_notes is not None else row['admin_notes'])
        conn.execute(
            "UPDATE pro_waitlist SET status = ?, admin_notes = ?, updated_at = ? WHERE waitlist_id = ?",
            (final_status, final_notes, now_iso, waitlist_id),
        )
        conn.commit()
        updated = conn.execute(
            """
            SELECT waitlist_id, user_id, email, name, requested_features, feature_notes,
                   source, consent_given, status, admin_notes, created_at, updated_at
            FROM pro_waitlist WHERE waitlist_id = ?
            """,
            (waitlist_id,),
        ).fetchone()
        entry = dict(updated)
        try:
            entry['requested_features'] = json.loads(entry.get('requested_features') or '[]')
        except Exception:
            entry['requested_features'] = []
        entry['consent_given'] = bool(entry.get('consent_given', 1))
        return jsonify({'success': True, 'entry': entry})
    finally:
        if conn:
            conn.close()


@app.route('/support/admin/waitlist/export', methods=['GET'])
@token_required
@private_workspace_required
def admin_export_waitlist(current_user):
    """Export filtered Pro waitlist registrations as Excel (.xlsx) or CSV (.csv)."""
    fmt = (request.args.get('format') or 'csv').strip().lower()
    if fmt not in ('csv', 'xlsx'):
        return jsonify({'error': 'Format must be csv or xlsx'}), 400

    conn = None
    try:
        conn = get_db_connection()
        entries = _query_waitlist_records(conn, request.args)
    finally:
        if conn:
            conn.close()

    stamp = datetime.utcnow().strftime('%Y%m%d_%H%M%S')
    if fmt == 'xlsx':
        xlsx_bytes = build_waitlist_xlsx_bytes(entries)
        return app.response_class(
            xlsx_bytes,
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            headers={
                'Content-Disposition': f'attachment; filename=editorshall_pro_waitlist_{stamp}.xlsx',
                'Cache-Control': 'no-store',
            },
        )

    sio = io.StringIO()
    writer = csv.writer(sio)
    writer.writerow([
        'Waitlist ID', 'User ID', 'Email', 'Name', 'Requested Features',
        'Feature Notes', 'Source', 'Consent Given', 'Status', 'Admin Notes', 'Created At', 'Updated At',
    ])
    for w in entries:
        def _safe_csv_cell(v):
            s = '' if v is None else str(v)
            return ("'" + s) if (s and s[0] in ('=', '+', '-', '@')) else s

        feats_str = ', '.join(str(x) for x in (w.get('requested_features') or []))
        writer.writerow([
            _safe_csv_cell(w.get('waitlist_id')),
            _safe_csv_cell(w.get('user_id')),
            _safe_csv_cell(w.get('email')),
            _safe_csv_cell(w.get('name')),
            _safe_csv_cell(feats_str),
            _safe_csv_cell(w.get('feature_notes')),
            _safe_csv_cell(w.get('source')),
            'Yes' if w.get('consent_given', True) else 'No',
            _safe_csv_cell(w.get('status')),
            _safe_csv_cell(w.get('admin_notes')),
            _safe_csv_cell(w.get('created_at')),
            _safe_csv_cell(w.get('updated_at')),
        ])

    csv_bytes = ('\ufeff' + sio.getvalue()).encode('utf-8')
    return app.response_class(
        csv_bytes,
        mimetype='text/csv; charset=utf-8',
        headers={
            'Content-Disposition': f'attachment; filename=editorshall_pro_waitlist_{stamp}.csv',
            'Cache-Control': 'no-store',
        },
    )


# --- Complete Private Administrator Dashboard APIs (@token_required + @private_workspace_required) ---

_ADMIN_ALLOWED_DB_TABLES = (
    'users',
    'video_jobs',
    'quota_reservations',
    'captions_assets',
    'support_tickets',
    'platform_ratings',
    'pro_waitlist',
    'revoked_tokens',
    'upload_locks',
    'password_resets',
    'email_verifications',
    'app_settings',
)


def _dir_size_bytes(folder_path: str) -> tuple:
    total_b = 0
    file_cnt = 0
    try:
        if os.path.isdir(folder_path):
            for entry in os.scandir(folder_path):
                if entry.is_file():
                    file_cnt += 1
                    try:
                        total_b += entry.stat().st_size
                    except OSError:
                        pass
    except OSError:
        pass
    return total_b, file_cnt


def _utc_str_to_ist_date(raw_ts: str) -> str:
    if not raw_ts:
        return ''
    try:
        return _parse_utc_timestamp(raw_ts).astimezone(IST_TZ).date().isoformat()
    except Exception:
        return str(raw_ts)[:10]


@app.route('/admin/overview', methods=['GET'])
@token_required
@private_workspace_required
def admin_dashboard_overview(current_user):
    """Aggregate live platform KPIs strictly from SQLite without secrets or mocks."""
    conn = None
    try:
        conn = get_db_connection()
        today_ist = datetime.now(timezone.utc).astimezone(IST_TZ).date().isoformat()

        users_rows = conn.execute(
            "SELECT user_id, account_status, email_verified, created_at, last_activity_at, plan FROM users"
        ).fetchall()
        total_users = len(users_rows)
        new_today = sum(1 for u in users_rows if _utc_str_to_ist_date(u['created_at']) == today_ist)
        active_today = sum(1 for u in users_rows if _utc_str_to_ist_date(u['last_activity_at']) == today_ist)
        suspended_users = sum(1 for u in users_rows if (u['account_status'] or 'Active').strip().lower() == 'suspended')
        verified_users = sum(1 for u in users_rows if bool(u['email_verified']))

        jobs_rows = conn.execute(
            "SELECT status, created_at, processing_duration_sec FROM video_jobs"
        ).fetchall()
        total_jobs = len(jobs_rows)
        jobs_today = sum(1 for j in jobs_rows if _utc_str_to_ist_date(j['created_at']) == today_ist)
        completed_jobs = sum(1 for j in jobs_rows if j['status'] == 'completed')
        failed_jobs = sum(1 for j in jobs_rows if j['status'] == 'failed')
        cancelled_jobs = sum(1 for j in jobs_rows if j['status'] == 'cancelled')
        processing_jobs = sum(1 for j in jobs_rows if j['status'] in ('queued', 'processing'))
        durations = [float(j['processing_duration_sec']) for j in jobs_rows if j['processing_duration_sec'] is not None]
        avg_proc_sec = round(sum(durations) / len(durations), 2) if durations else None

        tickets_rows = conn.execute("SELECT status, rating FROM support_tickets").fetchall()
        total_tickets = len(tickets_rows)
        unresolved_tickets = sum(1 for t in tickets_rows if (t['status'] or 'New') not in ('Resolved', 'Closed'))

        ratings_rows = conn.execute("SELECT rating FROM platform_ratings").fetchall()
        all_ratings = [int(t['rating']) for t in tickets_rows if t['rating'] is not None] + [
            int(r['rating']) for r in ratings_rows if r['rating'] is not None
        ]
        avg_rating = round(sum(all_ratings) / len(all_ratings), 2) if all_ratings else None

        waitlist_rows = conn.execute("SELECT status FROM pro_waitlist").fetchall()
        total_waitlist = len(waitlist_rows)
        waiting_waitlist = sum(1 for w in waitlist_rows if (w['status'] or 'Waiting') == 'Waiting')

        return jsonify({
            'success': True,
            'today_ist': today_ist,
            'overview': {
                'total_users': total_users,
                'new_registrations_today': new_today,
                'active_users_today': active_today,
                'suspended_users': suspended_users,
                'verified_users': verified_users,
                'total_jobs': total_jobs,
                'jobs_today': jobs_today,
                'completed_jobs': completed_jobs,
                'failed_jobs': failed_jobs,
                'cancelled_jobs': cancelled_jobs,
                'processing_jobs': processing_jobs,
                'avg_processing_duration_sec': avg_proc_sec,
                'total_support_tickets': total_tickets,
                'unresolved_support_tickets': unresolved_tickets,
                'total_waitlist': total_waitlist,
                'waiting_waitlist': waiting_waitlist,
                'total_ratings': len(all_ratings),
                'avg_user_rating': avg_rating,
            },
        })
    finally:
        if conn:
            conn.close()


@app.route('/admin/analytics', methods=['GET'])
@token_required
@private_workspace_required
def admin_dashboard_analytics(current_user):
    """Return real time-series trends and breakdowns over configurable date windows."""
    try:
        days = max(1, min(90, int(request.args.get('days') or 14)))
    except ValueError:
        days = 14
    date_from = (request.args.get('date_from') or '').strip()
    date_to = (request.args.get('date_to') or '').strip()

    now_ist_date = datetime.now(timezone.utc).astimezone(IST_TZ).date()
    if date_from and date_to:
        try:
            d_start = datetime.strptime(date_from, '%Y-%m-%d').date()
            d_end = datetime.strptime(date_to, '%Y-%m-%d').date()
            if d_end < d_start:
                d_start, d_end = d_end, d_start
            span = min(90, (d_end - d_start).days + 1)
            day_keys = [(d_end - timedelta(days=i)).isoformat() for i in range(span - 1, -1, -1)]
        except ValueError:
            day_keys = [(now_ist_date - timedelta(days=i)).isoformat() for i in range(days - 1, -1, -1)]
    else:
        day_keys = [(now_ist_date - timedelta(days=i)).isoformat() for i in range(days - 1, -1, -1)]

    conn = None
    try:
        conn = get_db_connection()
        reg_by_day = Counter()
        plan_counts = Counter()
        for u in conn.execute("SELECT created_at, plan FROM users").fetchall():
            dk = _utc_str_to_ist_date(u['created_at'])
            if dk:
                reg_by_day[dk] += 1
            plan_counts[(u['plan'] or 'free').lower()] += 1

        gen_by_day = {k: {'date': k, 'completed': 0, 'failed': 0, 'cancelled': 0, 'total': 0} for k in day_keys}
        for j in conn.execute("SELECT status, created_at FROM video_jobs").fetchall():
            dk = _utc_str_to_ist_date(j['created_at'])
            if dk in gen_by_day:
                gen_by_day[dk]['total'] += 1
                st = j['status']
                if st in ('completed', 'failed', 'cancelled'):
                    gen_by_day[dk][st] += 1

        wl_by_day = Counter()
        for w in conn.execute("SELECT created_at FROM pro_waitlist").fetchall():
            dk = _utc_str_to_ist_date(w['created_at'])
            if dk:
                wl_by_day[dk] += 1

        ticket_by_day = Counter()
        cat_counts = Counter()
        rating_dist = Counter()
        for t in conn.execute("SELECT created_at, category, rating FROM support_tickets").fetchall():
            dk = _utc_str_to_ist_date(t['created_at'])
            if dk:
                ticket_by_day[dk] += 1
            if t['category']:
                cat_counts[t['category']] += 1
            if t['rating'] is not None:
                rating_dist[int(t['rating'])] += 1
        for r in conn.execute("SELECT rating FROM platform_ratings").fetchall():
            if r['rating'] is not None:
                rating_dist[int(r['rating'])] += 1

        top_users = [
            dict(r)
            for r in conn.execute(
                """
                SELECT user_id, email, full_name, plan, account_status, COALESCE(clips_generated, 0) AS clips_generated, last_activity_at
                FROM users
                ORDER BY COALESCE(clips_generated, 0) DESC, id ASC
                LIMIT 10
                """
            ).fetchall()
        ]

        return jsonify({
            'success': True,
            'daily_registrations': [{'date': k, 'count': reg_by_day[k]} for k in day_keys],
            'daily_generations': [gen_by_day[k] for k in day_keys],
            'daily_waitlist': [{'date': k, 'count': wl_by_day[k]} for k in day_keys],
            'daily_tickets': [{'date': k, 'count': ticket_by_day[k]} for k in day_keys],
            'rating_distribution': [{'rating': star, 'count': rating_dist[star]} for star in range(1, 6)],
            'plan_breakdown': dict(plan_counts),
            'ticket_category_breakdown': dict(cat_counts),
            'top_active_users': top_users,
        })
    finally:
        if conn:
            conn.close()


@app.route('/admin/users', methods=['GET'])
@token_required
@private_workspace_required
def admin_list_users(current_user):
    """List registered accounts with search/filter and live IST daily quota calculations (never exposes hashes)."""
    q = (request.args.get('q') or '').strip().lower()
    status_filter = (request.args.get('status') or 'All').strip()
    plan_filter = (request.args.get('plan') or 'All').strip().lower()
    verified_filter = (request.args.get('verified') or 'All').strip().lower()

    conn = None
    try:
        conn = get_db_connection()
        rows = conn.execute(
            """
            SELECT id, user_id, email, full_name, plan, COALESCE(clips_generated, 0) AS clips_generated,
                   COALESCE(account_status, 'Active') AS account_status,
                   COALESCE(email_verified, 0) AS email_verified,
                   email_verified_at, created_at, last_login_at, last_activity_at
            FROM users
            ORDER BY id DESC
            """
        ).fetchall()

        users_out = []
        for r in rows:
            email_val = r['email'] or ''
            uid_val = r['user_id'] or ''
            fname_val = r['full_name'] or ''
            acct_st = (r['account_status'] or 'Active').strip()
            plan_val = (r['plan'] or 'free').strip().lower()
            is_ver = bool(r['email_verified'])

            if q and not (q in email_val.lower() or q in uid_val.lower() or q in fname_val.lower()):
                continue
            if status_filter != 'All' and acct_st.lower() != status_filter.lower():
                continue
            if plan_filter != 'all' and plan_val != plan_filter:
                continue
            if verified_filter == 'verified' and not is_ver:
                continue
            if verified_filter == 'unverified' and is_ver:
                continue

            quota = _compute_user_daily_quota(conn, email_val)
            users_out.append({
                'user_id': uid_val,
                'email': email_val,
                'full_name': fname_val,
                'account_status': acct_st,
                'email_verified': is_ver,
                'email_verified_at': r['email_verified_at'],
                'plan': plan_val,
                'lifetime_generations': int(r['clips_generated'] or 0),
                'day_number': quota['day_number'],
                'daily_limit': quota['daily_limit'],
                'daily_used': quota['daily_used'],
                'daily_remaining': quota['daily_remaining'],
                'created_at': r['created_at'],
                'last_login_at': r['last_login_at'],
                'last_activity_at': r['last_activity_at'],
            })

        return jsonify({
            'success': True,
            'users': users_out,
            'total': len(users_out),
        })
    finally:
        if conn:
            conn.close()


@app.route('/admin/users/<user_id>', methods=['PATCH'])
@token_required
@private_workspace_required
def admin_update_user(current_user, user_id):
    """Update a user's account_status ('Active'/'Suspended') or plan cleanly via admin controls."""
    data = request.get_json(silent=True) or {}
    new_status = data.get('account_status')
    new_plan = data.get('plan')

    if new_status is not None:
        norm_st = str(new_status).strip().capitalize()
        if norm_st not in ('Active', 'Suspended'):
            return jsonify({'error': "account_status must be 'Active' or 'Suspended'"}), 400
        new_status = norm_st
    if new_plan is not None:
        norm_pl = str(new_plan).strip().lower()
        if norm_pl not in ('free', 'pro'):
            return jsonify({'error': "plan must be 'free' or 'pro'"}), 400
        new_plan = norm_pl

    conn = None
    try:
        conn = get_db_connection()
        row = conn.execute(
            "SELECT id, user_id, email, account_status, plan FROM users WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        if not row:
            return jsonify({'error': 'User not found'}), 404

        final_st = new_status if new_status is not None else (row['account_status'] or 'Active')
        final_pl = new_plan if new_plan is not None else (row['plan'] or 'free')
        conn.execute(
            "UPDATE users SET account_status = ?, plan = ? WHERE id = ?",
            (final_st, final_pl, row['id']),
        )
        conn.commit()
        updated = conn.execute(
            """
            SELECT user_id, email, full_name, plan, COALESCE(clips_generated, 0) AS clips_generated,
                   account_status, COALESCE(email_verified, 0) AS email_verified,
                   created_at, last_login_at, last_activity_at
            FROM users WHERE id = ?
            """,
            (row['id'],),
        ).fetchone()
        quota = _compute_user_daily_quota(conn, updated['email'])
        return jsonify({
            'success': True,
            'user': {
                **dict(updated),
                'email_verified': bool(updated['email_verified']),
                'lifetime_generations': updated['clips_generated'],
                'daily_limit': quota['daily_limit'],
                'daily_used': quota['daily_used'],
                'daily_remaining': quota['daily_remaining'],
                'day_number': quota['day_number'],
            },
        })
    finally:
        if conn:
            conn.close()


@app.route('/admin/jobs', methods=['GET'])
@token_required
@private_workspace_required
def admin_list_jobs(current_user):
    """List video generation jobs with status/search/date filters."""
    q = (request.args.get('q') or '').strip()
    status = (request.args.get('status') or 'All').strip().lower()
    date_from = (request.args.get('date_from') or '').strip()
    date_to = (request.args.get('date_to') or '').strip()

    clauses = []
    params = []
    if q:
        like = f"%{q}%"
        clauses.append("(job_id LIKE ? OR LOWER(user_email) LIKE LOWER(?) OR LOWER(user_id) LIKE LOWER(?) OR LOWER(source_filename) LIKE LOWER(?))")
        params.extend([like, like, like, like])
    if status and status != 'all':
        clauses.append("LOWER(status) = ?")
        params.append(status)
    if date_from:
        clauses.append("created_at >= ?")
        params.append(f"{date_from}T00:00:00Z")
    if date_to:
        clauses.append("created_at <= ?")
        params.append(f"{date_to}T23:59:59Z")

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    conn = None
    try:
        conn = get_db_connection()
        rows = conn.execute(
            f"""
            SELECT job_id, user_id, user_email, source_filename, video_duration, file_size,
                   status, progress, stage, stage_label, error_message, idempotency_key,
                   worker_pid, created_at, started_at, completed_at, processing_duration_sec
            FROM video_jobs {where_sql}
            ORDER BY created_at DESC
            LIMIT 250
            """,
            tuple(params),
        ).fetchall()
        jobs = [dict(r) for r in rows]
        status_counts = Counter(j['status'] for j in jobs)
        return jsonify({
            'success': True,
            'jobs': jobs,
            'summary': {
                'total': len(jobs),
                'status_counts': dict(status_counts),
            },
        })
    finally:
        if conn:
            conn.close()


@app.route('/admin/jobs/<job_id>/recover', methods=['POST'])
@token_required
@private_workspace_required
def admin_recover_stuck_job(current_user, job_id):
    """Safely mark an interrupted/stuck processing job as failed and release its quota reservation."""
    ok = _finalize_video_job_and_quota(
        job_id,
        status='failed',
        progress=100,
        stage='failed',
        stage_label='Recovered by administrator',
        error_message='Marked failed and released by administrator.',
    )
    if not ok:
        return jsonify({'error': 'Job not found or could not be recovered'}), 404
    _update_job(
        job_id,
        status='failed',
        progress=100,
        stage='failed',
        stage_label='Recovered by administrator',
        error='Marked failed and released by administrator.',
    )
    return jsonify({'success': True, 'job_id': job_id, 'status': 'failed'})


@app.route('/admin/quotas', methods=['GET'])
@token_required
@private_workspace_required
def admin_quotas_ledger(current_user):
    """Return today's IST quota summary per account and recent reservation ledger."""
    conn = None
    try:
        conn = get_db_connection()
        users_rows = conn.execute(
            "SELECT user_id, email, plan, account_status, created_at, COALESCE(clips_generated, 0) AS clips_generated FROM users ORDER BY id DESC"
        ).fetchall()
        user_quotas = []
        for u in users_rows:
            q = _compute_user_daily_quota(conn, u['email'])
            user_quotas.append({
                'user_id': u['user_id'],
                'email': u['email'],
                'account_status': u['account_status'] or 'Active',
                **q,
            })

        reservations = [
            dict(r)
            for r in conn.execute(
                """
                SELECT reservation_id, job_id, user_email, quota_date_ist, status, created_at, updated_at
                FROM quota_reservations
                ORDER BY id DESC
                LIMIT 100
                """
            ).fetchall()
        ]
        return jsonify({
            'success': True,
            'today_ist': datetime.now(timezone.utc).astimezone(IST_TZ).date().isoformat(),
            'user_quotas': user_quotas,
            'reservations': reservations,
        })
    finally:
        if conn:
            conn.close()


@app.route('/admin/database', methods=['GET'])
@token_required
@private_workspace_required
def admin_database_stats(current_user):
    """Return non-sensitive SQLite table row counts and local storage usage."""
    conn = None
    try:
        conn = get_db_connection()
        journal_mode = conn.execute("PRAGMA journal_mode").fetchone()[0]
        table_counts = {}
        for tbl in _ADMIN_ALLOWED_DB_TABLES:
            table_counts[tbl] = int(conn.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0])

        db_bytes = os.path.getsize(DB_PATH) if os.path.exists(DB_PATH) else 0
        wal_path = f"{DB_PATH}-wal"
        wal_bytes = os.path.getsize(wal_path) if os.path.exists(wal_path) else 0

        cap_b, cap_cnt = _dir_size_bytes(CAPTIONS_FOLDER)
        up_b, up_cnt = _dir_size_bytes(UPLOAD_FOLDER)
        sup_b, sup_cnt = _dir_size_bytes(SUPPORT_FOLDER)

        return jsonify({
            'success': True,
            'database': {
                'path_basename': os.path.basename(DB_PATH),
                'journal_mode': journal_mode,
                'db_size_bytes': db_bytes,
                'wal_size_bytes': wal_bytes,
                'table_counts': table_counts,
            },
            'storage': {
                'captions_tool': {'files': cap_cnt, 'bytes': cap_b},
                'uploads': {'files': up_cnt, 'bytes': up_b},
                'support_attachments': {'files': sup_cnt, 'bytes': sup_b},
            },
        })
    finally:
        if conn:
            conn.close()


_LOCKED_POLICY_SETTINGS = {
    'max_upload_duration_sec',
    'free_day_odd_quota',
    'free_day_even_quota',
}

_ADMIN_EDITABLE_SETTING_VALIDATORS = {
    'allow_cloud_asr': lambda v: 'true' if str(v).strip().lower() in ('true', '1', 'yes') else 'false',
    'waitlist_enabled': lambda v: 'true' if str(v).strip().lower() in ('true', '1', 'yes') else 'false',
    'support_enabled': lambda v: 'true' if str(v).strip().lower() in ('true', '1', 'yes') else 'false',
    'job_timeout_sec': lambda v: str(int(max(60, min(1800, int(v))))),
}


@app.route('/admin/database/cleanup', methods=['POST'])
@token_required
@private_workspace_required
def admin_database_cleanup(current_user):
    """Safely prune ONLY expired tokens, locks, old OTPs, and recover stalled orphan jobs / abandoned temps."""
    purged = _run_maintenance_sweep(temp_ttl_sec=3600, orphan_age_sec=600)
    return jsonify({'success': True, 'purged': purged})


@app.route('/admin/system-health', methods=['GET'])
@token_required
@private_workspace_required
def admin_system_health(current_user):
    """Return real server, GPU/CUDA, FFmpeg, Whisper, disk, and active job diagnostics."""
    cuda_available = False
    gpu_name = None
    vram_total_gb = None
    try:
        import torch
        cuda_available = bool(torch.cuda.is_available())
        if cuda_available:
            gpu_name = torch.cuda.get_device_name(0)
            vram_total_gb = round(torch.cuda.get_device_properties(0).total_memory / (1024 ** 3), 2)
    except Exception:
        pass

    ffmpeg_exe = _get_ffmpeg_location()
    disk = shutil.disk_usage(os.getcwd())
    whisper_cache = os.path.join(os.path.expanduser('~'), '.cache', 'whisper', 'small.pt')

    conn = None
    try:
        conn = get_db_connection()
        active_jobs = int(conn.execute("SELECT COUNT(*) FROM video_jobs WHERE status IN ('queued', 'processing')").fetchone()[0])
        active_locks = int(conn.execute("SELECT COUNT(*) FROM upload_locks WHERE expires_at > ?", (time.time(),)).fetchone()[0])
        cloud_row = conn.execute("SELECT setting_value FROM app_settings WHERE setting_key = 'allow_cloud_asr'").fetchone()
        allow_cloud_asr = (cloud_row['setting_value'].lower() == 'true') if cloud_row else False
        wal_mode = conn.execute("PRAGMA journal_mode").fetchone()[0]
    finally:
        if conn:
            conn.close()

    return jsonify({
        'success': True,
        'health': {
            'python_version': sys.version.split()[0],
            'sqlite_journal_mode': wal_mode,
            'cuda_available': cuda_available,
            'gpu_name': gpu_name,
            'vram_total_gb': vram_total_gb,
            'ffmpeg_available': bool(ffmpeg_exe),
            'ffmpeg_binary': os.path.basename(ffmpeg_exe) if ffmpeg_exe else None,
            'whisper_small_cached': os.path.exists(whisper_cache),
            'disk_total_gb': round(disk.total / (1024 ** 3), 2),
            'disk_free_gb': round(disk.free / (1024 ** 3), 2),
            'active_jobs': active_jobs,
            'active_upload_locks': active_locks,
            'allow_cloud_asr': allow_cloud_asr,
        },
    })


def _serialize_admin_settings(rows):
    out = []
    for r in rows:
        item = dict(r)
        is_locked = item['setting_key'] in _LOCKED_POLICY_SETTINGS
        item['editable'] = (not is_locked) and (item['setting_key'] in _ADMIN_EDITABLE_SETTING_VALIDATORS)
        item['enforcement_mode'] = 'locked_policy' if is_locked else 'enforced_live'
        out.append(item)
    return out


@app.route('/admin/settings', methods=['GET'])
@token_required
@private_workspace_required
def admin_get_settings(current_user):
    """Return non-secret operational settings from SQLite app_settings with live vs locked enforcement state."""
    conn = None
    try:
        conn = get_db_connection()
        rows = conn.execute(
            "SELECT setting_key, setting_value, value_type, description, updated_at, updated_by FROM app_settings ORDER BY setting_key ASC"
        ).fetchall()
        return jsonify({
            'success': True,
            'settings': _serialize_admin_settings(rows),
        })
    finally:
        if conn:
            conn.close()


@app.route('/admin/settings', methods=['PATCH'])
@token_required
@private_workspace_required
def admin_update_settings(current_user):
    """Validate and update live-enforced operational settings; reject unknown or policy-locked keys."""
    data = request.get_json(silent=True) or {}
    updates = data.get('settings') if isinstance(data.get('settings'), dict) else data
    if not isinstance(updates, dict) or not updates:
        return jsonify({'error': 'No settings provided'}), 400

    now_iso = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    conn = None
    try:
        conn = get_db_connection()
        for key, raw_val in updates.items():
            if key in _LOCKED_POLICY_SETTINGS:
                return jsonify({
                    'error': f'Setting "{key}" is a locked launch policy invariant and cannot be overridden dynamically.',
                    'locked_policy': True,
                }), 400
            if key not in _ADMIN_EDITABLE_SETTING_VALIDATORS:
                return jsonify({'error': f'Setting "{key}" is not configurable or unknown.'}), 400
            try:
                clean_val = _ADMIN_EDITABLE_SETTING_VALIDATORS[key](raw_val)
            except (TypeError, ValueError):
                return jsonify({'error': f'Invalid value for "{key}"'}), 400
            conn.execute(
                "UPDATE app_settings SET setting_value = ?, updated_at = ?, updated_by = ? WHERE setting_key = ?",
                (clean_val, now_iso, current_user, key),
            )
        conn.commit()
        rows = conn.execute(
            "SELECT setting_key, setting_value, value_type, description, updated_at, updated_by FROM app_settings ORDER BY setting_key ASC"
        ).fetchall()
        return jsonify({'success': True, 'settings': _serialize_admin_settings(rows)})
    finally:
        if conn:
            conn.close()


@app.route('/refresh-token', methods=['POST'])
def refresh_token():
    data = request.get_json(silent=True) or {}
    token = data.get('refresh_token')
    if not token:
        return jsonify({'error': 'Refresh token is required'}), 400
    conn = None
    try:
        payload = jwt.decode(token, app.config['SECRET_KEY'], algorithms=["HS256"])
        if payload.get('token_type') != 'refresh':
            return jsonify({'error': 'Invalid token type'}), 401

        conn = get_db_connection()
        old_jti = (payload.get('jti') or '').strip()
        if old_jti:
            rev = conn.execute("SELECT 1 FROM revoked_tokens WHERE jti = ? LIMIT 1", (old_jti,)).fetchone()
            if rev:
                return jsonify({'error': 'Session has been logged out. Please sign in again.', 'code': 'SESSION_REVOKED'}), 401

        user_row = _resolve_authenticated_user(conn, payload.get('email'), expected_user_id=payload.get('user_id'))
        if not user_row:
            return jsonify({'error': 'Account not found'}), 401
        if payload.get('tv') is not None and int(payload.get('tv') or 1) != int(user_row['token_version'] or 1):
            return jsonify({'error': 'Session invalidated after credential change. Please sign in again.', 'code': 'SESSION_REVOKED'}), 401
        if (user_row['account_status'] or 'Active').strip().lower() == 'suspended':
            return jsonify({
                'error': 'Your account has been suspended. Please contact support.',
                'code': 'ACCOUNT_SUSPENDED',
            }), 403

        if old_jti:
            _revoke_token_jti(conn, old_jti, user_row['email'], 'refresh', payload.get('exp'))
        _touch_user_activity(conn, user_row['email'].lower())
        conn.commit()

        access_token, new_refresh_token = generate_tokens(
            user_row['email'],
            user_row['user_id'],
            token_version=user_row['token_version'],
        )
        resp = jsonify({
            'success': True,
            'access_token': access_token,
            'refresh_token': new_refresh_token
        })
        return _attach_access_cookie(resp, access_token)
    except jwt.ExpiredSignatureError:
        return jsonify({'error': 'Refresh token has expired'}), 401
    except jwt.InvalidTokenError:
        return jsonify({'error': 'Invalid refresh token'}), 401
    except Exception as e:
        print(f"❌ Token refresh error: {e}")
        return jsonify({'error': 'Token refresh failed'}), 500
    finally:
        if conn:
            conn.close()

def process_short(video_path, target_lang="en"):
    global _whisper_model, _text_gen
    if _whisper_model is None:
        import whisper
        _whisper_model = whisper.load_model("small")
    if _text_gen is None:
        from transformers import pipeline
        _text_gen = pipeline("text-generation", model="EleutherAI/gpt-neo-1.3B")

    # 1. Transcription
    result = _whisper_model.transcribe(video_path)
    transcript = result["text"]

    # 2. Translation
    translated = translator.translate(transcript, dest=target_lang).text

    # 3. Title Generation
    title_prompt = f"Generate a catchy YouTube short title for: {translated}"
    title = _text_gen(title_prompt, max_length=20)[0]["generated_text"]

    # 4. Hashtag Generation
    hashtag_prompt = f"Suggest 5 relevant hashtags for: {translated}"
    hashtags = _text_gen(hashtag_prompt, max_length=30)[0]["generated_text"]

    # 5. Description Generation
    desc_prompt = f"Write a short engaging description for: {translated}"
    description = _text_gen(desc_prompt, max_length=60)[0]["generated_text"]

    return {
        "transcript": transcript,
        "translated": translated,
        "title": title.strip(),
        "hashtags": hashtags.strip(),
        "description": description.strip()
    }


def detect_scenes(video_path, threshold=27.0):
    """
    Returns a list of (scene_start_sec, scene_end_sec) tuples.
    """
    video_manager = VideoManager([video_path])
    scene_manager = SceneManager()
    scene_manager.add_detector(ContentDetector(threshold=threshold))
    video_manager.start()
    scene_manager.detect_scenes(frame_source=video_manager)
    scene_list = scene_manager.get_scene_list()
    video_manager.release()
    # Convert to seconds
    scenes = [(start.get_seconds(), end.get_seconds()) for start, end in scene_list]
    return scenes


# --- Step 6: Main execution block ---
if __name__ == '__main__':
    print("🚀 Starting ShortLoom Backend...")
    cleanup_thread = threading.Thread(target=cleanup_old_files, daemon=True)
    cleanup_thread.start()
    debug_mode = os.getenv('FLASK_DEBUG', 'false').lower() == 'true'
    app.run(host='0.0.0.0', port=5000, debug=debug_mode, threaded=True)


