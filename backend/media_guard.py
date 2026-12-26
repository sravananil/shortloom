"""
EditorsHall Phase 1: Strict Media Validation Guard
-------------------------------------------------
Independently validates uploaded video files on the backend using magic bytes,
MIME checks, FFmpeg stream metadata parsing, VFR/unusual FPS handling, audio track
verification, decode sanity checks, and strict 90-second duration limits.
"""

import os
import re
import subprocess
import cv2

MAX_CAPTION_DURATION_SEC = 90.0
DURATION_MUX_TOLERANCE_SEC = 0.15  # Accommodates AAC 1024-sample container padding on exact 90.0s clips

DISALLOWED_MIME_PREFIXES = (
    "text/",
    "image/",
    "application/pdf",
    "application/json",
    "application/javascript",
    "application/x-msdownload",
    "application/x-executable",
    "application/zip",
)

ALLOWED_VIDEO_EXTENSIONS = {"mp4", "mov", "webm", "avi", "mkv"}


def _inspect_container_magic(file_path: str, ext: str) -> tuple[bool, str]:
    """Verify binary container header matches a real video format (never trust extension alone)."""
    try:
        with open(file_path, "rb") as f:
            hdr = f.read(64)
    except OSError:
        return False, "Unable to read uploaded file."

    if len(hdr) < 12:
        return False, "Uploaded file is empty or too small to be a valid video."

    # Reject obvious text / scripts / executables / images / documents
    if hdr.startswith((b"%PDF-", b"\x89PNG", b"\xff\xd8\xff", b"GIF8", b"MZ", b"\x7fELF", b"PK\x03\x04", b"<!DOC", b"<html", b"{")):
        return False, "Invalid file signature: non-video file uploaded."

    if ext in ("mp4", "mov"):
        # ISO BMFF / QuickTime box header: size (4B) + ftyp/moov/mdat/wide/free/skip/pnot
        box_type = hdr[4:8]
        if box_type in (b"ftyp", b"moov", b"mdat", b"wide", b"free", b"skip", b"pnot", b"uuid"):
            return True, ""
        # Some valid MP4s have ftyp slightly later within first 64B
        if b"ftyp" in hdr[:32] or b"moov" in hdr[:32]:
            return True, ""
        return False, f"Corrupted or invalid {ext.upper()} container header."

    if ext in ("webm", "mkv"):
        # EBML header magic bytes
        if hdr[:4] == b"\x1a\x45\xdf\xa3":
            return True, ""
        return False, f"Corrupted or invalid {ext.upper()} container header."

    if ext == "avi":
        if hdr[:4] == b"RIFF" and hdr[8:12] == b"AVI ":
            return True, ""
        return False, "Corrupted or invalid AVI container header."

    return False, "Unsupported video container format."


