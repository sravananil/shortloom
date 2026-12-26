import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  Captions,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Combine,
  Download,
  FileText,
  Film,
  Globe,
  Languages,
  Loader2,
  Palette,
  Pause,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import {
  API_BASE_URL,
  AccountProfile,
  getTokens,
  isLoggedIn,
  makeAuthenticatedRequest,
  refreshTokenIfNeeded,
} from '../auth';
import {
  ASPECT_RATIO_OPTIONS,
  AspectRatioOptionId,
  CREATOR_CAPTION_PRESETS,
  CaptionAnimationType,
  CaptionHighlightMode,
  CaptionPresetSpec,
  CaptionStyleConfig,
  FramingFitMode,
  detectClosestAspectRatioLabel,
  normalizeCaptionStyle,
} from '../types/captionPresets';
import CaptionOverlayPreview from './CaptionOverlayPreview';
import CaptionPresetsLibraryModal from './CaptionPresetsLibraryModal';
import PremiumSlider from './PremiumSlider';

export type CaptionMode = 'transliteration' | 'original' | 'translation';

export interface CaptionWord {
  word: string;
  start: number;
  end: number;
}

export interface CaptionCue {
  id: string;
  start: number;
  end: number;
  text: string;
  words?: CaptionWord[];
  original_text?: string;
  original_words?: CaptionWord[];
  transliterated_text?: string;
  transliterated_words?: CaptionWord[];
  translated_text?: string;
  translated_words?: CaptionWord[];
  styleOverride?: Partial<CaptionStyleConfig>;
}

interface UploadedVideoMeta {
  filename: string;
  originalName: string;
  url: string;
  thumbnail_url: string | null;
  width: number;
  height: number;
  duration: number;
  fps: number;
  has_audio: boolean;
  file_size: number;
}

interface ExportResult {
  video_filename: string;
  video_url: string;
  video_size_bytes: number;
  export_width?: number;
  export_height?: number;
  aspect_ratio?: string;
  srt_url: string;
  vtt_url: string;
  txt_url: string;
  romanized_txt_url: string;
}

interface ValidationReport {
  is_complete: boolean;
  issues: string[];
  source_video_duration: number;
  extracted_audio_duration: number;
  transcription_duration: number;
  cue_count: number;
  expected_chunks: number;
  completed_chunks: number;
  failed_chunks: number;
  speech_coverage_ratio: number;
}

interface LanguageOption {
  code: string;
  name: string;
}

const DEFAULT_LANGUAGES: LanguageOption[] = [
  { code: 'auto', name: 'Auto Detect (Recommended)' },
  { code: 'te', name: 'Telugu (తెలుగు)' },
  { code: 'hi', name: 'Hindi (हिन्दी)' },
  { code: 'ta', name: 'Tamil (தமிழ்)' },
  { code: 'kn', name: 'Kannada (ಕನ್ನಡ)' },
  { code: 'ml', name: 'Malayalam (മലയാളം)' },
  { code: 'mr', name: 'Marathi (मराठी)' },
  { code: 'bn', name: 'Bengali (বাংলা)' },
  { code: 'gu', name: 'Gujarati (ગુજરાતી)' },
  { code: 'pa', name: 'Punjabi (ਪੰਜਾਬੀ)' },
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
  { code: 'de', name: 'German' },
  { code: 'ja', name: 'Japanese' },
  { code: 'ko', name: 'Korean' },
  { code: 'ar', name: 'Arabic' },
];

const TARGET_TRANSLATION_LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English' },
  { code: 'hi', name: 'Hindi' },
  { code: 'te', name: 'Telugu' },
  { code: 'ta', name: 'Tamil' },
  { code: 'kn', name: 'Kannada' },
  { code: 'ml', name: 'Malayalam' },
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
  { code: 'de', name: 'German' },
  { code: 'ja', name: 'Japanese' },
  { code: 'ar', name: 'Arabic' },
];

const FONT_FAMILIES = [
  'Anton',
  'Bebas Neue',
  'Oswald',
  'Montserrat',
  'Poppins',
  'Inter',
  'Roboto',
  'Archivo Black',
  'Barlow Condensed',
  'League Spartan',
  'Outfit',
  'DM Sans',
  'Playfair Display',
  'Space Grotesk',
  'Orbitron',
  'Arial',
  'Impact',
  'Verdana',
  'Georgia',
];

const INITIAL_STYLE: CaptionStyleConfig = {
  ...CREATOR_CAPTION_PRESETS.find((p) => p.id === 'podcast_clean')!.style,
};

const MAX_CAPTION_VIDEO_DURATION_SEC = 90;

function probeVideoMetadataClient(file: File): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const objUrl = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';

    let settled = false;
    const cleanup = () => {
      v.onloadedmetadata = null;
      v.onerror = null;
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(objUrl);
    };

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error('Could not read video metadata. Please ensure the file is a valid, uncorrupted video.'));
      }
    }, 10000);

    v.onloadedmetadata = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      const dur = v.duration;
      const w = v.videoWidth || 0;
      const h = v.videoHeight || 0;
      cleanup();
      if (!Number.isFinite(dur) || dur <= 0 || w <= 0 || h <= 0) {
        reject(new Error('Invalid or corrupted video metadata. Please choose a valid video file.'));
        return;
      }
      resolve({ duration: dur, width: w, height: h });
    };

    v.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      reject(new Error('Corrupted or unsupported video file. Unable to decode video metadata.'));
    };

    v.src = objUrl;
  });
}

function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function computePreviewExportDims(
  srcW: number,
  srcH: number,
  aspectId: AspectRatioOptionId,
  resolution: 'original' | '1080p' | '720p',
  customW: number,
  customH: number
): { w: number; h: number } {
  const sw = Math.max(2, srcW || 1080);
  const sh = Math.max(2, srcH || 1920);
  let rw = sw;
  let rh = sh;
  if (aspectId === 'custom') {
    rw = Math.max(1, customW || 9);
    rh = Math.max(1, customH || 16);
  } else if (aspectId !== 'original') {
    const spec = ASPECT_RATIO_OPTIONS.find((o) => o.id === aspectId);
    if (spec && spec.w > 0 && spec.h > 0) {
      rw = spec.w;
      rh = spec.h;
    }
  }
  const ratio = rw / rh;
  let shortSide = Math.min(sw, sh);
  if (resolution === '1080p') shortSide = 1080;
  else if (resolution === '720p') shortSide = 720;
  else if (aspectId === 'original') return { w: sw, h: sh };

  if (ratio >= 1) {
    const h = Math.max(240, Math.floor(shortSide / 2) * 2);
    const w = Math.max(240, Math.round((h * ratio) / 2) * 2);
    return { w, h };
  }
  const w = Math.max(240, Math.floor(shortSide / 2) * 2);
  const h = Math.max(240, Math.round(w / ratio / 2) * 2);
  return { w, h };
}

