import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Undo2,
  Redo2,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Scissors,
  Captions,
  Sliders,
  Sparkles,
  Download,
  Check,
  X,
  Plus,
  Trash2,
  ZoomIn,
  ZoomOut,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Loader2,
  Wand2,
  RotateCcw,
  Film,
  Type,
  Music,
  Magnet,
  Maximize2,
  ArrowLeftToLine,
  ArrowRightToLine,
  Combine,
  Move,
  Smartphone,
  Upload,
  GripHorizontal,
  Box,
  Image as ImageIcon,
  Mic,
  Zap,
  Bookmark,
  LayoutPanelTop,
  Layers,
  Copy,
  Snowflake,
  ArrowLeft,
  ArrowRight,
  Sparkle,
  Activity,
  LayoutTemplate,
  Eraser,
} from 'lucide-react';
import { API_BASE_URL, makeAuthenticatedRequest } from '../auth';
import shortloomLogo from '../assets/shortloom_logo_blue.png';
import DownloadModal from './DownloadModal';
import Frame3DModal, { Generated3DClip } from './Frame3DModal';
import ThumbnailModal from './ThumbnailModal';
import TemplateLibraryModal, { AppliedTemplatePayload } from './TemplateLibraryModal';
import BackgroundRemoverTool, { BackgroundCutoutResult } from './BackgroundRemoverTool';
import VoiceTemplateTool, { ConvertedVoiceResult } from './VoiceTemplateTool';
import { DEFAULT_AI_MODELS, formatModelQuotaOption } from '../types/ai';

export interface WordTimestamp {
  word: string;
  start: number;
  end: number;
}

export interface CaptionCue {
  id: string;
  start: number;
  end: number;
  text: string;
  words?: WordTimestamp[];
}

export interface VideoSegment {
  id: string;
  srcStart: number;
  srcEnd: number;
  speed: number;
  srcFilename?: string;
  scale?: number;
  panX?: number;
  panY?: number;
  rotate?: number;
  transition?: 'none' | 'fade' | 'flash' | 'slide' | 'zoom';
  transitionDur?: number;
  label?: string;
}

export interface AudioSegment {
  id: string;
  filename: string;
  tlStart: number;
  srcStart: number;
  srcEnd: number;
  volume?: number;
  fadeIn?: number;
  fadeOut?: number;
  source?: 'music' | 'sfx';
  label?: string;
}

export interface SfxItem {
  id: string;
  name: string;
  category: string;
  filename: string;
  url: string;
  duration: number;
}

export interface TextOverlayItem {
  id: string;
  text: string;
  start: number;
  end: number;
  xPercent: number;
  yPercent: number;
  fontSize: number;
  textColor: string;
  bgColor: string;
  bgOpacity: number;
  bold: boolean;
  badgeStyle: 'pill' | 'callout' | 'neon' | 'plain';
}

export interface MediaOverlayItem {
  id: string;
  filename: string;
  mediaType: 'image' | 'video';
  label: string;
  start: number;
  end: number;
  xPercent: number;
  yPercent: number;
  scalePercent: number;
  opacity: number;
}

export interface TextBehindConfig {
  enabled: boolean;
  text: string;
  start: number;
  end: number;
  yPercent: number;
  fontSize: number;
  color: string;
  opacity: number;
}

export interface RetentionOverlaysConfig {
  progressBar: {
    enabled: boolean;
    position: 'top' | 'bottom';
    color: string;
    heightPx: number;
  };
  waveformBar: {
    enabled: boolean;
    yPercent: number;
    color: string;
  };
}

export interface HookBannerConfig {
  enabled: boolean;
  text: string;
  bgColor: string;
  textColor: string;
}

export interface BrandKitItem {
  id: string;
  name: string;
  config: {
    style?: Partial<CaptionStyle>;
    filterPreset?: string;
    voiceEnhance?: boolean;
    autoZoom?: boolean;
    musicVolume?: number;
    duckMusic?: boolean;
  };
}

export interface ColorAdjustments {
  brightness: number;
  contrast: number;
  saturation: number;
}

export interface CaptionStyle {
  preset: 'classic' | 'yellow' | 'karaoke' | 'pill' | 'custom';
  fontFamily: string;
  fontSize: number;
  textColor: string;
  highlightColor?: string;
  outlineColor: string;
  outlineWidth: number;
  bgColor: string;
  bgOpacity: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  uppercase: boolean;
  align: 'left' | 'center' | 'right';
  xPercent: number;
  yPercent: number;
  animation: 'none' | 'pop' | 'fade' | 'karaoke';
}

export interface ClipProject {
  base_filename: string;
  rendered_filename: string;
  base_url: string;
  rendered_url: string;
  width: number;
  height: number;
  duration: number;
  aspect_ratio: string;
  cues: CaptionCue[];
  style: CaptionStyle;
  trim: { start: number; end: number };
  segments: VideoSegment[];
  filter: string;
  adjustments: ColorAdjustments;
  volume: number;
  bg_music?: string | null;
  audio_segments?: AudioSegment[];
  music_volume?: number;
  duck_music?: boolean;
  voice_enhance?: boolean;
  auto_zoom?: boolean;
  crop_layout?: string;
  fit_mode?: 'cover' | 'blur_fill';
  depth_blur?: number;
  depth_threshold?: number;
  bg_removal?: {
    enabled: boolean;
    method: 'depth' | 'chroma';
    bgMode: 'solid' | 'gradient' | 'blur' | 'image' | 'black';
    bgColor: string;
    bgColor2: string;
    bgImageFilename: string | null;
    chromaColor: string;
    similarity: number;
    blend: number;
    threshold: number;
  };
  replace_audio_filename?: string | null;
  text_behind?: TextBehindConfig;
  retention_overlays?: RetentionOverlaysConfig;
  text_overlays?: TextOverlayItem[];
  media_overlays?: MediaOverlayItem[];
  hook_banner?: HookBannerConfig;
}

interface EditorSnapshot {
  cues: CaptionCue[];
  style: CaptionStyle;
  segments: VideoSegment[];
  filterPreset: string;
  adjustments: ColorAdjustments;
  aspectRatio: string;
  volume: number;
  bgMusic: string | null;
  audioSegments: AudioSegment[];
  musicVolume: number;
  duckMusic: boolean;
  voiceEnhance: boolean;
  autoZoom: boolean;
  cropLayout: 'auto' | 'split_two' | 'face_track';
  fitMode: 'cover' | 'blur_fill';
  depthBlur: number;
  depthThreshold: number;
  textBehind: TextBehindConfig;
  retentionOverlays: RetentionOverlaysConfig;
  textOverlays: TextOverlayItem[];
  mediaOverlays: MediaOverlayItem[];
  hookBanner: HookBannerConfig;
}

const FONT_FAMILIES = [
  'Arial',
  'Impact',
  'Verdana',
  'Georgia',
  'Trebuchet MS',
  'Courier New',
];

const VISUAL_PRESETS: Array<{
  id: 'classic' | 'yellow' | 'karaoke' | 'pill';
  label: string;
  sample: string;
  previewBg: string;
  previewColor: string;
  previewHighlight?: string;
  patch: Partial<CaptionStyle>;
}> = [
  {
    id: 'classic',
    label: 'Classic',
    sample: 'CLEAN',
    previewBg: 'bg-[#1D1F27]',
    previewColor: '#FFFFFF',
    patch: {
      preset: 'classic',
      textColor: '#FFFFFF',
      outlineColor: '#000000',
      outlineWidth: 4,
      bgOpacity: 0,
      bold: true,
      uppercase: true,
      animation: 'none',
    },
  },
  {
    id: 'yellow',
    label: 'Bold Pop',
    sample: 'VIRAL',
    previewBg: 'bg-[#1D1F27]',
    previewColor: '#FACC15',
    patch: {
      preset: 'yellow',
      textColor: '#FACC15',
      outlineColor: '#000000',
      outlineWidth: 5,
      bgOpacity: 0,
      bold: true,
      uppercase: true,
      animation: 'pop',
    },
  },
  {
    id: 'karaoke',
    label: 'Karaoke',
    sample: 'WORD',
    previewBg: 'bg-[#1F1A1A]',
    previewColor: '#FFFFFF',
    previewHighlight: '#FF5C35',
    patch: {
      preset: 'karaoke',
      textColor: '#FFFFFF',
      highlightColor: '#FACC15',
      outlineColor: '#000000',
      outlineWidth: 4,
      bgOpacity: 0,
      bold: true,
      uppercase: true,
      animation: 'karaoke',
    },
  },
  {
    id: 'pill',
    label: 'Box Pill',
    sample: 'PILL',
    previewBg: 'bg-[#0C0D11]',
    previewColor: '#FFFFFF',
    patch: {
      preset: 'pill',
      textColor: '#FFFFFF',
      outlineColor: '#000000',
      outlineWidth: 0,
      bgColor: '#111827',
      bgOpacity: 0.88,
      bold: true,
      uppercase: false,
      animation: 'fade',
    },
  },
];

const FILTER_PRESETS = [
  { id: 'none', label: 'Original', css: '' },
  { id: 'warm', label: 'Warm', css: 'saturate(1.22) sepia(0.14)' },
  { id: 'cool', label: 'Cool', css: 'saturate(1.1) hue-rotate(-8deg)' },
  { id: 'vivid', label: 'Vivid', css: 'contrast(1.14) saturate(1.4)' },
  { id: 'cinematic', label: 'Cinema', css: 'contrast(1.16) saturate(0.84) brightness(0.96)' },
  { id: 'bw', label: 'B&W', css: 'grayscale(1) contrast(1.14)' },
];

const formatTimecode = (sec: number): string => {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
};