def _parse_ffmpeg_probe(ffmpeg_exe: str, file_path: str) -> dict:
    """Parse container Duration, Video stream dims/fps, Audio stream presence, and test-decode packets."""
    proc = subprocess.run(
        [ffmpeg_exe, "-v", "info", "-i", file_path],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        timeout=25,
    )
    stderr_txt = proc.stderr or ""

    has_video = False
    has_audio = False
    width = 0
    height = 0
    fps = 0.0
    duration = 0.0
    is_vfr_or_unusual = False

    m_dur = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", stderr_txt)
    if m_dur:
        duration = round(
            int(m_dur.group(1)) * 3600 + int(m_dur.group(2)) * 60 + float(m_dur.group(3)),
            3,
        )

    for line in stderr_txt.splitlines():
        if "Stream #" in line and "Video:" in line:
            has_video = True
            # Match resolution e.g. 1080x1920 or 720x1280 (ignore SAR/DAR ratios or codec numbers like yuv420p)
            m_res = re.search(r"(?:,\s|\s)(\d{2,5})x(\d{2,5})(?:[\s,\[]|$)", line)
            if m_res:
                width = int(m_res.group(1))
                height = int(m_res.group(2))
            m_fps = re.search(r"(\d+(?:\.\d+)?)\s*(?:fps|tbr)\b", line)
            if m_fps:
                try:
                    fps = round(float(m_fps.group(1)), 2)
                except ValueError:
                    fps = 0.0
            if "vfr" in line.lower() or (fps > 0 and (fps < 15.0 or fps > 65.0)):
                is_vfr_or_unusual = True
        elif "Stream #" in line and "Audio:" in line:
            has_audio = True

    # If container Duration was N/A (e.g. WebM without Cues/Duration header), decode stream length cleanly
    if duration <= 0.0 and has_video:
        null_proc = subprocess.run(
            [ffmpeg_exe, "-v", "info", "-i", file_path, "-f", "null", "-"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=45,
        )
        times = re.findall(r"time=(\d+):(\d+):(\d+(?:\.\d+)?)", null_proc.stderr or "")
        if times:
            h_s, m_s, s_s = times[-1]
            duration = round(int(h_s) * 3600 + int(m_s) * 60 + float(s_s), 3)

    return {
        "has_video": has_video,
        "has_audio": has_audio,
        "width": width,
        "height": height,
        "fps": fps,
        "duration": duration,
        "is_vfr_or_unusual": is_vfr_or_unusual,
        "raw_stderr": stderr_txt,
    }


def _verify_decodable_streams(ffmpeg_exe: str, file_path: str) -> tuple[bool, str]:
    """Perform a fast packet decode on both video and audio streams to detect corrupted payloads."""
    proc = subprocess.run(
        [
            ffmpeg_exe,
            "-v", "error",
            "-i", file_path,
            "-t", "1.5",
            "-map", "0:v:0",
            "-map", "0:a:0",
            "-f", "null", "-",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        timeout=25,
    )
    err_lines = [ln.strip() for ln in (proc.stderr or "").splitlines() if ln.strip()]
    fatal_markers = (
        "invalid data found",
        "moov atom not found",
        "ebml header parsing failed",
        "error reading header",
        "could not find codec parameters",
        "invalid nal unit",
        "partial file",
        "unspecified size",
        "cannot determine format",
    )
    joined_lower = " | ".join(err_lines).lower()
    if proc.returncode != 0 or any(tok in joined_lower for tok in fatal_markers):
        return False, "Corrupted or unreadable media stream. Please re-export the video and try again."
    return True, ""


def validate_uploaded_media_file(
    file_path: str,
    original_filename: str,
    claimed_mimetype: str = "",
    max_duration_sec: float = MAX_CAPTION_DURATION_SEC,
    max_bytes: int = 500 * 1024 * 1024,
    ffmpeg_exe: str = "ffmpeg",
) -> dict:
    """
    Strictly validate an uploaded media file before saving permanently or starting transcription.
    Returns metadata dict {width, height, duration, fps, has_audio, file_size, is_vfr_or_unusual}
    or raises ValueError(message) with a safe user-facing reason and HTTP error code.
    """
    if not file_path or not os.path.exists(file_path):
        raise ValueError("Uploaded file could not be located on disk.")

    file_size = os.path.getsize(file_path)
    if file_size <= 0:
        raise ValueError("Uploaded video file is empty (0 bytes).")
    if file_size < 1024:
        raise ValueError("Uploaded file is too small or corrupted to be a valid video.")
    if file_size > max_bytes:
        raise ValueError(f"Video exceeds the {max_bytes // (1024 * 1024)} MB maximum upload limit.")

    ext = os.path.splitext(original_filename or "")[1].lower().lstrip(".")
    if ext not in ALLOWED_VIDEO_EXTENSIONS:
        raise ValueError("Unsupported video format. Allowed: MP4, MOV, WebM, AVI, MKV.")

    mime = (claimed_mimetype or "").strip().lower()
    if mime and any(mime.startswith(bad) for bad in DISALLOWED_MIME_PREFIXES):
        raise ValueError("Invalid MIME type: please upload a valid video file.")

    magic_ok, magic_err = _inspect_container_magic(file_path, ext)
    if not magic_ok:
        raise ValueError(magic_err)

    probe = _parse_ffmpeg_probe(ffmpeg_exe, file_path)
    if not probe["has_video"]:
        raise ValueError("No valid video stream found. File may be audio-only or corrupted.")
    if not probe["has_audio"]:
        raise ValueError("This video has no audio track to transcribe.")

    # Cross-check with OpenCV cleanly for VFR / missing FPS metadata fallback
    width, height, fps = probe["width"], probe["height"], probe["fps"]
    cap = cv2.VideoCapture(file_path)
    if cap.isOpened():
        try:
            if width <= 0:
                width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
            if height <= 0:
                height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
            if fps <= 0.0:
                cv_fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
                if 1.0 <= cv_fps <= 240.0:
                    fps = round(cv_fps, 2)
        finally:
            cap.release()

    if width < 16 or height < 16:
        raise ValueError("Malformed video dimensions or corrupted stream metadata.")
    if fps <= 0.0 or fps > 240.0:
        fps = 30.0  # Safe display fallback for malformed/VFR headers
        probe["is_vfr_or_unusual"] = True

    duration = float(probe["duration"] or 0.0)
    if duration <= 0.05:
        raise ValueError("Could not determine valid video duration. The file may be malformed.")

    if duration > (float(max_duration_sec) + DURATION_MUX_TOLERANCE_SEC):
        raise ValueError("Video duration exceeds the 90-second limit. Please upload a shorter video.")

    decode_ok, decode_err = _verify_decodable_streams(ffmpeg_exe, file_path)
    if not decode_ok:
        raise ValueError(decode_err)

    return {
        "width": int(width),
        "height": int(height),
        "duration": round(min(duration, max_duration_sec) if duration <= max_duration_sec + DURATION_MUX_TOLERANCE_SEC else duration, 2),
        "raw_duration": round(duration, 3),
        "fps": round(float(fps), 2),
        "has_audio": True,
        "file_size": int(file_size),
        "is_vfr_or_unusual": bool(probe["is_vfr_or_unusual"]),
    }