function appendMediaToken(url: string | null | undefined, token?: string | null): string {
  if (!url) return '';
  if (!token) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}mt=${encodeURIComponent(token)}`;
}

interface CaptionsGeneratorToolProps {
  isDark?: boolean;
  accountProfile?: AccountProfile | null;
  onQuotaUpdated?: () => void;
  onOpenProWaitlist?: (source?: string) => void;
}

const CaptionsGeneratorTool: React.FC<CaptionsGeneratorToolProps> = ({
  isDark = true,
  accountProfile,
  onQuotaUpdated,
  onOpenProWaitlist,
}) => {
  const [languages, setLanguages] = useState<LanguageOption[]>(DEFAULT_LANGUAGES);
  const [videoMeta, setVideoMeta] = useState<UploadedVideoMeta | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Caption generation settings (Phonetic Transliteration is default)
  const [mode, setMode] = useState<CaptionMode>('transliteration');
  const [language, setLanguage] = useState<string>('auto');
  const [targetLanguage, setTargetLanguage] = useState<string>('en');

  // Job processing state
  const [isGenerating, setIsGenerating] = useState(false);
  const [isConvertingMode, setIsConvertingMode] = useState(false);
  const [genProgress, setGenProgress] = useState(0);
  const [genStageLabel, setGenStageLabel] = useState('');
  const [genError, setGenError] = useState<string | null>(null);
  const [detectedLang, setDetectedLang] = useState<{
    code: string;
    name: string;
    confidence: number;
  } | null>(null);
  const [engineLabel, setEngineLabel] = useState<string>('');
  const [validationReport, setValidationReport] = useState<ValidationReport | null>(null);

  // Captions & Editor state
  const [cues, setCues] = useState<CaptionCue[]>([]);
  const [selectedCueId, setSelectedCueId] = useState<string | null>(null);
  const [captionSelected, setCaptionSelected] = useState<boolean>(false);
  const [editScope, setEditScope] = useState<'all' | 'selected'>('all');
  const [regeneratingCueId, setRegeneratingCueId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<'edit' | 'style' | 'export'>('edit');
  const [style, setStyle] = useState<CaptionStyleConfig>(() => normalizeCaptionStyle(INITIAL_STYLE));
  const [showPresetsLibrary, setShowPresetsLibrary] = useState(false);

  // Undo / Redo history for caption transformations & edits
  const [history, setHistory] = useState<Array<{ style: CaptionStyleConfig; cues: CaptionCue[] }>>([]);
  const [historyIdx, setHistoryIdx] = useState<number>(-1);
  const styleRef = useRef(style);
  const cuesRef = useRef(cues);
  styleRef.current = style;
  cuesRef.current = cues;

  // Dynamic Aspect Ratio Preview & Framing
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOptionId>('original');
  const [customRatioW, setCustomRatioW] = useState<number>(9);
  const [customRatioH, setCustomRatioH] = useState<number>(16);
  const [fitMode, setFitMode] = useState<FramingFitMode>('crop');
  const [showRatioMenu, setShowRatioMenu] = useState(false);
  const [showSafeZones, setShowSafeZones] = useState(false);

  // Player state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [previewExportedVideo, setPreviewExportedVideo] = useState(false);

  // Export state
  const [exportResolution, setExportResolution] = useState<'original' | '1080p' | '720p'>('original');
  const [exportQuality, setExportQuality] = useState<'high' | 'balanced' | 'compact'>('high');
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const blurBgVideoRef = useRef<HTMLVideoElement>(null);
  const previewCanvasRef = useRef<HTMLDivElement>(null);
  const ratioMenuRef = useRef<HTMLDivElement>(null);
  const [canvasDims, setCanvasDims] = useState({ w: 320, h: 480 });
  const pollingCancelRef = useRef(false);
  const generationRunIdRef = useRef(0);
  const segmentRegenRunIdRef = useRef(0);
  const isUploadingRef = useRef(false);
  const activeJobIdRef = useRef<string | null>(null);

  useEffect(() => {
    fetch(`${API_BASE_URL}/captions-tool/languages`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.languages && Array.isArray(d.languages)) {
          setLanguages(d.languages);
        }
      })
      .catch(() => {});
    return () => {
      pollingCancelRef.current = true;
    };
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ratioMenuRef.current && !ratioMenuRef.current.contains(e.target as Node)) {
        setShowRatioMenu(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Detected source video ratio info
  const detectedSourceRatio = useMemo(() => {
    if (!videoMeta) return { label: '9:16', orientation: 'Portrait' as const };
    return detectClosestAspectRatioLabel(videoMeta.width, videoMeta.height);
  }, [videoMeta]);

  // Active numeric aspect ratio value for preview canvas
  const activeRatioValue = useMemo(() => {
    if (aspectRatio === 'original') {
      if (!videoMeta) return 9 / 16;
      return Math.max(0.25, Math.min(3.5, videoMeta.width / Math.max(1, videoMeta.height)));
    }
    if (aspectRatio === 'custom') {
      return Math.max(0.25, Math.min(3.5, (customRatioW || 9) / Math.max(1, customRatioH || 16)));
    }
    const found = ASPECT_RATIO_OPTIONS.find((o) => o.id === aspectRatio);
    return found && found.w > 0 ? found.w / found.h : 9 / 16;
  }, [aspectRatio, videoMeta, customRatioW, customRatioH]);

  const isPortraitCanvas = activeRatioValue < 0.95;

  useEffect(() => {
    const el = previewCanvasRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0 && entry.contentRect.height > 0) {
          setCanvasDims({
            w: entry.contentRect.width,
            h: entry.contentRect.height,
          });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [videoMeta, activeRatioValue, previewExportedVideo]);

  // 60 FPS video playback time sync so live captions & word highlighting stay within <16ms of spoken audio
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      const v = videoRef.current;
      if (v) {
        setCurrentTime(v.currentTime);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // Keep blurred background video synced during blur_fill preview
  useEffect(() => {
    const mainV = videoRef.current;
    const bgV = blurBgVideoRef.current;
    if (!mainV || !bgV) return;
    bgV.playbackRate = playbackRate;
    if (Math.abs(bgV.currentTime - mainV.currentTime) > 0.25) {
      bgV.currentTime = mainV.currentTime;
    }
    if (!mainV.paused && bgV.paused) {
      bgV.play().catch(() => {});
    } else if (mainV.paused && !bgV.paused) {
      bgV.pause();
    }
  }, [currentTime, isPlaying, playbackRate, fitMode, aspectRatio]);

  // Upload via XMLHttpRequest for byte progress with strict <=90s & single-upload concurrency guard
  const handleFileUpload = useCallback(async (file: File) => {
    if (isUploadingRef.current || uploadProgress !== null) {
      setUploadError('An upload is already in progress. Please wait until it completes.');
      return;
    }
    if (isGenerating) {
      setUploadError('Your previous video is still being processed. Please wait until it finishes before uploading another video.');
      return;
    }

    setUploadError(null);
    setGenError(null);
    setExportError(null);
    setExportResult(null);
    setPreviewExportedVideo(false);

    if (!file || file.size <= 0) {
      setUploadError('Selected video file is empty.');
      return;
    }

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['mp4', 'mov', 'webm', 'avi', 'mkv'].includes(ext)) {
      setUploadError('Unsupported format. Please upload MP4, MOV, WebM, AVI, or MKV.');
      return;
    }
    if (file.type && !file.type.toLowerCase().startsWith('video/')) {
      setUploadError('Invalid file MIME type. Please upload a valid video file.');
      return;
    }
    if (file.size > 500 * 1024 * 1024) {
      setUploadError('Video exceeds 500 MB limit.');
      return;
    }

    // Lock synchronously before async duration probing & XHR so double-drops cannot start parallel uploads
    isUploadingRef.current = true;
    try {
      const clientProbe = await probeVideoMetadataClient(file);
      if (clientProbe.duration > MAX_CAPTION_VIDEO_DURATION_SEC + 0.15) {
        setUploadError('Video duration exceeds the 90-second limit. Please upload a shorter video.');
        return;
      }

      let tokens = getTokens();
      if (!tokens?.access_token) {
        setUploadError('Authentication required. Please log in again.');
        return;
      }
      if (!isLoggedIn()) {
        const fresh = await refreshTokenIfNeeded();
        if (!fresh) {
          setUploadError('Session expired. Please log in again.');
          return;
        }
        tokens = getTokens();
      }

      setUploadProgress(2);
      const formData = new FormData();
      formData.append('video', file);

      const data: any = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `${API_BASE_URL}/captions-tool/upload`);
        xhr.setRequestHeader('Authorization', `Bearer ${tokens!.access_token}`);
        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable) {
            setUploadProgress(Math.min(98, Math.round((evt.loaded / evt.total) * 100)));
          }
        };
        xhr.onload = () => {
          try {
            const parsed = JSON.parse(xhr.responseText || '{}');
            if (xhr.status >= 200 && xhr.status < 300 && parsed.success) {
              resolve(parsed);
            } else {
              reject(new Error(parsed.error || `Upload failed (${xhr.status})`));
            }
          } catch {
            reject(new Error('Invalid server response during upload'));
          }
        };
        xhr.onerror = () => reject(new Error('Network error while uploading video'));
        xhr.send(formData);
      });

      setUploadProgress(null);
      setVideoMeta({
        filename: data.filename,
        originalName: file.name,
        url: appendMediaToken(data.url, data.media_token),
        thumbnail_url: data.thumbnail_url
          ? appendMediaToken(data.thumbnail_url, data.thumbnail_media_token)
          : null,
        width: data.width || clientProbe.width || 1080,
        height: data.height || clientProbe.height || 1920,
        duration: data.duration || clientProbe.duration || 0,
        fps: data.fps || 30,
        has_audio: Boolean(data.has_audio),
        file_size: data.file_size || file.size,
      });
      // Automatically adapt preview ratio to Original (detected dimensions)
      setAspectRatio('original');
      setFitMode('crop');
      setCues([]);
      // Cancel any prior polling or segment jobs cleanly on new upload
      pollingCancelRef.current = true;
      generationRunIdRef.current += 1;
      segmentRegenRunIdRef.current += 1;
      setIsGenerating(false);
      setRegeneratingCueId(null);
      setDetectedLang(null);
      setValidationReport(null);
      setEngineLabel('');
      setCurrentTime(0);
      setIsPlaying(false);
    } catch (err: any) {
      setUploadProgress(null);
      setUploadError(err?.message || 'Failed to upload video');
    } finally {
      isUploadingRef.current = false;
    }
  }, [uploadProgress, isGenerating]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (isUploadingRef.current || uploadProgress !== null) {
      setUploadError('An upload is already in progress. Please wait until it finishes.');
      return;
    }
    if (e.dataTransfer.files && e.dataTransfer.files.length > 1) {
      setUploadError('Please drop one video at a time (up to 90 seconds).');
      return;
    }
    const f = e.dataTransfer.files?.[0];
    if (f) handleFileUpload(f);
  };

  const handleRemoveVideo = () => {
    pollingCancelRef.current = true;
    generationRunIdRef.current += 1;
    segmentRegenRunIdRef.current += 1;
    setVideoMeta(null);
    setCues([]);
    setSelectedCueId(null);
    setDetectedLang(null);
    setValidationReport(null);
    setExportResult(null);
    setPreviewExportedVideo(false);
    setIsGenerating(false);
    setRegeneratingCueId(null);
    setGenError(null);
    setUploadError(null);
    setCurrentTime(0);
    setIsPlaying(false);
    setAspectRatio('original');
  };

  // Trigger async full-timeline Whisper + VAD + Multilingual Phonetic job & poll /job-status/<id>
  const handleGenerateCaptions = async () => {
    if (!videoMeta || isGenerating || isUploadingRef.current || uploadProgress !== null) return;
    if (!videoMeta.has_audio) {
      setGenError('This video does not contain an audio stream.');
      return;
    }

    const runId = ++generationRunIdRef.current;
    segmentRegenRunIdRef.current += 1;
    pollingCancelRef.current = false;
    activeJobIdRef.current = null;
    setIsGenerating(true);
    setGenError(null);
    setValidationReport(null);
    setExportResult(null);
    setPreviewExportedVideo(false);
    setGenProgress(6);
    setGenStageLabel('Queued full-video audio analysis...');

    // Per-click idempotency key prevents duplicate charges on accidental retries
    const idemKey =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `cap_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    try {
      const startRes = await makeAuthenticatedRequest(`${API_BASE_URL}/captions-tool/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idemKey,
        },
        body: JSON.stringify({
          filename: videoMeta.filename,
          mode,
          language,
          target_language: targetLanguage,
          max_chars_per_line: style.maxCharsPerLine,
          idempotency_key: idemKey,
        }),
      });
      if (runId !== generationRunIdRef.current) return;
      const startData = await startRes.json().catch(() => ({}));
      if (!startRes.ok || !startData.job_id) {
        onQuotaUpdated?.();
        throw new Error(startData.error || 'Failed to start caption generation');
      }

      const jobId = startData.job_id;
      activeJobIdRef.current = jobId;
      onQuotaUpdated?.();

      let consecutivePollErrors = 0;
      while (!pollingCancelRef.current && runId === generationRunIdRef.current) {
        await new Promise((r) => setTimeout(r, 950));
        if (pollingCancelRef.current || runId !== generationRunIdRef.current) return;

        let stRes: Response;
        try {
          stRes = await makeAuthenticatedRequest(`${API_BASE_URL}/job-status/${jobId}`);
        } catch (pollErr: any) {
          consecutivePollErrors += 1;
          if (consecutivePollErrors <= 4) {
            await new Promise((r) => setTimeout(r, 1200));
            continue;
          }
          throw new Error(pollErr?.message || 'Lost connection while checking caption job progress');
        }
        if (runId !== generationRunIdRef.current) return;

        const stData = await stRes.json().catch(() => ({}));
        if (!stRes.ok) {
          if (stRes.status >= 500 && consecutivePollErrors < 4) {
            consecutivePollErrors += 1;
            await new Promise((r) => setTimeout(r, 1200));
            continue;
          }
          throw new Error(stData.error || 'Failed to check job status');
        }
        consecutivePollErrors = 0;

        if (typeof stData.progress === 'number') setGenProgress(stData.progress);
        if (stData.stage_label) setGenStageLabel(stData.stage_label);

        if (stData.status === 'completed' && stData.result) {
          const r = stData.result;
          const validation: ValidationReport | null = r.validation || null;
          if (validation && validation.is_complete === false) {
            onQuotaUpdated?.();
            throw new Error(
              validation.issues?.length
                ? `Incomplete transcription: ${validation.issues.join('; ')}`
                : 'Caption completeness check failed'
            );
          }

          const nextCues = r.cues || [];
          setCues(nextCues);
          setHistory([{ style: styleRef.current, cues: JSON.parse(JSON.stringify(nextCues)) }]);
          setHistoryIdx(0);
          setDetectedLang({
            code: r.detected_language || 'unknown',
            name: r.detected_language_name || r.detected_language || 'Unknown',
            confidence: r.language_confidence || 0,
          });
          setEngineLabel(r.engine || '');
          setValidationReport(validation);
          if (nextCues.length > 0) setSelectedCueId(nextCues[0].id);
          activeJobIdRef.current = null;
          setIsGenerating(false);
          onQuotaUpdated?.();
          return;
        }
        if (stData.status === 'failed' || stData.status === 'cancelled') {
          activeJobIdRef.current = null;
          onQuotaUpdated?.();
          throw new Error(stData.error || (stData.status === 'cancelled' ? 'Generation cancelled' : 'Caption generation failed'));
        }
      }
    } catch (err: any) {
      if (runId !== generationRunIdRef.current) return;
      activeJobIdRef.current = null;
      setGenError(err?.message || 'Caption generation failed. Please retry.');
      setIsGenerating(false);
      onQuotaUpdated?.();
    }
  };

  const handleCancelGeneration = async () => {
    const jid = activeJobIdRef.current;
    pollingCancelRef.current = true;
    generationRunIdRef.current += 1;
    activeJobIdRef.current = null;
    setIsGenerating(false);
    setGenStageLabel('Cancelled');
    if (jid) {
      try {
        await makeAuthenticatedRequest(`${API_BASE_URL}/captions-tool/cancel/${jid}`, {
          method: 'POST',
        });
      } catch {
        // Ignore network errors on best-effort cancel
      }
      onQuotaUpdated?.();
    }
  };

  // Switch between Phonetic Transliteration / Original Script / Translation on existing cues
  const handleSwitchMode = async (nextMode: CaptionMode, nextTargetLang = targetLanguage) => {
    setMode(nextMode);
    if (cues.length === 0) return;
    setIsConvertingMode(true);
    setGenError(null);
    try {
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/captions-tool/convert-mode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cues,
          mode: nextMode,
          source_language: detectedLang?.code || language || 'auto',
          target_language: nextTargetLang,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to convert caption mode');
      setCues(data.cues || []);
      if (data.engine) setEngineLabel(data.engine);
      setExportResult(null);
      setPreviewExportedVideo(false);
    } catch (err: any) {
      setGenError(err?.message || 'Failed to switch caption mode');
    } finally {
      setIsConvertingMode(false);
    }
  };

  // Regenerate a single caption segment cleanly with stale-response protection
  const handleRegenerateCue = async (cue: CaptionCue) => {
    if (!videoMeta || regeneratingCueId) return;
    const segRunId = ++segmentRegenRunIdRef.current;
    const activeVideoFilename = videoMeta.filename;
    setRegeneratingCueId(cue.id);
    setGenError(null);
    try {
      const effectiveLang =
        language === 'auto' && detectedLang?.code && detectedLang.code !== 'unknown' && detectedLang.code !== 'none'
          ? detectedLang.code
          : language;
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/captions-tool/regenerate-segment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: activeVideoFilename,
          start: cue.start,
          end: cue.end,
          language: effectiveLang,
          mode,
          target_language: targetLanguage,
        }),
      });
      if (segRunId !== segmentRegenRunIdRef.current) return;
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.cue) throw new Error(data.error || 'Segment regeneration failed');
      setCues((prev) =>
        prev.map((c) =>
          c.id === cue.id
            ? {
                ...c,
                text: data.cue.text,
                original_text: data.cue.original_text,
                transliterated_text: data.cue.transliterated_text,
                translated_text: mode === 'translation' ? data.cue.text : undefined,
                words: data.cue.words,
              }
            : c
        )
      );
      setExportResult(null);
    } catch (err: any) {
      if (segRunId !== segmentRegenRunIdRef.current) return;
      setGenError(err?.message || 'Failed to regenerate segment');
    } finally {
      if (segRunId === segmentRegenRunIdRef.current) {
        setRegeneratingCueId(null);
      }
    }
  };

  // Cue editing operations
  const updateCueText = (id: string, text: string) => {
    setCues((prev) => prev.map((c) => (c.id === id ? { ...c, text } : c)));
    setExportResult(null);
  };

  const updateCueTiming = (id: string, field: 'start' | 'end', rawVal: string) => {
    const val = Math.max(0, parseFloat(rawVal) || 0);
    setCues((prev) => {
      const idx = prev.findIndex((c) => c.id === id);
      if (idx < 0) return prev;
      const copy = [...prev];
      const cur = { ...copy[idx] };
      if (field === 'start') {
        const minS = idx > 0 ? copy[idx - 1].end : 0;
        cur.start = Number(Math.max(minS, Math.min(val, cur.end - 0.2)).toFixed(2));
      } else {
        const maxE = idx < copy.length - 1 ? copy[idx + 1].start : videoMeta?.duration || val + 10;
        cur.end = Number(Math.min(maxE, Math.max(val, cur.start + 0.2)).toFixed(2));
      }
      copy[idx] = cur;
      return copy;
    });
    setExportResult(null);
  };

  const handleSplitCue = (id: string) => {
    setCues((prev) => {
      const idx = prev.findIndex((c) => c.id === id);
      if (idx < 0) return prev;
      const c = prev[idx];
      if (c.end - c.start < 0.5) return prev;
      const tokens = c.text.trim().split(/\s+/).filter(Boolean);
      const midT = Number(((c.start + c.end) / 2).toFixed(2));
      const halfIdx = Math.max(1, Math.ceil(tokens.length / 2));
      const leftText = tokens.slice(0, halfIdx).join(' ') || c.text;
      const rightText = tokens.slice(halfIdx).join(' ') || c.text;
      const leftCue: CaptionCue = {
        id: `${c.id}_a`,
        start: c.start,
        end: midT,
        text: leftText,
        original_text: c.original_text,
        transliterated_text: leftText,
      };
      const rightCue: CaptionCue = {
        id: `${c.id}_b_${Date.now().toString().slice(-3)}`,
        start: midT,
        end: c.end,
        text: rightText,
        original_text: c.original_text,
        transliterated_text: rightText,
      };
      const next = [...prev];
      next.splice(idx, 1, leftCue, rightCue);
      setSelectedCueId(leftCue.id);
      return next;
    });
    setExportResult(null);
  };

  const handleMergeNext = (id: string) => {
    setCues((prev) => {
      const idx = prev.findIndex((c) => c.id === id);
      if (idx < 0 || idx >= prev.length - 1) return prev;
      const a = prev[idx];
      const b = prev[idx + 1];
      const merged: CaptionCue = {
        ...a,
        end: b.end,
        text: `${a.text.trim()} ${b.text.trim()}`.trim(),
        original_text: [a.original_text, b.original_text].filter(Boolean).join(' ').trim(),
        transliterated_text: [a.transliterated_text, b.transliterated_text].filter(Boolean).join(' ').trim(),
        words: [...(a.words || []), ...(b.words || [])],
      };
      const next = [...prev];
      next.splice(idx, 2, merged);
      return next;
    });
    setExportResult(null);
  };

  const handleDeleteCue = (id: string) => {
    setCues((prev) => prev.filter((c) => c.id !== id));
    if (selectedCueId === id) setSelectedCueId(null);
    setExportResult(null);
  };

  const handleAddCueAtPlayhead = () => {
    const t = Number(currentTime.toFixed(2));
    const maxDur = videoMeta?.duration || t + 5;
    const newId = `cue_custom_${Date.now().toString().slice(-5)}`;
    const sorted = [...cues].sort((a, b) => a.start - b.start);
    const nextCue = sorted.find((c) => c.start >= t);
    const prevCue = [...sorted].reverse().find((c) => c.end <= t);
    const safeStart = prevCue ? Math.max(t, prevCue.end) : t;
    const safeEnd = Number(
      Math.min(nextCue ? nextCue.start : maxDur, safeStart + 2.0).toFixed(2)
    );
    if (safeEnd - safeStart < 0.25) return;
    const created: CaptionCue = {
      id: newId,
      start: Number(safeStart.toFixed(2)),
      end: safeEnd,
      text: 'New caption text',
      transliterated_text: 'New caption text',
    };
    setCues([...sorted, created].sort((a, b) => a.start - b.start));
    setSelectedCueId(newId);
    setExportResult(null);
  };

  // Player controls
  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  };

  const seekTo = (sec: number) => {
    const v = videoRef.current;
    if (!v) return;
    const clamped = Math.max(0, Math.min(sec, videoMeta?.duration || sec));
    v.currentTime = clamped;
    setCurrentTime(clamped);
  };

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  // Apply preset cleanly without touching cue text or timestamps
  const commitUndoSnapshot = useCallback((nextStyle: CaptionStyleConfig, nextCues: CaptionCue[]) => {
    const snap = JSON.parse(JSON.stringify({ style: nextStyle, cues: nextCues }));
    setHistory((prev) => {
      const sliced = prev.slice(0, historyIdx + 1);
      const updated = [...sliced, snap].slice(-35);
      setHistoryIdx(updated.length - 1);
      return updated;
    });
  }, [historyIdx]);

  const handleUndo = useCallback(() => {
    if (historyIdx <= 0) return;
    const prevSnap = history[historyIdx - 1];
    if (!prevSnap) return;
    setStyle(prevSnap.style);
    setCues(prevSnap.cues);
    setHistoryIdx(historyIdx - 1);
    setExportResult(null);
  }, [history, historyIdx]);

  const handleRedo = useCallback(() => {
    if (historyIdx >= history.length - 1) return;
    const nextSnap = history[historyIdx + 1];
    if (!nextSnap) return;
    setStyle(nextSnap.style);
    setCues(nextSnap.cues);
    setHistoryIdx(historyIdx + 1);
    setExportResult(null);
  }, [history, historyIdx]);

  const targetCueId = useMemo(() => {
    const active = cues.find((c) => currentTime >= c.start && currentTime <= c.end);
    return active?.id || selectedCueId || cues[0]?.id || null;
  }, [cues, currentTime, selectedCueId]);

  const targetCue = useMemo(
    () => cues.find((c) => c.id === targetCueId) || null,
    [cues, targetCueId]
  );

  // Centralized effective style synced across Canvas + Settings Panel
  const displayedStyle = useMemo(() => {
    const merged =
      editScope === 'selected' && targetCue?.styleOverride
        ? { ...style, ...targetCue.styleOverride }
        : style;
    return normalizeCaptionStyle(merged);
  }, [style, editScope, targetCue]);

  const updateActiveStyle = useCallback(
    (patch: Partial<CaptionStyleConfig>, commitHistory = true) => {
      const cleanPatch = { ...patch };
      if (editScope === 'selected' && targetCueId) {
        const nextCues = cuesRef.current.map((c) =>
          c.id === targetCueId
            ? { ...c, styleOverride: { ...(c.styleOverride || {}), ...cleanPatch } }
            : c
        );
        setCues(nextCues);
        setExportResult(null);
        setPreviewExportedVideo(false);
        if (commitHistory) commitUndoSnapshot(styleRef.current, nextCues);
      } else {
        const nextStyle = normalizeCaptionStyle({ ...styleRef.current, ...cleanPatch });
        setStyle(nextStyle);
        setExportResult(null);
        setPreviewExportedVideo(false);
        if (commitHistory) commitUndoSnapshot(nextStyle, cuesRef.current);
      }
    },
    [editScope, targetCueId, commitUndoSnapshot]
  );

  const handleResetPosition = useCallback(() => {
    updateActiveStyle({ xPercent: 50, yPercent: 84, position: 'bottom', align: 'center' }, true);
  }, [updateActiveStyle]);

  const handleResetSize = useCallback(() => {
    updateActiveStyle({ fontSize: 28, captionWidthPercent: 86 }, true);
  }, [updateActiveStyle]);

  const handleApplyOverrideToAll = useCallback(() => {
    if (!targetCue?.styleOverride) return;
    const mergedGlobal = normalizeCaptionStyle({ ...styleRef.current, ...targetCue.styleOverride });
    const clearedCues = cuesRef.current.map((c) => {
      const { styleOverride: _, ...rest } = c;
      return rest;
    });
    setStyle(mergedGlobal);
    setCues(clearedCues);
    setEditScope('all');
    commitUndoSnapshot(mergedGlobal, clearedCues);
    setExportResult(null);
  }, [targetCue, commitUndoSnapshot]);

  // Keyboard interactions when caption is selected on canvas
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (showPresetsLibrary) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (!captionSelected) return;
      if (e.key === 'Escape') {
        setCaptionSelected(false);
        return;
      }
      const step = e.shiftKey ? 3.0 : 0.5;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        updateActiveStyle({ xPercent: Math.max(6, Number((displayedStyle.xPercent - step).toFixed(1))) }, true);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        updateActiveStyle({ xPercent: Math.min(94, Number((displayedStyle.xPercent + step).toFixed(1))) }, true);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const ny = Math.max(8, Number((displayedStyle.yPercent - step).toFixed(1)));
        updateActiveStyle({ yPercent: ny, position: ny < 33 ? 'top' : ny <= 67 ? 'center' : 'bottom' }, true);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const ny = Math.min(92, Number((displayedStyle.yPercent + step).toFixed(1)));
        updateActiveStyle({ yPercent: ny, position: ny < 33 ? 'top' : ny <= 67 ? 'center' : 'bottom' }, true);
      } else if (e.key === 'Delete' && editScope === 'selected' && targetCueId) {
        e.preventDefault();
        const nextCues = cuesRef.current.filter((c) => c.id !== targetCueId);
        setCues(nextCues);
        setSelectedCueId(null);
        setCaptionSelected(false);
        commitUndoSnapshot(styleRef.current, nextCues);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    captionSelected,
    showPresetsLibrary,
    displayedStyle,
    editScope,
    targetCueId,
    handleUndo,
    handleRedo,
    updateActiveStyle,
    commitUndoSnapshot,
  ]);

  const handleApplyPreset = (preset: CaptionPresetSpec) => {
    const nextStyle = normalizeCaptionStyle({ ...preset.style });
    // Clear per-cue overrides when applying a full preset globally if editScope === 'all'
    if (editScope === 'selected' && targetCueId) {
      updateActiveStyle(nextStyle, true);
    } else {
      const cleanedCues = cues.map((c) => {
        const { styleOverride: _, ...rest } = c;
        return rest;
      });
      setStyle(nextStyle);
      setCues(cleanedCues);
      commitUndoSnapshot(nextStyle, cleanedCues);
    }
    setExportResult(null);
    setPreviewExportedVideo(false);
  };

  // Quick 6 presets shown inline (always includes active preset if from library + top 5)
  const quickPickPresets = useMemo(() => {
    const baseIds = [
      'mrbeast_impact',
      'hormozi_bold',
      'alex_podcast_pro',
      'neon_karaoke',
      'learning_focus',
      'netflix_documentary',
    ];
    const activeInLibrary = CREATOR_CAPTION_PRESETS.find((p) => p.id === style.presetId);
    const list = baseIds
      .map((id) => CREATOR_CAPTION_PRESETS.find((p) => p.id === id)!)
      .filter(Boolean);
    if (activeInLibrary && !list.some((p) => p.id === activeInLibrary.id)) {
      list[list.length - 1] = activeInLibrary;
    }
    return list;
  }, [style.presetId]);

  const plannedExportDims = useMemo(() => {
    if (!videoMeta) return { w: 1080, h: 1920 };
    return computePreviewExportDims(
      videoMeta.width,
      videoMeta.height,
      aspectRatio,
      exportResolution,
      customRatioW,
      customRatioH
    );
  }, [videoMeta, aspectRatio, exportResolution, customRatioW, customRatioH]);

  // Export final captioned MP4 + SRT/VTT/TXT/Romanized TXT with abort protection
  const exportAbortRef = useRef<AbortController | null>(null);
  const handleExport = async () => {
    if (!videoMeta || cues.length === 0 || isExporting) return;
    if (exportAbortRef.current) {
      exportAbortRef.current.abort();
    }
    const ctrl = new AbortController();
    exportAbortRef.current = ctrl;
    setIsExporting(true);
    setExportError(null);
    try {
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/captions-tool/export`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: videoMeta.filename,
          cues,
          style: normalizeCaptionStyle(style),
          resolution: exportResolution,
          quality: exportQuality,
          aspect_ratio: aspectRatio,
          fit_mode: fitMode,
          custom_ratio_w: customRatioW,
          custom_ratio_h: customRatioH,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Export failed');
      }
      const mt = data.media_tokens || {};
      setExportResult({
        ...data,
        video_url: appendMediaToken(data.video_url, mt.video),
        srt_url: appendMediaToken(data.srt_url, mt.srt),
        vtt_url: appendMediaToken(data.vtt_url, mt.vtt),
        txt_url: appendMediaToken(data.txt_url, mt.txt),
        romanized_txt_url: appendMediaToken(data.romanized_txt_url, mt.romanized_txt),
      });
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      setExportError(err?.message || 'Failed to export captioned video');
    } finally {
      if (exportAbortRef.current === ctrl) {
        exportAbortRef.current = null;
      }
      setIsExporting(false);
    }
  };

  const triggerBlobDownload = async (relativeUrl: string, downloadName: string) => {
    const sep = relativeUrl.includes('?') ? '&' : '?';
    const fullUrl = `${API_BASE_URL}${relativeUrl}${sep}download=1&name=${encodeURIComponent(downloadName)}`;
    try {
      const r = await makeAuthenticatedRequest(fullUrl);
      if (!r.ok) {
        throw new Error(`Download failed (${r.status})`);
      }
      const blob = await r.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = downloadName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
    } catch (err: any) {
      setExportError(err?.message || 'Authenticated file download failed.');
    }
  };

  const activeCueIndex = useMemo(
    () => cues.findIndex((c) => currentTime >= c.start && currentTime <= c.end),
    [cues, currentTime]
  );
  const activeCue = activeCueIndex >= 0 ? cues[activeCueIndex] : null;
  const sampleCueForLibrary =
    activeCue || cues[0] || (selectedCueId ? cues.find((c) => c.id === selectedCueId) : null) || null;

  const cardBg = isDark
    ? 'bg-gray-900/80 border-gray-800 text-white'
    : 'bg-white border-gray-200 text-gray-900 shadow-sm';
  const subPanelBg = isDark ? 'bg-gray-800/70 border-gray-700/80' : 'bg-gray-50 border-gray-200';
  const inputCls = isDark
    ? 'bg-gray-900 border-gray-700 text-white placeholder-gray-500'
    : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400';

  const currentRatioButtonLabel =
    aspectRatio === 'original'
      ? `Original (${detectedSourceRatio.label})`
      : aspectRatio === 'custom'
      ? `Custom (${customRatioW}:${customRatioH})`
      : aspectRatio;

  return (
    <div className="space-y-5">
      {/* Tool Header */}
      <div className={`rounded-2xl border p-5 ${cardBg}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/15 text-purple-400 text-xs font-semibold">
                <Captions className="w-3.5 h-3.5" />
                <span>AI Captions & Phonetic Transliteration Studio</span>
              </div>
              {accountProfile && (
                <div
                  className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-semibold ${
                    accountProfile.daily_remaining <= 0
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                      : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  }`}
                >
                  <span>
                    Day {accountProfile.day_number}: {accountProfile.daily_used} / {accountProfile.daily_limit} used today
                  </span>
                  <span className="opacity-60">•</span>
                  <span>{accountProfile.daily_remaining} left</span>
                </div>
              )}
              {onOpenProWaitlist && accountProfile?.plan !== 'pro' && (
                <button
                  type="button"
                  onClick={() => onOpenProWaitlist('captions_studio')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-amber-500/20 to-purple-500/20 border border-amber-500/40 hover:border-amber-400 text-amber-300 text-xs font-bold transition"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Upgrade to Pro</span>
                </button>
              )}
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight">
              AI Captions & Subtitle Generator
            </h2>
            <p className={`text-xs sm:text-sm ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
              Convert spoken regional speech (Telugu, Hindi, Tamil, Kannada, Malayalam & more) into synchronized{' '}
              <strong className="text-purple-400">Romanized phonetic captions</strong>—with 30 Creator Presets and adaptive aspect-ratio previews.
            </p>
          </div>

          {videoMeta && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPresetsLibrary(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600/20 border border-purple-500/40 text-purple-300 hover:bg-purple-600/30 text-xs font-bold transition"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Preset Library ({CREATOR_CAPTION_PRESETS.length})
              </button>
              <button
                type="button"
                disabled={uploadProgress !== null || isGenerating}
                onClick={() => fileInputRef.current?.click()}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed ${subPanelBg} hover:border-purple-500/60`}
              >
                <Upload className="w-3.5 h-3.5" />
                {uploadProgress !== null ? `Uploading ${uploadProgress}%` : 'Replace Video'}
              </button>
              <button
                type="button"
                disabled={uploadProgress !== null || isGenerating}
                onClick={handleRemoveVideo}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        disabled={uploadProgress !== null || isGenerating}
        accept="video/mp4,video/quicktime,video/webm,video/x-msvideo,video/x-matroska,.mp4,.mov,.webm,.avi,.mkv"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files;
          if (files && files.length > 1) {
            setUploadError('Please select one video file at a time (max 90 seconds).');
            e.target.value = '';
            return;
          }
          const f = files?.[0];
          if (f) handleFileUpload(f);
          e.target.value = '';
        }}
      />

      {/* STEP 1: Upload Area when no video uploaded */}
      {!videoMeta && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (uploadProgress === null && !isGenerating) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => uploadProgress === null && !isGenerating && fileInputRef.current?.click()}
          className={`rounded-2xl border-2 border-dashed p-10 text-center transition-all ${
            uploadProgress !== null || isGenerating
              ? 'border-purple-500/40 bg-purple-500/5 cursor-not-allowed'
              : isDragging
              ? 'border-purple-500 bg-purple-500/10 scale-[1.01] cursor-pointer'
              : isDark
              ? 'border-gray-700 bg-gray-900/60 hover:border-purple-500/60 cursor-pointer'
              : 'border-gray-300 bg-white hover:border-purple-400 cursor-pointer'
          }`}
        >
          <div className="max-w-lg mx-auto space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-purple-600 to-pink-600 flex items-center justify-center text-white shadow-lg shadow-purple-500/25">
              {uploadProgress !== null ? (
                <Loader2 className="w-8 h-8 animate-spin" />
              ) : (
                <Upload className="w-8 h-8" />
              )}
            </div>

            {uploadProgress !== null ? (
              <div className="space-y-2">
                <p className="text-base font-bold">Uploading video... {uploadProgress}%</p>
                <div className="w-full h-2.5 rounded-full bg-gray-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-purple-500 to-pink-500 transition-all duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            ) : (
              <>
                <div>
                  <h3 className="text-lg font-bold">Drop your podcast, reel, or interview video</h3>
                  <p className={`text-xs sm:text-sm mt-1 ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                    Max duration: <strong className="text-purple-400">1 min 30 sec (90s)</strong> • Supports MP4, MOV, WebM, AVI, MKV up to 500 MB.
                  </p>
                </div>
                <div className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 text-white text-sm font-semibold shadow-md">
                  <Film className="w-4 h-4" />
                  <span>Browse Video File</span>
                </div>
                <div className={`grid grid-cols-1 sm:grid-cols-3 gap-2 pt-3 text-left text-[11px] ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                  <div className={`p-2.5 rounded-xl border ${subPanelBg}`}>
                    <div className="font-bold text-purple-400">Phonetic Romanization</div>
                    <div>"ఇక్కడ ఉన్న" → "Ekkada Vunna"</div>
                  </div>
                  <div className={`p-2.5 rounded-xl border ${subPanelBg}`}>
                    <div className="font-bold text-sky-400">30 Creator Presets</div>
                    <div>MrBeast, Hormozi, Alex Podcast, Neon Karaoke & more</div>
                  </div>
                  <div className={`p-2.5 rounded-xl border ${subPanelBg}`}>
                    <div className="font-bold text-emerald-400">Dynamic Ratio Preview</div>
                    <div>Auto-fits 9:16, 16:9, 1:1, 4:5 & safe zones</div>
                  </div>
                </div>
              </>
            )}

            {uploadError && (
              <div className="mt-3 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs flex items-center justify-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* WORKSPACE WHEN VIDEO IS UPLOADED */}
      {videoMeta && (
        <div className="space-y-5">
          {/* Video File Info + Generation Controls */}
          <div className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${cardBg}`}>
            <div className={`flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border ${subPanelBg}`}>
              <div className="flex items-center gap-3 min-w-0">
                {videoMeta.thumbnail_url ? (
                  <img
                    src={`${API_BASE_URL}${videoMeta.thumbnail_url}`}
                    alt="Video thumbnail"
                    className="w-16 h-11 object-cover rounded-lg border border-white/10 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-11 rounded-lg bg-gray-800 flex items-center justify-center shrink-0">
                    <Film className="w-5 h-5 text-purple-400" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">{videoMeta.originalName}</div>
                  <div className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                    <span>
                      {videoMeta.width}×{videoMeta.height} ({detectedSourceRatio.label} {detectedSourceRatio.orientation})
                    </span>
                    <span>•</span>
                    <span>{formatTime(videoMeta.duration)}</span>
                    <span>•</span>
                    <span>{videoMeta.fps} FPS</span>
                    <span>•</span>
                    <span>{formatBytes(videoMeta.file_size)}</span>
                    <span>•</span>
                    <span className={videoMeta.has_audio ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                      {videoMeta.has_audio ? 'Audio Track Ready' : 'No Audio Track'}
                    </span>
                  </div>
                </div>
              </div>

              {detectedLang && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
                    <Globe className="w-3.5 h-3.5" />
                    Detected: {detectedLang.name} ({detectedLang.code})
                    {detectedLang.confidence > 0 ? ` • ${Math.round(detectedLang.confidence * 100)}%` : ''}
                  </span>
                  {engineLabel && (
                    <span className="text-[11px] px-2.5 py-1 rounded-full bg-purple-500/15 text-purple-300 font-medium">
                      {engineLabel}
                    </span>
                  )}
                  {validationReport && validationReport.expected_chunks > 0 && (
                    <span
                      className="text-[11px] px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-300 font-medium"
                      title={`Chunks: ${validationReport.completed_chunks}/${validationReport.expected_chunks}, Speech coverage: ${Math.round(validationReport.speech_coverage_ratio * 100)}%`}
                    >
                      {validationReport.completed_chunks}/{validationReport.expected_chunks} chunks •{' '}
                      {Math.round(validationReport.speech_coverage_ratio * 100)}% synced
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Caption Mode Selection */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[
                {
                  id: 'transliteration' as CaptionMode,
                  title: 'Mode A: Phonetic Transliteration',
                  badge: 'Primary / Default',
                  desc: 'Converts spoken Telugu/Hindi/Tamil/Kannada/Malayalam into Romanized English letters without translating.',
                  example: '"ఇక్కడ ఉన్న..." → "Ekkada Vunna..."',
                },
                {
                  id: 'original' as CaptionMode,
                  title: 'Mode B: Original Script',
                  badge: 'Native Script',
                  desc: 'Displays speech in its native script writing system as spoken by the speaker.',
                  example: '"ఇక్కడ ఉన్న ప్రతి ఒక్కరికీ నమస్కారం"',
                },
                {
                  id: 'translation' as CaptionMode,
                  title: 'Mode C: Translation Subtitles',
                  badge: 'Optional Translate',
                  desc: 'Translates the meaning of spoken audio into your chosen target subtitle language.',
                  example: '"Greetings to everyone here."',
                },
              ].map((m) => {
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={isGenerating || isConvertingMode}
                    onClick={() => handleSwitchMode(m.id)}
                    className={`text-left p-3.5 rounded-xl border transition-all ${
                      active
                        ? 'border-purple-500 bg-purple-500/15 ring-1 ring-purple-500/40'
                        : `${subPanelBg} hover:border-purple-500/40`
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">{m.title}</span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                          m.id === 'transliteration'
                            ? 'bg-purple-500 text-white'
                            : 'bg-gray-700/60 text-gray-300'
                        }`}
                      >
                        {m.badge}
                      </span>
                    </div>
                    <p className={`text-[11px] mt-1 leading-snug ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                      {m.desc}
                    </p>
                    <div className="text-[11px] mt-1.5 font-mono text-purple-300 truncate">{m.example}</div>
                  </button>
                );
              })}
            </div>

            {/* Language + Generate Bar */}
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[210px] flex-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-1">
                  Spoken Language
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl border text-xs font-medium ${inputCls}`}
                >
                  {languages.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>

              {mode === 'translation' && (
                <div className="min-w-[180px]">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-1">
                    Translate To
                  </label>
                  <select
                    value={targetLanguage}
                    onChange={(e) => {
                      const next = e.target.value;
                      setTargetLanguage(next);
                      if (cues.length > 0) handleSwitchMode('translation', next);
                    }}
                    className={`w-full px-3 py-2 rounded-xl border text-xs font-medium ${inputCls}`}
                  >
                    {TARGET_TRANSLATION_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                disabled={
                  isGenerating ||
                  isConvertingMode ||
                  uploadProgress !== null ||
                  !videoMeta.has_audio ||
                  (accountProfile ? accountProfile.daily_remaining <= 0 : false)
                }
                onClick={handleGenerateCaptions}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-lg shadow-purple-500/20 transition"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Analyzing & Transcribing...</span>
                  </>
                ) : isConvertingMode ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Updating Mode...</span>
                  </>
                ) : accountProfile && accountProfile.daily_remaining <= 0 ? (
                  <>
                    <Clock className="w-4 h-4" />
                    <span>Daily Limit Reached (Resets 12:00 AM IST)</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    <span>{cues.length > 0 ? 'Re-Generate Captions' : 'Generate AI Captions'}</span>
                  </>
                )}
              </button>

              {isGenerating && (
                <button
                  type="button"
                  onClick={handleCancelGeneration}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-bold transition"
                >
                  <span>Cancel</span>
                </button>
              )}
            </div>

            {isGenerating && (
              <div className={`p-3.5 rounded-xl border space-y-2 ${subPanelBg}`}>
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-purple-300 flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                    {genStageLabel || 'Processing audio...'}
                  </span>
                  <span>{genProgress}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-gray-900 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-purple-500 via-pink-500 to-sky-400 transition-all duration-300"
                    style={{ width: `${genProgress}%` }}
                  />
                </div>
              </div>
            )}

            {genError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{genError}</span>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateCaptions}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 font-semibold shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  Retry
                </button>
              </div>
            )}
          </div>

          {/* Main Interactive Preview + Editor Grid */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* LEFT: Dynamic Aspect Ratio Preview Stage + Synchronized Timeline */}
            <div className={`xl:col-span-7 rounded-2xl border p-4 space-y-4 ${cardBg}`}>
              {/* Heading + Aspect Ratio Selector + Safe Zones + Preview Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <Film className="w-4 h-4 text-purple-400" />
                    <span>
                      {previewExportedVideo
                        ? 'Exported MP4 Preview (Burned Captions)'
                        : 'Live Caption Overlay Preview'}
                    </span>
                  </div>

                  {/* Aspect Ratio Selector Dropdown */}
                  <div ref={ratioMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setShowRatioMenu((o) => !o)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition ${
                        aspectRatio !== 'original'
                          ? 'bg-purple-600/20 border-purple-500/60 text-purple-300'
                          : `${subPanelBg} hover:border-purple-500/50`
                      }`}
                    >
                      <span
                        className="inline-block border border-current rounded-[2px]"
                        style={{
                          width: isPortraitCanvas ? '9px' : activeRatioValue === 1 ? '11px' : '14px',
                          height: isPortraitCanvas ? '14px' : activeRatioValue === 1 ? '11px' : '9px',
                        }}
                      />
                      <span>{currentRatioButtonLabel}</span>
                      <ChevronDown className="w-3.5 h-3.5 opacity-75" />
                    </button>

                    {showRatioMenu && (
                      <div
                        className={`absolute left-0 top-full mt-1.5 w-72 rounded-xl border shadow-2xl z-40 p-2 space-y-1 max-h-96 overflow-y-auto studio-scroll ${
                          isDark ? 'bg-[#121621] border-gray-700 text-white' : 'bg-white border-gray-200 text-gray-900'
                        }`}
                      >
                        <div className="px-2 py-1 text-[10px] uppercase tracking-wider text-gray-400 font-bold">
                          Preview & Framing Ratio
                        </div>
                        {ASPECT_RATIO_OPTIONS.map((opt) => {
                          const selected = aspectRatio === opt.id;
                          const ratioNum =
                            opt.id === 'original'
                              ? videoMeta.width / Math.max(1, videoMeta.height)
                              : opt.w / Math.max(1, opt.h);
                          const iconW = ratioNum >= 1 ? 16 : Math.max(7, Math.round(16 * ratioNum));
                          const iconH = ratioNum >= 1 ? Math.max(7, Math.round(16 / ratioNum)) : 16;

                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setAspectRatio(opt.id);
                                setPreviewExportedVideo(false);
                                setExportResult(null);
                                if (opt.id !== 'custom') setShowRatioMenu(false);
                              }}
                              className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 text-left text-xs transition ${
                                selected
                                  ? 'bg-purple-600/25 border border-purple-500/50 text-purple-200'
                                  : 'hover:bg-white/5 border border-transparent'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-5 h-5 flex items-center justify-center shrink-0">
                                  <span
                                    className="border-2 border-current rounded-[2px] opacity-85"
                                    style={{ width: `${iconW}px`, height: `${iconH}px` }}
                                  />
                                </div>
                                <div className="min-w-0">
                                  <div className="font-bold">
                                    {opt.label}
                                    {opt.id === 'original' ? ` (${detectedSourceRatio.label})` : ''}
                                  </div>
                                  <div className="text-[10px] text-gray-400 truncate">{opt.useCase}</div>
                                </div>
                              </div>
                              {selected && <Check className="w-3.5 h-3.5 text-purple-400 shrink-0" />}
                            </button>
                          );
                        })}

                        {aspectRatio === 'custom' && (
                          <div className="p-2 mt-1 rounded-lg bg-black/30 border border-white/10 flex items-center gap-2 text-xs">
                            <span className="text-[11px] text-gray-400">W:H</span>
                            <input
                              type="number"
                              min={1}
                              max={32}
                              value={customRatioW}
                              onChange={(e) => setCustomRatioW(Math.max(1, Number(e.target.value) || 1))}
                              className={`w-14 px-2 py-1 rounded border text-xs ${inputCls}`}
                            />
                            <span>:</span>
                            <input
                              type="number"
                              min={1}
                              max={32}
                              value={customRatioH}
                              onChange={(e) => setCustomRatioH(Math.max(1, Number(e.target.value) || 1))}
                              className={`w-14 px-2 py-1 rounded border text-xs ${inputCls}`}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {aspectRatio !== 'original' && (
                    <div className={`inline-flex rounded-lg border p-0.5 text-[11px] ${subPanelBg}`}>
                      {[
                        { id: 'crop', label: 'Fill' },
                        { id: 'blur_fill', label: 'Blur BG' },
                        { id: 'pad', label: 'Fit' },
                      ].map((fm) => (
                        <button
                          key={fm.id}
                          type="button"
                          onClick={() => {
                            setFitMode(fm.id as FramingFitMode);
                            setExportResult(null);
                          }}
                          className={`px-2 py-0.5 rounded-md font-semibold transition ${
                            fitMode === fm.id
                              ? 'bg-purple-600 text-white'
                              : 'text-gray-400 hover:text-white'
                          }`}
                        >
                          {fm.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowSafeZones((s) => !s)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition ${
                      showSafeZones
                        ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                        : `${subPanelBg} text-gray-300`
                    }`}
                    title="Toggle platform safe-area guides"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Safe Zones</span>
                  </button>

                  {exportResult && (
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewExportedVideo((v) => !v);
                        setIsPlaying(false);
                      }}
                      className="text-xs px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-semibold"
                    >
                      {previewExportedVideo ? 'Live Editor Preview' : 'Preview Exported MP4'}
                    </button>
                  )}
                </div>
              </div>

              {/* Dynamic Aspect-Adaptive Preview Canvas Stage */}
              <div className="w-full rounded-xl bg-[#07090E] border border-white/10 p-3 sm:p-4 flex flex-col items-center justify-center min-h-[340px]">
                <div
                  ref={previewCanvasRef}
                  className="relative overflow-hidden rounded-xl bg-black border border-white/15 shadow-2xl transition-all duration-200"
                  style={{
                    aspectRatio: `${activeRatioValue}`,
                    height: isPortraitCanvas
                      ? 'min(540px, 65vh)'
                      : activeRatioValue <= 1.06
                      ? 'min(450px, 58vh)'
                      : 'auto',
                    width:
                      !isPortraitCanvas && activeRatioValue > 1.06
                        ? '100%'
                        : 'auto',
                    maxWidth: '100%',
                    maxHeight: '540px',
                  }}
                >
                  {/* Optional Blur-Fill background video when switching aspect ratio without cropping */}
                  {!previewExportedVideo &&
                    aspectRatio !== 'original' &&
                    fitMode === 'blur_fill' && (
                      <video
                        ref={blurBgVideoRef}
                        src={`${API_BASE_URL}${videoMeta.url}`}
                        muted
                        playsInline
                        className="absolute inset-0 w-full h-full object-cover blur-xl scale-110 opacity-75 pointer-events-none"
                      />
                    )}

                  <video
                    ref={videoRef}
                    src={`${API_BASE_URL}${
                      previewExportedVideo && exportResult ? exportResult.video_url : videoMeta.url
                    }`}
                    className={`relative z-0 w-full h-full ${
                      previewExportedVideo
                        ? 'object-contain'
                        : aspectRatio === 'original'
                        ? 'object-contain'
                        : fitMode === 'crop'
                        ? 'object-cover'
                        : 'object-contain'
                    }`}
                    muted={isMuted}
                    playsInline
                    onClick={() => {
                      setCaptionSelected(false);
                      togglePlay();
                    }}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onEnded={() => setIsPlaying(false)}
                    onTimeUpdate={(e) => setCurrentTime((e.target as HTMLVideoElement).currentTime)}
                  />

                  {!previewExportedVideo && (
                    <CaptionOverlayPreview
                      cue={activeCue}
                      cueIndex={activeCueIndex >= 0 ? activeCueIndex : 0}
                      currentTime={currentTime}
                      styleConfig={style}
                      boxWidth={canvasDims.w}
                      boxHeight={canvasDims.h}
                      showSafeZones={showSafeZones}
                      isPortrait={isPortraitCanvas}
                      interactive={true}
                      isSelected={captionSelected}
                      onSelect={() => {
                        setCaptionSelected(true);
                        if (activeCue) setSelectedCueId(activeCue.id);
                      }}
                      onUpdateTransform={(patch, commit) => updateActiveStyle(patch, Boolean(commit))}
                      onResetPosition={handleResetPosition}
                      onResetSize={handleResetSize}
                      onApplyOverrideToAll={handleApplyOverrideToAll}
                    />
                  )}
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-center gap-3 text-[11px] text-gray-400">
                  <span>
                    {captionSelected
                      ? 'Caption selected — drag to move, drag handles to resize, Arrow keys to nudge, Esc to deselect'
                      : 'Click caption text on video to drag or resize directly'}
                  </span>
                  {aspectRatio !== 'original' && !previewExportedVideo && (
                    <span>
                      • Framing: <strong className="text-purple-300">{currentRatioButtonLabel}</strong> ({fitMode === 'crop' ? 'Smart Fill Crop' : fitMode === 'blur_fill' ? 'Blur-Fill Fit' : 'Letterbox Pad'})
                    </span>
                  )}
                </div>
              </div>

              {/* Transport Controls + Undo/Redo */}
              <div className={`flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-xl border ${subPanelBg}`}>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="w-9 h-9 rounded-lg bg-purple-600 hover:bg-purple-500 text-white flex items-center justify-center transition"
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsMuted((m) => !m)}
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center ${subPanelBg}`}
                    title={isMuted ? 'Unmute' : 'Mute'}
                  >
                    {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  <span className="text-xs font-mono px-2">
                    {formatTime(currentTime)} / {formatTime(videoMeta.duration)}
                  </span>
                  <div className="h-4 w-px bg-white/10 mx-1" />
                  <button
                    type="button"
                    disabled={historyIdx <= 0}
                    onClick={handleUndo}
                    title="Undo (Ctrl+Z)"
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center disabled:opacity-35 ${subPanelBg}`}
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={historyIdx >= history.length - 1}
                    onClick={handleRedo}
                    title="Redo (Ctrl+Y)"
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center disabled:opacity-35 ${subPanelBg}`}
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  {[0.5, 1, 1.5, 2].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setPlaybackRate(spd)}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold ${
                        playbackRate === spd
                          ? 'bg-purple-600 text-white'
                          : isDark
                          ? 'bg-gray-900 text-gray-300'
                          : 'bg-white text-gray-700 border'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>

              {/* Synchronized Timeline Bar */}
              <div className={`p-3 rounded-xl border space-y-2 ${subPanelBg}`}>
                <div className="flex items-center justify-between text-[11px] font-semibold text-gray-400">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-purple-400" />
                    Synchronized Caption Timeline ({cues.length} segments)
                  </span>
                  <span>Click any block to jump</span>
                </div>

                <div
                  className="relative h-14 rounded-lg bg-gray-950/80 border border-white/10 overflow-hidden cursor-pointer select-none"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    seekTo(frac * (videoMeta.duration || 1));
                  }}
                >
                  {cues.map((c) => {
                    const dur = Math.max(0.1, videoMeta.duration || 1);
                    const leftPct = (c.start / dur) * 100;
                    const widthPct = Math.max(1.2, ((c.end - c.start) / dur) * 100);
                    const isActive = activeCue?.id === c.id;
                    const isSelected = selectedCueId === c.id;
                    return (
                      <div
                        key={c.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedCueId(c.id);
                          seekTo(c.start);
                        }}
                        title={`${formatTime(c.start)} - ${formatTime(c.end)}: ${c.text}`}
                        className={`absolute top-2 bottom-2 rounded-md px-1.5 flex items-center text-[10px] font-medium truncate border transition ${
                          isActive
                            ? 'bg-purple-600/80 border-purple-300 text-white z-10'
                            : isSelected
                            ? 'bg-sky-600/60 border-sky-300 text-white'
                            : 'bg-gray-800/90 border-gray-600/70 text-gray-300 hover:bg-gray-700'
                        }`}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      >
                        <span className="truncate">{c.text}</span>
                      </div>
                    );
                  })}

                  <div
                    className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-rose-500 z-20"
                    style={{
                      left: `${Math.min(100, (currentTime / Math.max(0.1, videoMeta.duration || 1)) * 100)}%`,
                    }}
                  >
                    <div className="w-2.5 h-2.5 -ml-1 rounded-full bg-rose-500" />
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT: Tabbed Editor / Style Customization / Export */}
            <div className={`xl:col-span-5 rounded-2xl border flex flex-col overflow-hidden ${cardBg}`}>
              <div className="grid grid-cols-3 border-b border-white/10">
                {[
                  { id: 'edit', label: 'Edit Captions', icon: Type },
                  { id: 'style', label: 'Customize Style', icon: Palette },
                  { id: 'export', label: 'Export', icon: Download },
                ].map((t) => {
                  const Icon = t.icon;
                  const active = rightTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setRightTab(t.id as any)}
                      className={`py-3 px-2 flex items-center justify-center gap-1.5 text-xs font-bold border-b-2 transition ${
                        active
                          ? 'border-purple-500 text-purple-400 bg-purple-500/10'
                          : 'border-transparent text-gray-400 hover:text-gray-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="p-4 flex-1 overflow-y-auto studio-scroll max-h-[680px] space-y-3">
                {/* TAB 1: EDIT CAPTIONS */}
                {rightTab === 'edit' && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-gray-400">
                        {cues.length} caption segment{cues.length === 1 ? '' : 's'}
                      </span>
                      <button
                        type="button"
                        onClick={handleAddCueAtPlayhead}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-purple-600/20 border border-purple-500/40 text-purple-300 text-xs font-semibold hover:bg-purple-600/30"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add at Playhead
                      </button>
                    </div>

                    {cues.length === 0 ? (
                      <div className={`p-8 text-center rounded-xl border ${subPanelBg}`}>
                        <Languages className="w-8 h-8 mx-auto text-purple-400 mb-2 opacity-80" />
                        <p className="text-xs font-semibold">No captions generated yet</p>
                        <p className="text-[11px] text-gray-400 mt-1">
                          Select your caption mode above and click <strong>Generate AI Captions</strong>.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {cues.map((cue, idx) => {
                          const isActive = activeCue?.id === cue.id;
                          const isSelected = selectedCueId === cue.id;
                          const isRegen = regeneratingCueId === cue.id;
                          return (
                            <div
                              key={cue.id}
                              onClick={() => {
                                setSelectedCueId(cue.id);
                                seekTo(cue.start);
                              }}
                              className={`p-3 rounded-xl border transition cursor-pointer space-y-2 ${
                                isActive
                                  ? 'border-purple-500 bg-purple-500/10'
                                  : isSelected
                                  ? 'border-sky-500/70 bg-sky-500/5'
                                  : `${subPanelBg} hover:border-gray-600`
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-purple-400">
                                  #{idx + 1}
                                  {style.speakerLabels ? ` • ${idx % 2 === 1 ? 'Guest' : 'Host'}` : ''}
                                </span>
                                <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                                  <input
                                    type="number"
                                    step="0.05"
                                    value={cue.start}
                                    onChange={(e) => updateCueTiming(cue.id, 'start', e.target.value)}
                                    className={`w-16 px-1.5 py-0.5 rounded border text-[11px] font-mono ${inputCls}`}
                                    title="Start (seconds)"
                                  />
                                  <span className="text-[10px] text-gray-500">→</span>
                                  <input
                                    type="number"
                                    step="0.05"
                                    value={cue.end}
                                    onChange={(e) => updateCueTiming(cue.id, 'end', e.target.value)}
                                    className={`w-16 px-1.5 py-0.5 rounded border text-[11px] font-mono ${inputCls}`}
                                    title="End (seconds)"
                                  />
                                </div>
                              </div>

                              <textarea
                                rows={2}
                                value={cue.text}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => updateCueText(cue.id, e.target.value)}
                                className={`w-full px-2.5 py-1.5 rounded-lg border text-xs leading-relaxed resize-none ${inputCls}`}
                              />

                              {cue.original_text && cue.original_text !== cue.text && (
                                <div className="text-[10px] text-gray-400 truncate">
                                  Native: {cue.original_text}
                                </div>
                              )}

                              <div
                                className="flex flex-wrap items-center justify-end gap-1.5 pt-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  disabled={isRegen}
                                  onClick={() => handleRegenerateCue(cue)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-gray-800 hover:bg-gray-700 text-[10px] font-semibold text-sky-300"
                                >
                                  {isRegen ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <RefreshCw className="w-3 h-3" />
                                  )}
                                  Regenerate
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSplitCue(cue.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-gray-800 hover:bg-gray-700 text-[10px] font-semibold text-gray-300"
                                >
                                  <Scissors className="w-3 h-3" />
                                  Split
                                </button>
                                {idx < cues.length - 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleMergeNext(cue.id)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-gray-800 hover:bg-gray-700 text-[10px] font-semibold text-gray-300"
                                  >
                                    <Combine className="w-3 h-3" />
                                    Merge
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCue(cue.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-rose-500/15 hover:bg-rose-500/30 text-[10px] font-semibold text-rose-300"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                {/* TAB 2: CUSTOMIZE STYLE */}
                {rightTab === 'style' && (
                  <div className="space-y-4 text-xs">
                    {/* Edit Scope Selector (All Captions vs Selected Cue) */}
                    {cues.length > 0 && (
                      <div className={`p-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${subPanelBg}`}>
                        <div className="flex items-center gap-1">
                          {[
                            { id: 'all', label: 'All Captions' },
                            { id: 'selected', label: 'Selected Cue Only' },
                          ].map((sc) => (
                            <button
                              key={sc.id}
                              type="button"
                              onClick={() => setEditScope(sc.id as any)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                                editScope === sc.id
                                  ? 'bg-violet-600 text-white'
                                  : 'text-gray-400 hover:text-white'
                              }`}
                            >
                              {sc.label}
                            </button>
                          ))}
                        </div>
                        {targetCue?.styleOverride && (
                          <button
                            type="button"
                            onClick={handleApplyOverrideToAll}
                            className="px-2 py-1 rounded-lg bg-violet-500/20 border border-violet-500/40 text-violet-300 text-[10px] font-bold hover:bg-violet-500/30"
                          >
                            Apply Cue to All
                          </button>
                        )}
                      </div>
                    )}

                    {/* Creator Style Presets Header with Arrow Button > */}
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => setShowPresetsLibrary(true)}
                        className="w-full flex items-center justify-between gap-2 group py-1 text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-300 group-hover:text-purple-400 transition">
                            Creator Style Presets
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 font-semibold">
                            {CREATOR_CAPTION_PRESETS.length} Styles
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-400 group-hover:translate-x-0.5 transition">
                          <span>Browse Library</span>
                          <ChevronRight className="w-4 h-4" />
                        </span>
                      </button>

                      {/* Compact 6 Quick-Pick Cards */}
                      <div className="grid grid-cols-2 gap-2">
                        {quickPickPresets.map((p) => {
                          const isSelected = displayedStyle.presetId === p.id || displayedStyle.presetName === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => handleApplyPreset(p)}
                              className={`p-2 rounded-xl border text-left transition overflow-hidden ${
                                isSelected
                                  ? 'border-purple-500 bg-purple-500/15 ring-1 ring-purple-500/30'
                                  : `${subPanelBg} hover:border-purple-500/40`
                              }`}
                            >
                              <div
                                className={`mb-1.5 h-8 rounded-md bg-gradient-to-r ${p.backdropGradient} flex items-center justify-center px-2 overflow-hidden border border-white/10`}
                              >
                                <span
                                  className="truncate text-[11px]"
                                  style={{
                                    fontFamily: `"${p.style.fontFamily}", sans-serif`,
                                    fontWeight: p.style.fontWeight,
                                    color: p.style.textColor,
                                    textShadow: `0 0 6px ${p.style.highlightColor}`,
                                  }}
                                >
                                  {p.style.uppercase ? 'SAMPLE TEXT' : 'Sample '}
                                  <span style={{ color: p.style.highlightColor }}>
                                    {p.style.uppercase ? 'POP' : 'Word'}
                                  </span>
                                </span>
                              </div>
                              <div className="font-bold truncate">{p.name}</div>
                              <div className="text-[10px] text-purple-400 truncate">{p.categoryLabel}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Typography */}
                    <div className="grid grid-cols-2 gap-3 items-end">
                      <div>
                        <label className="block text-[11px] text-gray-400 mb-1">Font Family</label>
                        <select
                          value={displayedStyle.fontFamily}
                          onChange={(e) =>
                            updateActiveStyle({ presetId: undefined, presetName: 'custom', fontFamily: e.target.value })
                          }
                          className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${inputCls}`}
                        >
                          {FONT_FAMILIES.map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </select>
                      </div>
                      <PremiumSlider
                        label="Font Size"
                        value={displayedStyle.fontSize}
                        min={14}
                        max={64}
                        step={1}
                        unit="px"
                        isDark={isDark}
                        onChange={(v) => updateActiveStyle({ presetId: undefined, presetName: 'custom', fontSize: v }, false)}
                        onChangeEnd={(v) => updateActiveStyle({ presetId: undefined, presetName: 'custom', fontSize: v }, true)}
                      />
                    </div>

                    {/* Font Weight & Letter Spacing */}
                    <div className="grid grid-cols-2 gap-3">
                      <PremiumSlider
                        label="Font Weight"
                        value={displayedStyle.fontWeight}
                        min={400}
                        max={900}
                        step={100}
                        isDark={isDark}
                        onChange={(v) =>
                          updateActiveStyle({ presetId: undefined, presetName: 'custom', fontWeight: v, bold: v >= 700 }, false)
                        }
                        onChangeEnd={(v) =>
                          updateActiveStyle({ presetId: undefined, presetName: 'custom', fontWeight: v, bold: v >= 700 }, true)
                        }
                      />
                      <PremiumSlider
                        label="Letter Spacing"
                        value={displayedStyle.letterSpacing}
                        min={-0.04}
                        max={0.12}
                        step={0.01}
                        formatValue={(v) => `${v.toFixed(2)}em`}
                        isDark={isDark}
                        onChange={(v) =>
                          updateActiveStyle({ presetId: undefined, presetName: 'custom', letterSpacing: v }, false)
                        }
                        onChangeEnd={(v) =>
                          updateActiveStyle({ presetId: undefined, presetName: 'custom', letterSpacing: v }, true)
                        }
                      />
                    </div>

                    {/* Bold / Italic / Uppercase / Word Highlight / Speaker Badges */}
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { key: 'bold', label: 'Bold' },
                        { key: 'italic', label: 'Italic' },
                        { key: 'uppercase', label: 'UPPERCASE' },
                        { key: 'wordHighlight', label: 'Word Highlight' },
                        { key: 'speakerLabels', label: 'Dual Speaker Tags' },
                      ].map((flag) => {
                        const active = Boolean((displayedStyle as any)[flag.key]);
                        return (
                          <button
                            key={flag.key}
                            type="button"
                            onClick={() =>
                              updateActiveStyle({ presetId: undefined, presetName: 'custom', [flag.key]: !active })
                            }
                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition ${
                              active
                                ? 'bg-purple-600 text-white border-purple-500'
                                : `${subPanelBg} text-gray-300`
                            }`}
                          >
                            {flag.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Colors */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { key: 'textColor', label: 'Text' },
                        { key: 'highlightColor', label: 'Highlight' },
                        { key: 'bgColor', label: 'Box BG' },
                        { key: 'outlineColor', label: 'Outline' },
                      ].map((c) => (
                        <label
                          key={c.key}
                          className={`p-2 rounded-lg border flex flex-col items-center gap-1 cursor-pointer ${subPanelBg}`}
                        >
                          <span className="text-[10px] text-gray-400">{c.label}</span>
                          <input
                            type="color"
                            value={(displayedStyle as any)[c.key]}
                            onChange={(e) =>
                              updateActiveStyle({ presetId: undefined, presetName: 'custom', [c.key]: e.target.value })
                            }
                            className="w-8 h-6 rounded cursor-pointer bg-transparent border-0"
                          />
                        </label>
                      ))}
                    </div>

                    {/* Box Opacity, Radius, Outline, Shadow */}
                    <div className="grid grid-cols-2 gap-3">
                      <PremiumSlider
                        label="Box Opacity"
                        value={displayedStyle.bgOpacity}
                        min={0}
                        max={1}
                        step={0.05}
                        formatValue={(v) => `${Math.round(v * 100)}%`}
                        isDark={isDark}
                        onChange={(v) => updateActiveStyle({ presetId: undefined, presetName: 'custom', bgOpacity: v }, false)}
                        onChangeEnd={(v) => updateActiveStyle({ presetId: undefined, presetName: 'custom', bgOpacity: v }, true)}
                      />
                      <PremiumSlider
                        label="Box Radius"
                        value={displayedStyle.bgRadius ?? 10}
                        min={0}
                        max={28}
                        step={1}
                        unit="px"
                        isDark={isDark}
                        onChange={(v) => updateActiveStyle({ presetId: undefined, presetName: 'custom', bgRadius: v }, false)}
                        onChangeEnd={(v) => updateActiveStyle({ presetId: undefined, presetName: 'custom', bgRadius: v }, true)}
                      />
                      <PremiumSlider
                        label="Outline Thickness"
                        value={displayedStyle.outlineWidth}
                        min={0}
                        max={10}
                        step={1}
                        unit="px"
                        isDark={isDark}
                        onChange={(v) => updateActiveStyle({ presetId: undefined, presetName: 'custom', outlineWidth: v }, false)}
                        onChangeEnd={(v) => updateActiveStyle({ presetId: undefined, presetName: 'custom', outlineWidth: v }, true)}
                      />
                      <PremiumSlider
                        label="Shadow Intensity"
                        value={displayedStyle.shadowDepth}
                        min={0}
                        max={8}
                        step={1}
                        unit="px"
                        isDark={isDark}
                        onChange={(v) => updateActiveStyle({ presetId: undefined, presetName: 'custom', shadowDepth: v }, false)}
                        onChangeEnd={(v) => updateActiveStyle({ presetId: undefined, presetName: 'custom', shadowDepth: v }, true)}
                      />
                    </div>

                    {/* Bidirectional Canvas Position, Width & 9-Point Anchor Grid */}
                    <div className={`p-3 rounded-xl border space-y-3 ${subPanelBg}`}>
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-gray-300">
                          Canvas Position & Box Size
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleResetPosition}
                            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-semibold"
                          >
                            Reset Pos
                          </button>
                          <button
                            type="button"
                            onClick={handleResetSize}
                            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-semibold"
                          >
                            Reset Size
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <PremiumSlider
                          label="Horizontal Position (X)"
                          value={displayedStyle.xPercent}
                          min={6}
                          max={94}
                          step={0.5}
                          unit="%"
                          isDark={isDark}
                          onChange={(v) => updateActiveStyle({ xPercent: v }, false)}
                          onChangeEnd={(v) => updateActiveStyle({ xPercent: v }, true)}
                        />
                        <PremiumSlider
                          label="Vertical Position (Y)"
                          value={displayedStyle.yPercent}
                          min={8}
                          max={92}
                          step={0.5}
                          unit="%"
                          isDark={isDark}
                          onChange={(v) =>
                            updateActiveStyle({
                              yPercent: v,
                              position: v < 33 ? 'top' : v <= 67 ? 'center' : 'bottom',
                            }, false)
                          }
                          onChangeEnd={(v) =>
                            updateActiveStyle({
                              yPercent: v,
                              position: v < 33 ? 'top' : v <= 67 ? 'center' : 'bottom',
                            }, true)
                          }
                        />
                        <PremiumSlider
                          label="Caption Width"
                          value={displayedStyle.captionWidthPercent}
                          min={24}
                          max={94}
                          step={1}
                          unit="%"
                          isDark={isDark}
                          onChange={(v) => updateActiveStyle({ captionWidthPercent: v }, false)}
                          onChangeEnd={(v) => updateActiveStyle({ captionWidthPercent: v }, true)}
                        />
                        <div>
                          <label className="block text-[10px] text-gray-400 mb-1">Text Alignment</label>
                          <div className="grid grid-cols-3 gap-1">
                            {[
                              { id: 'left', icon: AlignLeft },
                              { id: 'center', icon: AlignCenter },
                              { id: 'right', icon: AlignRight },
                            ].map((a) => {
                              const Icon = a.icon;
                              return (
                                <button
                                  key={a.id}
                                  type="button"
                                  onClick={() => updateActiveStyle({ align: a.id as any })}
                                  className={`py-1.5 rounded-lg border flex justify-center ${
                                    displayedStyle.align === a.id
                                      ? 'bg-purple-600 text-white border-purple-500'
                                      : subPanelBg
                                  }`}
                                >
                                  <Icon className="w-3.5 h-3.5" />
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      {/* 9-Point Quick Canvas Placement Grid */}
                      <div>
                        <label className="block text-[10px] text-gray-400 mb-1.5">Quick 9-Point Placement</label>
                        <div className="grid grid-cols-3 gap-1">
                          {[
                            { label: 'Top-Left', x: 24, y: 15, pos: 'top', align: 'left' },
                            { label: 'Top-Center', x: 50, y: 15, pos: 'top', align: 'center' },
                            { label: 'Top-Right', x: 76, y: 15, pos: 'top', align: 'right' },
                            { label: 'Mid-Left', x: 24, y: 50, pos: 'center', align: 'left' },
                            { label: 'Center', x: 50, y: 50, pos: 'center', align: 'center' },
                            { label: 'Mid-Right', x: 76, y: 50, pos: 'center', align: 'right' },
                            { label: 'Bot-Left', x: 24, y: 84, pos: 'bottom', align: 'left' },
                            { label: 'Bot-Center', x: 50, y: 84, pos: 'bottom', align: 'center' },
                            { label: 'Bot-Right', x: 76, y: 84, pos: 'bottom', align: 'right' },
                          ].map((pt) => {
                            const activePt =
                              Math.abs(displayedStyle.xPercent - pt.x) <= 4 &&
                              Math.abs(displayedStyle.yPercent - pt.y) <= 4;
                            return (
                              <button
                                key={pt.label}
                                type="button"
                                onClick={() =>
                                  updateActiveStyle({
                                    xPercent: pt.x,
                                    yPercent: pt.y,
                                    position: pt.pos as any,
                                    align: pt.align as any,
                                  })
                                }
                                className={`py-1 px-1.5 rounded text-[10px] font-semibold border transition ${
                                  activePt
                                    ? 'bg-violet-600 text-white border-violet-400'
                                    : 'bg-black/25 border-white/10 text-gray-300 hover:border-violet-400/50'
                                }`}
                              >
                                {pt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Line Spacing, Max Chars, Highlight Mode & Animation */}
                    <div className="grid grid-cols-2 gap-3">
                      <PremiumSlider
                        label="Line Spacing"
                        value={displayedStyle.lineSpacing}
                        min={1.0}
                        max={1.8}
                        step={0.05}
                        formatValue={(v) => `${v.toFixed(2)}x`}
                        isDark={isDark}
                        onChange={(v) => updateActiveStyle({ lineSpacing: v }, false)}
                        onChangeEnd={(v) => updateActiveStyle({ lineSpacing: v }, true)}
                      />
                      <PremiumSlider
                        label="Max Chars / Line"
                        value={displayedStyle.maxCharsPerLine}
                        min={14}
                        max={64}
                        step={2}
                        isDark={isDark}
                        onChange={(v) => updateActiveStyle({ maxCharsPerLine: v }, false)}
                        onChangeEnd={(v) => updateActiveStyle({ maxCharsPerLine: v }, true)}
                      />
                      <PremiumSlider
                        label="Anim Duration"
                        value={displayedStyle.animationDuration}
                        min={80}
                        max={600}
                        step={20}
                        unit="ms"
                        isDark={isDark}
                        onChange={(v) => updateActiveStyle({ animationDuration: v }, false)}
                        onChangeEnd={(v) => updateActiveStyle({ animationDuration: v }, true)}
                      />
                      <PremiumSlider
                        label="Anim Intensity"
                        value={displayedStyle.animationIntensity}
                        min={0.4}
                        max={2.0}
                        step={0.1}
                        formatValue={(v) => `${v.toFixed(1)}x`}
                        isDark={isDark}
                        onChange={(v) => updateActiveStyle({ animationIntensity: v }, false)}
                        onChangeEnd={(v) => updateActiveStyle({ animationIntensity: v }, true)}
                      />
                      <div>
                        <label className="block text-[10px] text-gray-400 mb-1">Highlight Mode</label>
                        <select
                          value={displayedStyle.highlightMode}
                          onChange={(e) =>
                            updateActiveStyle({ highlightMode: e.target.value as CaptionHighlightMode })
                          }
                          className={`w-full px-2 py-1.5 rounded-lg border text-xs ${inputCls}`}
                        >
                          <option value="word-color">Word Color</option>
                          <option value="word-pill">Word Highlight Box</option>
                          <option value="word-scale">Word Pop Scale</option>
                          <option value="gradient-karaoke">Gradient Sweep</option>
                          <option value="none">Static Line</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-gray-400 mb-1">Animation Preset</label>
                        <select
                          value={displayedStyle.animation}
                          onChange={(e) =>
                            updateActiveStyle({ animation: e.target.value as CaptionAnimationType })
                          }
                          className={`w-full px-2 py-1.5 rounded-lg border text-xs ${inputCls}`}
                        >
                          <option value="karaoke">Karaoke Sweep</option>
                          <option value="pop">Dynamic Pop</option>
                          <option value="bounce">Word Bounce</option>
                          <option value="scale-in">Punchline Scale-In</option>
                          <option value="slide">Slide Up</option>
                          <option value="fade">Smooth Fade</option>
                          <option value="pulse">Pulse</option>
                          <option value="glitch">Glitch Jitter</option>
                          <option value="arcade">Retro Arcade</option>
                          <option value="none">None</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 3: EXPORT */}
                {rightTab === 'export' && (
                  <div className="space-y-4 text-xs">
                    <div className={`p-3.5 rounded-xl border space-y-3 ${subPanelBg}`}>
                      <div className="flex items-center justify-between">
                        <div className="font-bold flex items-center gap-1.5">
                          <Film className="w-4 h-4 text-purple-400" />
                          <span>Video Export Settings</span>
                        </div>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-purple-500/15 text-purple-300">
                          {plannedExportDims.w}×{plannedExportDims.h}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-400">
                        Exports using <strong>{currentRatioButtonLabel}</strong>
                        {aspectRatio !== 'original' ? ` (${fitMode === 'crop' ? 'Smart Fill Crop' : fitMode === 'blur_fill' ? 'Blur-Fill' : 'Letterbox Pad'})` : ''} while preserving original audio untouched.
                      </p>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] text-gray-400 mb-1">Resolution</label>
                          <select
                            value={exportResolution}
                            onChange={(e) => setExportResolution(e.target.value as any)}
                            className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${inputCls}`}
                          >
                            <option value="original">Original Scale</option>
                            <option value="1080p">1080p HD</option>
                            <option value="720p">720p Compact</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] text-gray-400 mb-1">Encoding Quality</label>
                          <select
                            value={exportQuality}
                            onChange={(e) => setExportQuality(e.target.value as any)}
                            className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${inputCls}`}
                          >
                            <option value="high">High (CRF 17)</option>
                            <option value="balanced">Balanced (CRF 21)</option>
                            <option value="compact">Compact (CRF 25)</option>
                          </select>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isExporting || cues.length === 0}
                        onClick={handleExport}
                        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 transition"
                      >
                        {isExporting ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Rendering Captioned Video & Subtitles...</span>
                          </>
                        ) : (
                          <>
                            <Check className="w-4 h-4" />
                            <span>Render MP4 & Generate Subtitle Files</span>
                          </>
                        )}
                      </button>
                    </div>

                    {exportError && (
                      <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{exportError}</span>
                      </div>
                    )}

                    {exportResult && (
                      <div className="p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                            <Check className="w-4 h-4" />
                            Exports Ready!
                          </span>
                          <span className="text-[11px] text-emerald-200 font-mono">
                            {exportResult.export_width && exportResult.export_height
                              ? `${exportResult.export_width}×${exportResult.export_height} • `
                              : ''}
                            {formatBytes(exportResult.video_size_bytes)}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            triggerBlobDownload(
                              exportResult.video_url,
                              `${videoMeta.originalName.replace(/\.[^.]+$/, '')}_captioned.mp4`
                            )
                          }
                          className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-2"
                        >
                          <Download className="w-4 h-4" />
                          Download Captioned MP4
                        </button>

                        <div className="grid grid-cols-2 gap-2">
                          {[
                            { url: exportResult.srt_url, label: 'SRT Subtitles (.srt)', ext: 'srt' },
                            { url: exportResult.vtt_url, label: 'VTT Subtitles (.vtt)', ext: 'vtt' },
                            { url: exportResult.txt_url, label: 'Transcript (.txt)', ext: 'txt' },
                            { url: exportResult.romanized_txt_url, label: 'Romanized (.txt)', ext: 'romanized.txt' },
                          ].map((dl) => (
                            <button
                              key={dl.ext}
                              type="button"
                              onClick={() =>
                                triggerBlobDownload(
                                  dl.url,
                                  `${videoMeta.originalName.replace(/\.[^.]+$/, '')}.${dl.ext}`
                                )
                              }
                              className={`py-2 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1.5 ${subPanelBg} hover:border-purple-500/50`}
                            >
                              <FileText className="w-3.5 h-3.5 text-purple-400" />
                              <span>{dl.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Creator Style Presets Library Modal */}
      <CaptionPresetsLibraryModal
        isOpen={showPresetsLibrary}
        onClose={() => setShowPresetsLibrary(false)}
        activePresetId={style.presetId || style.presetName}
        onApplyPreset={handleApplyPreset}
        videoUrl={videoMeta ? `${API_BASE_URL}${videoMeta.url}` : undefined}
        thumbnailUrl={videoMeta?.thumbnail_url ? `${API_BASE_URL}${videoMeta.thumbnail_url}` : null}
        sampleCue={sampleCueForLibrary}
        aspectRatioValue={activeRatioValue}
        isPortrait={isPortraitCanvas}
        isDark={isDark}
      />
    </div>
  );
};

export default CaptionsGeneratorTool;