const formatRulerTime = (sec: number): string => {
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const hexToRgba = (hex: string, opacity: number): string => {
  const cleaned = hex.replace('#', '');
  const full = cleaned.length === 3 ? cleaned.split('').map((c) => c + c).join('') : cleaned;
  const r = parseInt(full.slice(0, 2) || '00', 16);
  const g = parseInt(full.slice(2, 4) || '00', 16);
  const b = parseInt(full.slice(4, 6) || '00', 16);
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
};

const ClipEditorWindow: React.FC<{ clipFilename: string; onClose?: () => void }> = ({
  clipFilename,
  onClose,
}) => {
  const [project, setProject] = useState<ClipProject | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [introPhase, setIntroPhase] = useState<'playing' | 'fading' | 'done'>('playing');

  const finishIntro = useCallback(() => {
    setIntroPhase((prev) => (prev === 'playing' ? 'fading' : prev));
  }, []);

  useEffect(() => {
    if (introPhase === 'playing') {
      const safety = window.setTimeout(() => {
        setIntroPhase((prev) => (prev === 'playing' ? 'fading' : prev));
      }, 5600);
      return () => window.clearTimeout(safety);
    }
    if (introPhase === 'fading') {
      const doneTimer = window.setTimeout(() => setIntroPhase('done'), 450);
      return () => window.clearTimeout(doneTimer);
    }
  }, [introPhase]);

  const [cues, setCues] = useState<CaptionCue[]>([]);
  const [style, setStyle] = useState<CaptionStyle>({
    preset: 'classic',
    fontFamily: 'Arial',
    fontSize: 44,
    textColor: '#FFFFFF',
    highlightColor: '#FACC15',
    outlineColor: '#000000',
    outlineWidth: 4,
    bgColor: '#000000',
    bgOpacity: 0,
    bold: true,
    italic: false,
    underline: false,
    uppercase: true,
    align: 'center',
    xPercent: 50,
    yPercent: 82,
    animation: 'none',
  });
  const [segments, setSegments] = useState<VideoSegment[]>([]);
  const [filterPreset, setFilterPreset] = useState('none');
  const [adjustments, setAdjustments] = useState<ColorAdjustments>({
    brightness: 0,
    contrast: 1,
    saturation: 1,
  });
  const [aspectRatio, setAspectRatio] = useState('9:16');
  const [volume, setVolume] = useState(1);

  // Background music & creator enhancements
  const [bgMusic, setBgMusic] = useState<string | null>(null);
  const [audioSegments, setAudioSegments] = useState<AudioSegment[]>([]);
  const [musicVolume, setMusicVolume] = useState(0.25);
  const [duckMusic, setDuckMusic] = useState(true);
  const [isUploadingMusic, setIsUploadingMusic] = useState(false);
  const [voiceEnhance, setVoiceEnhance] = useState(false);
  const [autoZoom, setAutoZoom] = useState(false);
  const [cropLayout, setCropLayout] = useState<'auto' | 'split_two' | 'face_track'>('auto');
  const [fitMode, setFitMode] = useState<'cover' | 'blur_fill'>('cover');
  const [depthBlur, setDepthBlur] = useState(0);
  const [depthThreshold, setDepthThreshold] = useState(0.45);
  const [bgMaskDataUrl, setBgMaskDataUrl] = useState<string | null>(null);
  const [textBehind, setTextBehind] = useState<TextBehindConfig>({
    enabled: false,
    text: 'CREATOR',
    start: 0,
    end: 30,
    yPercent: 30,
    fontSize: 110,
    color: '#FFFFFF',
    opacity: 0.92,
  });
  const [retentionOverlays, setRetentionOverlays] = useState<RetentionOverlaysConfig>({
    progressBar: { enabled: false, position: 'bottom', color: '#FF5C35', heightPx: 8 },
    waveformBar: { enabled: false, yPercent: 88, color: '#38BDF8' },
  });
  const [textOverlays, setTextOverlays] = useState<TextOverlayItem[]>([]);
  const [mediaOverlays, setMediaOverlays] = useState<MediaOverlayItem[]>([]);
  const [selectedTextOverlayId, setSelectedTextOverlayId] = useState<string | null>(null);
  const [selectedMediaOverlayId, setSelectedMediaOverlayId] = useState<string | null>(null);
  const [sfxLibrary, setSfxLibrary] = useState<SfxItem[]>([]);
  const [isUploadingOverlay, setIsUploadingOverlay] = useState(false);
  const [isFreezingFrame, setIsFreezingFrame] = useState(false);
  const [hookBanner, setHookBanner] = useState<HookBannerConfig>({
    enabled: false,
    text: 'WAIT FOR THIS!',
    bgColor: '#FF5C35',
    textColor: '#FFFFFF',
  });

  // Creator modals & brand kits
  const [show3DModal, setShow3DModal] = useState(false);
  const [showThumbModal, setShowThumbModal] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showBgRemoverModal, setShowBgRemoverModal] = useState(false);
  const [bgRemoval, setBgRemoval] = useState<{
    enabled: boolean;
    method: 'depth' | 'chroma';
    bgMode: 'solid' | 'gradient' | 'blur' | 'image' | 'black';
    bgColor: string;
    bgColor2: string;
    bgImageFilename: string | null;
    chromaColor: string;
    similarity: number;
    blend: number;
    threshold: number;
  }>({
    enabled: false,
    method: 'depth',
    bgMode: 'solid',
    bgColor: '#0F172A',
    bgColor2: '#6D28D9',
    bgImageFilename: null,
    chromaColor: '#00FF00',
    similarity: 0.18,
    blend: 0.08,
    threshold: 0.45,
  });
  const [replaceAudioFilename, setReplaceAudioFilename] = useState<string | null>(null);
  const replaceAudioRef = useRef<HTMLAudioElement>(null);
  const [draggingSegId, setDraggingSegId] = useState<string | null>(null);
  const [dropSlotIndex, setDropSlotIndex] = useState<number | null>(null);
  const [isDetectingSilences, setIsDetectingSilences] = useState(false);
  const [studioNotice, setStudioNotice] = useState<string | null>(null);
  const [brandKits, setBrandKits] = useState<BrandKitItem[]>([]);
  const [brandKitName, setBrandKitName] = useState('');
  const [isSavingKit, setIsSavingKit] = useState(false);

  // Editor AI Hook & Metadata assistant
  const [aiHookContext, setAiHookContext] = useState('');
  const [aiHookModel, setAiHookModel] = useState('auto');
  const [aiHookRefUrl, setAiHookRefUrl] = useState('');
  const [isGeneratingAiHook, setIsGeneratingAiHook] = useState(false);
  const [aiHookResult, setAiHookResult] = useState<{
    title: string;
    hook_line: string;
    hashtags: string[];
    ai_model?: string;
  } | null>(null);

  // Undo / Redo
  const [history, setHistory] = useState<EditorSnapshot[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // Panels & selection
  const [leftTab, setLeftTab] = useState<'captions' | 'styles' | 'filters' | 'audio' | 'media' | 'text'>('captions');
  const [rightTab, setRightTab] = useState<'style' | 'details' | 'position'>('style');
  const [selectedTrackType, setSelectedTrackType] = useState<'video' | 'caption' | 'audio' | 'overlay'>('video');
  const [selectedSegId, setSelectedSegId] = useState<string | null>(null);
  const [selectedCueId, setSelectedCueId] = useState<string | null>(null);
  const [selectedAudioSegId, setSelectedAudioSegId] = useState<string | null>(null);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [isDraggingCaption, setIsDraggingCaption] = useState(false);

  // Playback
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [sourceDuration, setSourceDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [previewWidth, setPreviewWidth] = useState(280);

  // Render & transcribe
  const [isRendering, setIsRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [renderedResult, setRenderedResult] = useState<{ url: string; filename: string } | null>(null);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [previewRenderedMode, setPreviewRenderedMode] = useState(false);

  const [thumbnails, setThumbnails] = useState<string[]>([]);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [musicPeaks, setMusicPeaks] = useState<number[]>([]);
  const [timelineHeight, setTimelineHeight] = useState(255);

  const videoRef = useRef<HTMLVideoElement>(null);
  const bgAudioRef = useRef<HTMLAudioElement>(null);
  const bgFileInputRef = useRef<HTMLInputElement>(null);
  const overlayFileInputRef = useRef<HTMLInputElement>(null);
  const lastTriggeredSfxRef = useRef<Record<string, number>>({});
  const previewBoxRef = useRef<HTMLDivElement>(null);
  const playerStageRef = useRef<HTMLDivElement>(null);
  const timelineScrollRef = useRef<HTMLDivElement>(null);
  const trackLabelsRef = useRef<HTMLDivElement>(null);
  const activeSegIndexRef = useRef(0);
  const styleRef = useRef(style);
  const pendingTransitionRef = useRef<{ srcStart: number; speed: number; shouldPlay: boolean } | null>(null);

  useEffect(() => {
    styleRef.current = style;
  }, [style]);

  const segmentRanges = useMemo(() => {
    let cursor = 0;
    return segments.map((seg, index) => {
      const tlDur = Math.max(0.2, (seg.srcEnd - seg.srcStart) / (seg.speed || 1));
      const trOverlap =
        index > 0 && seg.transition && seg.transition !== 'none'
          ? Math.min(seg.transitionDur || 0.35, tlDur * 0.42, cursor * 0.42)
          : 0;
      const startAt = Math.max(0, cursor - trOverlap);
      const range = { index, seg, tlStart: startAt, tlEnd: startAt + tlDur, tlDur, trOverlap };
      cursor = startAt + tlDur;
      return range;
    });
  }, [segments]);

  const totalDuration = useMemo(() => {
    if (segmentRanges.length === 0) return sourceDuration || 30;
    return segmentRanges[segmentRanges.length - 1].tlEnd;
  }, [segmentRanges, sourceDuration]);

  const commitSnapshot = useCallback(
    (overrides?: Partial<EditorSnapshot>) => {
      const snap: EditorSnapshot = {
        cues: overrides?.cues ?? cues,
        style: overrides?.style ?? style,
        segments: overrides?.segments ?? segments,
        filterPreset: overrides?.filterPreset ?? filterPreset,
        adjustments: overrides?.adjustments ?? adjustments,
        aspectRatio: overrides?.aspectRatio ?? aspectRatio,
        volume: overrides?.volume ?? volume,
        bgMusic: overrides?.bgMusic !== undefined ? overrides.bgMusic : bgMusic,
        audioSegments: overrides?.audioSegments ?? audioSegments,
        musicVolume: overrides?.musicVolume ?? musicVolume,
        duckMusic: overrides?.duckMusic ?? duckMusic,
        voiceEnhance: overrides?.voiceEnhance ?? voiceEnhance,
        autoZoom: overrides?.autoZoom ?? autoZoom,
        cropLayout: overrides?.cropLayout ?? cropLayout,
        fitMode: overrides?.fitMode ?? fitMode,
        depthBlur: overrides?.depthBlur ?? depthBlur,
        depthThreshold: overrides?.depthThreshold ?? depthThreshold,
        textBehind: overrides?.textBehind ?? textBehind,
        retentionOverlays: overrides?.retentionOverlays ?? retentionOverlays,
        textOverlays: overrides?.textOverlays ?? textOverlays,
        mediaOverlays: overrides?.mediaOverlays ?? mediaOverlays,
        hookBanner: overrides?.hookBanner ?? hookBanner,
      };
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        const updated = [...sliced, JSON.parse(JSON.stringify(snap))].slice(-40);
        setHistoryIndex(updated.length - 1);
        return updated;
      });
    },
    [
      cues,
      style,
      segments,
      filterPreset,
      adjustments,
      aspectRatio,
      volume,
      bgMusic,
      audioSegments,
      musicVolume,
      duckMusic,
      voiceEnhance,
      autoZoom,
      cropLayout,
      fitMode,
      depthBlur,
      depthThreshold,
      textBehind,
      retentionOverlays,
      textOverlays,
      mediaOverlays,
      hookBanner,
      historyIndex,
    ]
  );

  const applySnapshot = useCallback((snap: EditorSnapshot) => {
    setCues(snap.cues);
    setStyle(snap.style);
    setSegments(snap.segments);
    setFilterPreset(snap.filterPreset);
    setAdjustments(snap.adjustments);
    setAspectRatio(snap.aspectRatio);
    setVolume(snap.volume);
    setBgMusic(snap.bgMusic);
    setAudioSegments(snap.audioSegments || []);
    setMusicVolume(snap.musicVolume);
    setDuckMusic(snap.duckMusic);
    setVoiceEnhance(Boolean(snap.voiceEnhance));
    setAutoZoom(Boolean(snap.autoZoom));
    setCropLayout(snap.cropLayout || 'auto');
    setFitMode(snap.fitMode || 'cover');
    setDepthBlur(snap.depthBlur ?? 0);
    setDepthThreshold(snap.depthThreshold ?? 0.45);
    if (snap.textBehind) setTextBehind(snap.textBehind);
    if (snap.retentionOverlays) setRetentionOverlays(snap.retentionOverlays);
    setTextOverlays(snap.textOverlays || []);
    setMediaOverlays(snap.mediaOverlays || []);
    if (snap.hookBanner) setHookBanner(snap.hookBanner);
  }, []);

  const canUndo = historyIndex > 0;
  const canRedo = historyIndex >= 0 && historyIndex < history.length - 1;

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    const idx = historyIndex - 1;
    setHistoryIndex(idx);
    applySnapshot(history[idx]);
  }, [canUndo, historyIndex, history, applySnapshot]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;
    const idx = historyIndex + 1;
    setHistoryIndex(idx);
    applySnapshot(history[idx]);
  }, [canRedo, historyIndex, history, applySnapshot]);

  useEffect(() => {
    let cancelled = false;
    const loadProject = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await makeAuthenticatedRequest(
          `${API_BASE_URL}/clip-project/${encodeURIComponent(clipFilename)}`
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.project) {
          throw new Error(data.error || 'Failed to load clip project');
        }
        if (cancelled) return;
        const p: ClipProject = data.project;
        setProject(p);
        const loadedCues = p.cues || [];
        const loadedSegs: VideoSegment[] =
          p.segments && p.segments.length > 0
            ? p.segments
            : [{ id: 'seg_1', srcStart: 0, srcEnd: p.duration || 30, speed: 1 }];
        const loadedAdj = p.adjustments || { brightness: 0, contrast: 1, saturation: 1 };
        const loadedFilter = p.filter || 'none';
        const loadedRatio = p.aspect_ratio || '9:16';
        const loadedVol = p.volume ?? 1;
        const loadedMusic = p.bg_music || null;
        const loadedAudioSegs: AudioSegment[] =
          p.audio_segments && p.audio_segments.length > 0
            ? p.audio_segments
            : loadedMusic
            ? [{ id: 'aud_1', filename: loadedMusic, tlStart: 0, srcStart: 0, srcEnd: p.duration || 30 }]
            : [];
        const loadedMusicVol = p.music_volume ?? 0.25;
        const loadedDuck = p.duck_music ?? true;
        const loadedVoiceEnh = Boolean(p.voice_enhance);
        const loadedAutoZoom = Boolean(p.auto_zoom);
        const loadedCropLayout: 'auto' | 'split_two' | 'face_track' =
          p.crop_layout === 'split_two' ? 'split_two' : p.crop_layout === 'face_track' ? 'face_track' : 'auto';
        const loadedFitMode: 'cover' | 'blur_fill' = p.fit_mode === 'blur_fill' ? 'blur_fill' : 'cover';
        const loadedDepthBlur = Number(p.depth_blur ?? 0);
        const loadedDepthThresh = Number(p.depth_threshold ?? 0.45);
        const loadedTextBehind: TextBehindConfig = p.text_behind || {
          enabled: false,
          text: 'CREATOR',
          start: 0,
          end: p.duration || 30,
          yPercent: 30,
          fontSize: 110,
          color: '#FFFFFF',
          opacity: 0.92,
        };
        const loadedRetention: RetentionOverlaysConfig = p.retention_overlays || {
          progressBar: { enabled: false, position: 'bottom', color: '#FF5C35', heightPx: 8 },
          waveformBar: { enabled: false, yPercent: 88, color: '#38BDF8' },
        };
        const loadedTextOvs: TextOverlayItem[] = p.text_overlays || [];
        const loadedMediaOvs: MediaOverlayItem[] = p.media_overlays || [];
        const loadedHookBanner: HookBannerConfig = p.hook_banner || {
          enabled: false,
          text: 'WAIT FOR THIS!',
          bgColor: '#FF5C35',
          textColor: '#FFFFFF',
        };

        setCues(loadedCues);
        setStyle({ highlightColor: '#FACC15', ...p.style });
        setSegments(loadedSegs);
        setFilterPreset(loadedFilter);
        setAdjustments(loadedAdj);
        setAspectRatio(loadedRatio);
        setVolume(loadedVol);
        setBgMusic(loadedMusic);
        setAudioSegments(loadedAudioSegs);
        setSelectedAudioSegId(loadedAudioSegs[0]?.id || null);
        setMusicVolume(loadedMusicVol);
        setDuckMusic(loadedDuck);
        setVoiceEnhance(loadedVoiceEnh);
        setAutoZoom(loadedAutoZoom);
        setCropLayout(loadedCropLayout);
        setFitMode(loadedFitMode);
        setDepthBlur(loadedDepthBlur);
        setDepthThreshold(loadedDepthThresh);
        if (p.bg_removal) setBgRemoval(p.bg_removal);
        setReplaceAudioFilename(p.replace_audio_filename || null);
        setTextBehind(loadedTextBehind);
        setRetentionOverlays(loadedRetention);
        setTextOverlays(loadedTextOvs);
        setMediaOverlays(loadedMediaOvs);
        setHookBanner(loadedHookBanner);
        setSourceDuration(p.duration || 30);
        setCurrentTime(0);
        setSelectedSegId(loadedSegs[0]?.id || null);
        if (loadedCues.length) setSelectedCueId(loadedCues[0].id);

        const initialSnap: EditorSnapshot = {
          cues: loadedCues,
          style: { highlightColor: '#FACC15', ...p.style },
          segments: loadedSegs,
          filterPreset: loadedFilter,
          adjustments: loadedAdj,
          aspectRatio: loadedRatio,
          volume: loadedVol,
          bgMusic: loadedMusic,
          audioSegments: loadedAudioSegs,
          musicVolume: loadedMusicVol,
          duckMusic: loadedDuck,
          voiceEnhance: loadedVoiceEnh,
          autoZoom: loadedAutoZoom,
          cropLayout: loadedCropLayout,
          fitMode: loadedFitMode,
          depthBlur: loadedDepthBlur,
          depthThreshold: loadedDepthThresh,
          textBehind: loadedTextBehind,
          retentionOverlays: loadedRetention,
          textOverlays: loadedTextOvs,
          mediaOverlays: loadedMediaOvs,
          hookBanner: loadedHookBanner,
        };
        setHistory([JSON.parse(JSON.stringify(initialSnap))]);
        setHistoryIndex(0);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Unable to open clip editor');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    loadProject();
    return () => {
      cancelled = true;
    };
  }, [clipFilename]);

  useEffect(() => {
    const el = previewBoxRef.current;
    if (!el) return;
    const updateSize = () => setPreviewWidth(el.clientWidth || 280);
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [project, aspectRatio]);

  useEffect(() => {
    if (!project?.base_url) return;
    const fullUrl = `${API_BASE_URL}${project.base_url}`;
    let aborted = false;

    const sampleFrames = async () => {
      try {
        const tempVid = document.createElement('video');
        tempVid.crossOrigin = 'anonymous';
        tempVid.muted = true;
        tempVid.preload = 'auto';
        tempVid.src = fullUrl;
        await new Promise<void>((resolve, reject) => {
          tempVid.onloadedmetadata = () => resolve();
          tempVid.onerror = () => reject(new Error('Metadata failed'));
        });
        const totalDur = tempVid.duration || project.duration || 10;
        const count = 14;
        const canvas = document.createElement('canvas');
        canvas.width = 88;
        canvas.height = Math.max(52, Math.round((88 * (project.height || 1920)) / (project.width || 1080)));
        const ctx = canvas.getContext('2d');
        const thumbs: string[] = [];
        for (let i = 0; i < count; i++) {
          if (aborted) return;
          tempVid.currentTime = (totalDur * (i + 0.5)) / count;
          await new Promise<void>((resolve) => {
            const onSeeked = () => {
              tempVid.removeEventListener('seeked', onSeeked);
              resolve();
            };
            tempVid.addEventListener('seeked', onSeeked);
          });
          if (ctx) {
            ctx.drawImage(tempVid, 0, 0, canvas.width, canvas.height);
            thumbs.push(canvas.toDataURL('image/jpeg', 0.5));
          }
        }
        if (!aborted) setThumbnails(thumbs);
      } catch {
        // Fallback gradient
      }
    };

    const decodeWaveform = async () => {
      try {
        const resp = await fetch(fullUrl);
        const buf = await resp.arrayBuffer();
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const actx = new AudioCtx();
        const audioBuf = await actx.decodeAudioData(buf);
        const channel = audioBuf.getChannelData(0);
        const bars = 120;
        const blockSize = Math.max(1, Math.floor(channel.length / bars));
        const peaks: number[] = [];
        for (let i = 0; i < bars; i++) {
          let sum = 0;
          const start = i * blockSize;
          for (let j = 0; j < blockSize && start + j < channel.length; j += 8) {
            sum += Math.abs(channel[start + j]);
          }
          peaks.push(Math.min(1, (sum / Math.max(1, blockSize / 8)) * 3.5));
        }
        await actx.close();
        if (!aborted) setWaveformPeaks(peaks);
      } catch {
        if (!aborted) {
          setWaveformPeaks(Array.from({ length: 100 }, (_, i) => 0.25 + 0.5 * Math.abs(Math.sin(i * 0.45))));
        }
      }
    };

    sampleFrames();
    decodeWaveform();
    return () => {
      aborted = true;
    };
  }, [project?.base_url, project?.duration, project?.width, project?.height]);

  useEffect(() => {
    if (!bgMusic) {
      setMusicPeaks([]);
      return;
    }
    let aborted = false;
    const decodeMusic = async () => {
      try {
        const resp = await fetch(`${API_BASE_URL}/static/music/${bgMusic}`);
        const buf = await resp.arrayBuffer();
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const actx = new AudioCtx();
        const audioBuf = await actx.decodeAudioData(buf);
        const channel = audioBuf.getChannelData(0);
        const bars = 120;
        const blockSize = Math.max(1, Math.floor(channel.length / bars));
        const peaks: number[] = [];
        for (let i = 0; i < bars; i++) {
          let sum = 0;
          const start = i * blockSize;
          for (let j = 0; j < blockSize && start + j < channel.length; j += 8) {
            sum += Math.abs(channel[start + j]);
          }
          peaks.push(Math.min(1, (sum / Math.max(1, blockSize / 8)) * 3.2));
        }
        await actx.close();
        if (!aborted) setMusicPeaks(peaks);
      } catch {
        if (!aborted) {
          setMusicPeaks(Array.from({ length: 100 }, (_, i) => 0.3 + 0.45 * Math.abs(Math.sin(i * 0.6))));
        }
      }
    };
    decodeMusic();
    return () => {
      aborted = true;
    };
  }, [bgMusic]);

  const activePlaybackRange = useMemo(
    () =>
      segmentRanges.find((r) => currentTime >= r.tlStart - 0.02 && currentTime <= r.tlEnd + 0.02) ||
      segmentRanges[0] ||
      null,
    [segmentRanges, currentTime]
  );

  const activeVideoSrc = useMemo(() => {
    if (!project) return '';
    if (previewRenderedMode && renderedResult) return `${API_BASE_URL}${renderedResult.url}`;
    const sf = activePlaybackRange?.seg.srcFilename;
    return `${API_BASE_URL}/static/clips/${sf || project.base_filename}`;
  }, [project, previewRenderedMode, renderedResult, activePlaybackRange]);

  const seekTo = useCallback(
    (tlSec: number) => {
      const clamped = Math.max(0, Math.min(totalDuration || 30, tlSec));
      setCurrentTime(clamped);
      const v = videoRef.current;
      const hitAud = audioSegments.find(
        (a) => clamped >= a.tlStart && clamped <= a.tlStart + (a.srcEnd - a.srcStart)
      );
      if (bgAudioRef.current) {
        if (hitAud) {
          const audDur = Math.max(1, bgAudioRef.current.duration || 60);
          bgAudioRef.current.currentTime = (hitAud.srcStart + (clamped - hitAud.tlStart)) % audDur;
        } else {
          bgAudioRef.current.pause();
        }
      }
      if (replaceAudioRef.current) {
        replaceAudioRef.current.currentTime = Math.max(0, clamped);
      }
      if (!v) return;
      if (previewRenderedMode || segmentRanges.length === 0) {
        v.currentTime = clamped;
        return;
      }
      const prevRange = segmentRanges[activeSegIndexRef.current];
      const found =
        segmentRanges.find((r) => clamped >= r.tlStart && clamped <= r.tlEnd) ||
        segmentRanges[segmentRanges.length - 1];
      activeSegIndexRef.current = found.index;
      const srcTime = found.seg.srcStart + (clamped - found.tlStart) * (found.seg.speed || 1);
      const targetSrcTime = Math.max(found.seg.srcStart, Math.min(found.seg.srcEnd, srcTime));
      const srcChanged = (prevRange?.seg.srcFilename || '') !== (found.seg.srcFilename || '');
      if (srcChanged) {
        pendingTransitionRef.current = {
          srcStart: targetSrcTime,
          speed: found.seg.speed || 1,
          shouldPlay: !v.paused,
        };
      } else {
        v.playbackRate = (found.seg.speed || 1) * playbackRate;
        v.currentTime = targetSrcTime;
      }
    },
    [totalDuration, segmentRanges, previewRenderedMode, playbackRate, audioSegments]
  );

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      const startAt = currentTime >= totalDuration - 0.08 ? 0 : currentTime;
      seekTo(startAt);
      v.play();
      const hitAud = audioSegments.find(
        (a) => startAt >= a.tlStart && startAt <= a.tlStart + (a.srcEnd - a.srcStart)
      );
      if (hitAud) bgAudioRef.current?.play().catch(() => {});
      if (replaceAudioFilename) replaceAudioRef.current?.play().catch(() => {});
    } else {
      v.pause();
      bgAudioRef.current?.pause();
      replaceAudioRef.current?.pause();
    }
  }, [currentTime, totalDuration, seekTo, audioSegments, replaceAudioFilename]);

  const activeAudioSeg = useMemo(
    () =>
      audioSegments.find(
        (a) => currentTime >= a.tlStart - 0.02 && currentTime <= a.tlStart + (a.srcEnd - a.srcStart) + 0.02
      ) || null,
    [audioSegments, currentTime]
  );

  useEffect(() => {
    const v = videoRef.current;
    if (v) {
      v.muted = isMuted || (!previewRenderedMode && Boolean(replaceAudioFilename));
      v.volume = Math.min(1, Math.max(0, volume));
      const curSeg = segmentRanges[activeSegIndexRef.current]?.seg;
      v.playbackRate = ((previewRenderedMode ? 1 : curSeg?.speed) || 1) * playbackRate;
    }
    const repAud = replaceAudioRef.current;
    if (repAud) {
      repAud.muted = isMuted || previewRenderedMode || !replaceAudioFilename;
      repAud.volume = Math.min(1, Math.max(0, volume));
      if (previewRenderedMode && !repAud.paused) repAud.pause();
    }
    const aud = bgAudioRef.current;
    if (aud) {
      if (!activeAudioSeg || isMuted || previewRenderedMode) {
        aud.muted = true;
        if (!aud.paused) aud.pause();
      } else {
        aud.muted = false;
        aud.volume = Math.min(1, musicVolume * (activeAudioSeg.volume ?? 1) * (duckMusic ? 0.55 : 1));
        const expected = (activeAudioSeg.srcStart + Math.max(0, currentTime - activeAudioSeg.tlStart)) % Math.max(1, aud.duration || 60);
        if (Math.abs(aud.currentTime - expected) > 0.35) {
          aud.currentTime = expected;
        }
        if (isPlaying && aud.paused) {
          aud.play().catch(() => {});
        }
      }
    }
  }, [
    isMuted,
    volume,
    musicVolume,
    duckMusic,
    playbackRate,
    segmentRanges,
    previewRenderedMode,
    activeAudioSeg,
    currentTime,
    isPlaying,
  ]);

  const activeCue = useMemo(
    () => cues.find((c) => currentTime >= c.start && currentTime <= c.end) || null,
    [cues, currentTime]
  );
  const inspectedCue = useMemo(
    () => activeCue || cues.find((c) => c.id === selectedCueId) || cues[0] || null,
    [activeCue, cues, selectedCueId]
  );
  const selectedSegment = useMemo(
    () => segments.find((s) => s.id === selectedSegId) || segments[0] || null,
    [segments, selectedSegId]
  );

  // Text-based cutting: delete a cue's time range directly from the video segments!
  const handleCutVideoByCue = (cue: CaptionCue) => {
    const cutStart = cue.start;
    const cutEnd = cue.end;
    const cutDur = cutEnd - cutStart;
    if (cutDur < 0.25 || totalDuration - cutDur < 0.5) return;

    const nextSegments: VideoSegment[] = [];
    for (const r of segmentRanges) {
      // No overlap
      if (r.tlEnd <= cutStart || r.tlStart >= cutEnd) {
        nextSegments.push(r.seg);
        continue;
      }
      // Left surviving portion
      if (cutStart > r.tlStart + 0.2) {
        const splitSrc = Number((r.seg.srcStart + (cutStart - r.tlStart) * r.seg.speed).toFixed(2));
        nextSegments.push({
          id: `${r.seg.id}_L_${Date.now().toString(36).slice(-2)}`,
          srcStart: r.seg.srcStart,
          srcEnd: splitSrc,
          speed: r.seg.speed,
        });
      }
      // Right surviving portion
      if (cutEnd < r.tlEnd - 0.2) {
        const splitSrc = Number((r.seg.srcStart + (cutEnd - r.tlStart) * r.seg.speed).toFixed(2));
        nextSegments.push({
          id: `${r.seg.id}_R_${Date.now().toString(36).slice(-2)}`,
          srcStart: splitSrc,
          srcEnd: r.seg.srcEnd,
          speed: r.seg.speed,
        });
      }
    }
    if (nextSegments.length === 0) return;

    const nextCues = cues
      .filter((c) => c.id !== cue.id && !(c.start >= cutStart && c.end <= cutEnd))
      .map((c) =>
        c.start >= cutEnd
          ? {
              ...c,
              start: Number((c.start - cutDur).toFixed(2)),
              end: Number((c.end - cutDur).toFixed(2)),
            }
          : c
      );
    setSegments(nextSegments);
    setCues(nextCues);
    setSelectedSegId(nextSegments[0].id);
    commitSnapshot({ segments: nextSegments, cues: nextCues });
    seekTo(Math.max(0, cutStart));
  };

  // Timeline operations
  const handleSplitAtPlayhead = useCallback(() => {
    if (selectedTrackType === 'audio') {
      const candidates = audioSegments.filter((a) => {
        const dur = a.srcEnd - a.srcStart;
        return currentTime > a.tlStart + 0.15 && currentTime < a.tlStart + dur - 0.15;
      });
      const target = candidates.find((a) => a.id === selectedAudioSegId) || candidates[0];
      if (!target) return;

      const delta = Number((currentTime - target.tlStart).toFixed(2));
      const splitSrc = Number((target.srcStart + delta).toFixed(2));
      const suffix = Date.now().toString(36).slice(-3);
      const first: AudioSegment = {
        ...target,
        id: `${target.id}_a_${suffix}`,
        srcEnd: splitSrc,
      };
      const second: AudioSegment = {
        ...target,
        id: `${target.id}_b_${suffix}`,
        tlStart: Number(currentTime.toFixed(2)),
        srcStart: splitSrc,
      };
      const nextAudioSegs = audioSegments
        .flatMap((a) => (a.id === target.id ? [first, second] : [a]))
        .sort((a, b) => a.tlStart - b.tlStart);
      setAudioSegments(nextAudioSegs);
      setSelectedAudioSegId(second.id);
      setSelectedTrackType('audio');
      commitSnapshot({ audioSegments: nextAudioSegs });
      return;
    }

    if (segmentRanges.length === 0) return;
    const range = segmentRanges.find((r) => currentTime > r.tlStart + 0.25 && currentTime < r.tlEnd - 0.25);
    if (range) {
      const splitSrc = Number(
        (range.seg.srcStart + (currentTime - range.tlStart) * range.seg.speed).toFixed(2)
      );
      const first: VideoSegment = {
        ...range.seg,
        id: `${range.seg.id}_a_${Date.now().toString(36).slice(-3)}`,
        srcStart: range.seg.srcStart,
        srcEnd: splitSrc,
      };
      const second: VideoSegment = {
        ...range.seg,
        id: `${range.seg.id}_b_${Date.now().toString(36).slice(-3)}`,
        srcStart: splitSrc,
        srcEnd: range.seg.srcEnd,
        transition: 'none',
      };
      const nextSegs = segments.flatMap((s) => (s.id === range.seg.id ? [first, second] : [s]));
      setSegments(nextSegs);
      setSelectedSegId(second.id);
      setSelectedTrackType('video');
      setRightTab('details');
      commitSnapshot({ segments: nextSegs });
    }
  }, [selectedTrackType, audioSegments, selectedAudioSegId, segmentRanges, currentTime, segments, commitSnapshot]);

  const handleCutLeft = () => {
    const range = segmentRanges.find((r) => currentTime >= r.tlStart && currentTime <= r.tlEnd);
    if (!range || totalDuration - currentTime < 0.4) return;
    const cutSrc = Number(
      (range.seg.srcStart + (currentTime - range.tlStart) * range.seg.speed).toFixed(2)
    );
    const updated = segments
      .slice(range.index)
      .map((s, idx) => (idx === 0 ? { ...s, srcStart: Math.min(s.srcEnd - 0.25, cutSrc) } : s));
    const shift = currentTime;
    const nextCues = cues
      .map((c) => ({ ...c, start: Number((c.start - shift).toFixed(2)), end: Number((c.end - shift).toFixed(2)) }))
      .filter((c) => c.end > 0.1)
      .map((c) => ({ ...c, start: Math.max(0, c.start) }));
    setSegments(updated);
    setCues(nextCues);
    setSelectedSegId(updated[0]?.id || null);
    commitSnapshot({ segments: updated, cues: nextCues });
    seekTo(0);
  };

  const handleCutRight = () => {
    const range = segmentRanges.find((r) => currentTime >= r.tlStart && currentTime <= r.tlEnd);
    if (!range || currentTime < 0.4) return;
    const cutSrc = Number(
      (range.seg.srcStart + (currentTime - range.tlStart) * range.seg.speed).toFixed(2)
    );
    const updated = segments
      .slice(0, range.index + 1)
      .map((s, idx, arr) => (idx === arr.length - 1 ? { ...s, srcEnd: Math.max(s.srcStart + 0.25, cutSrc) } : s));
    const nextCues = cues
      .filter((c) => c.start < currentTime - 0.1)
      .map((c) => ({ ...c, end: Number(Math.min(currentTime, c.end).toFixed(2)) }));
    setSegments(updated);
    setCues(nextCues);
    commitSnapshot({ segments: updated, cues: nextCues });
  };

  const handleDeleteSelected = useCallback(() => {
    if (selectedTrackType === 'overlay') {
      if (selectedTextOverlayId) {
        const nextTxt = textOverlays.filter((t) => t.id !== selectedTextOverlayId);
        setTextOverlays(nextTxt);
        setSelectedTextOverlayId(nextTxt[0]?.id || null);
        commitSnapshot({ textOverlays: nextTxt });
        return;
      }
      if (selectedMediaOverlayId) {
        const nextMed = mediaOverlays.filter((m) => m.id !== selectedMediaOverlayId);
        setMediaOverlays(nextMed);
        setSelectedMediaOverlayId(nextMed[0]?.id || null);
        commitSnapshot({ mediaOverlays: nextMed });
        return;
      }
    }

    if (selectedTrackType === 'audio' && selectedAudioSegId) {
      const nextAudioSegs = audioSegments.filter((a) => a.id !== selectedAudioSegId);
      const nextBg = nextAudioSegs.find((a) => a.source !== 'sfx')?.filename || null;
      setAudioSegments(nextAudioSegs);
      setBgMusic(nextBg);
      setSelectedAudioSegId(nextAudioSegs[0]?.id || null);
      if (nextAudioSegs.length === 0) setSelectedTrackType('video');
      commitSnapshot({ audioSegments: nextAudioSegs, bgMusic: nextBg });
      return;
    }

    const canDeleteSeg = Boolean(selectedSegId && segments.length > 1);
    if ((selectedTrackType === 'video' || !inspectedCue) && canDeleteSeg) {
      const targetRange = segmentRanges.find((r) => r.seg.id === selectedSegId);
      if (!targetRange) return;
      const removedDur = targetRange.tlDur;
      const nextSegs = segments.filter((s) => s.id !== selectedSegId);
      const nextCues = cues
        .filter((c) => !(c.start >= targetRange.tlStart - 0.05 && c.end <= targetRange.tlEnd + 0.05))
        .map((c) =>
          c.start >= targetRange.tlEnd
            ? {
                ...c,
                start: Number((c.start - removedDur).toFixed(2)),
                end: Number((c.end - removedDur).toFixed(2)),
              }
            : c
        );
      setSegments(nextSegs);
      setCues(nextCues);
      setSelectedSegId(nextSegs[Math.max(0, targetRange.index - 1)]?.id || nextSegs[0]?.id || null);
      commitSnapshot({ segments: nextSegs, cues: nextCues });
      seekTo(Math.min(targetRange.tlStart, Math.max(0, totalDuration - removedDur - 0.1)));
      return;
    }

    if (inspectedCue) {
      const nextCues = cues.filter((c) => c.id !== inspectedCue.id);
      setCues(nextCues);
      setSelectedCueId(nextCues[0]?.id || null);
      commitSnapshot({ cues: nextCues });
    }
  }, [
    selectedTrackType,
    selectedTextOverlayId,
    textOverlays,
    selectedMediaOverlayId,
    mediaOverlays,
    selectedAudioSegId,
    audioSegments,
    selectedSegId,
    segments,
    inspectedCue,
    segmentRanges,
    cues,
    commitSnapshot,
    seekTo,
    totalDuration,
  ]);

  const handleMergeNext = useCallback(() => {
    if (selectedTrackType === 'audio' && selectedAudioSegId && audioSegments.length > 1) {
      const sorted = [...audioSegments].sort((a, b) => a.tlStart - b.tlStart);
      const idx = sorted.findIndex((a) => a.id === selectedAudioSegId);
      if (idx >= 0 && idx < sorted.length - 1) {
        const cur = sorted[idx];
        const nxt = sorted[idx + 1];
        const nxtEndTl = nxt.tlStart + (nxt.srcEnd - nxt.srcStart);
        const combinedDur = Math.max(cur.srcEnd - cur.srcStart, nxtEndTl - cur.tlStart);
        const mergedAudio: AudioSegment = {
          ...cur,
          srcEnd: Number((cur.srcStart + combinedDur).toFixed(2)),
        };
        const nextAudioSegs = [...sorted.slice(0, idx), mergedAudio, ...sorted.slice(idx + 2)];
        setAudioSegments(nextAudioSegs);
        commitSnapshot({ audioSegments: nextAudioSegs });
      }
      return;
    }

    const canMergeSeg = Boolean(selectedSegId && segments.length > 1);
    if ((selectedTrackType === 'video' || !inspectedCue) && canMergeSeg) {
      const idx = segments.findIndex((s) => s.id === selectedSegId);
      if (idx >= 0 && idx < segments.length - 1) {
        const cur = segments[idx];
        const nxt = segments[idx + 1];
        const merged: VideoSegment = {
          id: cur.id,
          srcStart: Math.min(cur.srcStart, nxt.srcStart),
          srcEnd: Math.max(cur.srcEnd, nxt.srcEnd),
          speed: cur.speed,
        };
        const nextSegs = [...segments.slice(0, idx), merged, ...segments.slice(idx + 2)];
        setSegments(nextSegs);
        commitSnapshot({ segments: nextSegs });
        return;
      }
    }

    if (inspectedCue && cues.length > 1) {
      const idx = cues.findIndex((c) => c.id === inspectedCue.id);
      if (idx >= 0 && idx < cues.length - 1) {
        const cur = cues[idx];
        const nxt = cues[idx + 1];
        const mergedCue: CaptionCue = {
          id: cur.id,
          start: cur.start,
          end: Math.max(cur.end, nxt.end),
          text: `${cur.text.trim()} ${nxt.text.trim()}`.trim(),
        };
        const nextCues = [...cues.slice(0, idx), mergedCue, ...cues.slice(idx + 2)];
        setCues(nextCues);
        commitSnapshot({ cues: nextCues });
      }
    }
  }, [selectedTrackType, selectedAudioSegId, audioSegments, selectedSegId, segments, inspectedCue, cues, commitSnapshot]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showDownloadModal || show3DModal || showThumbModal || showTemplateModal || showBgRemoverModal) return;
      const target = e.target as HTMLElement | null;
      const isInput =
        Boolean(target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) ||
        Boolean(target?.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (isInput) return;
        e.preventDefault();
        handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))
      ) {
        if (isInput) return;
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        if (isInput) return;
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'm') {
        if (isInput) return;
        e.preventDefault();
        handleMergeNext();
      } else if ((e.key === 'Delete' || e.code === 'Delete') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (isInput) return;
        e.preventDefault();
        handleDeleteSelected();
      } else if (e.code === 'Space' && !isInput) {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showDownloadModal,
    show3DModal,
    showThumbModal,
    showTemplateModal,
    handleUndo,
    handleRedo,
    handleSplitAtPlayhead,
    handleMergeNext,
    handleDeleteSelected,
    togglePlay,
  ]);

  useEffect(() => {
    makeAuthenticatedRequest(`${API_BASE_URL}/brand-kits`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.brand_kits) setBrandKits(data.brand_kits);
      })
      .catch(() => {});
    makeAuthenticatedRequest(`${API_BASE_URL}/sfx-library`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.sfx) setSfxLibrary(data.sfx);
      })
      .catch(() => {});
  }, []);

  // Fetch inverse background depth mask (eliminates duplicate-face ghosting over live video)
  useEffect(() => {
    const needMask = depthBlur > 0.02 || textBehind.enabled || (bgRemoval.enabled && bgRemoval.method === 'depth');
    if (!project || previewRenderedMode || !needMask) {
      setBgMaskDataUrl(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const curRange = activePlaybackRange;
        const srcTs = curRange
          ? curRange.seg.srcStart + Math.max(0, currentTime - curRange.tlStart) * (curRange.seg.speed || 1)
          : currentTime;
        const res = await makeAuthenticatedRequest(`${API_BASE_URL}/estimate-depth-mask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename: project.base_filename,
            srcFilename: curRange?.seg.srcFilename || project.base_filename,
            timestamp: Math.max(0, srcTs),
            threshold: bgRemoval.enabled ? bgRemoval.threshold : depthThreshold,
            aspect_ratio: aspectRatio,
            fit_mode: fitMode,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!cancelled && res.ok && data.bg_mask_data_url) {
          setBgMaskDataUrl(data.bg_mask_data_url);
        }
      } catch {
        // Ignore preview depth mask failures gracefully
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [project, activePlaybackRange, currentTime, depthBlur, depthThreshold, textBehind.enabled, bgRemoval.enabled, bgRemoval.method, bgRemoval.threshold, aspectRatio, fitMode, previewRenderedMode]);

  // Play SFX one-shots cleanly when playhead passes their tlStart
  useEffect(() => {
    if (!isPlaying || isMuted || previewRenderedMode) return;
    const now = performance.now();
    for (const a of audioSegments) {
      if (a.source !== 'sfx') continue;
      if (Math.abs(currentTime - a.tlStart) <= 0.14) {
        const last = lastTriggeredSfxRef.current[a.id] || 0;
        if (now - last > 800) {
          lastTriggeredSfxRef.current[a.id] = now;
          const snd = new Audio(`${API_BASE_URL}/static/sfx/${a.filename}`);
          snd.volume = Math.min(1, Math.max(0, a.volume ?? 0.9));
          snd.play().catch(() => {});
        }
      }
    }
  }, [isPlaying, isMuted, previewRenderedMode, currentTime, audioSegments]);

  const flashNotice = (msg: string) => {
    setStudioNotice(msg);
    setTimeout(() => setStudioNotice(null), 3200);
  };

  const handleSaveBrandKit = async () => {
    const clean = brandKitName.trim();
    if (!clean) return;
    setIsSavingKit(true);
    try {
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/brand-kits`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: clean,
          config: { style, filterPreset, voiceEnhance, autoZoom, musicVolume, duckMusic },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.brand_kit) {
        setBrandKits((prev) => [data.brand_kit, ...prev]);
        setBrandKitName('');
        flashNotice(`Saved Brand Kit "${clean}"`);
      }
    } finally {
      setIsSavingKit(false);
    }
  };

  const handleApplyBrandKit = (kit: BrandKitItem) => {
    const cfg = kit.config || {};
    const nextStyle = cfg.style ? { ...style, ...cfg.style } : style;
    const nextFilter = cfg.filterPreset ?? filterPreset;
    const nextVoiceEnh = cfg.voiceEnhance ?? voiceEnhance;
    const nextZoom = cfg.autoZoom ?? autoZoom;
    const nextMVol = cfg.musicVolume ?? musicVolume;
    const nextDuck = cfg.duckMusic ?? duckMusic;
    setStyle(nextStyle);
    setFilterPreset(nextFilter);
    setVoiceEnhance(nextVoiceEnh);
    setAutoZoom(nextZoom);
    setMusicVolume(nextMVol);
    setDuckMusic(nextDuck);
    commitSnapshot({
      style: nextStyle,
      filterPreset: nextFilter,
      voiceEnhance: nextVoiceEnh,
      autoZoom: nextZoom,
      musicVolume: nextMVol,
      duckMusic: nextDuck,
    });
    flashNotice(`Applied "${kit.name}"`);
  };

  const handleDeleteBrandKit = async (id: string) => {
    await makeAuthenticatedRequest(`${API_BASE_URL}/brand-kits/${id}`, { method: 'DELETE' }).catch(() => {});
    setBrandKits((prev) => prev.filter((k) => k.id !== id));
  };

  const handleRemoveSilences = async () => {
    if (!project) return;
    setIsDetectingSilences(true);
    setRenderError(null);
    try {
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/detect-silences`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: project.base_filename, min_silence: 0.35, noise_db: -34 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Silence detection failed');
      const keepSegs: VideoSegment[] = data.segments || [];
      if (keepSegs.length === 0 || data.silences_removed === 0) {
        flashNotice('No long silent pauses found');
        return;
      }
      // Remap cues cleanly onto compact timeline after silence removal
      const newRanges: Array<{ oldStart: number; oldEnd: number; tlStart: number }> = [];
      let cursor = 0;
      for (const s of keepSegs) {
        const d = s.srcEnd - s.srcStart;
        newRanges.push({ oldStart: s.srcStart, oldEnd: s.srcEnd, tlStart: cursor });
        cursor += d;
      }
      const compactCues: CaptionCue[] = [];
      for (const c of cues) {
        const match = newRanges.find((r) => c.end > r.oldStart + 0.05 && c.start < r.oldEnd - 0.05);
        if (!match) continue;
        const cStart = match.tlStart + Math.max(0, c.start - match.oldStart);
        const cEnd = match.tlStart + Math.min(match.oldEnd - match.oldStart, c.end - match.oldStart);
        if (cEnd > cStart + 0.1) {
          compactCues.push({ ...c, start: Number(cStart.toFixed(2)), end: Number(cEnd.toFixed(2)) });
        }
      }
      setSegments(keepSegs);
      setCues(compactCues);
      setSelectedSegId(keepSegs[0].id);
      setSelectedTrackType('video');
      commitSnapshot({ segments: keepSegs, cues: compactCues });
      seekTo(0);
      flashNotice(`Cut ${data.silences_removed} pauses (-${data.saved_seconds}s)`);
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Dead air removal failed');
    } finally {
      setIsDetectingSilences(false);
    }
  };

  const handleInsert3DClip = (clip: Generated3DClip) => {
    const newSeg: VideoSegment = {
      id: `seg3d_${Date.now().toString(36).slice(-4)}`,
      srcStart: 0,
      srcEnd: clip.duration,
      speed: 1,
      srcFilename: clip.filename,
    };

    let nextSegs: VideoSegment[];
    let seekPos = totalDuration;
    if (clip.insertMode === 'playhead') {
      const hit = segmentRanges.find((r) => currentTime > r.tlStart + 0.2 && currentTime < r.tlEnd - 0.2);
      if (hit) {
        const splitSrc = Number((hit.seg.srcStart + (currentTime - hit.tlStart) * hit.seg.speed).toFixed(2));
        const left: VideoSegment = { ...hit.seg, id: `${hit.seg.id}_L`, srcEnd: splitSrc };
        const right: VideoSegment = { ...hit.seg, id: `${hit.seg.id}_R`, srcStart: splitSrc };
        nextSegs = segments.flatMap((s) => (s.id === hit.seg.id ? [left, newSeg, right] : [s]));
        seekPos = currentTime;
      } else {
        nextSegs = [...segments, newSeg];
      }
    } else {
      nextSegs = [...segments, newSeg];
    }

    setSegments(nextSegs);
    setSelectedSegId(newSeg.id);
    setSelectedTrackType('video');
    setRightTab('details');
    commitSnapshot({ segments: nextSegs });
    flashNotice(`Inserted ${clip.duration}s 3D Studio B-Roll`);
    setTimeout(() => seekTo(seekPos), 40);
  };

  const updateStyle = (patch: Partial<CaptionStyle>, recordHistory = true) => {
    setStyle((prev) => {
      const next = { ...prev, ...patch };
      if (recordHistory) commitSnapshot({ style: next });
      return next;
    });
  };

  const updateCue = (id: string, patch: Partial<CaptionCue>, recordHistory = true) => {
    setCues((prev) => {
      const next = prev.map((c) => (c.id === id ? { ...c, ...patch } : c));
      if (recordHistory) commitSnapshot({ cues: next });
      return next;
    });
  };

  const addCueAtPlayhead = (defaultText = 'New caption text') => {
    const start = Number(currentTime.toFixed(2));
    const end = Number(Math.min(totalDuration || start + 2, start + 2.2).toFixed(2));
    const newCue: CaptionCue = {
      id: `cue_${Date.now()}`,
      start,
      end: Math.max(start + 0.5, end),
      text: defaultText,
    };
    const next = [...cues, newCue].sort((a, b) => a.start - b.start);
    setCues(next);
    setSelectedCueId(newCue.id);
    setRightTab('style');
    commitSnapshot({ cues: next });
  };

  const handleAutoTranscribe = async () => {
    if (!project) return;
    setIsTranscribing(true);
    setRenderError(null);
    try {
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/transcribe-clip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: project.base_filename }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Transcription failed');
      const newCues: CaptionCue[] = (data.cues || []).filter(
        (c: CaptionCue) => c.start < totalDuration
      );
      setCues(newCues);
      if (newCues.length) {
        setSelectedCueId(newCues[0].id);
        setRightTab('style');
      }
      commitSnapshot({ cues: newCues });
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Transcription failed');
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleUploadBgMusic = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingMusic(true);
    setRenderError(null);
    try {
      const fd = new FormData();
      fd.append('audio', file);
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/upload-bg-music`, {
        method: 'POST',
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to upload music');
      const newSeg: AudioSegment = {
        id: `aud_${Date.now().toString(36).slice(-4)}`,
        filename: data.bg_music,
        tlStart: 0,
        srcStart: 0,
        srcEnd: Number(Math.max(1, totalDuration || 30).toFixed(2)),
      };
      const nextAudioSegs = [newSeg];
      setBgMusic(data.bg_music);
      setAudioSegments(nextAudioSegs);
      setSelectedAudioSegId(newSeg.id);
      setSelectedTrackType('audio');
      commitSnapshot({ bgMusic: data.bg_music, audioSegments: nextAudioSegs });
      setTimelineHeight((h) => Math.max(h, 215));
      requestAnimationFrame(() => {
        if (timelineScrollRef.current) {
          timelineScrollRef.current.scrollTo({
            top: timelineScrollRef.current.scrollHeight,
            behavior: 'smooth',
          });
        }
      });
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Music upload failed');
    } finally {
      setIsUploadingMusic(false);
    }
  };

  const handleUploadOverlay = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingOverlay(true);
    setRenderError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/upload-overlay`, {
        method: 'POST',
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Overlay upload failed');
      const sTime = Number(currentTime.toFixed(2));
      const eTime = Number(Math.min(totalDuration || sTime + 3.5, sTime + (data.duration || 3.5)).toFixed(2));
      const newMov: MediaOverlayItem = {
        id: `mov_${Date.now().toString(36).slice(-4)}`,
        filename: data.filename,
        mediaType: data.mediaType === 'video' ? 'video' : 'image',
        label: file.name.slice(0, 22),
        start: sTime,
        end: Math.max(sTime + 0.5, eTime),
        xPercent: 50,
        yPercent: 28,
        scalePercent: 46,
        opacity: 1,
      };
      const nextMovs = [...mediaOverlays, newMov];
      setMediaOverlays(nextMovs);
      setSelectedMediaOverlayId(newMov.id);
      setSelectedTextOverlayId(null);
      setSelectedTrackType('overlay');
      commitSnapshot({ mediaOverlays: nextMovs });
      flashNotice(`Added PiP overlay at ${formatTimecode(sTime)}`);
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Overlay upload failed');
    } finally {
      setIsUploadingOverlay(false);
    }
  };

  const handleAddSfxAtPlayhead = (sfx: SfxItem) => {
    const startAt = Number(currentTime.toFixed(2));
    const newSeg: AudioSegment = {
      id: `sfx_${Date.now().toString(36).slice(-4)}`,
      filename: sfx.filename,
      source: 'sfx',
      label: sfx.name,
      tlStart: startAt,
      srcStart: 0,
      srcEnd: Number(Math.max(0.2, sfx.duration || 0.6).toFixed(2)),
      volume: 0.9,
      fadeIn: 0,
      fadeOut: 0,
    };
    const nextAudioSegs = [...audioSegments, newSeg].sort((a, b) => a.tlStart - b.tlStart);
    setAudioSegments(nextAudioSegs);
    setSelectedAudioSegId(newSeg.id);
    setSelectedTrackType('audio');
    commitSnapshot({ audioSegments: nextAudioSegs });
    const previewAud = new Audio(`${API_BASE_URL}${sfx.url}`);
    previewAud.volume = 0.85;
    previewAud.play().catch(() => {});
    flashNotice(`Dropped "${sfx.name}" SFX at ${formatTimecode(startAt)}`);
  };

  const handleFreezeFrame = async () => {
    if (!project || !activePlaybackRange) return;
    setIsFreezingFrame(true);
    setRenderError(null);
    try {
      const srcTs = activePlaybackRange.seg.srcStart + (currentTime - activePlaybackRange.tlStart) * activePlaybackRange.seg.speed;
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/create-freeze-frame`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: project.base_filename,
          srcFilename: activePlaybackRange.seg.srcFilename || project.base_filename,
          timestamp: Math.max(0, srcTs),
          duration: 1.5,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Freeze frame failed');

      const freezeSeg: VideoSegment = {
        id: `segfrz_${Date.now().toString(36).slice(-4)}`,
        srcStart: 0,
        srcEnd: data.duration || 1.5,
        speed: 1,
        srcFilename: data.filename,
        label: 'Freeze',
      };
      const hit = activePlaybackRange;
      let nextSegs: VideoSegment[];
      if (currentTime > hit.tlStart + 0.25 && currentTime < hit.tlEnd - 0.25) {
        const splitSrc = Number((hit.seg.srcStart + (currentTime - hit.tlStart) * hit.seg.speed).toFixed(2));
        const left: VideoSegment = { ...hit.seg, id: `${hit.seg.id}_L`, srcEnd: splitSrc };
        const right: VideoSegment = { ...hit.seg, id: `${hit.seg.id}_R`, srcStart: splitSrc };
        nextSegs = segments.flatMap((s) => (s.id === hit.seg.id ? [left, freezeSeg, right] : [s]));
      } else {
        nextSegs = segments.flatMap((s) => (s.id === hit.seg.id ? [s, freezeSeg] : [s]));
      }
      setSegments(nextSegs);
      setSelectedSegId(freezeSeg.id);
      setSelectedTrackType('video');
      setRightTab('details');
      commitSnapshot({ segments: nextSegs });
      flashNotice(`Inserted 1.5s Freeze Frame`);
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Freeze frame failed');
    } finally {
      setIsFreezingFrame(false);
    }
  };

  const handleMoveSegment = (dir: -1 | 1) => {
    if (!selectedSegment) return;
    const idx = segments.findIndex((s) => s.id === selectedSegment.id);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= segments.length) return;
    const copy = [...segments];
    [copy[idx], copy[swapIdx]] = [copy[swapIdx], copy[idx]];
    setSegments(copy);
    commitSnapshot({ segments: copy });
  };

  const handleDuplicateSegment = () => {
    if (!selectedSegment) return;
    const idx = segments.findIndex((s) => s.id === selectedSegment.id);
    if (idx < 0) return;
    const clone: VideoSegment = {
      ...selectedSegment,
      id: `${selectedSegment.id}_dup_${Date.now().toString(36).slice(-3)}`,
    };
    const nextSegs = [...segments.slice(0, idx + 1), clone, ...segments.slice(idx + 1)];
    setSegments(nextSegs);
    setSelectedSegId(clone.id);
    commitSnapshot({ segments: nextSegs });
    flashNotice('Duplicated clip segment');
  };

  const addTextOverlayItem = (preset: { text: string; textColor: string; bgColor: string; badgeStyle: TextOverlayItem['badgeStyle'] }) => {
    const start = Number(currentTime.toFixed(2));
    const end = Number(Math.min(totalDuration || start + 2.5, start + 2.5).toFixed(2));
    const newOv: TextOverlayItem = {
      id: `txtov_${Date.now().toString(36).slice(-4)}`,
      text: preset.text,
      start,
      end: Math.max(start + 0.5, end),
      xPercent: 50,
      yPercent: 26,
      fontSize: 38,
      textColor: preset.textColor,
      bgColor: preset.bgColor,
      bgOpacity: preset.badgeStyle === 'plain' ? 0 : 0.88,
      bold: true,
      badgeStyle: preset.badgeStyle,
    };
    const next = [...textOverlays, newOv];
    setTextOverlays(next);
    setSelectedTextOverlayId(newOv.id);
    setSelectedMediaOverlayId(null);
    setSelectedTrackType('overlay');
    commitSnapshot({ textOverlays: next });
  };

  const handleOverlayItemCanvasDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    kind: 'text' | 'media',
    item: TextOverlayItem | MediaOverlayItem
  ) => {
    if (previewRenderedMode) return;
    e.preventDefault();
    e.stopPropagation();
    const box = previewBoxRef.current;
    if (!box) return;
    setSelectedTrackType('overlay');
    if (kind === 'text') {
      setSelectedTextOverlayId(item.id);
      setSelectedMediaOverlayId(null);
    } else {
      setSelectedMediaOverlayId(item.id);
      setSelectedTextOverlayId(null);
    }
    const rect = box.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = item.xPercent;
    const origY = item.yPercent;
    let latestX = origX;
    let latestY = origY;

    const onMove = (ev: PointerEvent) => {
      latestX = Math.max(5, Math.min(95, Math.round((origX + ((ev.clientX - startX) / Math.max(1, rect.width)) * 100) * 10) / 10));
      latestY = Math.max(5, Math.min(95, Math.round((origY + ((ev.clientY - startY) / Math.max(1, rect.height)) * 100) * 10) / 10));
      if (kind === 'text') {
        setTextOverlays((prev) => prev.map((x) => (x.id === item.id ? { ...x, xPercent: latestX, yPercent: latestY } : x)));
      } else {
        setMediaOverlays((prev) => prev.map((x) => (x.id === item.id ? { ...x, xPercent: latestX, yPercent: latestY } : x)));
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (latestX !== origX || latestY !== origY) {
        if (kind === 'text') {
          setTextOverlays((cur) => {
            commitSnapshot({ textOverlays: cur });
            return cur;
          });
        } else {
          setMediaOverlays((cur) => {
            commitSnapshot({ mediaOverlays: cur });
            return cur;
          });
        }
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleOverlayTimelineDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    kind: 'text' | 'media',
    item: TextOverlayItem | MediaOverlayItem,
    mode: 'move' | 'start' | 'end'
  ) => {
    e.stopPropagation();
    setSelectedTrackType('overlay');
    if (kind === 'text') {
      setSelectedTextOverlayId(item.id);
      setSelectedMediaOverlayId(null);
      setLeftTab('text');
    } else {
      setSelectedMediaOverlayId(item.id);
      setSelectedTextOverlayId(null);
      setLeftTab('media');
    }
    const startX = e.clientX;
    const origS = item.start;
    const origE = item.end;
    const dur = origE - origS;
    let nextS = origS;
    let nextE = origE;
    const onMove = (ev: PointerEvent) => {
      const ds = (ev.clientX - startX) / Math.max(1, pxPerSec);
      if (mode === 'move') {
        nextS = Number(Math.max(0, Math.min(Math.max(0, totalDuration - dur), origS + ds)).toFixed(2));
        nextE = Number((nextS + dur).toFixed(2));
      } else if (mode === 'start') {
        nextS = Number(Math.max(0, Math.min(origE - 0.3, origS + ds)).toFixed(2));
      } else {
        nextE = Number(Math.min(totalDuration || origE + 5, Math.max(origS + 0.3, origE + ds)).toFixed(2));
      }
      if (kind === 'text') {
        setTextOverlays((prev) => prev.map((x) => (x.id === item.id ? { ...x, start: nextS, end: nextE } : x)));
      } else {
        setMediaOverlays((prev) => prev.map((x) => (x.id === item.id ? { ...x, start: nextS, end: nextE } : x)));
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (nextS !== origS || nextE !== origE) {
        if (kind === 'text') {
          setTextOverlays((cur) => {
            commitSnapshot({ textOverlays: cur });
            return cur;
          });
        } else {
          setMediaOverlays((cur) => {
            commitSnapshot({ mediaOverlays: cur });
            return cur;
          });
        }
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleTextBehindTimelineDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    mode: 'move' | 'start' | 'end'
  ) => {
    e.stopPropagation();
    setSelectedTrackType('overlay');
    setLeftTab('text');
    const startX = e.clientX;
    const origS = textBehind.start;
    const origE = textBehind.end;
    const dur = Math.max(0.4, origE - origS);
    let nextS = origS;
    let nextE = origE;
    const onMove = (ev: PointerEvent) => {
      const ds = (ev.clientX - startX) / Math.max(1, pxPerSec);
      if (mode === 'move') {
        nextS = Number(Math.max(0, Math.min(Math.max(0, totalDuration - dur), origS + ds)).toFixed(2));
        nextE = Number((nextS + dur).toFixed(2));
      } else if (mode === 'start') {
        nextS = Number(Math.max(0, Math.min(origE - 0.3, origS + ds)).toFixed(2));
      } else {
        nextE = Number(Math.min(Math.max(origS + 0.3, totalDuration || 60), origE + ds).toFixed(2));
      }
      setTextBehind((tb) => ({ ...tb, start: nextS, end: nextE }));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (nextS !== origS || nextE !== origE) {
        setTextBehind((cur) => {
          commitSnapshot({ textBehind: cur });
          return cur;
        });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleSegReorderDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    seg: VideoSegment,
    origIndex: number
  ) => {
    e.stopPropagation();
    const startX = e.clientX;
    const container = timelineScrollRef.current;
    let dragged = false;
    let targetIdx = origIndex;

    const onMove = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - startX) > 6) {
        dragged = true;
        setDraggingSegId(seg.id);
      }
      if (!dragged || !container) return;
      const rect = container.getBoundingClientRect();
      const pointerSec = Math.max(0, (ev.clientX - rect.left + container.scrollLeft) / Math.max(1, pxPerSec));
      let newSlot = segmentRanges.length;
      for (const r of segmentRanges) {
        const mid = (r.tlStart + r.tlEnd) / 2;
        if (pointerSec < mid) {
          newSlot = r.index;
          break;
        }
      }
      targetIdx = newSlot;
      setDropSlotIndex(newSlot);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setDraggingSegId(null);
      setDropSlotIndex(null);
      setSelectedTrackType('video');
      setSelectedSegId(seg.id);
      setRightTab('details');

      if (!dragged || segmentRanges.length <= 1) return;
      const insertAt = targetIdx > origIndex ? targetIdx - 1 : targetIdx;
      if (insertAt !== origIndex && insertAt >= 0 && insertAt < segments.length) {
        const copy = [...segments];
        const [moved] = copy.splice(origIndex, 1);
        copy.splice(insertAt, 0, moved);
        setSegments(copy);
        commitSnapshot({ segments: copy });
        flashNotice('Reordered video segment');
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleUseTemplate = (payload: AppliedTemplatePayload) => {
    const { spec, clipFilename, clipDuration } = payload;
    const appendAt = Number((totalDuration || 0).toFixed(2));
    const trOverlap =
      segments.length > 0 && spec.transition !== 'none'
        ? Math.min(0.35, clipDuration * 0.4, appendAt * 0.4)
        : 0;
    const effectiveStart = Number(Math.max(0, appendAt - trOverlap).toFixed(2));
    const effectiveEnd = Number((effectiveStart + clipDuration).toFixed(2));

    const newSeg: VideoSegment = {
      id: `tpl_${spec.id}_${Date.now().toString(36).slice(-4)}`,
      srcStart: 0,
      srcEnd: clipDuration,
      speed: 1,
      srcFilename: clipFilename,
      transition: segments.length > 0 ? spec.transition : 'none',
      transitionDur: 0.35,
      label: spec.title,
    };
    // Place template cleanly to the RIGHT of existing tracks without disturbing user's existing video/captions!
    const nextSegs = [...segments, newSeg];

    const newSfx: AudioSegment = {
      id: `tplsfx_${Date.now().toString(36).slice(-4)}`,
      filename: spec.sfxFilename,
      source: 'sfx',
      label: spec.sfxName,
      tlStart: effectiveStart,
      srcStart: 0,
      srcEnd: spec.sfxDuration,
      volume: 0.9,
      fadeIn: 0,
      fadeOut: 0,
    };
    const nextAudioSegs = [...audioSegments, newSfx].sort((a, b) => a.tlStart - b.tlStart);

    const newCallout: TextOverlayItem = {
      id: `tpltxt_${Date.now().toString(36).slice(-4)}`,
      text: spec.patchSettings.callout.text,
      start: effectiveStart,
      end: effectiveEnd,
      xPercent: 50,
      yPercent: 26,
      fontSize: 38,
      textColor: spec.patchSettings.callout.textColor,
      bgColor: spec.patchSettings.callout.bgColor,
      bgOpacity: 0.88,
      bold: true,
      badgeStyle: spec.patchSettings.callout.badgeStyle,
    };
    const nextTextOvs = [...textOverlays, newCallout];

    const nextDepthBlur = spec.patchSettings.depthBlur ?? depthBlur;
    const nextFilter = spec.patchSettings.filterPreset ?? filterPreset;
    const nextAutoZoom = spec.patchSettings.autoZoom ?? autoZoom;
    const nextCropLayout = spec.patchSettings.cropLayout ?? cropLayout;
    const nextRetention: RetentionOverlaysConfig = {
      progressBar: {
        ...retentionOverlays.progressBar,
        enabled: spec.patchSettings.progressBar ?? retentionOverlays.progressBar.enabled,
      },
      waveformBar: {
        ...retentionOverlays.waveformBar,
        enabled: spec.patchSettings.waveformBar ?? retentionOverlays.waveformBar.enabled,
      },
    };
    const nextTextBehind: TextBehindConfig = spec.patchSettings.textBehind
      ? {
          enabled: true,
          text: spec.patchSettings.textBehind.text,
          start: effectiveStart,
          end: effectiveEnd,
          yPercent: spec.patchSettings.textBehind.yPercent,
          fontSize: spec.patchSettings.textBehind.fontSize,
          color: spec.patchSettings.textBehind.color,
          opacity: spec.patchSettings.textBehind.opacity,
        }
      : textBehind;

    setSegments(nextSegs);
    setAudioSegments(nextAudioSegs);
    setTextOverlays(nextTextOvs);
    setDepthBlur(nextDepthBlur);
    setFilterPreset(nextFilter);
    setAutoZoom(nextAutoZoom);
    setCropLayout(nextCropLayout);
    setRetentionOverlays(nextRetention);
    setTextBehind(nextTextBehind);
    setSelectedSegId(newSeg.id);
    setSelectedTextOverlayId(newCallout.id);
    setSelectedTrackType('video');
    setRightTab('details');

    commitSnapshot({
      segments: nextSegs,
      audioSegments: nextAudioSegs,
      textOverlays: nextTextOvs,
      depthBlur: nextDepthBlur,
      filterPreset: nextFilter,
      autoZoom: nextAutoZoom,
      cropLayout: nextCropLayout,
      retentionOverlays: nextRetention,
      textBehind: nextTextBehind,
    });

    flashNotice(`Placed "${spec.title}" template at right end (${formatTimecode(effectiveStart)})`);
    setTimeout(() => seekTo(effectiveStart), 50);
  };

  const handleTimelineResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = timelineHeight;
    const maxH = Math.max(260, Math.round(window.innerHeight * 0.62));
    const onMove = (ev: PointerEvent) => {
      const delta = startY - ev.clientY;
      setTimelineHeight(Math.max(125, Math.min(maxH, startH + delta)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleCaptionPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (previewRenderedMode) return;
    e.preventDefault();
    e.stopPropagation();
    const box = previewBoxRef.current;
    if (!box) return;
    const targetEl = e.currentTarget;
    try {
      targetEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    const rect = box.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = style.xPercent;
    const origY = style.yPercent;
    let latestX = origX;
    let latestY = origY;
    setIsDraggingCaption(true);

    const onMove = (ev: PointerEvent) => {
      const dxPct = ((ev.clientX - startX) / Math.max(1, rect.width)) * 100;
      const dyPct = ((ev.clientY - startY) / Math.max(1, rect.height)) * 100;
      latestX = Math.max(2, Math.min(98, Math.round((origX + dxPct) * 10) / 10));
      latestY = Math.max(2, Math.min(98, Math.round((origY + dyPct) * 10) / 10));
      if (snapEnabled && Math.abs(latestX - 50) <= 0.9) latestX = 50;
      if (snapEnabled && Math.abs(latestY - 50) <= 0.9) latestY = 50;
      setStyle((prev) => ({ ...prev, xPercent: latestX, yPercent: latestY }));
    };
    const onUp = () => {
      setIsDraggingCaption(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (latestX !== origX || latestY !== origY) {
        commitSnapshot({ style: { ...styleRef.current, xPercent: latestX, yPercent: latestY } });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const timelineTotalWidth = Math.max(760, Math.round(Math.max(5, totalDuration) * 42 * zoom));
  const pxPerSec = timelineTotalWidth / Math.max(1, totalDuration);

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const updateFromClientX = (clientX: number) => {
      const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
      seekTo(x / pxPerSec);
    };
    updateFromClientX(e.clientX);
    const onMove = (ev: PointerEvent) => updateFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleCueDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    cue: CaptionCue,
    mode: 'move' | 'start' | 'end'
  ) => {
    e.stopPropagation();
    setSelectedTrackType('caption');
    setSelectedCueId(cue.id);
    setRightTab('style');
    const startClientX = e.clientX;
    const origStart = cue.start;
    const origEnd = cue.end;
    const cueDur = origEnd - origStart;
    let latestStart = origStart;
    let latestEnd = origEnd;

    const onMove = (ev: PointerEvent) => {
      const deltaSec = (ev.clientX - startClientX) / pxPerSec;
      if (mode === 'move') {
        latestStart = Math.max(0, Math.min(totalDuration - cueDur, origStart + deltaSec));
        if (snapEnabled && Math.abs(latestStart - currentTime) < 0.25) latestStart = currentTime;
        latestEnd = latestStart + cueDur;
      } else if (mode === 'start') {
        latestStart = Math.max(0, Math.min(origEnd - 0.25, origStart + deltaSec));
      } else {
        latestEnd = Math.min(totalDuration, Math.max(origStart + 0.25, origEnd + deltaSec));
      }
      latestStart = Number(latestStart.toFixed(2));
      latestEnd = Number(latestEnd.toFixed(2));
      setCues((prev) =>
        prev.map((item) =>
          item.id === cue.id ? { ...item, start: latestStart, end: latestEnd } : item
        )
      );
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (latestStart !== origStart || latestEnd !== origEnd) {
        setCues((current) => {
          commitSnapshot({ cues: current });
          return current;
        });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleSegEdgeDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    seg: VideoSegment,
    edge: 'start' | 'end'
  ) => {
    e.stopPropagation();
    setSelectedTrackType('video');
    setSelectedSegId(seg.id);
    setRightTab('details');
    const startX = e.clientX;
    const origStart = seg.srcStart;
    const origEnd = seg.srcEnd;
    let nextStart = origStart;
    let nextEnd = origEnd;

    const onMove = (ev: PointerEvent) => {
      const deltaSrc = ((ev.clientX - startX) / pxPerSec) * (seg.speed || 1);
      if (edge === 'start') {
        nextStart = Math.max(0, Math.min(origEnd - 0.3, origStart + deltaSrc));
      } else {
        nextEnd = Math.min(sourceDuration || 60, Math.max(origStart + 0.3, origEnd + deltaSrc));
      }
      nextStart = Number(nextStart.toFixed(2));
      nextEnd = Number(nextEnd.toFixed(2));
      setSegments((prev) =>
        prev.map((item) =>
          item.id === seg.id ? { ...item, srcStart: nextStart, srcEnd: nextEnd } : item
        )
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (nextStart !== origStart || nextEnd !== origEnd) {
        setSegments((cur) => {
          commitSnapshot({ segments: cur });
          return cur;
        });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleAudioSegDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    aseg: AudioSegment,
    mode: 'move' | 'start' | 'end'
  ) => {
    e.stopPropagation();
    setSelectedTrackType('audio');
    setSelectedAudioSegId(aseg.id);
    setLeftTab('audio');
    const startX = e.clientX;
    const origTl = aseg.tlStart;
    const origSrcStart = aseg.srcStart;
    const origSrcEnd = aseg.srcEnd;
    const origDur = origSrcEnd - origSrcStart;
    let nextTl = origTl;
    let nextSrcStart = origSrcStart;
    let nextSrcEnd = origSrcEnd;

    const onMove = (ev: PointerEvent) => {
      const deltaSec = (ev.clientX - startX) / Math.max(1, pxPerSec);
      if (mode === 'move') {
        nextTl = Math.max(0, Math.min(Math.max(0, totalDuration - origDur), origTl + deltaSec));
        if (snapEnabled && Math.abs(nextTl - currentTime) < 0.25) nextTl = currentTime;
        nextTl = Number(nextTl.toFixed(2));
      } else if (mode === 'start') {
        const shift = Math.max(-origTl, Math.min(origDur - 0.25, deltaSec));
        const srcDelta = Math.max(-origSrcStart, shift);
        nextTl = Number((origTl + srcDelta).toFixed(2));
        nextSrcStart = Number((origSrcStart + srcDelta).toFixed(2));
      } else {
        const maxDur = Math.max(0.25, totalDuration - origTl + 10);
        nextSrcEnd = Number(Math.max(origSrcStart + 0.25, Math.min(origSrcStart + maxDur, origSrcEnd + deltaSec)).toFixed(2));
      }
      setAudioSegments((prev) =>
        prev.map((item) =>
          item.id === aseg.id
            ? { ...item, tlStart: nextTl, srcStart: nextSrcStart, srcEnd: nextSrcEnd }
            : item
        )
      );
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (nextTl !== origTl || nextSrcStart !== origSrcStart || nextSrcEnd !== origSrcEnd) {
        setAudioSegments((cur) => {
          commitSnapshot({ audioSegments: cur });
          return cur;
        });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleRenderVideo = async () => {
    if (!project) return;
    setIsRendering(true);
    setRenderError(null);
    try {
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/render-clip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: project.base_filename,
          aspect_ratio: aspectRatio,
          cues,
          style,
          segments,
          filter: filterPreset,
          adjustments,
          volume,
          voice_enhance: voiceEnhance,
          auto_zoom: autoZoom,
          crop_layout: cropLayout,
          fit_mode: fitMode,
          depth_blur: depthBlur,
          depth_threshold: depthThreshold,
          bg_removal: bgRemoval,
          replace_audio_filename: replaceAudioFilename,
          text_behind: textBehind,
          retention_overlays: retentionOverlays,
          text_overlays: textOverlays,
          media_overlays: mediaOverlays,
          hook_banner: hookBanner,
          bg_music: bgMusic,
          audio_segments: audioSegments,
          music_volume: musicVolume,
          duck_music: duckMusic,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Render failed');

      setRenderedResult({ url: data.url, filename: data.filename });
      if (data.project) setProject(data.project);

      try {
        const raw = localStorage.getItem('shortloom_clips');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const updated = parsed.map((item: Record<string, unknown>) =>
              item.base_filename === project.base_filename || item.filename === project.base_filename
                ? {
                    ...item,
                    url: data.url,
                    filename: data.filename,
                    base_filename: project.base_filename,
                    aspect_ratio: aspectRatio,
                    captions_added: data.captions_added,
                    srtUrl: data.srtUrl,
                    duration: data.duration ?? item.duration,
                  }
                : item
            );
            localStorage.setItem('shortloom_clips', JSON.stringify(updated));
          }
        }
        if ('BroadcastChannel' in window) {
          const ch = new BroadcastChannel('shortloom_editor');
          ch.postMessage({
            type: 'clip_rendered',
            base_filename: project.base_filename,
            url: data.url,
            filename: data.filename,
            captions_added: data.captions_added,
            srtUrl: data.srtUrl,
            duration: data.duration,
          });
          ch.close();
        }
      } catch {
        // Ignore storage sync error
      }
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Render failed');
    } finally {
      setIsRendering(false);
    }
  };

  const liveCssFilter = useMemo(() => {
    const presetCss = FILTER_PRESETS.find((f) => f.id === filterPreset)?.css || '';
    const adjParts = [
      adjustments.brightness !== 0 ? `brightness(${1 + adjustments.brightness})` : '',
      adjustments.contrast !== 1 ? `contrast(${adjustments.contrast})` : '',
      adjustments.saturation !== 1 ? `saturate(${adjustments.saturation})` : '',
    ]
      .filter(Boolean)
      .join(' ');
    return [presetCss, adjParts].filter(Boolean).join(' ') || 'none';
  }, [filterPreset, adjustments]);

  const scaleFactor = project?.width ? previewWidth / project.width : 0.28;
  const previewFontSize = Math.max(10, Math.round(style.fontSize * scaleFactor));
  const previewOutline = Math.max(0, style.outlineWidth * scaleFactor);
  const previewTextShadow =
    style.bgOpacity <= 0.05 && previewOutline > 0
      ? [
          `${-previewOutline}px ${-previewOutline}px 0 ${style.outlineColor}`,
          `${previewOutline}px ${-previewOutline}px 0 ${style.outlineColor}`,
          `${-previewOutline}px ${previewOutline}px 0 ${style.outlineColor}`,
          `${previewOutline}px ${previewOutline}px 0 ${style.outlineColor}`,
          `0 2px 6px rgba(0,0,0,0.75)`,
        ].join(', ')
      : undefined;

  const renderOverlayCaption = (cue: CaptionCue) => {
    const raw = style.uppercase ? cue.text.toUpperCase() : cue.text;
    if (style.animation !== 'karaoke') return raw;
    const tokens = raw.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return raw;
    const wordTimes = cue.words && cue.words.length === tokens.length ? cue.words : null;
    const cueSpan = Math.max(0.2, cue.end - cue.start);

    return tokens.map((tok, i) => {
      let isActive = false;
      if (wordTimes) {
        isActive = currentTime >= wordTimes[i].start && currentTime <= wordTimes[i].end + 0.08;
      } else {
        const slot = cueSpan / tokens.length;
        const wStart = cue.start + i * slot;
        const wEnd = wStart + slot;
        isActive = currentTime >= wStart && currentTime <= wEnd;
      }
      return (
        <span
          key={i}
          style={{
            color: isActive ? style.highlightColor || '#FACC15' : style.textColor,
            transform: isActive ? 'scale(1.06)' : 'scale(1)',
            display: 'inline-block',
            transition: 'color 90ms ease, transform 90ms ease',
            marginRight: '0.26em',
          }}
        >
          {tok}
        </span>
      );
    });
  };

  const handleCloseWindow = () => {
    if (onClose) onClose();
    else {
      window.close();
      window.location.href = '/';
    }
  };

  const logoIntroOverlay =
    introPhase !== 'done' ? (
      <div
        className={`fixed inset-0 z-[100] bg-black flex items-center justify-center transition-opacity duration-500 ${
          introPhase === 'fading' ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <video
          src={`${API_BASE_URL}/static/branding/logo-animation.mp4`}
          autoPlay
          muted
          playsInline
          preload="auto"
          onEnded={finishIntro}
          onError={() => setIntroPhase('done')}
          className="w-full h-full object-contain"
        />
        <button
          type="button"
          onClick={finishIntro}
          className="absolute bottom-6 right-6 px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-medium text-gray-200 backdrop-blur-md transition"
        >
          Skip Intro &rarr;
        </button>
      </div>
    ) : null;

  if (loading) {
    return (
      <div className="h-screen w-screen bg-[#07080B] text-white flex flex-col items-center justify-center gap-3">
        {logoIntroOverlay}
        <Loader2 className="w-7 h-7 animate-spin text-[#FF5C35]" />
        <p className="text-xs text-gray-400">Opening ShortLoom Studio...</p>
      </div>
    );
  }

  if (loadError || !project) {
    return (
      <div className="h-screen w-screen bg-[#07080B] text-white flex flex-col items-center justify-center gap-3 p-6">
        {logoIntroOverlay}
        <p className="text-red-400 text-sm">{loadError || 'Clip not found'}</p>
        <button
          onClick={handleCloseWindow}
          className="px-4 py-1.5 rounded-md bg-[#181A20] hover:bg-[#23262F] text-xs"
        >
          Back to ShortLoom
        </button>
      </div>
    );
  }

  const aspectBoxStyle: React.CSSProperties =
    aspectRatio === '16:9'
      ? { aspectRatio: '16 / 9', width: 'min(480px, 92%)' }
      : aspectRatio === '1:1'
      ? { aspectRatio: '1 / 1', height: 'min(320px, 42vh)' }
      : { aspectRatio: '9 / 16', height: 'min(340px, 44vh)' };

  const rulerTicks: number[] = [];
  const tickStep = totalDuration <= 15 ? 2 : 5;
  for (let t = 0; t <= Math.ceil(totalDuration); t += tickStep) {
    rulerTicks.push(t);
  }

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#07080B] text-[#F4F4F6] flex flex-col select-none">
      {logoIntroOverlay}
      <input
        ref={bgFileInputRef}
        type="file"
        accept="audio/*"
        onChange={handleUploadBgMusic}
        className="hidden"
      />
      <input
        ref={overlayFileInputRef}
        type="file"
        accept="image/*,video/*"
        onChange={handleUploadOverlay}
        className="hidden"
      />
      {(activeAudioSeg?.filename || bgMusic) && (
        <audio
          ref={bgAudioRef}
          src={`${API_BASE_URL}/static/music/${activeAudioSeg?.filename || bgMusic}`}
          loop
          preload="auto"
        />
      )}
      {replaceAudioFilename && (
        <audio
          ref={replaceAudioRef}
          src={`${API_BASE_URL}/static/music/${replaceAudioFilename}`}
          preload="auto"
        />
      )}

      {/* Slim Industrial Cinema Header */}
      <header className="h-11 shrink-0 bg-[#101216] border-b border-white/[0.07] px-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={shortloomLogo}
            alt="ShortLoom"
            className="w-6 h-6 rounded-md border border-[#FF5C35]/70 bg-black object-contain"
          />
          <span className="text-xs font-semibold tracking-wide text-white">ShortLoom Studio</span>
          <span className="text-white/20">/</span>
          <span className="text-xs text-gray-400 truncate max-w-[180px]" title={project.base_filename}>
            {project.base_filename}
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.07] text-[10px] text-gray-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            Ready
          </span>
        </div>

        <div className="flex items-center gap-2">
          {studioNotice && (
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[11px] text-emerald-300">
              {studioNotice}
            </span>
          )}
          {renderError && (
            <span className="text-[11px] text-red-400 max-w-[180px] truncate" title={renderError}>
              {renderError}
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowTemplateModal(true)}
            className="px-2.5 py-1 rounded-md text-[11px] font-medium border bg-sky-500/15 border-sky-500/45 text-sky-300 hover:bg-sky-500/25 flex items-center gap-1 transition-colors"
            title="Browse categorized beginner & pro Reels templates (Demo + Use)"
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>Template</span>
          </button>

          <button
            type="button"
            onClick={() => setShow3DModal(true)}
            className="px-2.5 py-1 rounded-md text-[11px] font-medium border bg-[#FF5C35]/15 border-[#FF5C35]/50 text-[#FF7D5C] hover:bg-[#FF5C35]/25 flex items-center gap-1 transition-colors"
            title="Convert any studio frame or photo into a 3D parallax B-roll clip"
          >
            <Box className="w-3.5 h-3.5" />
            <span>3D Frame</span>
          </button>

          <button
            type="button"
            onClick={() => setShowThumbModal(true)}
            className="px-2.5 py-1 rounded-md text-[11px] font-medium border bg-[#181A20] border-white/[0.07] text-gray-300 hover:bg-[#20232B] flex items-center gap-1 transition-colors"
            title="Extract cover image / thumbnail at playhead"
          >
            <ImageIcon className="w-3.5 h-3.5 text-[#FF5C35]" />
            <span>Cover</span>
          </button>

          <button
            onClick={() => setShowSafeZones((s) => !s)}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium border flex items-center gap-1 transition-colors ${
              showSafeZones
                ? 'bg-[#FF5C35]/15 border-[#FF5C35]/60 text-[#FF7D5C]'
                : 'bg-[#181A20] border-white/[0.07] text-gray-300 hover:bg-[#20232B]'
            }`}
            title="Toggle Shorts/Reels UI safe-zone guides"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Safe Zones</span>
          </button>

          <button
            onClick={handleCloseWindow}
            className="px-2.5 py-1 rounded-md bg-[#181A20] hover:bg-[#20232B] border border-white/[0.07] text-[11px] text-gray-300 flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close</span>
          </button>

          {renderedResult && (
            <>
              <button
                onClick={() => setPreviewRenderedMode((p) => !p)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium border ${
                  previewRenderedMode
                    ? 'bg-[#FF5C35]/15 border-[#FF5C35] text-[#FF7D5C]'
                    : 'bg-[#181A20] border-white/[0.07] text-gray-200 hover:bg-[#20232B]'
                }`}
              >
                {previewRenderedMode ? 'Edit Mode' : 'Preview Export'}
              </button>
              <button
                type="button"
                onClick={() => setShowDownloadModal(true)}
                className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            </>
          )}

          <button
            onClick={handleRenderVideo}
            disabled={isRendering}
            className="px-3.5 py-1 rounded-md bg-[#FF5C35] hover:bg-[#FF6E4B] text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-[#FF5C35]/20 disabled:opacity-60 transition-colors"
          >
            {isRendering ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Exporting...</span>
              </>
            ) : (
              <>
                {renderedResult ? <Check className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>Export MP4</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Upper 3-Column Cinema Workspace */}
      <div className="flex-1 min-h-0 flex gap-1.5 p-1.5">
        {/* LEFT PANEL: Script, Visual Style Cards, Filters, Audio, Media */}
        <aside className="w-[318px] shrink-0 bg-[#111216] rounded-lg border border-white/[0.07] flex flex-col min-h-0">
          <div className="px-1.5 pt-2 pb-1.5 border-b border-white/[0.06] grid grid-cols-6 gap-0.5">
            {[
              { id: 'captions', label: 'Script', icon: Captions },
              { id: 'styles', label: 'Presets', icon: Sparkles },
              { id: 'filters', label: 'Filters', icon: Wand2 },
              { id: 'audio', label: 'Audio', icon: Music },
              { id: 'text', label: 'Text', icon: Type },
              { id: 'media', label: 'Media', icon: Film },
            ].map((tab) => {
              const active = leftTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setLeftTab(tab.id as typeof leftTab)}
                  className={`py-1.5 rounded flex flex-col items-center gap-0.5 text-[10px] font-medium transition-colors ${
                    active ? 'text-[#FF5C35] bg-[#1A1C23]' : 'text-gray-400 hover:text-gray-200 hover:bg-white/[0.03]'
                  }`}
                >
                  <tab.icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto studio-scroll p-3 space-y-3 text-xs">
            {leftTab === 'captions' && (
              <div className="space-y-2.5">
                <div className="flex gap-1.5">
                  <button
                    onClick={handleAutoTranscribe}
                    disabled={isTranscribing}
                    className="flex-1 py-1.5 px-2.5 rounded-md bg-[#FF5C35]/15 hover:bg-[#FF5C35]/25 border border-[#FF5C35]/40 text-[#FF7D5C] text-[11px] font-medium flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {isTranscribing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                    <span>{isTranscribing ? 'Transcribing...' : 'Auto Captions (EN)'}</span>
                  </button>
                  <button
                    onClick={() => addCueAtPlayhead()}
                    className="px-2.5 py-1.5 rounded-md bg-[#181A20] hover:bg-[#22252E] border border-white/[0.08] text-gray-200 flex items-center gap-1 text-[11px]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleRemoveSilences}
                  disabled={isDetectingSilences}
                  className="w-full py-1.5 px-2.5 rounded-md bg-[#16181F] hover:bg-[#1E212B] border border-white/[0.08] text-[11px] text-gray-200 flex items-center justify-center gap-1.5 disabled:opacity-50"
                  title="Auto-detect and cut silent dead-air pauses across your clip"
                >
                  {isDetectingSilences ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF5C35]" /> : <Zap className="w-3.5 h-3.5 text-[#FF5C35]" />}
                  <span>{isDetectingSilences ? 'Scanning Silences...' : '1-Click Remove Dead Air'}</span>
                </button>

                {cues.length === 0 ? (
                  <div className="py-8 text-center text-gray-500 text-[11px]">
                    No transcript cues yet. Click Auto Captions (EN) or Add.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {cues.map((cue) => {
                      const isSel = inspectedCue?.id === cue.id;
                      return (
                        <div
                          key={cue.id}
                          onClick={() => {
                            setSelectedCueId(cue.id);
                            setRightTab('style');
                            seekTo(cue.start);
                          }}
                          className={`p-2 rounded-md border cursor-pointer transition-colors space-y-1.5 ${
                            isSel
                              ? 'bg-[#1A1C24] border-[#FF5C35]/70 border-l-2 border-l-[#FF5C35]'
                              : 'bg-[#15171D] border-white/[0.06] hover:border-white/[0.15]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px] font-mono text-gray-400">
                            <span>
                              {formatTimecode(cue.start)} → {formatTimecode(cue.end)}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCutVideoByCue(cue);
                                }}
                                className="px-1.5 py-0.5 rounded bg-white/[0.05] hover:bg-[#FF5C35]/20 hover:text-[#FF7D5C] text-[9px] font-sans flex items-center gap-0.5"
                                title="Text-Based Cut: remove this phrase from the video"
                              >
                                <Scissors className="w-2.5 h-2.5" />
                                <span>Cut Clip</span>
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const next = cues.filter((c) => c.id !== cue.id);
                                  setCues(next);
                                  commitSnapshot({ cues: next });
                                }}
                                className="p-0.5 rounded hover:text-red-400"
                                title="Delete caption only"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                          <input
                            type="text"
                            value={cue.text}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => updateCue(cue.id, { text: e.target.value }, false)}
                            onBlur={() => commitSnapshot({ cues })}
                            className="w-full bg-[#0C0D11] border border-white/[0.07] rounded px-2 py-1 text-[11px] text-gray-100 focus:outline-none focus:border-[#FF5C35]"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {leftTab === 'styles' && (
              <div className="space-y-3">
                <div className="text-[11px] text-gray-400">Visual Caption Presets</div>
                <div className="grid grid-cols-2 gap-2">
                  {VISUAL_PRESETS.map((preset) => {
                    const active = style.preset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        onClick={() => updateStyle(preset.patch)}
                        className={`p-2.5 rounded-lg border text-left transition-all ${
                          active
                            ? 'border-[#FF5C35] bg-[#FF5C35]/10'
                            : 'border-white/[0.07] bg-[#16181F] hover:border-white/20'
                        }`}
                      >
                        <div className={`h-12 rounded ${preset.previewBg} flex items-center justify-center mb-1.5`}>
                          <span
                            className="font-extrabold tracking-wide text-sm"
                            style={{
                              color: preset.previewHighlight || preset.previewColor,
                              textShadow: '0 1px 4px rgba(0,0,0,0.9)',
                            }}
                          >
                            {preset.sample}
                          </span>
                        </div>
                        <div className={`text-[11px] font-medium ${active ? 'text-[#FF7D5C]' : 'text-gray-200'}`}>
                          {preset.label}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Saved Brand Kits */}
                <div className="pt-3 border-t border-white/[0.07] space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-gray-300">
                    <Bookmark className="w-3.5 h-3.5 text-[#FF5C35]" />
                    <span>My Brand Kits</span>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={brandKitName}
                      onChange={(e) => setBrandKitName(e.target.value)}
                      placeholder="Kit name (e.g. Tech)"
                      className="flex-1 px-2 py-1 rounded bg-[#181A20] border border-white/[0.08] text-[11px] text-white focus:outline-none focus:border-[#FF5C35]"
                    />
                    <button
                      type="button"
                      onClick={handleSaveBrandKit}
                      disabled={isSavingKit || !brandKitName.trim()}
                      className="px-2.5 py-1 rounded bg-[#FF5C35] hover:bg-[#FF6E4B] text-white text-[11px] font-medium disabled:opacity-50"
                    >
                      Save
                    </button>
                  </div>
                  {brandKits.length > 0 ? (
                    <div className="space-y-1">
                      {brandKits.map((kit) => (
                        <div
                          key={kit.id}
                          className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded bg-[#16181F] border border-white/[0.06]"
                        >
                          <button
                            type="button"
                            onClick={() => handleApplyBrandKit(kit)}
                            className="flex-1 text-left text-[11px] text-gray-200 hover:text-[#FF7D5C] truncate"
                          >
                            {kit.name}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBrandKit(kit.id)}
                            className="p-0.5 text-gray-500 hover:text-red-400"
                            title="Delete kit"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[10px] text-gray-500">Save current fonts, colors &amp; audio mix once.</p>
                  )}
                </div>
              </div>
            )}

            {leftTab === 'filters' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {FILTER_PRESETS.map((fp) => {
                    const active = filterPreset === fp.id;
                    return (
                      <button
                        key={fp.id}
                        onClick={() => {
                          setFilterPreset(fp.id);
                          commitSnapshot({ filterPreset: fp.id });
                        }}
                        className={`p-2 rounded-lg border text-left transition-all ${
                          active
                            ? 'border-[#FF5C35] bg-[#FF5C35]/10'
                            : 'border-white/[0.07] bg-[#16181F] hover:border-white/20'
                        }`}
                      >
                        <div className="h-12 rounded overflow-hidden bg-black mb-1">
                          {thumbnails[0] ? (
                            <img
                              src={thumbnails[0]}
                              alt={fp.label}
                              style={{ filter: fp.css || 'none' }}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full bg-gradient-to-br from-slate-800 to-slate-900" />
                          )}
                        </div>
                        <div className={`text-[11px] font-medium ${active ? 'text-[#FF7D5C]' : 'text-gray-200'}`}>
                          {fp.label}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-white/[0.07] space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] text-gray-400">
                    <span>Color Adjustments</span>
                    <button
                      onClick={() => {
                        const reset = { brightness: 0, contrast: 1, saturation: 1 };
                        setAdjustments(reset);
                        commitSnapshot({ adjustments: reset });
                      }}
                      className="text-[10px] hover:text-white flex items-center gap-1"
                    >
                      <RotateCcw className="w-2.5 h-2.5" /> Reset
                    </button>
                  </div>
                  {[
                    { key: 'brightness', label: 'Brightness', min: -0.35, max: 0.35, step: 0.02 },
                    { key: 'contrast', label: 'Contrast', min: 0.6, max: 1.6, step: 0.02 },
                    { key: 'saturation', label: 'Saturation', min: 0, max: 1.8, step: 0.05 },
                  ].map((ctrl) => (
                    <div key={ctrl.key}>
                      <div className="flex justify-between text-[10px] text-gray-400 mb-0.5">
                        <span>{ctrl.label}</span>
                        <span className="font-mono text-[#FF7D5C]">
                          {adjustments[ctrl.key as keyof ColorAdjustments].toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={ctrl.min}
                        max={ctrl.max}
                        step={ctrl.step}
                        value={adjustments[ctrl.key as keyof ColorAdjustments]}
                        onChange={(e) =>
                          setAdjustments((prev) => ({
                            ...prev,
                            [ctrl.key]: Number(e.target.value),
                          }))
                        }
                        onPointerUp={() => commitSnapshot({ adjustments })}
                        className="w-full accent-[#FF5C35]"
                      />
                    </div>
                  ))}
                </div>

                {/* Creator Pacing & Two-Face Split-Screen Framing */}
                <div className="pt-3 border-t border-white/[0.07] space-y-2.5">
                  <label className="flex items-center justify-between cursor-pointer text-[11px] text-gray-200">
                    <div>
                      <div className="font-medium">Retention Auto-Zoom</div>
                      <div className="text-[10px] text-gray-400">1.07x punch-in cuts every 2.5s</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={autoZoom}
                      onChange={(e) => {
                        setAutoZoom(e.target.checked);
                        commitSnapshot({ autoZoom: e.target.checked });
                      }}
                      className="accent-[#FF5C35]"
                    />
                  </label>

                  <div>
                    <div className="text-[10px] text-gray-400 mb-1 flex items-center gap-1">
                      <LayoutPanelTop className="w-3 h-3 text-[#FF5C35]" />
                      <span>Speaker Framing Layout</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {[
                        { id: 'auto', label: 'Center' },
                        { id: 'face_track', label: 'Face Track' },
                        { id: 'split_two', label: '2-Face Split' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            const val = opt.id as 'auto' | 'split_two' | 'face_track';
                            setCropLayout(val);
                            commitSnapshot({ cropLayout: val });
                          }}
                          className={`py-1.5 px-1 rounded border text-[10px] font-medium ${
                            cropLayout === opt.id
                              ? 'border-[#FF5C35] bg-[#FF5C35]/15 text-[#FF7D5C]'
                              : 'border-white/[0.07] bg-[#16181F] text-gray-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] text-gray-400 mb-1">Aspect Canvas Fit</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        { id: 'cover', label: 'Crop Fill' },
                        { id: 'blur_fill', label: 'Blur Bg Fill' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            const val = opt.id as 'cover' | 'blur_fill';
                            setFitMode(val);
                            commitSnapshot({ fitMode: val });
                          }}
                          className={`py-1.5 rounded border text-[10px] font-medium ${
                            fitMode === opt.id
                              ? 'border-[#FF5C35] bg-[#FF5C35]/15 text-[#FF7D5C]'
                              : 'border-white/[0.07] bg-[#16181F] text-gray-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* AI Studio Background Blur + Viral Retention Overlays */}
                  <div className="pt-2.5 border-t border-white/[0.07] space-y-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-semibold">
                      CUDA Depth Optics
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] text-gray-400 mb-0.5">
                        <span>Studio DSLR Background Blur</span>
                        <span className="font-mono text-[#FF7D5C]">{Math.round(depthBlur * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={depthBlur}
                        onChange={(e) => setDepthBlur(Number(e.target.value))}
                        onPointerUp={() => commitSnapshot({ depthBlur })}
                        className="w-full accent-[#FF5C35]"
                      />
                    </div>
                    {(depthBlur > 0.02 || textBehind.enabled) && (
                      <div>
                        <div className="flex justify-between text-[10px] text-gray-400 mb-0.5">
                          <span>Subject Depth Cutoff</span>
                          <span className="font-mono text-gray-200">{Math.round(depthThreshold * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={0.8}
                          step={0.02}
                          value={depthThreshold}
                          onChange={(e) => setDepthThreshold(Number(e.target.value))}
                          onPointerUp={() => commitSnapshot({ depthThreshold })}
                          className="w-full accent-[#FF5C35]"
                        />
                      </div>
                    )}
                  </div>

                  <div className="pt-2.5 border-t border-white/[0.07] space-y-2">
                    <div className="text-[10px] uppercase tracking-wider text-sky-400 font-semibold flex items-center gap-1">
                      <Activity className="w-3 h-3" />
                      <span>Viral Retention Overlays</span>
                    </div>
                    <div className="p-2 rounded bg-[#16181F] border border-white/[0.06] space-y-1.5">
                      <label className="flex items-center justify-between cursor-pointer text-[11px] text-gray-200">
                        <span>Progress Bar</span>
                        <input
                          type="checkbox"
                          checked={retentionOverlays.progressBar.enabled}
                          onChange={(e) => {
                            const next = {
                              ...retentionOverlays,
                              progressBar: { ...retentionOverlays.progressBar, enabled: e.target.checked },
                            };
                            setRetentionOverlays(next);
                            commitSnapshot({ retentionOverlays: next });
                          }}
                          className="accent-[#FF5C35]"
                        />
                      </label>
                      {retentionOverlays.progressBar.enabled && (
                        <div className="flex items-center gap-2 pt-1">
                          <select
                            value={retentionOverlays.progressBar.position}
                            onChange={(e) => {
                              const next = {
                                ...retentionOverlays,
                                progressBar: { ...retentionOverlays.progressBar, position: e.target.value as 'top' | 'bottom' },
                              };
                              setRetentionOverlays(next);
                              commitSnapshot({ retentionOverlays: next });
                            }}
                            className="flex-1 px-1.5 py-0.5 rounded bg-[#0C0D11] border border-white/10 text-[10px]"
                          >
                            <option value="bottom">Bottom Edge</option>
                            <option value="top">Top Edge</option>
                          </select>
                          <input
                            type="color"
                            value={retentionOverlays.progressBar.color}
                            onChange={(e) => {
                              const next = {
                                ...retentionOverlays,
                                progressBar: { ...retentionOverlays.progressBar, color: e.target.value },
                              };
                              setRetentionOverlays(next);
                              commitSnapshot({ retentionOverlays: next });
                            }}
                            className="w-5 h-5 bg-transparent border-0 p-0 cursor-pointer"
                          />
                        </div>
                      )}
                    </div>

                    <div className="p-2 rounded bg-[#16181F] border border-white/[0.06] space-y-1.5">
                      <label className="flex items-center justify-between cursor-pointer text-[11px] text-gray-200">
                        <span>Live Audio Waveform</span>
                        <input
                          type="checkbox"
                          checked={retentionOverlays.waveformBar.enabled}
                          onChange={(e) => {
                            const next = {
                              ...retentionOverlays,
                              waveformBar: { ...retentionOverlays.waveformBar, enabled: e.target.checked },
                            };
                            setRetentionOverlays(next);
                            commitSnapshot({ retentionOverlays: next });
                          }}
                          className="accent-[#FF5C35]"
                        />
                      </label>
                      {retentionOverlays.waveformBar.enabled && (
                        <div className="flex items-center gap-2 pt-1">
                          <input
                            type="range"
                            min={12}
                            max={92}
                            value={retentionOverlays.waveformBar.yPercent}
                            onChange={(e) =>
                              setRetentionOverlays((r) => ({
                                ...r,
                                waveformBar: { ...r.waveformBar, yPercent: Number(e.target.value) },
                              }))
                            }
                            onPointerUp={() => commitSnapshot({ retentionOverlays })}
                            className="flex-1 accent-sky-400"
                            title="Waveform vertical position"
                          />
                          <input
                            type="color"
                            value={retentionOverlays.waveformBar.color}
                            onChange={(e) => {
                              const next = {
                                ...retentionOverlays,
                                waveformBar: { ...retentionOverlays.waveformBar, color: e.target.value },
                              };
                              setRetentionOverlays(next);
                              commitSnapshot({ retentionOverlays: next });
                            }}
                            className="w-5 h-5 bg-transparent border-0 p-0 cursor-pointer"
                          />
                        </div>
                      )}
                    </div>

                    {/* Studio Background Removal & Replacement */}
                    <div className="pt-2.5 border-t border-white/[0.07] space-y-2">
                      <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-emerald-400 font-semibold">
                        <span className="flex items-center gap-1">
                          <Eraser className="w-3 h-3" />
                          <span>Background Removal</span>
                        </span>
                        <input
                          type="checkbox"
                          checked={bgRemoval.enabled}
                          onChange={(e) => setBgRemoval((b) => ({ ...b, enabled: e.target.checked }))}
                          className="accent-emerald-400 cursor-pointer"
                        />
                      </div>

                      {bgRemoval.enabled && (
                        <div className="p-2 rounded bg-[#16181F] border border-emerald-500/30 space-y-2 text-[10px]">
                          <div className="grid grid-cols-2 gap-1">
                            {(['depth', 'chroma'] as const).map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setBgRemoval((b) => ({ ...b, method: m }))}
                                className={`py-1 rounded border font-medium ${
                                  bgRemoval.method === m
                                    ? 'bg-emerald-600 text-white border-emerald-500'
                                    : 'bg-[#0C0D11] border-white/10 text-gray-300'
                                }`}
                              >
                                {m === 'depth' ? 'AI Depth Cutout' : 'Chroma Key'}
                              </button>
                            ))}
                          </div>
                          <div className="grid grid-cols-3 gap-1">
                            {(['solid', 'gradient', 'blur'] as const).map((bm) => (
                              <button
                                key={bm}
                                type="button"
                                onClick={() => setBgRemoval((b) => ({ ...b, bgMode: bm }))}
                                className={`py-1 rounded border capitalize ${
                                  bgRemoval.bgMode === bm
                                    ? 'bg-purple-600 text-white border-purple-500'
                                    : 'bg-[#0C0D11] border-white/10 text-gray-300'
                                }`}
                              >
                                {bm}
                              </button>
                            ))}
                          </div>
                          {(bgRemoval.bgMode === 'solid' || bgRemoval.bgMode === 'gradient') && (
                            <div className="flex items-center gap-2">
                              <input
                                type="color"
                                value={bgRemoval.bgColor}
                                onChange={(e) => setBgRemoval((b) => ({ ...b, bgColor: e.target.value }))}
                                className="w-5 h-5 bg-transparent border-0 p-0"
                              />
                              <span>BG Color</span>
                              {bgRemoval.bgMode === 'gradient' && (
                                <>
                                  <input
                                    type="color"
                                    value={bgRemoval.bgColor2}
                                    onChange={(e) => setBgRemoval((b) => ({ ...b, bgColor2: e.target.value }))}
                                    className="w-5 h-5 bg-transparent border-0 p-0 ml-2"
                                  />
                                  <span>End</span>
                                </>
                              )}
                            </div>
                          )}
                          {bgRemoval.method === 'chroma' ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="color"
                                value={bgRemoval.chromaColor}
                                onChange={(e) => setBgRemoval((b) => ({ ...b, chromaColor: e.target.value }))}
                                className="w-5 h-5 bg-transparent border-0 p-0"
                              />
                              <span className="flex-1">Screen Key</span>
                              <input
                                type="range"
                                min={0.05}
                                max={0.5}
                                step={0.02}
                                value={bgRemoval.similarity}
                                onChange={(e) => setBgRemoval((b) => ({ ...b, similarity: Number(e.target.value) }))}
                                className="w-20 accent-emerald-400"
                              />
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <span>Cutoff</span>
                              <input
                                type="range"
                                min={0.2}
                                max={0.8}
                                step={0.02}
                                value={bgRemoval.threshold}
                                onChange={(e) => setBgRemoval((b) => ({ ...b, threshold: Number(e.target.value) }))}
                                className="flex-1 accent-emerald-400"
                              />
                            </div>
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowBgRemoverModal(true)}
                        className="w-full py-1.5 rounded bg-[#181A20] hover:bg-[#22252E] border border-emerald-500/35 text-[10px] text-emerald-300 font-semibold flex items-center justify-center gap-1.5"
                      >
                        <Eraser className="w-3 h-3" />
                        <span>Cut Out Photo / Frame Sticker</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {leftTab === 'audio' && (
              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-[11px] text-gray-300 mb-1.5">
                    <span>Voice Volume</span>
                    <span className="font-mono text-[#FF7D5C]">{Math.round(volume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    onPointerUp={() => commitSnapshot({ volume })}
                    className="w-full accent-[#FF5C35]"
                  />

                  <label className="mt-2.5 p-2 rounded-lg bg-[#16181F] border border-white/[0.07] flex items-center justify-between cursor-pointer text-[11px]">
                    <div className="flex items-center gap-2">
                      <Mic className="w-3.5 h-3.5 text-[#FF5C35]" />
                      <div>
                        <div className="font-medium text-gray-200">Voice Studio Enhance</div>
                        <div className="text-[9px] text-gray-400">85Hz HPF • Compressor • -14 LUFS</div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={voiceEnhance}
                      onChange={(e) => {
                        setVoiceEnhance(e.target.checked);
                        commitSnapshot({ voiceEnhance: e.target.checked });
                      }}
                      className="accent-[#FF5C35]"
                    />
                  </label>
                </div>

                <div className="pt-3 border-t border-white/[0.07] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-gray-200">Background Music</span>
                    {bgMusic && (
                      <button
                        onClick={() => {
                          setBgMusic(null);
                          setAudioSegments([]);
                          setSelectedAudioSegId(null);
                          setSelectedTrackType('video');
                          commitSnapshot({ bgMusic: null, audioSegments: [] });
                        }}
                        className="text-[10px] text-red-400 hover:underline"
                      >
                        Remove All
                      </button>
                    )}
                  </div>
                  <button
                    onClick={() => bgFileInputRef.current?.click()}
                    disabled={isUploadingMusic}
                    className="w-full py-2 px-3 rounded-md bg-[#181A20] hover:bg-[#22252E] border border-dashed border-white/15 text-[11px] text-gray-200 flex items-center justify-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#FF5C35]" />
                    <span>
                      {isUploadingMusic
                        ? 'Uploading audio...'
                        : bgMusic
                        ? `Track: ${bgMusic.slice(0, 22)}...`
                        : 'Upload MP3 / WAV Track'}
                    </span>
                  </button>

                  {bgMusic && (
                    <>
                      <div>
                        <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                          <span>Music Volume</span>
                          <span className="font-mono text-[#FF7D5C]">{Math.round(musicVolume * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={musicVolume}
                          onChange={(e) => setMusicVolume(Number(e.target.value))}
                          onPointerUp={() => commitSnapshot({ musicVolume })}
                          className="w-full accent-[#FF5C35]"
                        />
                      </div>
                      <label className="flex items-center justify-between cursor-pointer text-[11px] text-gray-300">
                        <span>Auto-Duck Under Speech</span>
                        <input
                          type="checkbox"
                          checked={duckMusic}
                          onChange={(e) => {
                            setDuckMusic(e.target.checked);
                            commitSnapshot({ duckMusic: e.target.checked });
                          }}
                          className="accent-[#FF5C35]"
                        />
                      </label>

                      {(() => {
                        const selAud = audioSegments.find((a) => a.id === selectedAudioSegId) || audioSegments[0];
                        if (!selAud) return null;
                        return (
                          <div className="pt-2 border-t border-white/[0.06] space-y-2">
                            <div className="text-[10px] text-emerald-300 font-medium">
                              Selected Audio Slice Fades
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <div className="flex justify-between text-[10px] text-gray-400">
                                  <span>Fade In</span>
                                  <span>{(selAud.fadeIn || 0).toFixed(1)}s</span>
                                </div>
                                <input
                                  type="range"
                                  min={0}
                                  max={2.5}
                                  step={0.25}
                                  value={selAud.fadeIn || 0}
                                  onChange={(e) => {
                                    const val = Number(e.target.value);
                                    setAudioSegments((prev) =>
                                      prev.map((x) => (x.id === selAud.id ? { ...x, fadeIn: val } : x))
                                    );
                                  }}
                                  onPointerUp={() => commitSnapshot()}
                                  className="w-full accent-emerald-400"
                                />
                              </div>
                              <div>
                                <div className="flex justify-between text-[10px] text-gray-400">
                                  <span>Fade Out</span>
                                  <span>{(selAud.fadeOut || 0).toFixed(1)}s</span>
                                </div>
                                <input
                                  type="range"
                                  min={0}
                                  max={2.5}
                                  step={0.25}
                                  value={selAud.fadeOut || 0}
                                  onChange={(e) => {
                                    const val = Number(e.target.value);
                                    setAudioSegments((prev) =>
                                      prev.map((x) => (x.id === selAud.id ? { ...x, fadeOut: val } : x))
                                    );
                                  }}
                                  onPointerUp={() => commitSnapshot()}
                                  className="w-full accent-emerald-400"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </>
                  )}
                </div>

                {/* Built-In Creator Sound Effects Pack */}
                <div className="pt-3 border-t border-white/[0.07] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-gray-200">Creator Sound Effects (SFX)</span>
                    <span className="text-[9px] text-gray-500">Drop @ {formatTimecode(currentTime)}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {sfxLibrary.map((sfx) => (
                      <button
                        key={sfx.id}
                        type="button"
                        onClick={() => handleAddSfxAtPlayhead(sfx)}
                        className="p-2 rounded-md bg-[#16181F] hover:bg-[#1E222C] border border-white/[0.07] hover:border-amber-400/50 text-left transition-colors"
                      >
                        <div className="text-[11px] font-medium text-gray-100 truncate">{sfx.name}</div>
                        <div className="text-[9px] text-amber-300 font-mono">
                          {sfx.category} • {sfx.duration}s
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Fixed Offline Voice Templates (Record/Upload + Text-to-Voice) */}
                <div className="pt-3 border-t border-white/[0.07]">
                  <VoiceTemplateTool
                    isDark={true}
                    compact={true}
                    initialScript={cues.map((c) => c.text).join(' ').slice(0, 260)}
                    activeReplacedVoiceFilename={replaceAudioFilename}
                    onClearReplacedVoice={() => setReplaceAudioFilename(null)}
                    onAddToAudioTrack={(res: ConvertedVoiceResult) => {
                      const newSeg: AudioSegment = {
                        id: `aud_v_${Date.now().toString(36).slice(-4)}`,
                        filename: res.filename,
                        source: 'music',
                        label: `Voice: ${res.template_name}`,
                        tlStart: Number(currentTime.toFixed(2)),
                        srcStart: 0,
                        srcEnd: Math.max(0.5, Number(res.duration.toFixed(2))),
                        volume: 1.0,
                        fadeIn: 0.1,
                        fadeOut: 0.1,
                      };
                      const next = [...audioSegments, newSeg];
                      if (!bgMusic) setBgMusic(res.filename);
                      setAudioSegments(next);
                      setSelectedAudioSegId(newSeg.id);
                      setSelectedTrackType('audio');
                      commitSnapshot({ audioSegments: next, bgMusic: bgMusic || res.filename });
                      flashNotice(`Added "${res.template_name}" to Audio Track`);
                    }}
                    onReplaceMainVoice={(res: ConvertedVoiceResult) => {
                      setReplaceAudioFilename(res.filename);
                      flashNotice(`Main voice replaced with "${res.template_name}"`);
                    }}
                  />
                </div>
              </div>
            )}

            {leftTab === 'text' && (
              <div className="space-y-3">
                {/* Gemini + Apify Viral Hook & Title Assistant */}
                <div className="p-2.5 rounded-lg bg-[#16181F] border border-purple-500/35 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-purple-300 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>AI Hook &amp; Tags (Gemini + Apify)</span>
                    </span>
                    <span className="text-[9px] text-gray-400">Uses timeline cues</span>
                  </div>
                  <textarea
                    rows={2}
                    value={aiHookContext}
                    onChange={(e) => setAiHookContext(e.target.value)}
                    placeholder="What happens in this clip? (combined with captions)..."
                    className="w-full px-2 py-1 rounded bg-[#0C0D11] border border-white/[0.08] text-[11px] text-white resize-none focus:outline-none focus:border-purple-400"
                  />
                  <select
                    value={aiHookModel}
                    onChange={(e) => setAiHookModel(e.target.value)}
                    className="w-full px-2 py-1 rounded bg-[#0C0D11] border border-white/[0.08] text-[10px] text-gray-200"
                  >
                    {DEFAULT_AI_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {formatModelQuotaOption(m)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="url"
                    value={aiHookRefUrl}
                    onChange={(e) => setAiHookRefUrl(e.target.value)}
                    placeholder="Optional competitor Short/Reel URL to match..."
                    className="w-full px-2 py-1 rounded bg-[#0C0D11] border border-white/[0.08] text-[10px] text-gray-200"
                  />
                  <button
                    type="button"
                    disabled={isGeneratingAiHook}
                    onClick={async () => {
                      setIsGeneratingAiHook(true);
                      try {
                        const transcriptText = cues.map((c) => c.text).join(' ').trim();
                        const resp = await makeAuthenticatedRequest(`${API_BASE_URL}/generate-metadata`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            clip_filename: project?.base_filename || clipFilename,
                            transcript: transcriptText,
                            platform: aspectRatio === '9:16' ? 'youtube' : 'instagram',
                            video_context: aiHookContext.trim(),
                            reference_url: aiHookRefUrl.trim(),
                            ai_model: aiHookModel,
                            use_apify_trends: true,
                          }),
                        });
                        const data = await resp.json().catch(() => ({}));
                        if (resp.ok && data.title) {
                          setAiHookResult({
                            title: data.title,
                            hook_line: data.hook_line || '',
                            hashtags: Array.isArray(data.hashtags) ? data.hashtags : [],
                            ai_model: data.ai_model,
                          });
                        } else {
                          setStudioNotice(data.error || 'AI hook generation failed');
                        }
                      } catch {
                        setStudioNotice('Failed contacting AI metadata service');
                      } finally {
                        setIsGeneratingAiHook(false);
                      }
                    }}
                    className="w-full py-1.5 rounded bg-gradient-to-r from-purple-600 to-pink-600 hover:opacity-95 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {isGeneratingAiHook ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Wand2 className="w-3.5 h-3.5" />
                    )}
                    <span>{isGeneratingAiHook ? 'Generating...' : 'Generate Hook & Metadata'}</span>
                  </button>
                  {aiHookResult && (
                    <div className="p-2 rounded bg-[#0C0D11] border border-purple-500/25 space-y-1.5 text-[10px]">
                      <div className="text-amber-300 font-semibold">
                        Hook: {aiHookResult.hook_line}
                      </div>
                      <div className="text-gray-200">{aiHookResult.title}</div>
                      {aiHookResult.hashtags.length > 0 && (
                        <div className="text-purple-300 break-words">
                          {aiHookResult.hashtags.join(' ')}
                        </div>
                      )}
                      <div className="flex gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            const next = { ...hookBanner, enabled: true, text: aiHookResult.hook_line || hookBanner.text };
                            setHookBanner(next);
                            commitSnapshot({ hookBanner: next });
                            setStudioNotice('Applied AI hook to Opening Hook Banner!');
                          }}
                          className="flex-1 py-1 px-1.5 rounded bg-[#FF5C35]/20 hover:bg-[#FF5C35]/35 text-[#FF7D5C] font-medium"
                        >
                          Use as Banner
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = { ...textBehind, enabled: true, text: aiHookResult.hook_line || textBehind.text };
                            setTextBehind(next);
                            commitSnapshot({ textBehind: next });
                            setStudioNotice('Applied AI hook to Text Behind Person!');
                          }}
                          className="flex-1 py-1 px-1.5 rounded bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-300 font-medium"
                        >
                          Use Behind Person
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(`${aiHookResult.title}\n${aiHookResult.hashtags.join(' ')}`);
                            setStudioNotice('Copied AI Title & Tags!');
                          }}
                          className="py-1 px-2 rounded bg-white/10 hover:bg-white/20 text-gray-200"
                          title="Copy Title & Hashtags"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* 3-Second Top Hook Title Banner */}
                <div className="p-2.5 rounded-lg bg-[#16181F] border border-white/[0.08] space-y-2">
                  <label className="flex items-center justify-between cursor-pointer text-[11px]">
                    <span className="font-semibold text-white">Opening Hook Banner (0–3.5s)</span>
                    <input
                      type="checkbox"
                      checked={hookBanner.enabled}
                      onChange={(e) => {
                        const next = { ...hookBanner, enabled: e.target.checked };
                        setHookBanner(next);
                        commitSnapshot({ hookBanner: next });
                      }}
                      className="accent-[#FF5C35]"
                    />
                  </label>
                  <input
                    type="text"
                    value={hookBanner.text}
                    onChange={(e) => setHookBanner((hb) => ({ ...hb, text: e.target.value }))}
                    onBlur={() => commitSnapshot({ hookBanner })}
                    placeholder="Headline banner text..."
                    className="w-full px-2 py-1.5 rounded bg-[#0C0D11] border border-white/[0.08] text-[11px] text-white focus:outline-none focus:border-[#FF5C35]"
                  />
                  <div className="flex items-center gap-2">
                    <label className="flex-1 flex items-center gap-1.5 bg-[#0C0D11] px-2 py-1 rounded border border-white/[0.06] cursor-pointer text-[10px]">
                      <input
                        type="color"
                        value={hookBanner.bgColor}
                        onChange={(e) => {
                          const next = { ...hookBanner, bgColor: e.target.value };
                          setHookBanner(next);
                          commitSnapshot({ hookBanner: next });
                        }}
                        className="w-3.5 h-3.5 bg-transparent border-0 p-0"
                      />
                      <span>Banner BG</span>
                    </label>
                    <label className="flex-1 flex items-center gap-1.5 bg-[#0C0D11] px-2 py-1 rounded border border-white/[0.06] cursor-pointer text-[10px]">
                      <input
                        type="color"
                        value={hookBanner.textColor}
                        onChange={(e) => {
                          const next = { ...hookBanner, textColor: e.target.value };
                          setHookBanner(next);
                          commitSnapshot({ hookBanner: next });
                        }}
                        className="w-3.5 h-3.5 bg-transparent border-0 p-0"
                      />
                      <span>Text</span>
                    </label>
                  </div>
                </div>

                {/* AI Depth Text-Behind-Person */}
                <div className="p-2.5 rounded-lg bg-[#16181F] border border-emerald-500/30 space-y-2">
                  <label className="flex items-center justify-between cursor-pointer text-[11px]">
                    <span className="font-semibold text-emerald-300 flex items-center gap-1">
                      <Sparkle className="w-3.5 h-3.5" />
                      <span>Text Behind Person (AI Depth)</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={textBehind.enabled}
                      onChange={(e) => {
                        const next = { ...textBehind, enabled: e.target.checked };
                        setTextBehind(next);
                        commitSnapshot({ textBehind: next });
                      }}
                      className="accent-emerald-400"
                    />
                  </label>
                  {textBehind.enabled && (
                    <>
                      <input
                        type="text"
                        value={textBehind.text}
                        onChange={(e) => setTextBehind((tb) => ({ ...tb, text: e.target.value }))}
                        onBlur={() => commitSnapshot({ textBehind })}
                        placeholder="BOLD TITLE..."
                        className="w-full px-2 py-1 rounded bg-[#0C0D11] border border-white/[0.08] text-[11px] text-white"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-[9px] text-gray-400">
                          Start (s)
                          <input
                            type="number"
                            min={0}
                            max={Math.max(0, textBehind.end - 0.2)}
                            step={0.1}
                            value={textBehind.start}
                            onChange={(e) =>
                              setTextBehind((tb) => ({
                                ...tb,
                                start: Math.max(0, Math.min(tb.end - 0.2, Number(e.target.value) || 0)),
                              }))
                            }
                            onBlur={() => commitSnapshot({ textBehind })}
                            className="mt-0.5 w-full px-1.5 py-0.5 rounded bg-[#0C0D11] border border-white/10 text-[10px] text-gray-100 font-mono"
                          />
                        </label>
                        <label className="text-[9px] text-gray-400">
                          End (s)
                          <input
                            type="number"
                            min={textBehind.start + 0.2}
                            max={Math.max(textBehind.start + 1, totalDuration || 60)}
                            step={0.1}
                            value={Number(Math.min(totalDuration || textBehind.end, textBehind.end).toFixed(2))}
                            onChange={(e) =>
                              setTextBehind((tb) => ({
                                ...tb,
                                end: Math.max(tb.start + 0.2, Number(e.target.value) || tb.start + 1),
                              }))
                            }
                            onBlur={() => commitSnapshot({ textBehind })}
                            className="mt-0.5 w-full px-1.5 py-0.5 rounded bg-[#0C0D11] border border-white/10 text-[10px] text-gray-100 font-mono"
                          />
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <div className="flex justify-between text-[9px] text-gray-400">
                            <span>Vertical Y</span>
                            <span>{textBehind.yPercent}%</span>
                          </div>
                          <input
                            type="range"
                            min={12}
                            max={85}
                            value={textBehind.yPercent}
                            onChange={(e) => setTextBehind((tb) => ({ ...tb, yPercent: Number(e.target.value) }))}
                            onPointerUp={() => commitSnapshot({ textBehind })}
                            className="w-full accent-emerald-400"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[9px] text-gray-400">
                            <span>Size</span>
                            <span>{textBehind.fontSize}</span>
                          </div>
                          <input
                            type="range"
                            min={48}
                            max={190}
                            step={4}
                            value={textBehind.fontSize}
                            onChange={(e) => setTextBehind((tb) => ({ ...tb, fontSize: Number(e.target.value) }))}
                            onPointerUp={() => commitSnapshot({ textBehind })}
                            className="w-full accent-emerald-400"
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-1.5 text-[10px] text-gray-300 cursor-pointer">
                          <input
                            type="color"
                            value={textBehind.color}
                            onChange={(e) => {
                              const next = { ...textBehind, color: e.target.value };
                              setTextBehind(next);
                              commitSnapshot({ textBehind: next });
                            }}
                            className="w-4 h-4 bg-transparent border-0 p-0"
                          />
                          <span>Color</span>
                        </label>
                        <input
                          type="range"
                          min={0.2}
                          max={1}
                          step={0.05}
                          value={textBehind.opacity}
                          onChange={(e) => setTextBehind((tb) => ({ ...tb, opacity: Number(e.target.value) }))}
                          onPointerUp={() => commitSnapshot({ textBehind })}
                          className="flex-1 accent-emerald-400"
                          title="Opacity"
                        />
                      </div>
                    </>
                  )}
                </div>

                {/* Independent Styled Text Callouts & Stickers */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-gray-200">
                    Add Text Callout / Sticker @ {formatTimecode(currentTime)}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { label: 'Pill Badge', text: 'KEY POINT', textColor: '#FFFFFF', bgColor: '#FF5C35', badgeStyle: 'pill' as const },
                      { label: 'Neon Alert', text: 'MUST WATCH', textColor: '#38BDF8', bgColor: '#0F172A', badgeStyle: 'neon' as const },
                      { label: 'Big Stat', text: '300% FASTER', textColor: '#FACC15', bgColor: '#111827', badgeStyle: 'callout' as const },
                      { label: 'Viral Sticker', text: '🔥 HUGE WIN', textColor: '#FFFFFF', bgColor: '#111827', badgeStyle: 'pill' as const },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => addTextOverlayItem(preset)}
                        className="p-2 rounded bg-[#16181F] hover:bg-[#1E212B] border border-white/[0.07] text-left"
                      >
                        <div className="text-[10px] font-semibold text-white">{preset.label}</div>
                        <div className="text-[9px] text-gray-400 truncate">{preset.text}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {(() => {
                  const selTxt = textOverlays.find((t) => t.id === selectedTextOverlayId);
                  if (!selTxt) return null;
                  return (
                    <div className="p-2.5 rounded-lg bg-[#16181F] border border-[#FF5C35]/40 space-y-2">
                      <div className="flex items-center justify-between text-[10px] font-semibold text-[#FF7D5C]">
                        <span>Selected Text Layer</span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = textOverlays.filter((t) => t.id !== selTxt.id);
                            setTextOverlays(next);
                            setSelectedTextOverlayId(next[0]?.id || null);
                            commitSnapshot({ textOverlays: next });
                          }}
                          className="text-red-400 hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                      <input
                        type="text"
                        value={selTxt.text}
                        onChange={(e) =>
                          setTextOverlays((prev) => prev.map((x) => (x.id === selTxt.id ? { ...x, text: e.target.value } : x)))
                        }
                        onBlur={() => commitSnapshot({ textOverlays })}
                        className="w-full px-2 py-1 rounded bg-[#0C0D11] border border-white/[0.08] text-[11px] text-white"
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="text-[9px] text-gray-400">
                          Size ({selTxt.fontSize}px)
                          <input
                            type="range"
                            min={18}
                            max={72}
                            value={selTxt.fontSize}
                            onChange={(e) =>
                              setTextOverlays((prev) =>
                                prev.map((x) => (x.id === selTxt.id ? { ...x, fontSize: Number(e.target.value) } : x))
                              )
                            }
                            onPointerUp={() => commitSnapshot({ textOverlays })}
                            className="w-full accent-[#FF5C35]"
                          />
                        </label>
                        <select
                          value={selTxt.badgeStyle}
                          onChange={(e) => {
                            const bs = e.target.value as TextOverlayItem['badgeStyle'];
                            const next = textOverlays.map((x) => (x.id === selTxt.id ? { ...x, badgeStyle: bs } : x));
                            setTextOverlays(next);
                            commitSnapshot({ textOverlays: next });
                          }}
                          className="px-1.5 py-1 rounded bg-[#0C0D11] border border-white/10 text-[10px]"
                        >
                          <option value="pill">Pill</option>
                          <option value="callout">Card</option>
                          <option value="neon">Neon Border</option>
                          <option value="plain">Plain</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={selTxt.textColor}
                          onChange={(e) => {
                            const next = textOverlays.map((x) => (x.id === selTxt.id ? { ...x, textColor: e.target.value } : x));
                            setTextOverlays(next);
                            commitSnapshot({ textOverlays: next });
                          }}
                          className="w-5 h-5 bg-transparent border-0 p-0 cursor-pointer"
                          title="Text color"
                        />
                        <input
                          type="color"
                          value={selTxt.bgColor}
                          onChange={(e) => {
                            const next = textOverlays.map((x) => (x.id === selTxt.id ? { ...x, bgColor: e.target.value } : x));
                            setTextOverlays(next);
                            commitSnapshot({ textOverlays: next });
                          }}
                          className="w-5 h-5 bg-transparent border-0 p-0 cursor-pointer"
                          title="Background color"
                        />
                        <span className="text-[9px] text-gray-500 ml-auto font-mono">
                          {formatTimecode(selTxt.start)}–{formatTimecode(selTxt.end)}
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {leftTab === 'media' && (
              <div className="space-y-3">
                <div className="p-2.5 rounded-lg bg-[#16181F] border border-white/[0.07] flex items-center gap-2.5">
                  {thumbnails[0] ? (
                    <img src={thumbnails[0]} alt="" className="w-12 h-14 rounded object-cover bg-black shrink-0" />
                  ) : (
                    <div className="w-12 h-14 rounded bg-black shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-gray-100 truncate">{project.base_filename}</div>
                    <div className="text-[11px] text-gray-400 mt-0.5">
                      {project.width}×{project.height} • {formatTimecode(sourceDuration)}
                    </div>
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      <button
                        onClick={() => {
                          const newSeg: VideoSegment = {
                            id: `seg_${Date.now().toString(36).slice(-4)}`,
                            srcStart: 0,
                            srcEnd: sourceDuration || 30,
                            speed: 1,
                          };
                          const next = [...segments, newSeg];
                          setSegments(next);
                          setSelectedSegId(newSeg.id);
                          commitSnapshot({ segments: next });
                        }}
                        className="px-2 py-0.5 rounded bg-[#FF5C35]/15 hover:bg-[#FF5C35]/25 text-[#FF7D5C] text-[10px] font-medium inline-flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" /> Append
                      </button>
                      <button
                        type="button"
                        onClick={handleFreezeFrame}
                        disabled={isFreezingFrame}
                        className="px-2 py-0.5 rounded bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-[10px] font-medium inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        {isFreezingFrame ? <Loader2 className="w-3 h-3 animate-spin" /> : <Snowflake className="w-3 h-3" />}
                        <span>Freeze Frame</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* PiP Image / Screenshot / Video Overlay Upload */}
                <div className="p-2.5 rounded-lg bg-[#16181F] border border-white/[0.08] space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-medium text-white">
                    <span className="flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-sky-400" />
                      <span>PiP Overlay / B-Roll Layer</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => overlayFileInputRef.current?.click()}
                    disabled={isUploadingOverlay}
                    className="w-full py-2 px-3 rounded-md bg-[#111319] hover:bg-[#1E222C] border border-dashed border-sky-500/40 text-[11px] text-sky-300 flex items-center justify-center gap-1.5"
                  >
                    {isUploadingOverlay ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    <span>{isUploadingOverlay ? 'Uploading overlay...' : 'Upload Image / Screenshot / Clip'}</span>
                  </button>
                  {(() => {
                    const selMov = mediaOverlays.find((m) => m.id === selectedMediaOverlayId) || mediaOverlays[0];
                    if (!selMov) return null;
                    return (
                      <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
                        <div className="flex items-center justify-between text-[10px] text-sky-300">
                          <span className="truncate max-w-[160px]">{selMov.label}</span>
                          <button
                            type="button"
                            onClick={() => {
                              const next = mediaOverlays.filter((m) => m.id !== selMov.id);
                              setMediaOverlays(next);
                              setSelectedMediaOverlayId(next[0]?.id || null);
                              commitSnapshot({ mediaOverlays: next });
                            }}
                            className="text-red-400 hover:underline"
                          >
                            Delete
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="text-[9px] text-gray-400">
                            Scale ({selMov.scalePercent}%)
                            <input
                              type="range"
                              min={15}
                              max={95}
                              value={selMov.scalePercent}
                              onChange={(e) =>
                                setMediaOverlays((prev) =>
                                  prev.map((x) => (x.id === selMov.id ? { ...x, scalePercent: Number(e.target.value) } : x))
                                )
                              }
                              onPointerUp={() => commitSnapshot({ mediaOverlays })}
                              className="w-full accent-sky-400"
                            />
                          </label>
                          <label className="text-[9px] text-gray-400">
                            Opacity ({Math.round(selMov.opacity * 100)}%)
                            <input
                              type="range"
                              min={0.15}
                              max={1}
                              step={0.05}
                              value={selMov.opacity}
                              onChange={(e) =>
                                setMediaOverlays((prev) =>
                                  prev.map((x) => (x.id === selMov.id ? { ...x, opacity: Number(e.target.value) } : x))
                                )
                              }
                              onPointerUp={() => commitSnapshot({ mediaOverlays })}
                              className="w-full accent-sky-400"
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <button
                  onClick={() => {
                    const reset: VideoSegment[] = [
                      { id: 'seg_1', srcStart: 0, srcEnd: sourceDuration || 30, speed: 1 },
                    ];
                    setSegments(reset);
                    setSelectedSegId('seg_1');
                    commitSnapshot({ segments: reset });
                    seekTo(0);
                  }}
                  className="w-full py-1.5 rounded-md bg-[#181A20] hover:bg-[#22252E] border border-white/[0.07] text-gray-300 text-[11px] flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset All Video Cuts</span>
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* CENTER CINEMA STAGE */}
        <main className="flex-1 min-w-0 bg-[#08090C] rounded-lg border border-white/[0.06] flex flex-col relative overflow-hidden">
          <div
            ref={playerStageRef}
            className="flex-1 min-h-0 flex items-center justify-center p-3 relative"
            style={{
              backgroundImage: 'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)',
              backgroundSize: '18px 18px',
            }}
          >
            <div
              ref={previewBoxRef}
              style={aspectBoxStyle}
              className="relative bg-black rounded-lg overflow-hidden shadow-2xl border border-white/10 flex items-center justify-center"
            >
              {/* Blurred Background Fill Layer when fitMode === 'blur_fill' */}
              {!previewRenderedMode && fitMode === 'blur_fill' && (
                <video
                  src={activeVideoSrc}
                  muted
                  playsInline
                  aria-hidden="true"
                  style={{ filter: `${liveCssFilter === 'none' ? '' : liveCssFilter} blur(18px) brightness(0.75)` }}
                  className="absolute inset-0 w-full h-full object-cover scale-115 pointer-events-none"
                />
              )}

              <video
                ref={videoRef}
                crossOrigin="anonymous"
                src={activeVideoSrc}
                style={{
                  filter: previewRenderedMode ? 'none' : liveCssFilter,
                  transform: (() => {
                    const seg = activePlaybackRange?.seg;
                    const zZoom = !previewRenderedMode && autoZoom && currentTime % 5 >= 2.5 ? 1.07 : 1;
                    const sc = ((seg?.scale ?? 1) * zZoom).toFixed(3);
                    const px = seg?.panX ?? 0;
                    const py = seg?.panY ?? 0;
                    const rot = seg?.rotate ?? 0;
                    return `translate(${px}%, ${py}%) scale(${sc}) rotate(${rot}deg)`;
                  })(),
                  transition: 'transform 0.12s ease-out',
                }}
                className={`w-full h-full ${fitMode === 'blur_fill' && !previewRenderedMode ? 'object-contain relative z-[2]' : 'object-cover'}`}
                playsInline
                onLoadedMetadata={(e) => {
                  const dur = e.currentTarget.duration;
                  if (dur && Number.isFinite(dur) && !activePlaybackRange?.seg.srcFilename) {
                    setSourceDuration(dur);
                  }
                }}
                onLoadedData={(e) => {
                  const pending = pendingTransitionRef.current;
                  if (pending) {
                    const v = e.currentTarget;
                    pendingTransitionRef.current = null;
                    v.playbackRate = (pending.speed || 1) * playbackRate;
                    v.currentTime = pending.srcStart;
                    if (pending.shouldPlay) v.play().catch(() => {});
                  }
                }}
                onTimeUpdate={(e) => {
                  const v = e.currentTarget;
                  if (previewRenderedMode || segmentRanges.length === 0) {
                    setCurrentTime(v.currentTime);
                    return;
                  }
                  const curRange = segmentRanges[activeSegIndexRef.current] || segmentRanges[0];
                  if (!curRange) return;
                  if (!v.paused && v.currentTime >= curRange.seg.srcEnd - 0.04) {
                    const nextIdx = curRange.index + 1;
                    if (nextIdx < segmentRanges.length) {
                      const nextRange = segmentRanges[nextIdx];
                      const srcChanged =
                        (curRange.seg.srcFilename || '') !== (nextRange.seg.srcFilename || '');
                      activeSegIndexRef.current = nextIdx;
                      if (srcChanged) {
                        pendingTransitionRef.current = {
                          srcStart: nextRange.seg.srcStart,
                          speed: nextRange.seg.speed || 1,
                          shouldPlay: true,
                        };
                        setCurrentTime(nextRange.tlStart);
                      } else {
                        v.playbackRate = (nextRange.seg.speed || 1) * playbackRate;
                        v.currentTime = nextRange.seg.srcStart;
                        setCurrentTime(nextRange.tlStart);
                      }
                      return;
                    } else {
                      v.pause();
                      bgAudioRef.current?.pause();
                      activeSegIndexRef.current = 0;
                      const firstSeg = segmentRanges[0].seg;
                      if (firstSeg.srcFilename) {
                        pendingTransitionRef.current = {
                          srcStart: firstSeg.srcStart,
                          speed: firstSeg.speed || 1,
                          shouldPlay: false,
                        };
                      } else {
                        v.currentTime = firstSeg.srcStart;
                      }
                      setCurrentTime(0);
                      return;
                    }
                  }
                  const relSrc = Math.max(0, v.currentTime - curRange.seg.srcStart);
                  setCurrentTime(curRange.tlStart + relSrc / (curRange.seg.speed || 1));
                }}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onClick={togglePlay}
              />

              {/* Depth-Masked Background Replacement Live Preview */}
              {!previewRenderedMode && bgRemoval.enabled && bgRemoval.method === 'depth' && bgMaskDataUrl && (
                <div
                  style={{
                    background:
                      bgRemoval.bgMode === 'gradient'
                        ? `linear-gradient(180deg, ${bgRemoval.bgColor}, ${bgRemoval.bgColor2})`
                        : bgRemoval.bgMode === 'blur'
                        ? 'transparent'
                        : bgRemoval.bgMode === 'black'
                        ? '#000000'
                        : bgRemoval.bgColor,
                    backdropFilter: bgRemoval.bgMode === 'blur' ? 'blur(18px)' : undefined,
                    WebkitBackdropFilter: bgRemoval.bgMode === 'blur' ? 'blur(18px)' : undefined,
                    WebkitMaskImage: `url(${bgMaskDataUrl})`,
                    maskImage: `url(${bgMaskDataUrl})`,
                    WebkitMaskSize: fitMode === 'blur_fill' ? 'contain' : '100% 100%',
                    maskSize: fitMode === 'blur_fill' ? 'contain' : '100% 100%',
                    WebkitMaskPosition: 'center',
                    maskPosition: 'center',
                    WebkitMaskRepeat: 'no-repeat',
                    maskRepeat: 'no-repeat',
                  }}
                  className="absolute inset-0 pointer-events-none z-[2]"
                />
              )}

              {/* Depth-Masked Background Bokeh Overlay (blurs background live via backdropFilter without duplicating subject!) */}
              {!previewRenderedMode && depthBlur > 0.02 && bgMaskDataUrl && (
                <div
                  style={{
                    backdropFilter: `blur(${(depthBlur * 12).toFixed(1)}px)`,
                    WebkitBackdropFilter: `blur(${(depthBlur * 12).toFixed(1)}px)`,
                    WebkitMaskImage: `url(${bgMaskDataUrl})`,
                    maskImage: `url(${bgMaskDataUrl})`,
                    WebkitMaskSize: fitMode === 'blur_fill' ? 'contain' : '100% 100%',
                    maskSize: fitMode === 'blur_fill' ? 'contain' : '100% 100%',
                    WebkitMaskPosition: 'center',
                    maskPosition: 'center',
                    WebkitMaskRepeat: 'no-repeat',
                    maskRepeat: 'no-repeat',
                  }}
                  className="absolute inset-0 pointer-events-none z-[3]"
                />
              )}

              {/* Text-Behind-Person Layer (masked by bgMaskDataUrl so live video subject stays sharply in front with ZERO ghosting!) */}
              {!previewRenderedMode &&
                textBehind.enabled &&
                textBehind.text.trim() &&
                currentTime >= textBehind.start &&
                currentTime <= textBehind.end && (
                  <div
                    style={{
                      WebkitMaskImage: bgMaskDataUrl ? `url(${bgMaskDataUrl})` : undefined,
                      maskImage: bgMaskDataUrl ? `url(${bgMaskDataUrl})` : undefined,
                      WebkitMaskSize: fitMode === 'blur_fill' ? 'contain' : '100% 100%',
                      maskSize: fitMode === 'blur_fill' ? 'contain' : '100% 100%',
                      WebkitMaskPosition: 'center',
                      maskPosition: 'center',
                      WebkitMaskRepeat: 'no-repeat',
                      maskRepeat: 'no-repeat',
                    }}
                    className="absolute inset-0 pointer-events-none z-[4]"
                  >
                    <div
                      style={{
                        top: `${textBehind.yPercent}%`,
                        color: textBehind.color,
                        opacity: textBehind.opacity,
                        fontSize: `${Math.max(18, Math.round(textBehind.fontSize * scaleFactor * 1.15))}px`,
                      }}
                      className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 font-black tracking-tight uppercase text-center whitespace-nowrap drop-shadow-[0_4px_12px_rgba(0,0,0,0.45)]"
                    >
                      {textBehind.text}
                    </div>
                  </div>
                )}

              {/* Active Media / PiP Overlays */}
              {!previewRenderedMode &&
                mediaOverlays
                  .filter((m) => currentTime >= m.start - 0.05 && currentTime <= m.end + 0.05)
                  .map((mov) => {
                    const isSel = selectedTrackType === 'overlay' && selectedMediaOverlayId === mov.id;
                    return (
                      <div
                        key={mov.id}
                        onPointerDown={(e) => handleOverlayItemCanvasDrag(e, 'media', mov)}
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          left: `${mov.xPercent}%`,
                          top: `${mov.yPercent}%`,
                          width: `${mov.scalePercent}%`,
                          opacity: mov.opacity,
                          transform: 'translate(-50%, -50%)',
                        }}
                        className={`absolute cursor-move rounded-md overflow-hidden shadow-xl z-[16] ${
                          isSel ? 'ring-2 ring-sky-400' : 'ring-1 ring-white/25'
                        }`}
                      >
                        {mov.mediaType === 'video' ? (
                          <video
                            src={`${API_BASE_URL}/static/overlays/${mov.filename}`}
                            autoPlay
                            loop
                            muted
                            playsInline
                            className="w-full h-auto pointer-events-none"
                          />
                        ) : (
                          <img
                            src={`${API_BASE_URL}/static/overlays/${mov.filename}`}
                            alt={mov.label}
                            className="w-full h-auto pointer-events-none"
                          />
                        )}
                      </div>
                    );
                  })}

              {/* Independent Text Callouts & Stickers */}
              {!previewRenderedMode &&
                textOverlays
                  .filter((t) => currentTime >= t.start - 0.05 && currentTime <= t.end + 0.05)
                  .map((tov) => {
                    const isSel = selectedTrackType === 'overlay' && selectedTextOverlayId === tov.id;
                    return (
                      <div
                        key={tov.id}
                        onPointerDown={(e) => handleOverlayItemCanvasDrag(e, 'text', tov)}
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          left: `${tov.xPercent}%`,
                          top: `${tov.yPercent}%`,
                          transform: 'translate(-50%, -50%)',
                          color: tov.textColor,
                          backgroundColor:
                            tov.badgeStyle !== 'plain' ? hexToRgba(tov.bgColor, Math.max(0.7, tov.bgOpacity)) : 'transparent',
                          fontSize: `${Math.max(11, Math.round(tov.fontSize * scaleFactor))}px`,
                          border: tov.badgeStyle === 'neon' ? `2px solid ${tov.textColor}` : undefined,
                        }}
                        className={`absolute cursor-move px-2.5 py-1 font-extrabold text-center whitespace-nowrap shadow-lg z-[18] ${
                          tov.badgeStyle === 'pill' ? 'rounded-full' : 'rounded-lg'
                        } ${isSel ? 'ring-2 ring-[#FF5C35]' : ''}`}
                      >
                        {tov.text}
                      </div>
                    );
                  })}

              {/* Viral Progress Bar & Waveform Preview Overlays */}
              {!previewRenderedMode && retentionOverlays.progressBar.enabled && (
                <div
                  style={{
                    height: `${retentionOverlays.progressBar.heightPx}px`,
                    top: retentionOverlays.progressBar.position === 'top' ? 0 : undefined,
                    bottom: retentionOverlays.progressBar.position === 'bottom' ? 0 : undefined,
                  }}
                  className="absolute left-0 right-0 bg-black/35 pointer-events-none z-[22]"
                >
                  <div
                    style={{
                      width: `${Math.min(100, Math.max(2, (currentTime / Math.max(0.4, totalDuration)) * 100))}%`,
                      backgroundColor: retentionOverlays.progressBar.color,
                    }}
                    className="h-full"
                  />
                </div>
              )}

              {!previewRenderedMode && retentionOverlays.waveformBar.enabled && (
                <div
                  style={{ top: `${retentionOverlays.waveformBar.yPercent}%` }}
                  className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-[56%] h-7 px-2 py-1 rounded-full bg-black/55 backdrop-blur-sm border border-white/10 flex items-center gap-[2px] pointer-events-none z-[21]"
                >
                  {(waveformPeaks.length > 0 ? waveformPeaks : Array.from({ length: 28 }, (_, i) => 0.3 + 0.5 * Math.sin(i)))
                    .slice(0, 28)
                    .map((amp, i) => {
                      const phase = isPlaying ? Math.abs(Math.sin(currentTime * 12 + i * 0.6)) : amp;
                      const hPct = Math.max(20, Math.min(100, Math.round((amp * 0.55 + phase * 0.45) * 100)));
                      return (
                        <span
                          key={i}
                          style={{ height: `${hPct}%`, backgroundColor: retentionOverlays.waveformBar.color }}
                          className="flex-1 rounded-full transition-all duration-75"
                        />
                      );
                    })}
                </div>
              )}

              {/* Live Top Hook Title Banner Preview (0–3.5s) */}
              {!previewRenderedMode &&
                hookBanner.enabled &&
                hookBanner.text.trim() &&
                (currentTime <= 3.5 || leftTab === 'text') && (
                  <div
                    style={{
                      backgroundColor: hookBanner.bgColor,
                      color: hookBanner.textColor,
                    }}
                    className="absolute top-[7%] left-1/2 -translate-x-1/2 max-w-[88%] px-3 py-1.5 rounded-lg text-center font-extrabold text-xs tracking-wide shadow-lg pointer-events-none z-15"
                  >
                    {hookBanner.text}
                  </div>
                )}

              {/* Reels / Shorts Safe-Zone Guide Overlay */}
              {showSafeZones && (
                <div className="absolute inset-0 pointer-events-none z-10">
                  <div className="absolute top-0 left-0 right-0 h-[12%] border-b border-dashed border-[#FF5C35]/50 bg-[#FF5C35]/5 flex items-end justify-center pb-1">
                    <span className="text-[9px] font-mono text-[#FF7D5C]">TOP HEADER SAFE ZONE</span>
                  </div>
                  <div className="absolute right-0 top-[42%] bottom-[18%] w-[16%] border-l border-dashed border-[#FF5C35]/50 bg-[#FF5C35]/5 flex flex-col items-center justify-around py-2">
                    <span className="w-5 h-5 rounded-full border border-white/30" />
                    <span className="w-5 h-5 rounded-full border border-white/30" />
                    <span className="w-5 h-5 rounded-full border border-white/30" />
                  </div>
                  <div className="absolute bottom-0 left-0 right-0 h-[18%] border-t border-dashed border-[#FF5C35]/50 bg-[#FF5C35]/5 flex items-start justify-center pt-1">
                    <span className="text-[9px] font-mono text-[#FF7D5C]">CAPTION &amp; TITLE SAFE ZONE</span>
                  </div>
                </div>
              )}

              {/* Center Snap Guides while dragging captions */}
              {isDraggingCaption && !previewRenderedMode && (
                <div className="absolute inset-0 pointer-events-none z-10">
                  {Math.abs(style.xPercent - 50) <= 1.2 && (
                    <div className="absolute top-0 bottom-0 left-1/2 w-px bg-[#FF5C35]/70" />
                  )}
                  {Math.abs(style.yPercent - 50) <= 1.2 && (
                    <div className="absolute left-0 right-0 top-1/2 h-px bg-[#FF5C35]/70" />
                  )}
                </div>
              )}

              {/* Live Caption Overlay (including Karaoke word highlight) */}
              {!previewRenderedMode && (activeCue || (!isPlaying && inspectedCue)) && (
                <div
                  onPointerDown={handleCaptionPointerDown}
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    left: `${style.xPercent}%`,
                    top: `${style.yPercent}%`,
                    transform: 'translate(-50%, -50%)',
                    width: 'max-content',
                    maxWidth: '90%',
                    touchAction: 'none',
                  }}
                  className={`absolute cursor-move select-none border border-dashed px-2 py-0.5 rounded z-20 ${
                    isDraggingCaption ? 'border-[#FF5C35] bg-black/25' : 'border-[#FF5C35]/80'
                  }`}
                  title="Drag anywhere to place captions freely"
                >
                  {isDraggingCaption && (
                    <span className="absolute -top-5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#FF5C35] text-white font-mono text-[9px] whitespace-nowrap pointer-events-none shadow">
                      {Math.round(style.xPercent)}% , {Math.round(style.yPercent)}%
                    </span>
                  )}
                  <span className="w-1.5 h-1.5 bg-[#FF5C35] absolute -top-1 -left-1 pointer-events-none" />
                  <span className="w-1.5 h-1.5 bg-[#FF5C35] absolute -top-1 -right-1 pointer-events-none" />
                  <span className="w-1.5 h-1.5 bg-[#FF5C35] absolute -bottom-1 -left-1 pointer-events-none" />
                  <span className="w-1.5 h-1.5 bg-[#FF5C35] absolute -bottom-1 -right-1 pointer-events-none" />

                  <div
                    className="pointer-events-none"
                    style={{
                      fontFamily: style.fontFamily,
                      fontSize: `${previewFontSize}px`,
                      lineHeight: 1.18,
                      color: style.textColor,
                      fontWeight: style.bold ? 800 : 400,
                      fontStyle: style.italic ? 'italic' : 'normal',
                      textDecoration: style.underline ? 'underline' : 'none',
                      textAlign: style.align,
                      textShadow: previewTextShadow,
                      backgroundColor:
                        style.bgOpacity > 0.05 ? hexToRgba(style.bgColor, style.bgOpacity) : 'transparent',
                      padding: style.bgOpacity > 0.05 ? '3px 9px' : '0px',
                      borderRadius: style.bgOpacity > 0.05 ? '5px' : '0px',
                    }}
                  >
                    {renderOverlayCaption((activeCue || inspectedCue)!)}
                  </div>
                </div>
              )}
            </div>

            {/* Floating Glassmorphic Transport Pill */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full bg-[#13151B]/90 backdrop-blur-md border border-white/10 shadow-xl flex items-center gap-3 text-[11px]">
              <button
                onClick={togglePlay}
                className="w-7 h-7 rounded-full bg-[#FF5C35] hover:bg-[#FF6E4B] text-white flex items-center justify-center"
                title="Play / Pause (Space)"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
              </button>

              <div className="font-mono">
                <span className="text-white">{formatTimecode(currentTime)}</span>
                <span className="text-gray-500"> / {formatTimecode(totalDuration)}</span>
              </div>

              <button
                onClick={() => setIsMuted((m) => !m)}
                className="p-1 rounded-full hover:bg-white/10 text-gray-300"
              >
                {isMuted || volume === 0 ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>

              <button
                onClick={() => {
                  const speeds = [0.5, 1, 1.5, 2];
                  setPlaybackRate(speeds[(speeds.indexOf(playbackRate) + 1) % speeds.length]);
                }}
                className="px-1.5 py-0.5 rounded bg-white/[0.06] text-gray-200 font-mono text-[10px]"
              >
                {playbackRate}x
              </button>

              <select
                value={aspectRatio}
                onChange={(e) => {
                  setAspectRatio(e.target.value);
                  commitSnapshot({ aspectRatio: e.target.value });
                }}
                className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-gray-200 text-[10px] focus:outline-none"
              >
                <option value="9:16" className="bg-[#111216]">9:16</option>
                <option value="16:9" className="bg-[#111216]">16:9</option>
                <option value="1:1" className="bg-[#111216]">1:1</option>
              </select>

              <button
                onClick={() => playerStageRef.current?.requestFullscreen?.()}
                className="p-1 rounded-full hover:bg-white/10 text-gray-300"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </main>

        {/* RIGHT INSPECTOR PANEL */}
        <aside className="w-[292px] shrink-0 bg-[#111216] rounded-lg border border-white/[0.07] flex flex-col min-h-0">
          <div className="px-2.5 pt-2 pb-1.5 border-b border-white/[0.06] grid grid-cols-3 gap-1">
            {[
              { id: 'style', label: 'Typography' },
              { id: 'details', label: 'Clip & Cut' },
              { id: 'position', label: 'Position' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setRightTab(t.id as typeof rightTab)}
                className={`py-1 rounded text-[11px] font-medium transition-colors ${
                  rightTab === t.id ? 'bg-[#1D2029] text-[#FF7D5C]' : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto studio-scroll p-3 space-y-3 text-xs">
            {rightTab === 'style' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">Font</label>
                    <select
                      value={style.fontFamily}
                      onChange={(e) => updateStyle({ fontFamily: e.target.value, preset: 'custom' })}
                      className="w-full px-2 py-1.5 rounded bg-[#181A20] border border-white/[0.08] text-gray-100 text-[11px] focus:outline-none focus:border-[#FF5C35]"
                    >
                      {FONT_FAMILIES.map((f) => (
                        <option key={f} value={f}>{f}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                      <span>Size</span>
                      <span className="font-mono text-[#FF7D5C]">{style.fontSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={96}
                      value={style.fontSize}
                      onChange={(e) => updateStyle({ fontSize: Number(e.target.value), preset: 'custom' }, false)}
                      onPointerUp={() => commitSnapshot()}
                      className="w-full accent-[#FF5C35] mt-1.5"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-1.5 cursor-pointer bg-[#181A20] px-2 py-1 rounded border border-white/[0.07]">
                    <input
                      type="color"
                      value={style.textColor}
                      onChange={(e) => updateStyle({ textColor: e.target.value, preset: 'custom' })}
                      className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
                    />
                    <span className="text-[10px] text-gray-300">Text</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer bg-[#181A20] px-2 py-1 rounded border border-white/[0.07]">
                    <input
                      type="color"
                      value={style.highlightColor || '#FACC15'}
                      onChange={(e) =>
                        updateStyle({ highlightColor: e.target.value, animation: 'karaoke', preset: 'karaoke' })
                      }
                      className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
                    />
                    <span className="text-[10px] text-gray-300">Word Pop</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer bg-[#181A20] px-2 py-1 rounded border border-white/[0.07]">
                    <input
                      type="color"
                      value={style.outlineColor}
                      onChange={(e) => updateStyle({ outlineColor: e.target.value, preset: 'custom' })}
                      className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
                    />
                    <span className="text-[10px] text-gray-300">Stroke</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer bg-[#181A20] px-2 py-1 rounded border border-white/[0.07]">
                    <input
                      type="color"
                      value={style.bgColor}
                      onChange={(e) =>
                        updateStyle({
                          bgColor: e.target.value,
                          bgOpacity: style.bgOpacity > 0.05 ? style.bgOpacity : 0.8,
                          preset: 'custom',
                        })
                      }
                      className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
                    />
                    <span className="text-[10px] text-gray-300">Box Pill</span>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex justify-between text-[10px] text-gray-400 mb-0.5">
                      <span>Stroke</span>
                      <span>{style.outlineWidth}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={10}
                      value={style.outlineWidth}
                      onChange={(e) => updateStyle({ outlineWidth: Number(e.target.value), preset: 'custom' }, false)}
                      onPointerUp={() => commitSnapshot()}
                      className="w-full accent-[#FF5C35]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-gray-400 mb-0.5">
                      <span>Box Opacity</span>
                      <span>{Math.round(style.bgOpacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={style.bgOpacity}
                      onChange={(e) => updateStyle({ bgOpacity: Number(e.target.value), preset: 'custom' }, false)}
                      onPointerUp={() => commitSnapshot()}
                      className="w-full accent-[#FF5C35]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-0.5 bg-[#181A20] p-0.5 rounded border border-white/[0.08]">
                    <button
                      onClick={() => updateStyle({ bold: !style.bold })}
                      className={`w-6 h-6 rounded text-[11px] font-bold ${
                        style.bold ? 'bg-[#FF5C35] text-white' : 'text-gray-400'
                      }`}
                    >
                      B
                    </button>
                    <button
                      onClick={() => updateStyle({ italic: !style.italic })}
                      className={`w-6 h-6 rounded text-[11px] italic ${
                        style.italic ? 'bg-[#FF5C35] text-white' : 'text-gray-400'
                      }`}
                    >
                      I
                    </button>
                    <button
                      onClick={() => updateStyle({ underline: !style.underline })}
                      className={`w-6 h-6 rounded text-[11px] underline ${
                        style.underline ? 'bg-[#FF5C35] text-white' : 'text-gray-400'
                      }`}
                    >
                      U
                    </button>
                    <button
                      onClick={() => updateStyle({ uppercase: !style.uppercase })}
                      className={`px-1.5 h-6 rounded text-[10px] font-semibold ${
                        style.uppercase ? 'bg-[#FF5C35] text-white' : 'text-gray-400'
                      }`}
                    >
                      TT
                    </button>
                  </div>

                  <div className="flex items-center gap-0.5 bg-[#181A20] p-0.5 rounded border border-white/[0.08]">
                    {[
                      { val: 'left', icon: AlignLeft },
                      { val: 'center', icon: AlignCenter },
                      { val: 'right', icon: AlignRight },
                    ].map((al) => (
                      <button
                        key={al.val}
                        onClick={() => updateStyle({ align: al.val as CaptionStyle['align'] })}
                        className={`w-6 h-6 rounded flex items-center justify-center ${
                          style.align === al.val ? 'bg-[#FF5C35] text-white' : 'text-gray-400'
                        }`}
                      >
                        <al.icon className="w-3 h-3" />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[10px] text-gray-400 mb-1">Active Caption Text</div>
                  {inspectedCue ? (
                    <textarea
                      rows={2}
                      value={inspectedCue.text}
                      onChange={(e) => updateCue(inspectedCue.id, { text: e.target.value }, false)}
                      onBlur={() => commitSnapshot()}
                      className="w-full p-2 rounded bg-[#181A20] border border-white/[0.08] text-xs text-gray-100 focus:outline-none focus:border-[#FF5C35] resize-none"
                    />
                  ) : (
                    <div className="p-2 rounded bg-[#181A20] border border-dashed border-white/[0.08] text-[11px] text-gray-500 text-center">
                      No caption selected
                    </div>
                  )}
                </div>

                <div>
                  <div className="text-[10px] text-gray-400 mb-1">Caption Animation</div>
                  <div className="grid grid-cols-4 gap-1">
                    {[
                      { id: 'none', label: 'None' },
                      { id: 'pop', label: 'Pop' },
                      { id: 'fade', label: 'Fade' },
                      { id: 'karaoke', label: 'Word' },
                    ].map((anim) => (
                      <button
                        key={anim.id}
                        onClick={() => updateStyle({ animation: anim.id as CaptionStyle['animation'] })}
                        className={`py-1 rounded border text-[10px] font-medium ${
                          style.animation === anim.id
                            ? 'border-[#FF5C35] bg-[#FF5C35]/15 text-[#FF7D5C]'
                            : 'border-white/[0.07] bg-[#181A20] text-gray-300'
                        }`}
                      >
                        {anim.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {rightTab === 'details' && (
              <div className="space-y-3 text-[11px]">
                <div className="space-y-1.5 pb-2.5 border-b border-white/[0.07]">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Aspect</span>
                    <span className="text-gray-200">{aspectRatio}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Resolution</span>
                    <span className="text-gray-200">{project.width}×{project.height}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Edited Length</span>
                    <span className="text-[#FF7D5C] font-mono">{formatTimecode(totalDuration)}</span>
                  </div>
                </div>

                {selectedSegment && (
                  <div className="space-y-2.5">
                    <div className="flex justify-between items-center">
                      <span className="text-gray-200 font-semibold">Selected Segment</span>
                      <span className="font-mono text-gray-400">
                        {formatTimecode(selectedSegment.srcStart)} - {formatTimecode(selectedSegment.srcEnd)}
                      </span>
                    </div>

                    <div>
                      <div className="flex justify-between text-gray-400 mb-1">
                        <span>Segment Speed</span>
                        <span className="font-mono text-[#FF7D5C]">{selectedSegment.speed.toFixed(2)}x</span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={2}
                        step={0.1}
                        value={selectedSegment.speed}
                        onChange={(e) => {
                          const spd = Number(e.target.value);
                          setSegments((prev) =>
                            prev.map((s) => (s.id === selectedSegment.id ? { ...s, speed: spd } : s))
                          );
                        }}
                        onPointerUp={() => commitSnapshot()}
                        className="w-full accent-[#FF5C35]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      <button
                        onClick={handleSplitAtPlayhead}
                        className="py-1.5 rounded bg-[#181A20] hover:bg-[#22252E] border border-white/[0.07] text-gray-200 flex items-center justify-center gap-1"
                      >
                        <Scissors className="w-3 h-3 text-[#FF5C35]" />
                        <span>Split</span>
                      </button>
                      <button
                        onClick={handleMergeNext}
                        disabled={segments.length < 2}
                        className="py-1.5 rounded bg-[#181A20] hover:bg-[#22252E] border border-white/[0.07] text-gray-200 flex items-center justify-center gap-1 disabled:opacity-40"
                      >
                        <Combine className="w-3 h-3 text-[#FF5C35]" />
                        <span>Merge Next</span>
                      </button>
                    </div>

                    {/* Reorder, Duplicate & Freeze Controls */}
                    <div className="grid grid-cols-4 gap-1 pt-1">
                      <button
                        type="button"
                        onClick={() => handleMoveSegment(-1)}
                        disabled={segments.findIndex((s) => s.id === selectedSegment.id) <= 0}
                        title="Move clip earlier"
                        className="py-1.5 rounded bg-[#181A20] hover:bg-[#22252E] border border-white/[0.07] text-gray-200 flex items-center justify-center disabled:opacity-35"
                      >
                        <ArrowLeft className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveSegment(1)}
                        disabled={segments.findIndex((s) => s.id === selectedSegment.id) >= segments.length - 1}
                        title="Move clip later"
                        className="py-1.5 rounded bg-[#181A20] hover:bg-[#22252E] border border-white/[0.07] text-gray-200 flex items-center justify-center disabled:opacity-35"
                      >
                        <ArrowRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={handleDuplicateSegment}
                        title="Duplicate segment"
                        className="py-1.5 rounded bg-[#181A20] hover:bg-[#22252E] border border-white/[0.07] text-gray-200 flex items-center justify-center gap-1"
                      >
                        <Copy className="w-3 h-3 text-sky-400" />
                      </button>
                      <button
                        type="button"
                        onClick={handleFreezeFrame}
                        disabled={isFreezingFrame}
                        title="Insert 1.5s Freeze Frame"
                        className="py-1.5 rounded bg-[#181A20] hover:bg-[#22252E] border border-white/[0.07] text-sky-300 flex items-center justify-center"
                      >
                        <Snowflake className="w-3 h-3" />
                      </button>
                    </div>

                    {/* 2D Video Transform Controls (Scale, Pan X/Y, Rotate) */}
                    <div className="pt-2 border-t border-white/[0.07] space-y-2">
                      <div className="flex items-center justify-between text-[10px] text-gray-400 font-semibold uppercase">
                        <span>2D Transform</span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = segments.map((s) =>
                              s.id === selectedSegment.id ? { ...s, scale: 1, panX: 0, panY: 0, rotate: 0 } : s
                            );
                            setSegments(next);
                            commitSnapshot({ segments: next });
                          }}
                          className="text-[9px] hover:text-white"
                        >
                          Reset
                        </button>
                      </div>
                      {[
                        { key: 'scale', label: 'Zoom Scale', min: 0.5, max: 2.2, step: 0.05, def: 1, unit: 'x' },
                        { key: 'panX', label: 'Pan X', min: -40, max: 40, step: 1, def: 0, unit: '%' },
                        { key: 'panY', label: 'Pan Y', min: -40, max: 40, step: 1, def: 0, unit: '%' },
                        { key: 'rotate', label: 'Rotate', min: -30, max: 30, step: 1, def: 0, unit: '°' },
                      ].map((ctrl) => {
                        const val = Number(selectedSegment[ctrl.key as keyof VideoSegment] ?? ctrl.def);
                        return (
                          <div key={ctrl.key}>
                            <div className="flex justify-between text-[10px] text-gray-400">
                              <span>{ctrl.label}</span>
                              <span className="font-mono text-[#FF7D5C]">
                                {val.toFixed(ctrl.step < 1 ? 2 : 0)}{ctrl.unit}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={ctrl.min}
                              max={ctrl.max}
                              step={ctrl.step}
                              value={val}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                setSegments((prev) =>
                                  prev.map((s) => (s.id === selectedSegment.id ? { ...s, [ctrl.key]: v } : s))
                                );
                              }}
                              onPointerUp={() => commitSnapshot()}
                              className="w-full accent-[#FF5C35]"
                            />
                          </div>
                        );
                      })}
                    </div>

                    {/* Cut Transition into Selected Segment */}
                    {segments.findIndex((s) => s.id === selectedSegment.id) > 0 && (
                      <div className="pt-2 border-t border-white/[0.07] space-y-2">
                        <div className="text-[10px] text-gray-400 font-semibold uppercase">
                          Incoming Cut Transition
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {[
                            { id: 'none', label: 'Cut' },
                            { id: 'fade', label: 'Fade' },
                            { id: 'flash', label: 'Flash' },
                            { id: 'slide', label: 'Whip' },
                            { id: 'zoom', label: 'Zoom' },
                          ].map((tr) => (
                            <button
                              key={tr.id}
                              type="button"
                              onClick={() => {
                                const next = segments.map((s) =>
                                  s.id === selectedSegment.id
                                    ? { ...s, transition: tr.id as VideoSegment['transition'], transitionDur: s.transitionDur || 0.35 }
                                    : s
                                );
                                setSegments(next);
                                commitSnapshot({ segments: next });
                              }}
                              className={`py-1 rounded border text-[10px] ${
                                (selectedSegment.transition || 'none') === tr.id
                                  ? 'border-[#FF5C35] bg-[#FF5C35]/15 text-[#FF7D5C]'
                                  : 'border-white/[0.07] bg-[#181A20] text-gray-300'
                              }`}
                            >
                              {tr.label}
                            </button>
                          ))}
                        </div>
                        {(selectedSegment.transition || 'none') !== 'none' && (
                          <div>
                            <div className="flex justify-between text-[10px] text-gray-400">
                              <span>Transition Duration</span>
                              <span className="font-mono text-[#FF7D5C]">
                                {(selectedSegment.transitionDur || 0.35).toFixed(2)}s
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.2}
                              max={0.75}
                              step={0.05}
                              value={selectedSegment.transitionDur || 0.35}
                              onChange={(e) => {
                                const td = Number(e.target.value);
                                setSegments((prev) =>
                                  prev.map((s) => (s.id === selectedSegment.id ? { ...s, transitionDur: td } : s))
                                );
                              }}
                              onPointerUp={() => commitSnapshot()}
                              className="w-full accent-[#FF5C35]"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {rightTab === 'position' && (
              <div className="space-y-3.5 text-[11px]">
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { label: 'Top', y: 16 },
                    { label: 'Middle', y: 50 },
                    { label: 'Bottom', y: 82 },
                  ].map((pos) => (
                    <button
                      key={pos.label}
                      onClick={() => updateStyle({ xPercent: 50, yPercent: pos.y })}
                      className={`py-1.5 rounded border font-medium ${
                        Math.abs(style.yPercent - pos.y) <= 4
                          ? 'border-[#FF5C35] bg-[#FF5C35]/15 text-[#FF7D5C]'
                          : 'border-white/[0.07] bg-[#181A20] text-gray-300'
                      }`}
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
                <div>
                  <div className="flex justify-between text-gray-400 mb-1">
                    <span>Horizontal (X)</span>
                    <span className="font-mono text-[#FF7D5C]">{style.xPercent}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={90}
                    value={style.xPercent}
                    onChange={(e) => updateStyle({ xPercent: Number(e.target.value) }, false)}
                    onPointerUp={() => commitSnapshot()}
                    className="w-full accent-[#FF5C35]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-gray-400 mb-1">
                    <span>Vertical (Y)</span>
                    <span className="font-mono text-[#FF7D5C]">{style.yPercent}%</span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={92}
                    value={style.yPercent}
                    onChange={(e) => updateStyle({ yPercent: Number(e.target.value) }, false)}
                    onPointerUp={() => commitSnapshot()}
                    className="w-full accent-[#FF5C35]"
                  />
                </div>
                <div className="flex items-center gap-1.5 text-gray-400">
                  <Move className="w-3.5 h-3.5 text-[#FF5C35]" />
                  <span>Drag captions directly on the Player stage.</span>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Drag Handle to Resize Timeline Height */}
      <div
        onPointerDown={handleTimelineResizeStart}
        onDoubleClick={() => setTimelineHeight(215)}
        title="Drag up/down to resize track area (double-click to reset)"
        className="h-2.5 shrink-0 cursor-ns-resize bg-[#0D0E13] hover:bg-[#FF5C35]/25 border-t border-white/[0.08] flex items-center justify-center group transition-colors"
      >
        <GripHorizontal className="w-4 h-3 text-gray-500 group-hover:text-[#FF7D5C]" />
      </div>

      {/* Precision NLE Timeline Toolbar */}
      <div className="h-9 shrink-0 bg-[#101216] border-y border-white/[0.07] px-3 flex items-center justify-between text-xs">
        <div className="flex items-center gap-1">
          <button
            onClick={handleUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="p-1.5 rounded hover:bg-white/[0.06] text-gray-300 disabled:opacity-30"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            className="p-1.5 rounded hover:bg-white/[0.06] text-gray-300 disabled:opacity-30"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <span className="h-4 w-px bg-white/10 mx-1.5" />

          <button
            onClick={handleSplitAtPlayhead}
            title="Split segment at playhead (Ctrl+B)"
            className="px-2 py-1 rounded hover:bg-white/[0.06] text-gray-200 flex items-center gap-1 text-[11px]"
          >
            <Scissors className="w-3.5 h-3.5 text-[#FF5C35]" />
            <span>Split</span>
          </button>
          <button
            onClick={handleCutLeft}
            title="Trim everything left of playhead"
            className="px-2 py-1 rounded hover:bg-white/[0.06] text-gray-200 flex items-center gap-1 text-[11px]"
          >
            <ArrowLeftToLine className="w-3.5 h-3.5" />
            <span>Cut Left</span>
          </button>
          <button
            onClick={handleCutRight}
            title="Trim everything right of playhead"
            className="px-2 py-1 rounded hover:bg-white/[0.06] text-gray-200 flex items-center gap-1 text-[11px]"
          >
            <ArrowRightToLine className="w-3.5 h-3.5" />
            <span>Cut Right</span>
          </button>
          <button
            onClick={handleMergeNext}
            title="Merge selected segment or caption with next (Ctrl+M)"
            className="px-2 py-1 rounded hover:bg-white/[0.06] text-gray-200 flex items-center gap-1 text-[11px]"
          >
            <Combine className="w-3.5 h-3.5" />
            <span>Merge</span>
          </button>
          <button
            onClick={handleDeleteSelected}
            title="Delete selected segment or caption (Del)"
            className="px-2 py-1 rounded hover:bg-red-500/15 text-gray-200 hover:text-red-300 flex items-center gap-1 text-[11px]"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>

          <span className="h-4 w-px bg-white/10 mx-1" />

          <button
            type="button"
            onClick={() => setShowTemplateModal(true)}
            className="px-2.5 py-1 rounded-md text-[11px] font-medium border bg-sky-500/15 border-sky-500/45 text-sky-300 hover:bg-sky-500/25 flex items-center gap-1 transition-colors"
            title="Browse categorized beginner & pro Reels templates (Demo + Use)"
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>Template</span>
          </button>

          <button
            type="button"
            onClick={() => setShow3DModal(true)}
            title="Create 3D parallax B-roll from studio frame"
            className="px-2 py-1 rounded bg-[#FF5C35]/10 hover:bg-[#FF5C35]/20 text-[#FF7D5C] flex items-center gap-1 text-[11px]"
          >
            <Box className="w-3.5 h-3.5" />
            <span>3D Frame</span>
          </button>
          <button
            type="button"
            onClick={handleFreezeFrame}
            disabled={isFreezingFrame}
            title="Freeze frame (1.5s still) at playhead"
            className="px-2 py-1 rounded hover:bg-white/[0.06] text-sky-300 flex items-center gap-1 text-[11px] disabled:opacity-50"
          >
            {isFreezingFrame ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Snowflake className="w-3.5 h-3.5" />}
            <span>Freeze</span>
          </button>
          <button
            type="button"
            onClick={handleRemoveSilences}
            disabled={isDetectingSilences}
            title="1-Click Remove Dead Air / Silences"
            className="px-2 py-1 rounded hover:bg-white/[0.06] text-gray-200 flex items-center gap-1 text-[11px] disabled:opacity-50"
          >
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            <span>Dead Air</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden lg:inline text-[10px] text-gray-500 font-mono mr-1">
            Ctrl+B Split • Ctrl+M Merge • Del Delete
          </span>
          <button
            onClick={() => setSnapEnabled((s) => !s)}
            title="Toggle magnetic snapping"
            className={`p-1.5 rounded ${
              snapEnabled ? 'bg-[#FF5C35]/15 text-[#FF5C35]' : 'text-gray-400 hover:bg-white/[0.06]'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
            className="p-1 rounded hover:bg-white/[0.06] text-gray-300"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <input
            type="range"
            min={0.5}
            max={3}
            step={0.1}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="w-20 accent-[#FF5C35]"
          />
          <button
            onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
            className="p-1 rounded hover:bg-white/[0.06] text-gray-300"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setZoom(1)}
            className="px-2 py-0.5 rounded bg-[#181A20] hover:bg-[#22252E] border border-white/[0.07] text-[10px] text-gray-300"
          >
            Fit
          </button>
        </div>
      </div>

      {/* Bottom Multi-Track Timeline (Resizable & Vertically Scrollable) */}
      <footer style={{ height: `${timelineHeight}px` }} className="shrink-0 bg-[#0B0C10] flex min-h-0">
        {/* Left Track Headers (scroll-synced vertically with lanes) */}
        <div className="w-28 shrink-0 border-r border-white/[0.07] bg-[#101216] flex flex-col min-h-0">
          <div className="h-6 shrink-0 border-b border-white/[0.06] px-2 flex items-center justify-between text-[9px] font-mono text-gray-500">
            <span>TRACKS</span>
            <span>{Math.round(timelineHeight)}px</span>
          </div>
          <div ref={trackLabelsRef} className="flex-1 overflow-y-hidden flex flex-col">
            <div className="h-10 shrink-0 border-b border-white/[0.05] px-2.5 flex items-center justify-between gap-1 text-[11px] text-gray-300">
              <div className="flex items-center gap-1.5 min-w-0">
                <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="truncate">Overlays</span>
              </div>
              <button
                type="button"
                onClick={() => overlayFileInputRef.current?.click()}
                title="Add PiP Image / Video Overlay"
                className="p-0.5 rounded bg-white/[0.06] hover:bg-sky-500/20 text-gray-300 hover:text-sky-300 shrink-0"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
            <div className="h-11 shrink-0 border-b border-white/[0.05] px-2.5 flex items-center gap-1.5 text-[11px] text-gray-300">
              <Captions className="w-3.5 h-3.5 text-[#FF5C35] shrink-0" />
              <span className="truncate">Captions</span>
            </div>
            <div className="h-20 shrink-0 border-b border-white/[0.05] px-2.5 flex items-center gap-1.5 text-[11px] text-gray-300">
              <Film className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="truncate">Main Track</span>
            </div>
            <div className="h-14 shrink-0 px-2.5 flex items-center justify-between gap-1 text-[11px] text-gray-300">
              <div className="flex items-center gap-1.5 min-w-0">
                <Music className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate">Audio</span>
              </div>
              <button
                type="button"
                onClick={() => bgFileInputRef.current?.click()}
                title="Upload background audio track"
                className="p-0.5 rounded bg-white/[0.06] hover:bg-emerald-500/20 text-gray-300 hover:text-emerald-300 shrink-0"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        <div
          ref={timelineScrollRef}
          onScroll={() => {
            if (trackLabelsRef.current && timelineScrollRef.current) {
              trackLabelsRef.current.scrollTop = timelineScrollRef.current.scrollTop;
            }
          }}
          className="flex-1 overflow-x-auto overflow-y-auto studio-scroll relative"
        >
          <div style={{ width: `${timelineTotalWidth}px`, minHeight: '100%' }} className="relative flex flex-col">
            {/* Sticky Time Ruler */}
            <div
              onPointerDown={handleRulerPointerDown}
              className="sticky top-0 z-30 h-6 shrink-0 border-b border-white/[0.06] bg-[#101216] relative cursor-pointer"
            >
              {rulerTicks.map((t) => (
                <div
                  key={t}
                  style={{ left: `${t * pxPerSec}px` }}
                  className="absolute top-0 bottom-0 border-l border-white/[0.08] pl-1 text-[10px] font-mono text-gray-500 flex items-center pointer-events-none"
                >
                  {formatRulerTime(t)}
                </div>
              ))}
            </div>

            {/* Track 0: PiP Media & Independent Text Callout Overlays */}
            <div className="h-10 shrink-0 border-b border-white/[0.05] relative bg-[#0B0D12]">
              {/* Dedicated Text-Behind-Person Duration Bar on Overlays Track */}
              {textBehind.enabled && (
                <div
                  onPointerDown={(e) => handleTextBehindTimelineDrag(e, 'move')}
                  onClick={() => seekTo(textBehind.start)}
                  style={{
                    left: `${textBehind.start * pxPerSec}px`,
                    width: `${Math.max(36, (Math.min(totalDuration || textBehind.end, textBehind.end) - textBehind.start) * pxPerSec)}px`,
                  }}
                  title={`Text Behind Person (${formatTimecode(textBehind.start)}–${formatTimecode(textBehind.end)}): Drag to move or drag edges to trim duration`}
                  className="absolute top-1.5 bottom-1.5 rounded px-2 flex items-center text-[10px] truncate cursor-grab active:cursor-grabbing border bg-emerald-950/75 border-emerald-400/75 text-emerald-200 z-[5]"
                >
                  <div
                    onPointerDown={(e) => handleTextBehindTimelineDrag(e, 'start')}
                    className="w-1.5 h-full absolute left-0 top-0 cursor-ew-resize hover:bg-emerald-300/80 rounded-l"
                  />
                  <span className="truncate pointer-events-none">
                    Behind: {textBehind.text || 'TEXT'} ({formatTimecode(Math.max(0.2, Math.min(totalDuration || textBehind.end, textBehind.end) - textBehind.start))})
                  </span>
                  <div
                    onPointerDown={(e) => handleTextBehindTimelineDrag(e, 'end')}
                    className="w-1.5 h-full absolute right-0 top-0 cursor-ew-resize hover:bg-emerald-300/80 rounded-r"
                  />
                </div>
              )}

              {mediaOverlays.map((mov) => {
                const left = mov.start * pxPerSec;
                const width = Math.max(28, (mov.end - mov.start) * pxPerSec);
                const isSel = selectedTrackType === 'overlay' && selectedMediaOverlayId === mov.id;
                return (
                  <div
                    key={mov.id}
                    onPointerDown={(e) => handleOverlayTimelineDrag(e, 'media', mov, 'move')}
                    onClick={() => seekTo(mov.start)}
                    style={{ left: `${left}px`, width: `${width}px` }}
                    className={`absolute top-1.5 bottom-1.5 rounded px-2 flex items-center text-[10px] truncate cursor-grab active:cursor-grabbing border ${
                      isSel
                        ? 'bg-sky-500/25 border-sky-400 text-white'
                        : 'bg-sky-950/60 border-sky-500/40 text-sky-200 hover:border-sky-400'
                    }`}
                  >
                    <div
                      onPointerDown={(e) => handleOverlayTimelineDrag(e, 'media', mov, 'start')}
                      className="w-1.5 h-full absolute left-0 top-0 cursor-ew-resize hover:bg-sky-400/70 rounded-l"
                    />
                    <span className="truncate pointer-events-none">PiP: {mov.label}</span>
                    <div
                      onPointerDown={(e) => handleOverlayTimelineDrag(e, 'media', mov, 'end')}
                      className="w-1.5 h-full absolute right-0 top-0 cursor-ew-resize hover:bg-sky-400/70 rounded-r"
                    />
                  </div>
                );
              })}
              {textOverlays.map((tov) => {
                const left = tov.start * pxPerSec;
                const width = Math.max(28, (tov.end - tov.start) * pxPerSec);
                const isSel = selectedTrackType === 'overlay' && selectedTextOverlayId === tov.id;
                return (
                  <div
                    key={tov.id}
                    onPointerDown={(e) => handleOverlayTimelineDrag(e, 'text', tov, 'move')}
                    onClick={() => seekTo(tov.start)}
                    style={{ left: `${left}px`, width: `${width}px` }}
                    className={`absolute top-1.5 bottom-1.5 rounded px-2 flex items-center text-[10px] truncate cursor-grab active:cursor-grabbing border ${
                      isSel
                        ? 'bg-violet-500/25 border-violet-400 text-white'
                        : 'bg-violet-950/60 border-violet-500/40 text-violet-200 hover:border-violet-400'
                    }`}
                  >
                    <div
                      onPointerDown={(e) => handleOverlayTimelineDrag(e, 'text', tov, 'start')}
                      className="w-1.5 h-full absolute left-0 top-0 cursor-ew-resize hover:bg-violet-400/70 rounded-l"
                    />
                    <span className="truncate pointer-events-none">T: {tov.text}</span>
                    <div
                      onPointerDown={(e) => handleOverlayTimelineDrag(e, 'text', tov, 'end')}
                      className="w-1.5 h-full absolute right-0 top-0 cursor-ew-resize hover:bg-violet-400/70 rounded-r"
                    />
                  </div>
                );
              })}
            </div>

            {/* Track 1: Captions */}
            <div className="h-11 shrink-0 border-b border-white/[0.05] relative bg-[#0D0E13]">
              {cues.map((cue) => {
                const left = cue.start * pxPerSec;
                const width = Math.max(26, (cue.end - cue.start) * pxPerSec);
                const isSel = inspectedCue?.id === cue.id && rightTab === 'style';
                return (
                  <div
                    key={cue.id}
                    onPointerDown={(e) => handleCueDrag(e, cue, 'move')}
                    onClick={() => seekTo(cue.start)}
                    style={{ left: `${left}px`, width: `${width}px` }}
                    className={`absolute top-1.5 bottom-1.5 rounded px-2 flex items-center text-[11px] truncate cursor-grab active:cursor-grabbing border ${
                      isSel
                        ? 'bg-[#FF5C35]/20 border-[#FF5C35] text-white'
                        : 'bg-[#191B22] border-white/10 text-gray-200 hover:border-[#FF5C35]/60'
                    }`}
                    title={cue.text}
                  >
                    <div
                      onPointerDown={(e) => handleCueDrag(e, cue, 'start')}
                      className="w-1.5 h-full absolute left-0 top-0 cursor-ew-resize hover:bg-[#FF5C35]/70 rounded-l"
                    />
                    <span className="truncate pointer-events-none">{cue.text}</span>
                    <div
                      onPointerDown={(e) => handleCueDrag(e, cue, 'end')}
                      className="w-1.5 h-full absolute right-0 top-0 cursor-ew-resize hover:bg-[#FF5C35]/70 rounded-r"
                    />
                  </div>
                );
              })}
            </div>

            {/* Track 2: Main Video Filmstrip + Amber Speech Waveform (Drag to Reorder Split Clips!) */}
            <div className="h-20 shrink-0 border-b border-white/[0.05] relative bg-[#090A0E] flex items-center">
              {segmentRanges.map((range) => {
                const left = range.tlStart * pxPerSec;
                const width = Math.max(36, range.tlDur * pxPerSec);
                const isSel = selectedSegId === range.seg.id;
                const isBeingDragged = draggingSegId === range.seg.id;
                return (
                  <div
                    key={range.seg.id}
                    onPointerDown={(e) => handleSegReorderDrag(e, range.seg, range.index)}
                    onClick={() => {
                      setSelectedTrackType('video');
                      setSelectedSegId(range.seg.id);
                      setRightTab('details');
                    }}
                    style={{ left: `${left}px`, width: `${width}px` }}
                    title="Click to select, drag horizontally to reorder split clip, or drag edges to trim"
                    className={`absolute top-1.5 bottom-1.5 rounded-md overflow-hidden cursor-grab active:cursor-grabbing border-2 transition-colors ${
                      isBeingDragged
                        ? 'opacity-65 border-sky-400 ring-2 ring-sky-400/40 z-30'
                        : selectedTrackType === 'video' && isSel
                        ? 'border-[#FF5C35]'
                        : 'border-white/15 hover:border-[#FF5C35]/60'
                    }`}
                  >
                    <div className="h-4 bg-[#171921]/95 px-2 flex items-center justify-between text-[10px] text-gray-300 font-mono">
                      <span className="truncate">
                        {range.seg.label
                          ? `${range.seg.label} • `
                          : range.seg.srcFilename
                          ? '3D B-Roll • '
                          : ''}
                        {range.seg.speed}x • {formatTimecode(range.tlDur)}
                      </span>
                    </div>

                    <div className="h-[calc(100%-1.75rem)] flex bg-black overflow-hidden">
                      {thumbnails.length > 0 ? (
                        thumbnails.map((src, idx) => (
                          <img
                            key={idx}
                            src={src}
                            alt=""
                            className="h-full flex-1 object-cover pointer-events-none opacity-85"
                          />
                        ))
                      ) : (
                        <div className="w-full h-full bg-gradient-to-r from-slate-900 to-slate-800" />
                      )}
                    </div>

                    <div className="h-3 bg-[#17120D] flex items-end gap-[2px] px-0.5 overflow-hidden">
                      {waveformPeaks.slice(0, 80).map((amp, i) => (
                        <span
                          key={i}
                          style={{ height: `${Math.max(20, Math.round(amp * 100))}%` }}
                          className="flex-1 bg-amber-400/75 rounded-t-xs"
                        />
                      ))}
                    </div>

                    <div
                      onPointerDown={(e) => handleSegEdgeDrag(e, range.seg, 'start')}
                      className="w-2 h-full absolute left-0 top-0 cursor-ew-resize hover:bg-[#FF5C35]/50"
                    />
                    <div
                      onPointerDown={(e) => handleSegEdgeDrag(e, range.seg, 'end')}
                      className="w-2 h-full absolute right-0 top-0 cursor-ew-resize hover:bg-[#FF5C35]/50"
                    />
                  </div>
                );
              })}
              {/* Visual Drop Indicator Line when dragging a split segment to another slot */}
              {draggingSegId && dropSlotIndex !== null && (
                <div
                  style={{
                    left: `${
                      (dropSlotIndex < segmentRanges.length
                        ? segmentRanges[dropSlotIndex].tlStart
                        : totalDuration) * pxPerSec
                    }px`,
                  }}
                  className="absolute top-0 bottom-0 w-1 bg-sky-400 shadow-[0_0_10px_#38BDF8] pointer-events-none z-40"
                />
              )}
              {/* Interactive Cut Transition Seam Pills between adjacent segments */}
              {segmentRanges.slice(1).map((range) => {
                const tr = range.seg.transition || 'none';
                return (
                  <button
                    key={`tr_${range.seg.id}`}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedTrackType('video');
                      setSelectedSegId(range.seg.id);
                      setRightTab('details');
                    }}
                    style={{ left: `${range.tlStart * pxPerSec}px` }}
                    title={`Cut transition: ${tr} (click to edit)`}
                    className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 w-5 h-5 rounded-md border flex items-center justify-center text-[9px] font-bold shadow ${
                      tr !== 'none'
                        ? 'bg-[#FF5C35] border-white text-white'
                        : 'bg-[#171A22] border-white/30 text-gray-300 hover:border-[#FF5C35]'
                    }`}
                  >
                    {tr === 'none' ? '⚡' : tr[0].toUpperCase()}
                  </button>
                );
              })}
            </div>

            {/* Track 3: Multi-Segment Background Audio Track (Select / Split Ctrl+B / Delete / Trim) */}
            <div className="h-14 shrink-0 relative bg-[#0A0C10] flex items-center px-1">
              {audioSegments.length > 0 ? (
                audioSegments.map((aseg) => {
                  const asegDur = Math.max(0.2, aseg.srcEnd - aseg.srcStart);
                  const left = aseg.tlStart * pxPerSec;
                  const width = Math.max(36, Math.round(asegDur * pxPerSec));
                  const isSel = selectedTrackType === 'audio' && selectedAudioSegId === aseg.id;
                  return (
                    <div
                      key={aseg.id}
                      onPointerDown={(e) => handleAudioSegDrag(e, aseg, 'move')}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedTrackType('audio');
                        setSelectedAudioSegId(aseg.id);
                        setLeftTab('audio');
                      }}
                      style={{ left: `${left}px`, width: `${width}px` }}
                      className={`absolute top-1.5 bottom-1.5 rounded-md overflow-hidden cursor-grab active:cursor-grabbing flex flex-col justify-between border-2 transition-colors ${
                        aseg.source === 'sfx'
                          ? isSel
                            ? 'bg-amber-950/60 border-[#FF5C35] ring-1 ring-[#FF5C35]/40'
                            : 'bg-amber-950/55 border-amber-500/55 hover:border-amber-400'
                          : isSel
                          ? 'bg-emerald-950/55 border-[#FF5C35] ring-1 ring-[#FF5C35]/40'
                          : 'bg-emerald-950/55 border-emerald-500/50 hover:border-emerald-400'
                      }`}
                      title={`Selected audio segment (${formatTimecode(asegDur)}): Ctrl+B Split, Del Delete, Ctrl+M Merge`}
                    >
                      <div className={`px-2 py-0.5 flex items-center justify-between gap-1.5 text-[10px] ${
                        aseg.source === 'sfx' ? 'bg-amber-950/90' : 'bg-emerald-950/90'
                      }`}>
                        <div className="flex items-center gap-1 min-w-0 pointer-events-none">
                          {aseg.source === 'sfx' ? (
                            <Zap className="w-3 h-3 text-amber-400 shrink-0" />
                          ) : (
                            <Music className="w-3 h-3 text-emerald-400 shrink-0" />
                          )}
                          <span className={`truncate font-medium ${aseg.source === 'sfx' ? 'text-amber-200' : 'text-emerald-200'}`}>
                            {(aseg.label || aseg.filename).replace(/^bgm_[a-f0-9]+_/i, '')}
                          </span>
                          <span className="px-1 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[9px] shrink-0">
                            {formatTimecode(asegDur)}
                          </span>
                          {(Boolean(aseg.fadeIn) || Boolean(aseg.fadeOut)) && (
                            <span className="px-1 rounded bg-white/10 text-gray-300 font-mono text-[8px] shrink-0">
                              Fade
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            const nextAudioSegs = audioSegments.filter((x) => x.id !== aseg.id);
                            const nextBg = nextAudioSegs[0]?.filename || null;
                            setAudioSegments(nextAudioSegs);
                            setBgMusic(nextBg);
                            setSelectedAudioSegId(nextAudioSegs[0]?.id || null);
                            if (nextAudioSegs.length === 0) setSelectedTrackType('video');
                            commitSnapshot({ audioSegments: nextAudioSegs, bgMusic: nextBg });
                          }}
                          title="Delete this audio segment (Del)"
                          className="p-0.5 rounded hover:bg-red-500/25 text-gray-400 hover:text-red-300 shrink-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="flex-1 px-1 pb-1 flex items-end gap-[2px] overflow-hidden pointer-events-none">
                        {(musicPeaks.length > 0
                          ? musicPeaks
                          : Array.from({ length: 80 }, (_, i) => 0.3 + 0.4 * Math.abs(Math.sin(i * 0.5)))
                        )
                          .slice(0, 100)
                          .map((amp, i) => (
                            <span
                              key={i}
                              style={{ height: `${Math.max(18, Math.round(amp * 100))}%` }}
                              className="flex-1 bg-emerald-400/75 rounded-t-xs"
                            />
                          ))}
                      </div>
                      <div
                        onPointerDown={(e) => handleAudioSegDrag(e, aseg, 'start')}
                        className="w-2 h-full absolute left-0 top-0 cursor-ew-resize hover:bg-[#FF5C35]/60"
                      />
                      <div
                        onPointerDown={(e) => handleAudioSegDrag(e, aseg, 'end')}
                        className="w-2 h-full absolute right-0 top-0 cursor-ew-resize hover:bg-[#FF5C35]/60"
                      />
                    </div>
                  );
                })
              ) : (
                <button
                  type="button"
                  onClick={() => bgFileInputRef.current?.click()}
                  className="w-full h-9 rounded-md border border-dashed border-white/10 hover:border-emerald-500/50 hover:bg-emerald-500/5 text-[11px] text-gray-500 hover:text-emerald-300 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Background Audio Track (MP3 / WAV)</span>
                </button>
              )}
            </div>

            {/* Coral Playhead Needle with Floating Time Badge */}
            <div
              style={{ left: `${currentTime * pxPerSec}px` }}
              className="absolute top-0 bottom-0 w-0.5 bg-[#FF5C35] pointer-events-none z-40"
            >
              <div className="px-1 py-0.5 -ml-4 bg-[#FF5C35] text-white font-mono text-[9px] rounded-b shadow">
                {formatTimecode(currentTime)}
              </div>
            </div>
          </div>
        </div>
      </footer>

      {renderedResult && (
        <DownloadModal
          isOpen={showDownloadModal}
          onClose={() => setShowDownloadModal(false)}
          videoUrl={`${API_BASE_URL}${renderedResult.url}`}
          defaultFilename={renderedResult.filename}
          duration={totalDuration}
          aspectRatio={aspectRatio}
          width={project.width}
          height={project.height}
          hasCaptions={cues.length > 0}
          bgMusic={bgMusic}
        />
      )}

      <Frame3DModal
        isOpen={show3DModal}
        onClose={() => setShow3DModal(false)}
        clipFilename={project.base_filename}
        currentTime={currentTime}
        aspectRatio={aspectRatio}
        videoElement={videoRef.current}
        onInsertClip={handleInsert3DClip}
      />

      <ThumbnailModal
        isOpen={showThumbModal}
        onClose={() => setShowThumbModal(false)}
        clipFilename={project.base_filename}
        currentTime={currentTime}
        defaultHeadline={hookBanner.enabled ? hookBanner.text : ''}
      />

      <TemplateLibraryModal
        isOpen={showTemplateModal}
        onClose={() => setShowTemplateModal(false)}
        hasExistingVideo={segments.length > 0}
        onUseTemplate={handleUseTemplate}
      />

      {showBgRemoverModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowBgRemoverModal(false)}
        >
          <div
            className="w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <BackgroundRemoverTool
              isDark={true}
              clipFilename={project.base_filename}
              currentTime={currentTime}
              onAddOverlayToTimeline={(cutRes: BackgroundCutoutResult) => {
                const startT = Number(currentTime.toFixed(2));
                const endT = Number(Math.min(totalDuration || 30, startT + 3.5).toFixed(2));
                const newOv: MediaOverlayItem = {
                  id: `mov_cut_${Date.now().toString(36).slice(-4)}`,
                  filename: cutRes.filename,
                  mediaType: 'image',
                  label: 'BG Cutout',
                  start: startT,
                  end: Math.max(startT + 0.5, endT),
                  xPercent: 50,
                  yPercent: 45,
                  scalePercent: 55,
                  opacity: 1,
                };
                const next = [...mediaOverlays, newOv];
                setMediaOverlays(next);
                setSelectedMediaOverlayId(newOv.id);
                setSelectedTrackType('overlay');
                commitSnapshot({ mediaOverlays: next });
                setShowBgRemoverModal(false);
                flashNotice('Cutout added to Overlays track!');
              }}
              onApplyVideoBgRemoval={(cfg) => {
                setBgRemoval(cfg);
                setShowBgRemoverModal(false);
                flashNotice('Applied background removal to video!');
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default ClipEditorWindow;
