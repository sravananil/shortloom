import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bookmark,
  Brush,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crop as CropIcon,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FilePlus2,
  FlipHorizontal,
  FlipVertical,
  Folder,
  FolderOpen,
  Grid3X3,
  Image as ImageIcon,
  Layers as LayersIcon,
  LayoutGrid,
  Link2,
  Loader2,
  Lock,
  Magnet,
  Maximize2,
  Palette,
  Pencil,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Scissors,
  Search,
  Shapes,
  Share2,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import shortloomLogo from '../assets/shortloom_logo_blue.png';
import { API_BASE_URL, makeAuthenticatedRequest } from '../auth';
import {
  AI_COLOR_PALETTES,
  CROP_PRESETS,
  EFFECT_PRESETS,
  ELEMENT_CATEGORIES,
  ELEMENT_ITEMS,
  STOCK_BACKDROPS,
  STUDIO_FONT_LIBRARY,
  STUDIO_GRADIENT_PRESETS,
  TEXT_STYLE_PRESETS,
  THUMBNAIL_TEMPLATES,
  TexturePresetId,
  ThumbBadgeLayer,
  ThumbImageLayer,
  ThumbLayer,
  ThumbTextLayer,
  buildTemplatePreviewSvg,
} from '../types/thumbnailTemplates';
import {
  DEFAULT_ADJUST,
  LayerBounds,
  LutPresetId,
  PageState,
  computeStudioAnalytics,
  renderThumbnailComposition,
} from '../utils/thumbnailCanvasRenderer';
import {
  drawPreviewStockThumb,
  generateProceduralBackdropDataUrl,
} from '../utils/proceduralStudioAssets';
import ThumbnailExportModal from './ThumbnailExportModal';
import ThumbnailRightInspector, { StudioRailTab } from './ThumbnailRightInspector';

interface StudioSnapshot {
  pages: PageState[];
  activePageIdx: number;
}

interface ThumbnailStudioToolProps {
  isDark?: boolean;
  fullScreen?: boolean;
  onBack?: () => void;
  clipFilename?: string;
  videoUrl?: string;
  initialTime?: number;
  initialHeadline?: string;
  onSavedClipCover?: (thumbUrl: string, filename: string) => void;
}

const createBlankPage = (idx: number, w = 1280, h = 720, headline = ''): PageState => ({
  id: `page_${Date.now().toString(36)}_${idx}`,
  title: `Page ${idx}`,
  canvasW: w,
  canvasH: h,
  bgMode: 'gradient',
  bgColor: '#090D16',
  bgColor2: '#1E3A8A',
  bgGradientAngle: 135,
  bgTexture: 'bokeh',
  bgBlurPx: 0,
  bgPhoto: {
    src: null,
    xPct: 50,
    yPct: 50,
    scale: 1,
    rotateDeg: 0,
    opacity: 1,
    flipH: false,
    flipV: false,
    locked: false,
    hidden: false,
  },
  layers: headline
    ? [
        {
          id: `txt_${Date.now().toString(36)}`,
          kind: 'text',
          name: headline.slice(0, 18),
          text: headline,
          xPct: 34,
          yPct: 48,
          fontSize: 108,
          fontFamily: 'Anton',
          fontWeight: '900',
          color: '#FFFFFF',
          strokeColor: '#000000',
          strokeWidth: 10,
          bgColor: '#2563EB',
          bgOpacity: 0,
          rotateDeg: -2,
          uppercase: true,
          shadow: true,
          opacity: 1,
        },
      ]
    : [],
  groups: [],
  strokes: [],
  adjust: { ...DEFAULT_ADJUST },
  filterEffect: 'none',
  lutPreset: 'none',
  effectIntensity: 85,
  glitchPreset: 'GL1',
  colorizeColors: ['#090D16', '#2563EB', '#38BDF8'],
  notes: '',
});

const ThumbnailStudioTool: React.FC<ThumbnailStudioToolProps> = ({
  fullScreen = false,
  onBack,
  clipFilename,
  initialTime = 0,
  initialHeadline = 'I QUIT\nMY JOB',
  onSavedClipCover,
}) => {
  useEffect(() => {
    if (!fullScreen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [fullScreen]);
  const initW = clipFilename ? 1080 : 1280;
  const initH = clipFilename ? 1920 : 720;

  const [pages, setPages] = useState<PageState[]>(() => [
    createBlankPage(1, initW, initH, initialHeadline),
  ]);
  const [activePageIdx, setActivePageIdx] = useState(0);
  const [designTitle, setDesignTitle] = useState(
    clipFilename ? `${clipFilename.replace(/\.[^.]+$/, '')}_thumb` : 'tech_review_thumb_v4'
  );
  const [editingTitle, setEditingTitle] = useState(false);

  // History stack
  const [history, setHistory] = useState<StudioSnapshot[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);

  // Chrome & Rail Tabs
  const [railTab, setRailTab] = useState<StudioRailTab>('canvas');
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [canvasSubTab, setCanvasSubTab] = useState<'overview' | 'size'>('overview');
  const [overviewTab, setOverviewTab] = useState<'templates' | 'uploads' | 'gen'>('templates');
  const [imageMediaTab, setImageMediaTab] = useState<'uploads' | 'stock' | 'gen'>('uploads');
  const [bgEditorTab, setBgEditorTab] = useState<'color' | 'gradient' | 'image' | 'gen' | 'textures'>('gradient');

  // Top & Bottom Bar States
  const [zoomPct, setZoomPct] = useState(64);
  const [showGrid, setShowGrid] = useState(true);
  const [showSafeZones, setShowSafeZones] = useState(true);
  const [showDurationOverlay, setShowDurationOverlay] = useState(true);
  const [showRulers, setShowRulers] = useState(false);
  const [snappingEnabled, setSnappingEnabled] = useState(true);
  const [snapTolerance, setSnapTolerance] = useState(8);
  const [lockAspect, setLockAspect] = useState(true);
  const [defaultExportFmt, setDefaultExportFmt] = useState('auto');
  const [showRatioDropdown, setShowRatioDropdown] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);

  // Selection, Uploads Library & Grouping
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [uploadedLibrary, setUploadedLibrary] = useState<Array<{ id: string; name: string; src: string }>>([]);
  const [keepPhotoOnTpl, setKeepPhotoOnTpl] = useState(true);
  const [compareHold, setCompareHold] = useState(false);

  // Searches & Prompts
  const [tplSearch, setTplSearch] = useState('');
  const [textSearch, setTextSearch] = useState('');
  const [elemSearch, setElemSearch] = useState('');
  const [elemCat, setElemCat] = useState<(typeof ELEMENT_CATEGORIES)[number]>('All');
  const [fxSearch, setFxSearch] = useState('');
  const [layerSearch, setLayerSearch] = useState('');
  const [genPrompt, setGenPrompt] = useState('cinematic tech creator background with neon blue rim light');
  const [aiPrompt, setAiPrompt] = useState('viral tech review thumbnail with bold text and dramatic neon rim light');

  // Cutout / Draw / Inpaint Options
  const [cutoutMethod, setCutoutMethod] = useState<'auto' | 'chroma' | 'grabcut'>('auto');
  const [outlinePx, setOutlinePx] = useState(6);
  const [outlineColor, setOutlineColor] = useState('#FFFFFF');
  const [drawSubTool, setDrawSubTool] = useState<'draw' | 'retouch' | 'erase_obj'>('draw');
  const [brushColor, setBrushColor] = useState('#3B82F6');
  const [brushSize, setBrushSize] = useState(28);
  const [brushOpacity, setBrushOpacity] = useState(1);

  // Async & Status
  const [captureSec, setCaptureSec] = useState(initialTime);
  const [isBusy, setIsBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [snapGuideX, setSnapGuideX] = useState(false);
  const [snapGuideY, setSnapGuideY] = useState(false);
  const [mobilePreviewDataUrl, setMobilePreviewDataUrl] = useState('');

  // Custom Dimension Local Inputs
  const page = pages[activePageIdx] || pages[0];
  const [customWInput, setCustomWInput] = useState(page.canvasW);
  const [customHInput, setCustomHInput] = useState(page.canvasH);
  useEffect(() => {
    setCustomWInput(page.canvasW);
    setCustomHInput(page.canvasH);
  }, [page.canvasW, page.canvasH]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const objMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImgsRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const layerBoundsRef = useRef<LayerBounds[]>([]);
  const [imgTick, setImgTick] = useState(0);

  const bgPhotoInputRef = useRef<HTMLInputElement>(null);
  const fgPhotoInputRef = useRef<HTMLInputElement>(null);

  const dragStateRef = useRef<{
    kind: 'move' | 'resize' | 'rotate' | 'draw' | 'inpaint';
    targetId: string;
    corner?: string;
    startX: number;
    startY: number;
    origXPct: number;
    origYPct: number;
    origScale: number;
    origRotate: number;
    strokeId?: string;
  } | null>(null);

  // Auto-hide toast after 3.5s
  useEffect(() => {
    if (!statusMsg) return;
    const t = window.setTimeout(() => setStatusMsg(null), 3600);
    return () => window.clearTimeout(t);
  }, [statusMsg]);

  // History Stack
  const commitHistory = useCallback(
    (nextPages?: PageState[], nextIdx?: number) => {
      const snap: StudioSnapshot = JSON.parse(
        JSON.stringify({
          pages: nextPages ?? pages,
          activePageIdx: nextIdx ?? activePageIdx,
        })
      );
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIdx + 1);
        const updated = [...sliced, snap].slice(-35);
        setHistoryIdx(updated.length - 1);
        return updated;
      });
    },
    [pages, activePageIdx, historyIdx]
  );

  useEffect(() => {
    if (history.length === 0) commitHistory(pages, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx >= 0 && historyIdx < history.length - 1;

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    const idx = historyIdx - 1;
    const snap = history[idx];
    setHistoryIdx(idx);
    setPages(JSON.parse(JSON.stringify(snap.pages)));
    setActivePageIdx(snap.activePageIdx);
  }, [canUndo, historyIdx, history]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;
    const idx = historyIdx + 1;
    const snap = history[idx];
    setHistoryIdx(idx);
    setPages(JSON.parse(JSON.stringify(snap.pages)));
    setActivePageIdx(snap.activePageIdx);
  }, [canRedo, historyIdx, history]);

  const updateCurrentPage = useCallback(
    (updater: (p: PageState) => PageState, commit = false) => {
      setPages((prev) => {
        const next = prev.map((p, i) => (i === activePageIdx ? updater(p) : p));
        if (commit) commitHistory(next);
        return next;
      });
    },
    [activePageIdx, commitHistory]
  );

  const selectedLayer = page.layers.find((l) => l.id === selectedId) || null;
  const updateSelectedLayer = useCallback(
    (patch: Record<string, unknown>, commit = false) => {
      if (!selectedId || selectedId === 'bg_photo') return;
      updateCurrentPage(
        (p) => ({
          ...p,
          layers: p.layers.map((l) => (l.id === selectedId ? ({ ...l, ...patch } as ThumbLayer) : l)),
        }),
        commit
      );
    },
    [selectedId, updateCurrentPage]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))
      ) {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'Delete' && selectedId && selectedId !== 'bg_photo') {
        e.preventDefault();
        updateCurrentPage((p) => ({ ...p, layers: p.layers.filter((l) => l.id !== selectedId) }), true);
        setSelectedId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo, selectedId, updateCurrentPage]);

  const loadHtmlImage = useCallback((src: string | null) => {
    if (!src) return null;
    const cached = loadedImgsRef.current.get(src);
    if (cached && cached.complete) return cached;
    if (!cached) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => setImgTick((t) => t + 1);
      img.src = src;
      loadedImgsRef.current.set(src, img);
    }
    return null;
  }, []);

  // Main Canvas Render Effect
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = page.canvasW;
    canvas.height = page.canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    layerBoundsRef.current = renderThumbnailComposition(ctx, page, {
      loadHtmlImage,
      compareHold,
      selectedId,
      showGrid,
      showSafeZones,
      showDurationOverlay,
      snapCenterX: snapGuideX,
      snapCenterY: snapGuideY,
      objMaskCanvas: objMaskCanvasRef.current,
      showObjMask: railTab === 'draw' && drawSubTool === 'erase_obj',
    });

    if (railTab === 'ai' || showPreviewModal) {
      const off = document.createElement('canvas');
      off.width = 320;
      off.height = Math.round((320 * page.canvasH) / Math.max(1, page.canvasW));
      const octx = off.getContext('2d');
      if (octx) {
        octx.scale(off.width / page.canvasW, off.height / page.canvasH);
        renderThumbnailComposition(octx, page, {
          loadHtmlImage,
          isExport: true,
        });
        setMobilePreviewDataUrl(off.toDataURL('image/jpeg', 0.8));
      }
    }
  }, [
    page,
    compareHold,
    selectedId,
    showGrid,
    showSafeZones,
    showDurationOverlay,
    snapGuideX,
    snapGuideY,
    railTab,
    drawSubTool,
    showPreviewModal,
    imgTick,
    loadHtmlImage,
  ]);

  // Capture Clip Frame
  const handleCaptureClipFrame = useCallback(
    async (ts: number) => {
      if (!clipFilename) return;
      setIsBusy(true);
      setErrorMsg(null);
      try {
        const res = await makeAuthenticatedRequest(`${API_BASE_URL}/generate-thumbnail`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: clipFilename, timestamp: ts, headline: '' }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.thumbnail_url) throw new Error(data.error || 'Frame capture failed');
        const fullSrc = `${API_BASE_URL}${data.thumbnail_url}`;
        setUploadedLibrary((prev) => [
          { id: `lib_${Date.now()}`, name: `Frame ${ts}s`, src: fullSrc },
          ...prev.slice(0, 14),
        ]);
        updateCurrentPage(
          (p) => ({
            ...p,
            bgMode: 'photo',
            bgPhoto: { ...p.bgPhoto, src: fullSrc, xPct: 50, yPct: 50, scale: 1 },
          }),
          true
        );
        setSelectedId('bg_photo');
      } catch (e) {
        setErrorMsg(e instanceof Error ? e.message : 'Frame capture failed');
      } finally {
        setIsBusy(false);
      }
    },
    [clipFilename, updateCurrentPage]
  );

  useEffect(() => {
    if (clipFilename && !page.bgPhoto.src) {
      handleCaptureClipFrame(initialTime);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clipFilename]);

  // Upload Handlers
  const handleUploadBgPhoto = (file: File) => {
    const r = new FileReader();
    r.onload = () => {
      const dataUrl = String(r.result || '');
      setUploadedLibrary((prev) => [
        { id: `lib_${Date.now()}`, name: file.name.slice(0, 18), src: dataUrl },
        ...prev.slice(0, 14),
      ]);
      updateCurrentPage(
        (p) => ({
          ...p,
          bgMode: 'photo',
          bgPhoto: {
            ...p.bgPhoto,
            src: dataUrl,
            xPct: 50,
            yPct: 50,
            scale: 1,
            rotateDeg: 0,
            opacity: 1,
            locked: false,
            hidden: false,
          },
        }),
        true
      );
      setSelectedId('bg_photo');
      setStatusMsg('Background image uploaded — drag handles to adjust.');
    };
    r.readAsDataURL(file);
  };

  const handleUploadImageLayer = (file: File, autoCutout = false) => {
    const r = new FileReader();
    r.onload = async () => {
      let imgUrl = String(r.result || '');
      if (autoCutout) {
        setIsBusy(true);
        try {
          const fd = new FormData();
          fd.append('image', file);
          fd.append('method', cutoutMethod);
          fd.append('bg_mode', 'transparent');
          fd.append('outline_size', String(outlinePx));
          fd.append('outline_color', outlineColor);
          const resp = await makeAuthenticatedRequest(`${API_BASE_URL}/remove-background`, {
            method: 'POST',
            body: fd,
          });
          const d = await resp.json().catch(() => ({}));
          if (resp.ok && d.cutout_data_url) imgUrl = d.cutout_data_url;
        } catch {
          // Keep original upload on error
        } finally {
          setIsBusy(false);
        }
      }
      setUploadedLibrary((prev) => [
        { id: `lib_${Date.now()}`, name: file.name.slice(0, 18), src: imgUrl },
        ...prev.slice(0, 14),
      ]);
      const id = `img_${Date.now().toString(36)}`;
      const nextLayer: ThumbImageLayer = {
        id,
        kind: 'image',
        name: file.name.slice(0, 20),
        label: file.name.slice(0, 20),
        src: imgUrl,
        xPct: 68,
        yPct: 54,
        scalePct: 48,
        rotateDeg: 0,
        opacity: 1,
        isSubjectCutout: autoCutout,
      };
      updateCurrentPage((p) => ({ ...p, layers: [...p.layers, nextLayer] }), true);
      setSelectedId(id);
    };
    r.readAsDataURL(file);
  };

  // Cutout Active Layer / Photo
  const handleApplyCutoutToActive = async (invert = false) => {
    const targetSrc = selectedLayer?.kind === 'image' ? selectedLayer.src : page.bgPhoto.src;
    if (!targetSrc) {
      setErrorMsg('Upload or select an image layer first to remove background.');
      return;
    }
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const resBlob = await (await fetch(targetSrc)).blob();
      const fd = new FormData();
      fd.append('image', resBlob, 'source.png');
      fd.append('method', cutoutMethod);
      fd.append('bg_mode', 'transparent');
      fd.append('outline_size', String(outlinePx));
      fd.append('outline_color', outlineColor);
      if (invert) fd.append('tolerance', '0.32');

      const resp = await makeAuthenticatedRequest(`${API_BASE_URL}/remove-background`, {
        method: 'POST',
        body: fd,
      });
      const d = await resp.json().catch(() => ({}));
      if (!resp.ok || !d.cutout_data_url) throw new Error(d.error || 'Cutout failed');

      if (selectedLayer?.kind === 'image') {
        updateCurrentPage(
          (p) => ({
            ...p,
            layers: p.layers.map((l) =>
              l.id === selectedLayer.id && l.kind === 'image'
                ? { ...l, src: d.cutout_data_url, isSubjectCutout: true }
                : l
            ),
          }),
          true
        );
      } else {
        const newId = `cut_${Date.now().toString(36)}`;
        const cutLayer: ThumbImageLayer = {
          id: newId,
          kind: 'image',
          name: 'Subject Cutout',
          label: 'Subject Cutout',
          src: d.cutout_data_url,
          xPct: 68,
          yPct: 54,
          scalePct: 64,
          rotateDeg: 0,
          opacity: 1,
          isSubjectCutout: true,
        };
        updateCurrentPage(
          (p) => ({
            ...p,
            bgMode: p.bgMode === 'photo' ? 'gradient' : p.bgMode,
            layers: [...p.layers, cutLayer],
          }),
          true
        );
        setSelectedId(newId);
      }
      setStatusMsg('Subject cutout extracted cleanly!');
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Background removal failed');
    } finally {
      setIsBusy(false);
    }
  };

  // Offline OpenCV Pro Image Ops
  const handleRunImagePro = async (
    mode: 'super_sharp' | 'scale_2x' | 'scale_4x' | 'denoise' | 'hdr'
  ) => {
    const src = selectedLayer?.kind === 'image' ? selectedLayer.src : page.bgPhoto.src;
    if (!src) {
      setErrorMsg('Upload or capture an image first.');
      return;
    }
    setIsBusy(true);
    setErrorMsg(null);
    try {
      let dataUrl = src;
      if (!src.startsWith('data:image/')) {
        const blob = await (await fetch(src)).blob();
        dataUrl = await new Promise<string>((resolve) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result || ''));
          fr.readAsDataURL(blob);
        });
      }
      const resp = await makeAuthenticatedRequest(`${API_BASE_URL}/enhance-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image_data_url: dataUrl, mode }),
      });
      const d = await resp.json().catch(() => ({}));
      if (!resp.ok || !d.result_data_url) throw new Error(d.error || 'Enhancement failed');

      if (selectedLayer?.kind === 'image') {
        updateCurrentPage(
          (p) => ({
            ...p,
            layers: p.layers.map((l) =>
              l.id === selectedLayer.id ? { ...l, src: d.result_data_url } : l
            ),
          }),
          true
        );
      } else {
        updateCurrentPage((p) => ({ ...p, bgPhoto: { ...p.bgPhoto, src: d.result_data_url } }), true);
      }
      setStatusMsg(`Applied ${mode.replace('_', ' ').toUpperCase()} (${d.width}×${d.height})`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Enhancement failed');
    } finally {
      setIsBusy(false);
    }
  };

  // Object Inpaint
  const handleRunObjectInpaint = async () => {
    const src = page.bgPhoto.src;
    const maskCanvas = objMaskCanvasRef.current;
    if (!src || !maskCanvas) {
      setErrorMsg('Upload a background photo and paint over the object first.');
      return;
    }
    setIsBusy(true);
    try {
      let imgUrl = src;
      if (!src.startsWith('data:image/')) {
        const blob = await (await fetch(src)).blob();
        imgUrl = await new Promise<string>((resolve) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result || ''));
          fr.readAsDataURL(blob);
        });
      }
      const resp = await makeAuthenticatedRequest(`${API_BASE_URL}/inpaint-object`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_data_url: imgUrl,
          mask_data_url: maskCanvas.toDataURL('image/png'),
        }),
      });
      const d = await resp.json().catch(() => ({}));
      if (!resp.ok || !d.result_data_url) throw new Error(d.error || 'Inpaint failed');
      maskCanvas.getContext('2d')?.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
      updateCurrentPage((p) => ({ ...p, bgPhoto: { ...p.bgPhoto, src: d.result_data_url } }), true);
      setStatusMsg('Painted region removed cleanly!');
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Object removal failed');
    } finally {
      setIsBusy(false);
    }
  };

  // Pointer Canvas Interaction (Drag, 8-Handle Resize, Rotate, Freehand Draw, Inpaint)
  const toCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0, xPct: 50, yPct: 50 };
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * page.canvasW;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * page.canvasH;
    return {
      x,
      y,
      xPct: (x / page.canvasW) * 100,
      yPct: (y / page.canvasH) * 100,
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y, xPct, yPct } = toCanvasCoords(e.clientX, e.clientY);

    if (railTab === 'draw') {
      if (drawSubTool === 'erase_obj') {
        if (!objMaskCanvasRef.current) {
          const mc = document.createElement('canvas');
          mc.width = page.canvasW;
          mc.height = page.canvasH;
          objMaskCanvasRef.current = mc;
        }
        const mctx = objMaskCanvasRef.current.getContext('2d');
        if (mctx) {
          mctx.fillStyle = '#3B82F6';
          mctx.beginPath();
          mctx.arc(x, y, brushSize, 0, Math.PI * 2);
          mctx.fill();
        }
        dragStateRef.current = {
          kind: 'inpaint',
          targetId: 'bg_photo',
          startX: e.clientX,
          startY: e.clientY,
          origXPct: xPct,
          origYPct: yPct,
          origScale: 1,
          origRotate: 0,
        };
        setImgTick((t) => t + 1);
        return;
      }

      const sid = `str_${Date.now().toString(36)}`;
      const effColor = drawSubTool === 'retouch' ? 'rgba(255,255,255,0.22)' : brushColor;
      const effSoft = drawSubTool === 'retouch' ? 0.65 : 0.15;
      updateCurrentPage((p) => ({
        ...p,
        strokes: [
          ...p.strokes,
          { id: sid, points: [{ xPct, yPct }], color: effColor, size: brushSize, opacity: brushOpacity, softness: effSoft },
        ],
      }));
      dragStateRef.current = {
        kind: 'draw',
        targetId: sid,
        strokeId: sid,
        startX: e.clientX,
        startY: e.clientY,
        origXPct: xPct,
        origYPct: yPct,
        origScale: 1,
        origRotate: 0,
      };
      return;
    }

    if (selectedId) {
      const box = layerBoundsRef.current.find((b) => b.id === selectedId);
      if (box) {
        const hw = Math.min(page.canvasW * 0.96, box.w) / 2;
        const hh = Math.min(page.canvasH * 0.96, box.h) / 2;
        const rad = (-box.rotateDeg * Math.PI) / 180;
        const dx = x - box.cx;
        const dy = y - box.cy;
        const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
        const ly = dx * Math.sin(rad) + dy * Math.cos(rad);

        if (Math.hypot(lx, ly - (hh + 30)) <= 22) {
          dragStateRef.current = {
            kind: 'rotate',
            targetId: selectedId,
            startX: e.clientX,
            startY: e.clientY,
            origXPct: 0,
            origYPct: 0,
            origScale: 1,
            origRotate: box.rotateDeg,
          };
          return;
        }

        const corners: Array<[string, number, number]> = [
          ['tl', -hw, -hh],
          ['tr', hw, -hh],
          ['br', hw, hh],
          ['bl', -hw, hh],
          ['r', hw, 0],
          ['l', -hw, 0],
          ['t', 0, -hh],
          ['b', 0, hh],
        ];
        for (const [cname, hx, hy] of corners) {
          if (Math.hypot(lx - hx, ly - hy) <= 22) {
            const origScale =
              selectedId === 'bg_photo'
                ? page.bgPhoto.scale
                : (() => {
                    const lyr = page.layers.find((l) => l.id === selectedId);
                    if (!lyr) return 1;
                    return lyr.kind === 'image' ? lyr.scalePct : lyr.fontSize;
                  })();
            dragStateRef.current = {
              kind: 'resize',
              targetId: selectedId,
              corner: cname,
              startX: e.clientX,
              startY: e.clientY,
              origXPct: (box.cx / page.canvasW) * 100,
              origYPct: (box.cy / page.canvasH) * 100,
              origScale,
              origRotate: box.rotateDeg,
            };
            return;
          }
        }
      }
    }

    const hitFg = [...layerBoundsRef.current]
      .filter((b) => b.id !== 'bg_photo')
      .reverse()
      .find((b) => {
        const lyr = page.layers.find((l) => l.id === b.id);
        if (lyr?.locked || lyr?.hidden) return false;
        return Math.abs(x - b.cx) <= b.w / 2 + 12 && Math.abs(y - b.cy) <= b.h / 2 + 12;
      });

    if (hitFg) {
      const lyr = page.layers.find((l) => l.id === hitFg.id)!;
      setSelectedId(lyr.id);
      dragStateRef.current = {
        kind: 'move',
        targetId: lyr.id,
        startX: e.clientX,
        startY: e.clientY,
        origXPct: lyr.xPct,
        origYPct: lyr.yPct,
        origScale: lyr.kind === 'image' ? lyr.scalePct : lyr.fontSize,
        origRotate: lyr.rotateDeg,
      };
      return;
    }

    if (page.bgPhoto.src && !page.bgPhoto.locked && !page.bgPhoto.hidden && (page.bgMode === 'photo' || page.bgMode === 'blur')) {
      setSelectedId('bg_photo');
      dragStateRef.current = {
        kind: 'move',
        targetId: 'bg_photo',
        startX: e.clientX,
        startY: e.clientY,
        origXPct: page.bgPhoto.xPct,
        origYPct: page.bgPhoto.yPct,
        origScale: page.bgPhoto.scale,
        origRotate: page.bgPhoto.rotateDeg,
      };
    } else {
      setSelectedId(null);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = dragStateRef.current;
    if (!st || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const { x, y, xPct, yPct } = toCanvasCoords(e.clientX, e.clientY);

    if (st.kind === 'inpaint' && objMaskCanvasRef.current) {
      const mctx = objMaskCanvasRef.current.getContext('2d');
      if (mctx) {
        mctx.fillStyle = '#3B82F6';
        mctx.beginPath();
        mctx.arc(x, y, brushSize, 0, Math.PI * 2);
        mctx.fill();
        setImgTick((t) => t + 1);
      }
      return;
    }

    if (st.kind === 'draw' && st.strokeId) {
      updateCurrentPage((p) => ({
        ...p,
        strokes: p.strokes.map((sk) =>
          sk.id === st.strokeId ? { ...sk, points: [...sk.points, { xPct, yPct }] } : sk
        ),
      }));
      return;
    }

    const dxPct = ((e.clientX - st.startX) / Math.max(1, rect.width)) * 100;
    const dyPct = ((e.clientY - st.startY) / Math.max(1, rect.height)) * 100;

    if (st.kind === 'move') {
      let nx = Math.max(-20, Math.min(120, st.origXPct + dxPct));
      let ny = Math.max(-20, Math.min(120, st.origYPct + dyPct));
      let sx = false;
      let sy = false;
      if (snappingEnabled && Math.abs(nx - 50) <= snapTolerance * 0.25) {
        nx = 50;
        sx = true;
      }
      if (snappingEnabled && Math.abs(ny - 50) <= snapTolerance * 0.25) {
        ny = 50;
        sy = true;
      }
      setSnapGuideX(sx);
      setSnapGuideY(sy);

      if (st.targetId === 'bg_photo') {
        updateCurrentPage((p) => ({ ...p, bgPhoto: { ...p.bgPhoto, xPct: nx, yPct: ny } }));
      } else {
        updateCurrentPage((p) => ({
          ...p,
          layers: p.layers.map((l) => (l.id === st.targetId ? { ...l, xPct: nx, yPct: ny } : l)),
        }));
      }
    } else if (st.kind === 'resize') {
      const signX = st.corner?.includes('l') ? -1 : 1;
      const signY = st.corner?.includes('t') ? -1 : 1;
      const deltaPct = (dxPct * signX + dyPct * signY) * 0.55;
      if (st.targetId === 'bg_photo') {
        const nextScale = Math.max(0.25, Math.min(3.5, st.origScale * (1 + deltaPct / 45)));
        updateCurrentPage((p) => ({ ...p, bgPhoto: { ...p.bgPhoto, scale: Number(nextScale.toFixed(2)) } }));
      } else {
        updateCurrentPage((p) => ({
          ...p,
          layers: p.layers.map((l) => {
            if (l.id !== st.targetId) return l;
            if (l.kind === 'image') {
              return { ...l, scalePct: Math.max(8, Math.min(140, Math.round(st.origScale + deltaPct * 1.1))) };
            }
            return { ...l, fontSize: Math.max(18, Math.min(260, Math.round(st.origScale + deltaPct * 2.2))) };
          }),
        }));
      }
    } else if (st.kind === 'rotate') {
      const box = layerBoundsRef.current.find((b) => b.id === st.targetId);
      if (!box) return;
      const deg = Math.round((Math.atan2(y - box.cy, x - box.cx) * 180) / Math.PI - 90);
      if (st.targetId === 'bg_photo') {
        updateCurrentPage((p) => ({ ...p, bgPhoto: { ...p.bgPhoto, rotateDeg: deg } }));
      } else {
        updateCurrentPage((p) => ({
          ...p,
          layers: p.layers.map((l) => (l.id === st.targetId ? { ...l, rotateDeg: deg } : l)),
        }));
      }
    }
  };

  const handleCanvasPointerUp = () => {
    setSnapGuideX(false);
    setSnapGuideY(false);
    if (dragStateRef.current) {
      if (dragStateRef.current.kind !== 'inpaint') commitHistory();
      dragStateRef.current = null;
    }
  };

  // Actions
  const handleApplyTemplate = (tpl: (typeof THUMBNAIL_TEMPLATES)[number], asNewPage = false) => {
    const clonedLayers: ThumbLayer[] = tpl.layers.map((l) => ({
      ...l,
      id: `${l.id}_${Date.now().toString(36).slice(-4)}_${Math.random().toString(36).slice(2, 5)}`,
    }));

    if (asNewPage) {
      const newPage: PageState = {
        ...createBlankPage(pages.length + 1, page.canvasW, page.canvasH),
        title: tpl.name,
        bgMode: page.bgPhoto.src && keepPhotoOnTpl ? 'photo' : tpl.bgMode,
        bgColor: tpl.bgColor,
        bgColor2: tpl.bgColor2,
        bgPhoto: keepPhotoOnTpl ? { ...page.bgPhoto } : createBlankPage(1).bgPhoto,
        layers: clonedLayers,
      };
      const nextPages = [...pages, newPage];
      const nextIdx = nextPages.length - 1;
      setPages(nextPages);
      setActivePageIdx(nextIdx);
      commitHistory(nextPages, nextIdx);
      setStatusMsg(`Added "${tpl.name}" as Page ${nextPages.length}`);
      return;
    }

    updateCurrentPage((p) => {
      const keptCutouts = keepPhotoOnTpl
        ? p.layers.filter((l) => l.kind === 'image' && l.isSubjectCutout)
        : [];
      return {
        ...p,
        bgMode: p.bgPhoto.src && keepPhotoOnTpl ? p.bgMode : tpl.bgMode,
        bgColor: tpl.bgColor,
        bgColor2: tpl.bgColor2,
        layers: [...keptCutouts, ...clonedLayers],
      };
    }, true);
    setStatusMsg(`Applied "${tpl.name}"`);
  };

  const addTextLayer = (text: string, fontSize: number, fontFamily = 'Anton', stylePresetIdx?: number) => {
    const id = `txt_${Date.now().toString(36)}`;
    const st = stylePresetIdx !== undefined ? TEXT_STYLE_PRESETS[stylePresetIdx] : null;
    const next: ThumbTextLayer = {
      id,
      kind: 'text',
      name: text.slice(0, 18),
      text,
      xPct: 35,
      yPct: 48,
      fontSize,
      fontFamily: st?.fontFamily || fontFamily,
      fontWeight: '900',
      color: st?.color || '#FFFFFF',
      gradientEnabled: st?.gradientEnabled,
      gradientColor2: st?.gradientColor2,
      strokeColor: st?.strokeColor || '#000000',
      strokeWidth: st?.strokeWidth ?? 9,
      bgColor: st?.bgColor || '#2563EB',
      bgOpacity: st?.bgOpacity ?? 0,
      rotateDeg: 0,
      uppercase: true,
      shadow: st?.shadow ?? true,
      glowEnabled: st?.glowEnabled,
      glowColor: st?.glowColor,
      extrude3d: st?.extrude3d,
      opacity: 1,
    };
    updateCurrentPage((p) => ({ ...p, layers: [...p.layers, next] }), true);
    setSelectedId(id);
  };

  const addElementPreset = (el: (typeof ELEMENT_ITEMS)[number]) => {
    const id = `bdg_${Date.now().toString(36)}`;
    const next: ThumbBadgeLayer = {
      id,
      kind: 'badge',
      name: el.label,
      text: el.text,
      xPct: 50,
      yPct: 50,
      fontSize: el.shape === 'arrow' || el.shape === 'curved_arrow' || el.shape === 'sticker' ? 84 : 42,
      color: el.color,
      bgColor: el.bgColor,
      shape: el.shape,
      rotateDeg: 0,
      shadow: true,
      opacity: 1,
    };
    updateCurrentPage((p) => ({ ...p, layers: [...p.layers, next] }), true);
    setSelectedId(id);
  };

  const handleProceduralGenerate = (promptText: string) => {
    const dataUrl = generateProceduralBackdropDataUrl(promptText, page.canvasW, page.canvasH);
    if (!dataUrl) return;
    setUploadedLibrary((prev) => [
      { id: `gen_${Date.now()}`, name: 'Studio BG', src: dataUrl },
      ...prev.slice(0, 14),
    ]);
    updateCurrentPage(
      (p) => ({
        ...p,
        bgMode: 'photo',
        bgPhoto: { ...p.bgPhoto, src: dataUrl, xPct: 50, yPct: 50, scale: 1, rotateDeg: 0, opacity: 1, hidden: false },
      }),
      true
    );
    setSelectedId('bg_photo');
    setStatusMsg('Generated high-res dark studio lighting backdrop!');
  };

  const handleAlignSelected = (mode: 'left' | 'center_h' | 'right' | 'top' | 'center_v' | 'bottom') => {
    if (!selectedId || selectedId === 'bg_photo') return;
    const patch =
      mode === 'left'
        ? { xPct: 24 }
        : mode === 'center_h'
        ? { xPct: 50 }
        : mode === 'right'
        ? { xPct: 76 }
        : mode === 'top'
        ? { yPct: 22 }
        : mode === 'center_v'
        ? { yPct: 50 }
        : { yPct: 78 };
    updateSelectedLayer(patch, true);
  };

  const handleMoveLayerOrder = (id: string, dir: 'up' | 'down' | 'front' | 'back') => {
    updateCurrentPage((p) => {
      const idx = p.layers.findIndex((l) => l.id === id);
      if (idx < 0) return p;
      const arr = [...p.layers];
      const [item] = arr.splice(idx, 1);
      if (dir === 'front') arr.push(item);
      else if (dir === 'back') arr.unshift(item);
      else if (dir === 'up') arr.splice(Math.min(arr.length, idx + 1), 0, item);
      else arr.splice(Math.max(0, idx - 1), 0, item);
      return { ...p, layers: arr };
    }, true);
  };

  const handleDeleteSelected = () => {
    if (!selectedId || selectedId === 'bg_photo') return;
    updateCurrentPage((p) => ({ ...p, layers: p.layers.filter((l) => l.id !== selectedId) }), true);
    setSelectedId(null);
  };

  const handleGroupTexts = () => {
    const gid = `grp_${Date.now().toString(36)}`;
    updateCurrentPage((p) => {
      const textIds = p.layers.filter((l) => l.kind === 'text').map((l) => l.id);
      if (textIds.length === 0) return p;
      return {
        ...p,
        groups: [...p.groups.filter((g) => g.name !== 'Headline Block'), { id: gid, name: 'Headline Block' }],
        layers: p.layers.map((l) => (l.kind === 'text' ? { ...l, groupId: gid } : l)),
      };
    }, true);
    setStatusMsg('Grouped text layers into Headline Block');
  };

  const handleUngroupAll = () => {
    updateCurrentPage(
      (p) => ({
        ...p,
        groups: [],
        layers: p.layers.map((l) => ({ ...l, groupId: undefined })),
      }),
      true
    );
    setStatusMsg('Ungrouped all layers');
  };

  // High-res Render Helper for Export Modal
  const renderExportDataUrl = useCallback(
    async (
      mime: 'image/png' | 'image/jpeg' | 'image/webp',
      quality: number,
      targetW?: number,
      targetH?: number,
      transparentBg?: boolean
    ): Promise<string> => {
      const outW = targetW || page.canvasW;
      const outH = targetH || page.canvasH;
      const off = document.createElement('canvas');
      off.width = outW;
      off.height = outH;
      const ctx = off.getContext('2d');
      if (!ctx) return '';
      ctx.save();
      ctx.scale(outW / page.canvasW, outH / page.canvasH);
      renderThumbnailComposition(ctx, page, {
        loadHtmlImage,
        isExport: true,
        transparentExport: transparentBg,
      });
      ctx.restore();
      return off.toDataURL(mime, quality);
    },
    [page, loadHtmlImage]
  );

  const handleSaveToClip = async () => {
    if (!clipFilename) return;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const dataUrl = await renderExportDataUrl('image/jpeg', 0.94);
      const resp = await makeAuthenticatedRequest(`${API_BASE_URL}/save-thumbnail-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clip_filename: clipFilename, data_url: dataUrl }),
      });
      const d = await resp.json().catch(() => ({}));
      if (!resp.ok || !d.success) throw new Error(d.error || 'Failed saving cover');
      setStatusMsg('Saved as Clip Cover Thumbnail!');
      if (onSavedClipCover) onSavedClipCover(d.thumbnail_url, d.filename);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setIsBusy(false);
    }
  };

  // Analytics + Variants
  const analytics = useMemo(() => computeStudioAnalytics(page), [page]);

  const applyAiVariant = (variant: 'A' | 'B' | 'C') => {
    updateCurrentPage((p) => {
      const nextLayers = p.layers.map((l) => {
        if (l.kind === 'text') {
          if (variant === 'A') return { ...l, xPct: 30, yPct: 48, fontSize: Math.max(96, l.fontSize), color: '#FACC15' };
          if (variant === 'B') return { ...l, xPct: 70, yPct: 50, fontSize: 92, color: '#FFFFFF', bgColor: '#2563EB', bgOpacity: 0.92 };
          return { ...l, xPct: 50, yPct: 44, fontSize: 124, color: '#38BDF8', glowEnabled: true, glowColor: '#2563EB' };
        }
        if (l.kind === 'image') {
          if (variant === 'A') return { ...l, xPct: 72, scalePct: 68 };
          if (variant === 'B') return { ...l, xPct: 26, scalePct: 60 };
          return { ...l, xPct: 78, scalePct: 50 };
        }
        return l;
      });
      return { ...p, layers: nextLayers };
    }, true);
    setStatusMsg(`Applied Variant ${variant} layout`);
  };

  const handleApplyAllAiSuggestions = () => {
    updateCurrentPage((p) => {
      const hasTxt = p.layers.some((l) => l.kind === 'text');
      const nextLayers = hasTxt
        ? p.layers.map((l) =>
            l.kind === 'text'
              ? {
                  ...l,
                  xPct: p.layers.some((im) => im.kind === 'image') ? 30 : 50,
                  strokeWidth: Math.max(9, l.strokeWidth),
                  shadow: true,
                  fontSize: Math.max(96, l.fontSize),
                }
              : l
          )
        : [
            ...p.layers,
            {
              id: `txt_${Date.now().toString(36)}`,
              kind: 'text' as const,
              name: 'CTR Hook',
              text: 'WHY I LEFT\nTECH.',
              xPct: 32,
              yPct: 48,
              fontSize: 108,
              fontFamily: 'Anton',
              color: '#FACC15',
              strokeColor: '#000000',
              strokeWidth: 10,
              bgColor: '#000000',
              bgOpacity: 0,
              rotateDeg: -2,
              uppercase: true,
              shadow: true,
              opacity: 1,
            },
          ];
      return { ...p, lutPreset: 'cinematic_blue', layers: nextLayers };
    }, true);
    setStatusMsg('Applied high-CTR typography, contrast stroke & cinematic blue LUT!');
  };

  const filteredTemplates = useMemo(() => {
    const q = tplSearch.trim().toLowerCase();
    return THUMBNAIL_TEMPLATES.filter(
      (t) => !q || t.name.toLowerCase().includes(q) || t.category.toLowerCase().includes(q)
    );
  }, [tplSearch]);

  const filteredElements = useMemo(() => {
    const q = elemSearch.trim().toLowerCase();
    return ELEMENT_ITEMS.filter((el) => {
      if (elemCat !== 'All' && el.category !== elemCat) return false;
      if (!q) return true;
      return el.label.toLowerCase().includes(q) || el.category.toLowerCase().includes(q);
    });
  }, [elemSearch, elemCat]);

  const filteredLayers = useMemo(() => {
    const q = layerSearch.trim().toLowerCase();
    return [...page.layers]
      .reverse()
      .filter((l) => !q || (l.name || l.kind).toLowerCase().includes(q) || (l.kind === 'text' && l.text.toLowerCase().includes(q)));
  }, [page.layers, layerSearch]);

  const activeAspectShort = useMemo(() => {
    const match = CROP_PRESETS.find((c) => c.w === page.canvasW && c.h === page.canvasH);
    return match ? match.shortLabel : `${page.canvasW}×${page.canvasH}`;
  }, [page.canvasW, page.canvasH]);

  const firstTextLayer = (page.layers.find((l) => l.kind === 'text') as ThumbTextLayer | undefined) || null;
  const activeTextLayer =
    (selectedLayer?.kind === 'text' ? (selectedLayer as ThumbTextLayer) : firstTextLayer) || null;

  const RAIL_ITEMS: Array<{
    id: StudioRailTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'canvas', label: 'Canvas', Icon: LayoutGrid },
    { id: 'text', label: 'Text', Icon: Type },
    { id: 'image', label: 'Image', Icon: ImageIcon },
    { id: 'background', label: 'Background', Icon: Palette },
    { id: 'elements', label: 'Elements', Icon: Shapes },
    { id: 'effects', label: 'Effects', Icon: Sparkles },
    { id: 'layers', label: 'Layers', Icon: LayersIcon },
    { id: 'ai', label: 'AI Studio', Icon: Wand2 },
    { id: 'draw', label: 'Draw', Icon: Brush },
  ];

  const handleSelectRailTab = (id: StudioRailTab) => {
    if (railTab === id) {
      setDrawerOpen((o) => !o);
    } else {
      setRailTab(id);
      setDrawerOpen(true);
    }
  };

  return (
    <div
      className={
        fullScreen
          ? 'fixed inset-0 z-[55] w-screen h-screen overflow-hidden bg-[#0B0C10] text-[#F1F5F9] flex flex-col select-none'
          : 'w-full h-full overflow-hidden bg-[#0B0C10] text-[#F1F5F9] flex flex-col select-none'
      }
    >
      {/* Hidden File Inputs */}
      <input
        ref={bgPhotoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadBgPhoto(f);
          e.target.value = '';
        }}
      />
      <input
        ref={fgPhotoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadImageLayer(f, false);
          e.target.value = '';
        }}
      />

      {/* TOP OBSIDIAN BAR */}
      <header className="h-[54px] px-3.5 bg-[#0E1015] border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
        {/* Brand + Project Filename */}
        <div className="flex items-center gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="px-2.5 py-1.5 rounded-lg bg-[#161923] hover:bg-[#2563EB] border border-white/10 text-xs font-semibold text-slate-200 hover:text-white inline-flex items-center gap-1.5 transition shrink-0"
              title="Back to Tools"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Back</span>
            </button>
          )}
          <div className="flex items-center gap-2.5 shrink-0">
            <img
              src={shortloomLogo}
              alt="ShortLoom"
              className="w-10 h-10 object-contain shrink-0"
            />
            <div className="leading-tight hidden sm:block">
              <div className="text-base font-bold tracking-tight text-white">ShortLoom</div>
              <div className="text-[10px] text-slate-400">Thumbnail Studio</div>
            </div>
          </div>

          <div className="h-5 w-px bg-white/10 hidden sm:block" />

          <div className="flex items-center gap-2 min-w-0">
            {editingTitle ? (
              <input
                autoFocus
                type="text"
                value={designTitle}
                onChange={(e) => setDesignTitle(e.target.value)}
                onBlur={() => setEditingTitle(false)}
                onKeyDown={(e) => e.key === 'Enter' && setEditingTitle(false)}
                className="px-2 py-1 rounded bg-[#161922] border border-blue-500 text-xs font-mono text-white outline-none w-44"
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditingTitle(true)}
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 hover:text-white truncate max-w-[180px]"
              >
                <span className="truncate font-mono">{designTitle}</span>
                <Pencil className="w-3 h-3 text-slate-500 shrink-0" />
              </button>
            )}
            <span className="hidden md:inline-flex items-center gap-1 text-[10px] font-medium text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Saved
            </span>
          </div>
        </div>

        {/* Center Studio Controls Pill */}
        <div className="hidden lg:flex items-center gap-1.5 bg-[#141720] border border-white/[0.08] rounded-xl px-2 py-1 relative">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.07] disabled:opacity-30"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.07] disabled:opacity-30"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-white/10 mx-0.5" />

          {/* Aspect / Presets Dropdown */}
          <button
            type="button"
            onClick={() => setShowRatioDropdown((v) => !v)}
            className="px-2.5 py-1 rounded-lg hover:bg-white/[0.06] text-xs font-medium text-slate-200 flex items-center gap-1.5"
          >
            <CropIcon className="w-3.5 h-3.5 text-blue-400" />
            <span>{activeAspectShort}</span>
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>

          <div className="px-2 py-1 rounded-lg bg-[#0B0D12] border border-white/[0.07] text-[11px] font-mono text-slate-200">
            {zoomPct}%
          </div>

          <button
            type="button"
            onClick={() => setShowSafeZones((s) => !s)}
            title="Toggle Safe Zones"
            className={`p-1.5 rounded-lg transition ${
              showSafeZones ? 'bg-[#2563EB]/25 text-blue-300 border border-blue-500/40' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowGrid((g) => !g)}
            title="Toggle Rule-of-Thirds Grid"
            className={`p-1.5 rounded-lg transition ${
              showGrid ? 'bg-[#2563EB]/25 text-blue-300 border border-blue-500/40' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
          </button>

          {showRatioDropdown && (
            <div className="absolute top-11 left-12 z-40 w-72 rounded-xl bg-[#141720] border border-white/15 shadow-2xl p-2 space-y-1">
              {CROP_PRESETS.slice(0, 8).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    updateCurrentPage((p) => ({ ...p, canvasW: c.w, canvasH: c.h }), true);
                    setShowRatioDropdown(false);
                  }}
                  className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between ${
                    page.canvasW === c.w && page.canvasH === c.h
                      ? 'bg-[#2563EB]/25 text-blue-300'
                      : 'text-slate-300 hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="truncate">{c.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowPreviewModal(true)}
            className="px-3 py-1.5 rounded-lg bg-[#161923] hover:bg-[#1E2331] border border-white/10 text-xs font-medium text-slate-200 hidden sm:inline-flex items-center gap-1.5 transition"
          >
            <Play className="w-3.5 h-3.5 text-blue-400" />
            <span>Preview</span>
          </button>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(`${designTitle} (${page.canvasW}x${page.canvasH})`);
              setStatusMsg('Copied project summary to clipboard');
            }}
            className="px-3 py-1.5 rounded-lg bg-[#161923] hover:bg-[#1E2331] border border-white/10 text-xs font-medium text-slate-200 hidden md:inline-flex items-center gap-1.5 transition"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share</span>
          </button>
          {clipFilename && (
            <button
              type="button"
              onClick={handleSaveToClip}
              disabled={isBusy}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition disabled:opacity-50"
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Save Cover</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="px-4 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-bold text-white shadow-lg shadow-blue-600/30 inline-flex items-center gap-1.5 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>
        </div>
      </header>

      {/* Alerts / Busy Toast */}
      {(errorMsg || statusMsg) && (
        <div
          className={`px-4 py-2 text-xs flex items-center justify-between border-b ${
            errorMsg
              ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
              : 'bg-blue-600/15 border-blue-500/30 text-blue-300'
          }`}
        >
          <span className="flex items-center gap-2">
            {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {errorMsg || statusMsg}
          </span>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setStatusMsg(null);
            }}
            className="underline text-[11px]"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* MAIN 4-PANE STUDIO WORKSPACE */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* 1. LEFT VERTICAL TOOL RAIL */}
        <aside className="w-[68px] shrink-0 bg-[#0B0C10] border-r border-white/[0.08] py-2 px-1.5 flex flex-col items-center gap-1 overflow-y-auto">
          {RAIL_ITEMS.map(({ id, label, Icon }) => {
            const active = railTab === id && drawerOpen;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectRailTab(id)}
                className={`w-full py-2 px-1 rounded-xl flex flex-col items-center gap-1 text-[10px] font-medium transition ${
                  active
                    ? 'bg-[#2563EB] text-white shadow-md shadow-blue-600/30'
                    : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate w-full text-center leading-tight">{label}</span>
              </button>
            );
          })}
        </aside>

        {/* 2. EXPANDABLE CONTEXT TOOL DRAWER */}
        {drawerOpen && (
          <aside className="w-[300px] shrink-0 bg-[#12141B] border-r border-white/[0.08] flex flex-col overflow-hidden">
            {/* Drawer Header */}
            <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
              <div className="text-xs font-semibold text-white">
                {railTab === 'canvas' && (canvasSubTab === 'overview' ? 'Studio Overview' : 'Canvas & Size')}
                {railTab === 'text' && 'Text Overlay'}
                {railTab === 'image' && 'Image & Media'}
                {railTab === 'background' && 'Background'}
                {railTab === 'elements' && 'Elements & Shapes'}
                {railTab === 'effects' && 'Effects & Filters'}
                {railTab === 'layers' && `Layers (${page.layers.length})`}
                {railTab === 'ai' && 'AI Studio'}
                {railTab === 'draw' && 'Brush & Inpaint'}
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Drawer Scroll Body */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
              {/* ARTBOARD 1 & 4: CANVAS */}
              {railTab === 'canvas' && (
                <>
                  <div className="grid grid-cols-2 p-1 rounded-lg bg-[#0A0C10] border border-white/[0.07] text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setCanvasSubTab('overview')}
                      className={`py-1.5 rounded-md transition ${
                        canvasSubTab === 'overview' ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Quick Start
                    </button>
                    <button
                      type="button"
                      onClick={() => setCanvasSubTab('size')}
                      className={`py-1.5 rounded-md transition ${
                        canvasSubTab === 'size' ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Size &amp; Guides
                    </button>
                  </div>

                  {canvasSubTab === 'overview' ? (
                    <>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={tplSearch}
                          onChange={(e) => setTplSearch(e.target.value)}
                          placeholder="Search assets & templates..."
                          className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#0A0C10] border border-white/10 text-xs text-white outline-none focus:border-blue-500"
                        />
                      </div>

                      <div className="grid grid-cols-3 border-b border-white/[0.08] text-[11px] font-semibold">
                        {(
                          [
                            { id: 'templates', label: 'Templates' },
                            { id: 'uploads', label: 'Uploads' },
                            { id: 'gen', label: 'Studio Gen' },
                          ] as const
                        ).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setOverviewTab(t.id)}
                            className={`pb-2 border-b-2 transition ${
                              overviewTab === t.id
                                ? 'border-[#3B82F6] text-white'
                                : 'border-transparent text-slate-400 hover:text-white'
                            }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>

                      {overviewTab === 'templates' && (
                        <div className="space-y-3">
                          <label className="flex items-center justify-between text-[11px] text-slate-300 bg-[#0A0C10] px-2.5 py-2 rounded-lg border border-white/[0.07]">
                            <span>Preserve photo when switching</span>
                            <input
                              type="checkbox"
                              checked={keepPhotoOnTpl}
                              onChange={(e) => setKeepPhotoOnTpl(e.target.checked)}
                              className="accent-[#2563EB]"
                            />
                          </label>
                          <div className="text-[11px] font-semibold text-slate-300">Quick Templates</div>
                          <div className="grid grid-cols-2 gap-2">
                            {filteredTemplates.map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => handleApplyTemplate(t, false)}
                                className="group rounded-lg overflow-hidden border border-white/10 hover:border-blue-500 bg-[#0A0C10] text-left transition"
                              >
                                <img
                                  src={buildTemplatePreviewSvg(t)}
                                  alt={t.name}
                                  className="w-full h-16 object-cover group-hover:scale-105 transition-transform"
                                />
                                <div className="p-1.5">
                                  <div className="text-[10px] font-semibold text-white truncate">{t.name}</div>
                                  <div className="text-[9px] text-slate-400">{t.category}</div>
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {overviewTab === 'uploads' && (
                        <div className="space-y-3">
                          <button
                            type="button"
                            onClick={() => bgPhotoInputRef.current?.click()}
                            className="w-full py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-bold text-white flex items-center justify-center gap-2"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>Upload Photo</span>
                          </button>
                          <div className="grid grid-cols-3 gap-2">
                            {uploadedLibrary.map((u) => (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() => {
                                  updateCurrentPage(
                                    (p) => ({
                                      ...p,
                                      bgMode: 'photo',
                                      bgPhoto: { ...p.bgPhoto, src: u.src, xPct: 50, yPct: 50, scale: 1 },
                                    }),
                                    true
                                  );
                                  setSelectedId('bg_photo');
                                }}
                                className="rounded-lg overflow-hidden border border-white/10 hover:border-blue-500 aspect-square bg-black"
                              >
                                <img src={u.src} alt={u.name} className="w-full h-full object-cover" />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {overviewTab === 'gen' && (
                        <div className="space-y-2.5">
                          <div className="text-[11px] font-semibold text-slate-300">Studio Backdrop Prompt</div>
                          <textarea
                            rows={3}
                            value={genPrompt}
                            onChange={(e) => setGenPrompt(e.target.value)}
                            className="w-full p-2.5 rounded-lg bg-[#0A0C10] border border-white/10 text-xs text-white outline-none focus:border-blue-500"
                          />
                          <button
                            type="button"
                            onClick={() => handleProceduralGenerate(genPrompt)}
                            className="w-full py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-bold text-white"
                          >
                            Generate Studio BG
                          </button>
                        </div>
                      )}

                      {/* Persistent bottom Generator box from Artboard #1 */}
                      {overviewTab === 'templates' && (
                        <div className="pt-3 border-t border-white/[0.08] space-y-2">
                          <div className="text-[11px] font-semibold text-slate-300">Studio Backdrop Generator</div>
                          <textarea
                            rows={2}
                            value={genPrompt}
                            onChange={(e) => setGenPrompt(e.target.value)}
                            className="w-full p-2 rounded-lg bg-[#0A0C10] border border-white/10 text-[11px] text-slate-200 outline-none focus:border-blue-500"
                          />
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleProceduralGenerate(genPrompt)}
                              className="px-3.5 py-1.5 rounded-lg bg-[#1E2332] hover:bg-[#2563EB] border border-white/10 text-[11px] font-semibold text-white transition"
                            >
                              Generate
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    /* ARTBOARD 4: SIZE & GUIDES */
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-slate-300">Presets</div>
                        <div className="space-y-1.5">
                          {CROP_PRESETS.slice(0, 5).map((cp) => {
                            const isSel = page.canvasW === cp.w && page.canvasH === cp.h;
                            return (
                              <button
                                key={cp.id}
                                type="button"
                                onClick={() =>
                                  updateCurrentPage((p) => ({ ...p, canvasW: cp.w, canvasH: cp.h }), true)
                                }
                                className={`w-full px-3 py-2 rounded-lg border text-left text-[11px] flex items-center justify-between transition ${
                                  isSel
                                    ? 'bg-[#2563EB]/20 border-[#3B82F6] text-blue-200 font-semibold'
                                    : 'bg-[#0A0C10] border-white/10 text-slate-300 hover:border-white/25'
                                }`}
                              >
                                <span className="truncate">{cp.label}</span>
                                {isSel && <Check className="w-3.5 h-3.5 text-blue-400 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="text-[11px] font-semibold text-slate-300">Custom Dimensions</div>
                        <div className="flex items-center gap-2">
                          <div className="flex-1">
                            <div className="text-[10px] text-slate-500 mb-0.5">Width</div>
                            <input
                              type="number"
                              value={customWInput}
                              onChange={(e) => {
                                const w = Math.max(320, Number(e.target.value) || 1280);
                                setCustomWInput(w);
                                if (lockAspect) {
                                  const h = Math.round((w * page.canvasH) / Math.max(1, page.canvasW));
                                  setCustomHInput(h);
                                }
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0A0C10] border border-white/10 text-xs font-mono text-white"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => setLockAspect((v) => !v)}
                            title="Lock Aspect Ratio"
                            className={`mt-4 p-1.5 rounded-lg border ${
                              lockAspect
                                ? 'bg-[#2563EB]/20 border-blue-500 text-blue-300'
                                : 'bg-[#0A0C10] border-white/10 text-slate-400'
                            }`}
                          >
                            <Link2 className="w-3.5 h-3.5" />
                          </button>
                          <div className="flex-1">
                            <div className="text-[10px] text-slate-500 mb-0.5">Height</div>
                            <input
                              type="number"
                              value={customHInput}
                              onChange={(e) => setCustomHInput(Math.max(320, Number(e.target.value) || 720))}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0A0C10] border border-white/10 text-xs font-mono text-white"
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateCurrentPage(
                              (p) => ({ ...p, canvasW: customWInput, canvasH: customHInput }),
                              true
                            )
                          }
                          className="w-full py-1.5 rounded-lg bg-[#1A1E2B] hover:bg-[#2563EB] border border-white/10 text-[11px] font-semibold text-white transition"
                        >
                          Apply Dimensions
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-slate-300">Aspect Ratio</div>
                        <div className="grid grid-cols-4 gap-1.5">
                          {[
                            { label: '16:9', w: 1280, h: 720 },
                            { label: '9:16', w: 1080, h: 1920 },
                            { label: '1:1', w: 1080, h: 1080 },
                            { label: '4:5', w: 1080, h: 1350 },
                          ].map((ar) => (
                            <button
                              key={ar.label}
                              type="button"
                              onClick={() =>
                                updateCurrentPage((p) => ({ ...p, canvasW: ar.w, canvasH: ar.h }), true)
                              }
                              className={`py-1.5 rounded-lg text-[11px] font-semibold border ${
                                page.canvasW === ar.w && page.canvasH === ar.h
                                  ? 'bg-[#2563EB]/25 border-blue-500 text-blue-200'
                                  : 'bg-[#0A0C10] border-white/10 text-slate-400 hover:text-white'
                              }`}
                            >
                              {ar.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                        <div className="text-[11px] font-semibold text-slate-300">Canvas Background</div>
                        <div className="flex items-center gap-1.5">
                          {['#090D16', '#000000', '#2563EB', '#38BDF8', '#FFFFFF'].map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() =>
                                updateCurrentPage((p) => ({ ...p, bgMode: 'solid', bgColor: c }), true)
                              }
                              style={{ backgroundColor: c }}
                              className={`w-6 h-6 rounded-md border ${
                                page.bgMode === 'solid' && page.bgColor === c
                                  ? 'border-blue-400 ring-1 ring-blue-400'
                                  : 'border-white/20'
                              }`}
                            />
                          ))}
                          <input
                            type="color"
                            value={page.bgColor}
                            onChange={(e) =>
                              updateCurrentPage((p) => ({ ...p, bgMode: 'solid', bgColor: e.target.value }))
                            }
                            className="w-7 h-6 rounded bg-transparent cursor-pointer"
                            title="Custom Canvas Fill"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateCurrentPage(
                              (p) => ({
                                ...p,
                                bgMode: p.bgMode === 'transparent' ? 'gradient' : 'transparent',
                              }),
                              true
                            )
                          }
                          className="w-full flex items-center justify-between text-xs text-slate-300 py-1"
                        >
                          <span>Transparent</span>
                          <span
                            className={`w-8 h-4 rounded-full p-0.5 flex items-center transition ${
                              page.bgMode === 'transparent'
                                ? 'bg-[#2563EB] justify-end'
                                : 'bg-[#232632] justify-start'
                            }`}
                          >
                            <span className="w-3 h-3 rounded-full bg-white" />
                          </span>
                        </button>
                      </div>

                      <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                        <div className="text-[11px] font-semibold text-slate-300">Guides &amp; Safe Area</div>
                        {(
                          [
                            { label: 'YouTube Duration Overlay', checked: showDurationOverlay, set: setShowDurationOverlay },
                            { label: 'Rule of Thirds Grid', checked: showGrid, set: setShowGrid },
                            { label: 'Center Snap Lines', checked: snappingEnabled, set: setSnappingEnabled },
                            { label: 'Rulers', checked: showRulers, set: setShowRulers },
                          ] as const
                        ).map((sw) => (
                          <button
                            key={sw.label}
                            type="button"
                            onClick={() => sw.set(!sw.checked)}
                            className="w-full flex items-center justify-between text-xs text-slate-300 py-1"
                          >
                            <span>{sw.label}</span>
                            <span
                              className={`w-8 h-4 rounded-full p-0.5 flex items-center transition ${
                                sw.checked ? 'bg-[#2563EB] justify-end' : 'bg-[#232632] justify-start'
                              }`}
                            >
                              <span className="w-3 h-3 rounded-full bg-white" />
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* ARTBOARD 2: TEXT OVERLAY */}
              {railTab === 'text' && (
                <div className="space-y-4">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={textSearch}
                      onChange={(e) => setTextSearch(e.target.value)}
                      placeholder="Search fonts & styles..."
                      className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#0A0C10] border border-white/10 text-xs text-white outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => addTextLayer('I QUIT MY JOB', 112, 'Anton')}
                      className="w-full py-2.5 rounded-lg bg-[#1C202B] hover:bg-[#2563EB] border border-white/10 text-xs font-bold text-white transition"
                    >
                      + Add Heading
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => addTextLayer('HONEST REVIEW', 62, 'Montserrat')}
                        className="py-2 rounded-lg bg-[#0A0C10] hover:bg-[#191D29] border border-white/10 text-[11px] font-semibold text-slate-200"
                      >
                        + Subheading
                      </button>
                      <button
                        type="button"
                        onClick={() => addTextLayer('2026 Full Guide', 42, 'Plus Jakarta Sans')}
                        className="py-2 rounded-lg bg-[#0A0C10] hover:bg-[#191D29] border border-white/10 text-[11px] font-medium text-slate-300"
                      >
                        + Body Text
                      </button>
                    </div>
                  </div>

                  {/* Visual Font Library A-Z */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-400">Font Library (A–Z)</div>
                    <div className="rounded-xl bg-[#0A0C10] border border-white/10 overflow-hidden divide-y divide-white/[0.06] max-h-48 overflow-y-auto">
                      {STUDIO_FONT_LIBRARY.filter(
                        (f) => !textSearch.trim() || f.label.toLowerCase().includes(textSearch.toLowerCase())
                      ).map((f) => {
                        const isCur = activeTextLayer?.fontFamily === f.name;
                        return (
                          <button
                            key={f.name}
                            type="button"
                            onClick={() => {
                              if (!activeTextLayer) {
                                addTextLayer('VIRAL HOOK', 102, f.name);
                              } else {
                                updateCurrentPage(
                                  (p) => ({
                                    ...p,
                                    layers: p.layers.map((l) =>
                                      l.id === activeTextLayer.id ? { ...l, fontFamily: f.name } : l
                                    ),
                                  }),
                                  true
                                );
                              }
                            }}
                            style={{ fontFamily: `"${f.name}", sans-serif` }}
                            className={`w-full px-3 py-2 text-left text-sm transition flex items-center justify-between ${
                              isCur ? 'bg-[#2563EB]/20 text-blue-300' : 'text-slate-200 hover:bg-white/[0.05]'
                            }`}
                          >
                            <span>{f.preview}</span>
                            {isCur && <Check className="w-3.5 h-3.5 text-blue-400" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Visual 2x2 Text Presets */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-400">Text Presets</div>
                    <div className="grid grid-cols-2 gap-2">
                      {TEXT_STYLE_PRESETS.map((pr, idx) => (
                        <button
                          key={pr.id}
                          type="button"
                          onClick={() => addTextLayer(pr.label, 96, pr.fontFamily, idx)}
                          className="h-14 rounded-xl bg-[#0A0C10] border border-white/10 hover:border-blue-500 flex items-center justify-center px-2 transition"
                        >
                          <span
                            style={{
                              fontFamily: `"${pr.fontFamily}", sans-serif`,
                              color: pr.id === 'clean_pill' ? '#0F172A' : pr.color,
                              backgroundColor: pr.id === 'clean_pill' ? '#FFFFFF' : 'transparent',
                              padding: pr.id === 'clean_pill' ? '2px 8px' : undefined,
                              borderRadius: pr.id === 'clean_pill' ? '6px' : undefined,
                              textShadow: pr.glowEnabled ? '0 0 12px #3B82F6' : '0 2px 6px rgba(0,0,0,0.8)',
                            }}
                            className="text-xs font-black tracking-tight"
                          >
                            {pr.label}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Spacing, Transform & Curved Text */}
                  {activeTextLayer && (
                    <div className="pt-2 border-t border-white/[0.08] space-y-3">
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-400">Letter Spacing</span>
                          <span className="font-mono text-white">{activeTextLayer.letterSpacing ?? 0}px</span>
                        </div>
                        <input
                          type="range"
                          min={-4}
                          max={24}
                          value={activeTextLayer.letterSpacing ?? 0}
                          onChange={(e) =>
                            updateCurrentPage((p) => ({
                              ...p,
                              layers: p.layers.map((l) =>
                                l.id === activeTextLayer.id ? { ...l, letterSpacing: Number(e.target.value) } : l
                              ),
                            }))
                          }
                          className="w-full h-1.5 rounded-lg bg-[#0A0C10] appearance-none accent-[#3B82F6]"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-400">Line Height</span>
                          <span className="font-mono text-white">
                            {(activeTextLayer.lineHeight ?? 1.08).toFixed(2)}x
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.8}
                          max={1.8}
                          step={0.05}
                          value={activeTextLayer.lineHeight ?? 1.08}
                          onChange={(e) =>
                            updateCurrentPage((p) => ({
                              ...p,
                              layers: p.layers.map((l) =>
                                l.id === activeTextLayer.id ? { ...l, lineHeight: Number(e.target.value) } : l
                              ),
                            }))
                          }
                          className="w-full h-1.5 rounded-lg bg-[#0A0C10] appearance-none accent-[#3B82F6]"
                        />
                      </div>

                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">Text Transform</span>
                        <div className="inline-flex gap-1">
                          {(
                            [
                              { id: 'uppercase', label: 'AA' },
                              { id: 'lowercase', label: 'aa' },
                              { id: 'capitalize', label: 'Aa' },
                            ] as const
                          ).map((tr) => (
                            <button
                              key={tr.id}
                              type="button"
                              onClick={() =>
                                updateCurrentPage(
                                  (p) => ({
                                    ...p,
                                    layers: p.layers.map((l) =>
                                      l.id === activeTextLayer.id
                                        ? { ...l, textTransform: tr.id, uppercase: tr.id === 'uppercase' }
                                        : l
                                    ),
                                  }),
                                  true
                                )
                              }
                              className={`px-2 py-1 rounded border text-[11px] font-bold ${
                                (activeTextLayer.textTransform || (activeTextLayer.uppercase ? 'uppercase' : 'none')) ===
                                tr.id
                                  ? 'bg-[#2563EB] border-blue-500 text-white'
                                  : 'bg-[#0A0C10] border-white/10 text-slate-400'
                              }`}
                            >
                              {tr.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-400">Curved Text</span>
                          <span className="font-mono text-white">
                            {activeTextLayer.curvePct ? `${activeTextLayer.curvePct}%` : '0% / Off'}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-80}
                          max={80}
                          value={activeTextLayer.curvePct ?? 0}
                          onChange={(e) =>
                            updateCurrentPage((p) => ({
                              ...p,
                              layers: p.layers.map((l) =>
                                l.id === activeTextLayer.id ? { ...l, curvePct: Number(e.target.value) } : l
                              ),
                            }))
                          }
                          className="w-full h-1.5 rounded-lg bg-[#0A0C10] appearance-none accent-[#3B82F6]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ARTBOARD 3: IMAGE & MEDIA */}
              {railTab === 'image' && (
                <div className="space-y-4">
                  <div
                    onClick={() => fgPhotoInputRef.current?.click()}
                    className="rounded-xl border-2 border-dashed border-white/15 hover:border-blue-500/70 bg-[#0A0C10] p-4 text-center cursor-pointer transition"
                  >
                    <Upload className="w-5 h-5 text-blue-400 mx-auto mb-1.5" />
                    <div className="text-xs font-semibold text-white">Upload Subject / Image Layer</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">Click to browse PNG, JPG, WEBP</div>
                  </div>

                  {clipFilename && (
                    <div className="p-2.5 rounded-xl bg-[#0A0C10] border border-white/10 space-y-2">
                      <div className="text-[11px] font-semibold text-blue-300 flex items-center gap-1.5">
                        <Camera className="w-3.5 h-3.5" /> Capture Clip Frame
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          value={captureSec}
                          onChange={(e) => setCaptureSec(Number(e.target.value))}
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#151822] border border-white/10 text-xs font-mono text-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleCaptureClipFrame(captureSec)}
                          disabled={isBusy}
                          className="px-3 py-1.5 rounded-lg bg-[#2563EB] text-[11px] font-bold text-white"
                        >
                          Grab
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Tabs: Uploads | Stock | Local Gen */}
                  <div className="grid grid-cols-3 border-b border-white/[0.08] text-[11px] font-semibold">
                    {(
                      [
                        { id: 'uploads', label: 'Uploads' },
                        { id: 'stock', label: 'Stock' },
                        { id: 'gen', label: 'Studio Gen' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setImageMediaTab(t.id)}
                        className={`pb-2 border-b-2 ${
                          imageMediaTab === t.id ? 'border-[#3B82F6] text-white' : 'border-transparent text-slate-400'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {imageMediaTab === 'uploads' && (
                    <div className="grid grid-cols-3 gap-2">
                      {uploadedLibrary.length === 0 ? (
                        <div className="col-span-3 text-[11px] text-slate-500 py-3 text-center">
                          Uploaded photos &amp; captured frames appear here.
                        </div>
                      ) : (
                        uploadedLibrary.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => {
                              const lid = `img_${Date.now().toString(36)}`;
                              updateCurrentPage(
                                (p) => ({
                                  ...p,
                                  layers: [
                                    ...p.layers,
                                    {
                                      id: lid,
                                      kind: 'image',
                                      name: u.name,
                                      label: u.name,
                                      src: u.src,
                                      xPct: 68,
                                      yPct: 54,
                                      scalePct: 52,
                                      rotateDeg: 0,
                                      opacity: 1,
                                    },
                                  ],
                                }),
                                true
                              );
                              setSelectedId(lid);
                            }}
                            className="rounded-lg overflow-hidden border border-white/10 hover:border-blue-500 aspect-square bg-black"
                          >
                            <img src={u.src} alt={u.name} className="w-full h-full object-cover" />
                          </button>
                        ))
                      )}
                    </div>
                  )}

                  {imageMediaTab === 'stock' && (
                    <div className="grid grid-cols-2 gap-2">
                      {STOCK_BACKDROPS.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() =>
                            updateCurrentPage(
                              (p) => ({
                                ...p,
                                bgMode: 'gradient',
                                bgColor: st.c1,
                                bgColor2: st.c2,
                                bgTexture: st.texture,
                              }),
                              true
                            )
                          }
                          className="rounded-lg overflow-hidden border border-white/10 hover:border-blue-500 bg-[#0A0C10] text-left"
                        >
                          <img src={drawPreviewStockThumb(st.c1, st.c2)} alt={st.label} className="w-full h-14 object-cover" />
                          <div className="px-2 py-1 text-[10px] text-slate-200 truncate">{st.label}</div>
                        </button>
                      ))}
                    </div>
                  )}

                  {imageMediaTab === 'gen' && (
                    <div className="space-y-2">
                      <textarea
                        rows={2}
                        value={genPrompt}
                        onChange={(e) => setGenPrompt(e.target.value)}
                        className="w-full p-2.5 rounded-lg bg-[#0A0C10] border border-white/10 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleProceduralGenerate(genPrompt)}
                        className="w-full py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-bold text-white"
                      >
                        Generate Backdrop
                      </button>
                    </div>
                  )}

                  {/* Quick Actions */}
                  <div className="pt-2 border-t border-white/[0.08] space-y-2">
                    <div className="text-[11px] font-semibold text-slate-400">Quick Actions</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleApplyCutoutToActive(false)}
                        className="py-2 px-2 rounded-lg bg-[#0A0C10] hover:bg-blue-600/20 border border-white/10 text-[11px] font-medium text-slate-200 flex items-center gap-1.5"
                      >
                        <Scissors className="w-3.5 h-3.5 text-blue-400" />
                        <span>Remove BG</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRailTab('canvas');
                          setCanvasSubTab('size');
                        }}
                        className="py-2 px-2 rounded-lg bg-[#0A0C10] hover:bg-blue-600/20 border border-white/10 text-[11px] font-medium text-slate-200 flex items-center gap-1.5"
                      >
                        <CropIcon className="w-3.5 h-3.5 text-blue-400" />
                        <span>Crop &amp; Size</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fgPhotoInputRef.current?.click()}
                        className="py-2 px-2 rounded-lg bg-[#0A0C10] hover:bg-blue-600/20 border border-white/10 text-[11px] font-medium text-slate-200 flex items-center gap-1.5"
                      >
                        <Upload className="w-3.5 h-3.5 text-slate-400" />
                        <span>Replace</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedLayer?.kind !== 'image') return;
                          const order: Array<'none' | 'circle' | 'rounded' | 'square' | 'triangle' | 'star'> = [
                            'none',
                            'circle',
                            'rounded',
                            'square',
                            'triangle',
                            'star',
                          ];
                          const nextShape = order[(order.indexOf(selectedLayer.maskShape || 'none') + 1) % order.length];
                          updateSelectedLayer({ maskShape: nextShape }, true);
                          setStatusMsg(`Mask shape: ${nextShape}`);
                        }}
                        className="py-2 px-2 rounded-lg bg-[#0A0C10] hover:bg-blue-600/20 border border-white/10 text-[11px] font-medium text-slate-200 flex items-center gap-1.5"
                      >
                        <Shapes className="w-3.5 h-3.5 text-blue-400" />
                        <span>Cycle Mask</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1 text-[10px] text-slate-400">
                      <select
                        value={cutoutMethod}
                        onChange={(e) => setCutoutMethod(e.target.value as 'auto' | 'chroma' | 'grabcut')}
                        className="bg-[#0A0C10] border border-white/10 rounded px-2 py-1 text-slate-200"
                      >
                        <option value="auto">AI Cutout (Auto)</option>
                        <option value="chroma">Green Chroma</option>
                        <option value="grabcut">GrabCut</option>
                      </select>
                      <div className="flex items-center gap-1 bg-[#0A0C10] border border-white/10 rounded px-2 py-1">
                        <span>Stroke</span>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={outlinePx}
                          onChange={(e) => setOutlinePx(Number(e.target.value))}
                          className="w-10 bg-transparent text-white font-mono text-right outline-none"
                        />
                        <input
                          type="color"
                          value={outlineColor}
                          onChange={(e) => setOutlineColor(e.target.value)}
                          className="w-4 h-4 bg-transparent cursor-pointer"
                        />
                      </div>
                    </div>

                    {/* Flip / Rotate */}
                    <div className="grid grid-cols-4 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedLayer?.kind === 'image') updateSelectedLayer({ flipH: !selectedLayer.flipH }, true);
                          else updateCurrentPage((p) => ({ ...p, bgPhoto: { ...p.bgPhoto, flipH: !p.bgPhoto.flipH } }), true);
                        }}
                        className="py-1.5 rounded bg-[#0A0C10] border border-white/10 flex justify-center text-slate-300 hover:text-white"
                        title="Flip Horizontal"
                      >
                        <FlipHorizontal className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedLayer?.kind === 'image') updateSelectedLayer({ flipV: !selectedLayer.flipV }, true);
                          else updateCurrentPage((p) => ({ ...p, bgPhoto: { ...p.bgPhoto, flipV: !p.bgPhoto.flipV } }), true);
                        }}
                        className="py-1.5 rounded bg-[#0A0C10] border border-white/10 flex justify-center text-slate-300 hover:text-white"
                        title="Flip Vertical"
                      >
                        <FlipVertical className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedLayer?.kind === 'image') updateSelectedLayer({ rotateDeg: selectedLayer.rotateDeg - 90 }, true);
                          else updateCurrentPage((p) => ({ ...p, bgPhoto: { ...p.bgPhoto, rotateDeg: p.bgPhoto.rotateDeg - 90 } }), true);
                        }}
                        className="py-1.5 rounded bg-[#0A0C10] border border-white/10 flex justify-center text-slate-300 hover:text-white"
                        title="Rotate -90°"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedLayer?.kind === 'image') updateSelectedLayer({ rotateDeg: selectedLayer.rotateDeg + 90 }, true);
                          else updateCurrentPage((p) => ({ ...p, bgPhoto: { ...p.bgPhoto, rotateDeg: p.bgPhoto.rotateDeg + 90 } }), true);
                        }}
                        className="py-1.5 rounded bg-[#0A0C10] border border-white/10 flex justify-center text-slate-300 hover:text-white"
                        title="Rotate +90°"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ARTBOARD 5: BACKGROUND EDITOR */}
              {railTab === 'background' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-5 border-b border-white/[0.08] text-[10px] font-semibold">
                    {(
                      [
                        { id: 'color', label: 'Color' },
                        { id: 'gradient', label: 'Gradient' },
                        { id: 'image', label: 'Image' },
                        { id: 'gen', label: 'Gen' },
                        { id: 'textures', label: 'Textures' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setBgEditorTab(t.id)}
                        className={`pb-2 border-b-2 ${
                          bgEditorTab === t.id ? 'border-[#3B82F6] text-white' : 'border-transparent text-slate-400'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {/* Solid Colors */}
                  {(bgEditorTab === 'color' || bgEditorTab === 'gradient') && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold text-slate-400">Solid Colors</div>
                      <div className="grid grid-cols-6 gap-1.5">
                        {['#090D16', '#0F172A', '#1E3A8A', '#2563EB', '#0EA5E9', '#38BDF8', '#111827', '#1E1B4B', '#042F2E', '#FACC15', '#FFFFFF', '#000000'].map(
                          (col) => (
                            <button
                              key={col}
                              type="button"
                              onClick={() =>
                                updateCurrentPage(
                                  (p) => ({
                                    ...p,
                                    bgMode: bgEditorTab === 'color' ? 'solid' : 'gradient',
                                    bgColor: col,
                                  }),
                                  true
                                )
                              }
                              style={{ backgroundColor: col }}
                              className="h-7 rounded-md border border-white/20 hover:scale-105 transition"
                            />
                          )
                        )}
                      </div>
                    </div>
                  )}

                  {/* Gradient Builder */}
                  {bgEditorTab === 'gradient' && (
                    <div className="space-y-2.5 pt-1">
                      <div className="text-[11px] font-semibold text-slate-400">Gradient Builder</div>
                      <div
                        className="h-8 rounded-lg border border-white/15"
                        style={{
                          background: `linear-gradient(${page.bgGradientAngle}deg, ${page.bgColor}, ${page.bgColor2})`,
                        }}
                      />
                      <div className="grid grid-cols-3 gap-2 text-[10px]">
                        <label className="flex items-center justify-between px-2 py-1 rounded bg-[#0A0C10] border border-white/10">
                          <span>Start</span>
                          <input
                            type="color"
                            value={page.bgColor}
                            onChange={(e) =>
                              updateCurrentPage((p) => ({ ...p, bgMode: 'gradient', bgColor: e.target.value }))
                            }
                            className="w-4 h-4 bg-transparent cursor-pointer"
                          />
                        </label>
                        <label className="flex items-center justify-between px-2 py-1 rounded bg-[#0A0C10] border border-white/10">
                          <span>End</span>
                          <input
                            type="color"
                            value={page.bgColor2}
                            onChange={(e) =>
                              updateCurrentPage((p) => ({ ...p, bgMode: 'gradient', bgColor2: e.target.value }))
                            }
                            className="w-4 h-4 bg-transparent cursor-pointer"
                          />
                        </label>
                        <div className="flex items-center justify-between px-2 py-1 rounded bg-[#0A0C10] border border-white/10 font-mono">
                          <span>{page.bgGradientAngle}°</span>
                          <button
                            type="button"
                            onClick={() =>
                              updateCurrentPage(
                                (p) => ({ ...p, bgGradientAngle: (p.bgGradientAngle + 45) % 360 }),
                                true
                              )
                            }
                            className="text-blue-400"
                          >
                            ↻
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-6 gap-1.5">
                        {STUDIO_GRADIENT_PRESETS.map((gp) => (
                          <button
                            key={gp.name}
                            type="button"
                            title={gp.name}
                            onClick={() =>
                              updateCurrentPage(
                                (p) => ({
                                  ...p,
                                  bgMode: 'gradient',
                                  bgColor: gp.c1,
                                  bgColor2: gp.c2,
                                  bgGradientAngle: gp.angle,
                                }),
                                true
                              )
                            }
                            style={{ background: `linear-gradient(${gp.angle}deg, ${gp.c1}, ${gp.c2})` }}
                            className="h-7 rounded-md border border-white/20"
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Image Tab inside Background */}
                  {bgEditorTab === 'image' && (
                    <div className="space-y-2.5">
                      <div className="text-[11px] font-semibold text-slate-400">Stock &amp; Uploaded Backdrops</div>
                      <div className="grid grid-cols-2 gap-2">
                        {STOCK_BACKDROPS.slice(0, 4).map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() =>
                              updateCurrentPage(
                                (p) => ({
                                  ...p,
                                  bgMode: 'gradient',
                                  bgColor: st.c1,
                                  bgColor2: st.c2,
                                  bgTexture: st.texture,
                                }),
                                true
                              )
                            }
                            className="rounded-lg overflow-hidden border border-white/10 hover:border-blue-500 bg-[#0A0C10] text-left"
                          >
                            <img src={drawPreviewStockThumb(st.c1, st.c2)} alt={st.label} className="w-full h-12 object-cover" />
                            <div className="px-2 py-1 text-[10px] text-slate-200 truncate">{st.label}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Procedural Generator Tab inside Background */}
                  {bgEditorTab === 'gen' && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold text-slate-400">Studio Backdrop Generator</div>
                      <textarea
                        rows={2}
                        value={genPrompt}
                        onChange={(e) => setGenPrompt(e.target.value)}
                        className="w-full p-2.5 rounded-lg bg-[#0A0C10] border border-white/10 text-xs text-white outline-none focus:border-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => handleProceduralGenerate(genPrompt)}
                        className="w-full py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-bold text-white"
                      >
                        Generate Studio BG
                      </button>
                    </div>
                  )}

                  {/* Textures */}
                  <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                    <div className="text-[11px] font-semibold text-slate-400">Textures &amp; Backdrops</div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'bokeh', label: 'Studio Bokeh' },
                          { id: 'grid', label: 'Abstract Grid' },
                          { id: 'grunge', label: 'Grunge' },
                          { id: 'noise', label: 'Subtle Noise' },
                        ] as Array<{ id: TexturePresetId; label: string }>
                      ).map((tx) => (
                        <button
                          key={tx.id}
                          type="button"
                          onClick={() =>
                            updateCurrentPage(
                              (p) => ({ ...p, bgTexture: p.bgTexture === tx.id ? 'none' : tx.id }),
                              true
                            )
                          }
                          className={`py-3 px-2 rounded-xl border text-[11px] font-semibold transition ${
                            page.bgTexture === tx.id
                              ? 'bg-[#2563EB]/25 border-[#3B82F6] text-blue-200'
                              : 'bg-[#0A0C10] border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          {tx.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Blur Intensity + Custom Background */}
                  <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-400">Blur Intensity</span>
                      <span className="font-mono text-white">{page.bgBlurPx}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={60}
                      value={page.bgBlurPx}
                      onChange={(e) =>
                        updateCurrentPage((p) => ({
                          ...p,
                          bgMode: Number(e.target.value) > 0 && p.bgPhoto.src ? 'blur' : p.bgMode,
                          bgBlurPx: Number(e.target.value),
                        }))
                      }
                      className="w-full h-1.5 rounded-lg bg-[#0A0C10] appearance-none accent-[#3B82F6]"
                    />
                  </div>

                  <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => bgPhotoInputRef.current?.click()}
                      className="w-full py-2.5 rounded-xl border border-dashed border-white/20 hover:border-blue-500 bg-[#0A0C10] text-xs font-medium text-slate-200 flex items-center justify-center gap-2"
                    >
                      <Upload className="w-3.5 h-3.5 text-blue-400" />
                      <span>Upload Custom Background</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyCutoutToActive(false)}
                      disabled={isBusy}
                      className="w-full py-2 rounded-lg bg-[#1A1E2B] hover:bg-[#2563EB] text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition"
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      <span>Remove Background</span>
                    </button>
                  </div>
                </div>
              )}

              {/* ARTBOARD 6: ELEMENTS & SHAPES */}
              {railTab === 'elements' && (
                <div className="space-y-4">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={elemSearch}
                      onChange={(e) => setElemSearch(e.target.value)}
                      placeholder="Search arrows, badges, shapes..."
                      className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#0A0C10] border border-white/10 text-xs text-white outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {ELEMENT_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setElemCat(cat)}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-semibold transition ${
                          elemCat === cat
                            ? 'bg-[#2563EB] text-white'
                            : 'bg-[#0A0C10] border border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {filteredElements.map((el) => (
                      <button
                        key={el.id}
                        type="button"
                        onClick={() => addElementPreset(el)}
                        className="p-2 rounded-xl bg-[#0A0C10] border border-white/10 hover:border-blue-500 flex flex-col items-center justify-center gap-1.5 transition"
                      >
                        <div className="h-7 flex items-center justify-center">
                          {el.text ? (
                            <span
                              style={{
                                backgroundColor: el.shape === 'pill' || el.shape === 'rounded' ? el.bgColor : 'transparent',
                                color: el.color,
                              }}
                              className="px-2 py-0.5 rounded-full text-[11px] font-black"
                            >
                              {el.text}
                            </span>
                          ) : (
                            <span
                              style={{ backgroundColor: el.bgColor }}
                              className={`w-5 h-5 inline-block ${
                                el.shape === 'circle' || el.shape === 'ring' ? 'rounded-full' : 'rounded'
                              }`}
                            />
                          )}
                        </div>
                        <span className="text-[9px] text-slate-400 truncate w-full text-center">{el.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* ARTBOARD 7: EFFECTS & FILTERS */}
              {railTab === 'effects' && (
                <div className="space-y-4">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={fxSearch}
                      onChange={(e) => setFxSearch(e.target.value)}
                      placeholder="Search LUTs & effects..."
                      className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#0A0C10] border border-white/10 text-xs text-white outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-slate-400">Thumbnail Presets</div>
                    <div className="grid grid-cols-2 gap-2">
                      {EFFECT_PRESETS.filter(
                        (e) => !fxSearch.trim() || e.name.toLowerCase().includes(fxSearch.toLowerCase())
                      ).map((ef) => {
                        const active = page.lutPreset === ef.lut;
                        return (
                          <button
                            key={ef.id}
                            type="button"
                            onClick={() =>
                              updateCurrentPage(
                                (p) => ({
                                  ...p,
                                  lutPreset: active ? 'none' : ef.lut,
                                  layers:
                                    ef.lut === 'extrude_3d'
                                      ? p.layers.map((l) => (l.kind === 'text' ? { ...l, extrude3d: true } : l))
                                      : ef.lut === 'neon_glow'
                                      ? p.layers.map((l) => (l.kind === 'text' ? { ...l, glowEnabled: true } : l))
                                      : p.layers,
                                }),
                                true
                              )
                            }
                            className={`rounded-xl overflow-hidden border text-left transition ${
                              active ? 'border-[#3B82F6] ring-1 ring-blue-500' : 'border-white/10 hover:border-white/25'
                            }`}
                          >
                            <div className={`h-14 bg-gradient-to-br ${ef.grad} flex items-center justify-center px-2`}>
                              <span className="text-[10px] font-black uppercase text-white tracking-wider drop-shadow">
                                {ef.name}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {activeTextLayer && (
                    <div className="pt-2 border-t border-white/[0.08] space-y-2">
                      <div className="text-[11px] font-semibold text-slate-400">Layer FX Switches</div>
                      {(
                        [
                          { label: 'Drop Shadow', checked: activeTextLayer.shadow, key: 'shadow' as const },
                          { label: 'Outer Glow', checked: Boolean(activeTextLayer.glowEnabled), key: 'glowEnabled' as const },
                          { label: '3D Text Extrusion', checked: Boolean(activeTextLayer.extrude3d), key: 'extrude3d' as const },
                        ] as const
                      ).map((sw) => (
                        <button
                          key={sw.label}
                          type="button"
                          onClick={() =>
                            updateCurrentPage(
                              (p) => ({
                                ...p,
                                layers: p.layers.map((l) =>
                                  l.id === activeTextLayer.id && l.kind === 'text'
                                    ? { ...l, [sw.key]: !sw.checked }
                                    : l
                                ),
                              }),
                              true
                            )
                          }
                          className="w-full px-3 py-2 rounded-lg bg-[#0A0C10] border border-white/10 flex items-center justify-between text-xs text-slate-200"
                        >
                          <span>{sw.label}</span>
                          <span
                            className={`w-8 h-4 rounded-full p-0.5 flex items-center transition ${
                              sw.checked ? 'bg-[#2563EB] justify-end' : 'bg-[#232632] justify-start'
                            }`}
                          >
                            <span className="w-3 h-3 rounded-full bg-white" />
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ARTBOARD 8: LAYERS MANAGEMENT */}
              {railTab === 'layers' && (
                <div className="space-y-3">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={layerSearch}
                      onChange={(e) => setLayerSearch(e.target.value)}
                      placeholder="Search layers..."
                      className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#0A0C10] border border-white/10 text-xs text-white outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => addTextLayer('NEW LAYER', 88, 'Anton')}
                      className="px-2.5 py-1.5 rounded-lg bg-[#1A1E2B] hover:bg-[#2563EB] text-[11px] font-semibold text-white flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" /> New Layer
                    </button>
                    <button
                      type="button"
                      onClick={handleGroupTexts}
                      className="px-2 py-1.5 rounded-lg bg-[#0A0C10] border border-white/10 text-[11px] text-slate-300 hover:text-white flex items-center gap-1"
                    >
                      <Folder className="w-3 h-3 text-blue-400" /> Group
                    </button>
                    <button
                      type="button"
                      onClick={handleUngroupAll}
                      className="px-2 py-1.5 rounded-lg bg-[#0A0C10] border border-white/10 text-[11px] text-slate-300 hover:text-white"
                    >
                      Ungroup
                    </button>
                  </div>

                  {page.groups.length > 0 && (
                    <div className="px-3 py-2 rounded-lg bg-[#2563EB]/15 border border-blue-500/30 flex items-center justify-between text-xs text-blue-200">
                      <span className="flex items-center gap-1.5 font-semibold">
                        <FolderOpen className="w-3.5 h-3.5 text-blue-400" /> Group: Headline Block
                      </span>
                      <span className="text-[10px] font-mono">
                        {page.layers.filter((l) => Boolean(l.groupId)).length} items
                      </span>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    {filteredLayers.map((l) => {
                      const isSel = selectedId === l.id;
                      const badge =
                        l.kind === 'text' ? 'TEXT' : l.kind === 'image' ? 'IMAGE' : 'VECTOR';
                      return (
                        <div
                          key={l.id}
                          onClick={() => setSelectedId(l.id)}
                          className={`p-2 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition ${
                            isSel
                              ? 'bg-[#2563EB] border-blue-400 text-white shadow-lg shadow-blue-600/20'
                              : 'bg-[#0A0C10] border-white/[0.08] text-slate-200 hover:border-white/25'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold truncate">
                              {l.kind === 'text' ? l.text : l.name || l.id}
                            </div>
                            <span
                              className={`inline-block mt-0.5 px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${
                                isSel ? 'bg-white/20 text-white' : 'bg-white/[0.06] text-slate-400'
                              }`}
                            >
                              {badge}
                            </span>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => handleMoveLayerOrder(l.id, 'up')}
                              className="p-1 rounded hover:bg-white/10"
                              title="Move Up"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveLayerOrder(l.id, 'down')}
                              className="p-1 rounded hover:bg-white/10"
                              title="Move Down"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateCurrentPage(
                                  (p) => ({
                                    ...p,
                                    layers: p.layers.map((x) => (x.id === l.id ? { ...x, hidden: !x.hidden } : x)),
                                  }),
                                  true
                                )
                              }
                              className="p-1 rounded hover:bg-white/10"
                              title="Toggle Visibility"
                            >
                              {l.hidden ? <EyeOff className="w-3 h-3 opacity-60" /> : <Eye className="w-3 h-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateCurrentPage(
                                  (p) => ({
                                    ...p,
                                    layers: p.layers.map((x) => (x.id === l.id ? { ...x, locked: !x.locked } : x)),
                                  }),
                                  true
                                )
                              }
                              className="p-1 rounded hover:bg-white/10"
                              title="Toggle Lock"
                            >
                              {l.locked ? <Lock className="w-3 h-3 text-amber-300" /> : <Unlock className="w-3 h-3 opacity-60" />}
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {/* Base Background Card */}
                    <div
                      onClick={() => page.bgPhoto.src && setSelectedId('bg_photo')}
                      className={`p-2 rounded-xl border flex items-center justify-between gap-2 cursor-pointer ${
                        selectedId === 'bg_photo'
                          ? 'bg-[#2563EB]/25 border-blue-500 text-white'
                          : 'bg-[#0A0C10] border-white/[0.08] text-slate-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">
                          {page.bgPhoto.src ? 'Background Photo' : 'Background Studio Gradient'}
                        </div>
                        <span className="text-[9px] uppercase font-bold text-slate-400">BASE</span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateCurrentPage(
                            (p) => ({ ...p, bgPhoto: { ...p.bgPhoto, locked: !p.bgPhoto.locked } }),
                            true
                          );
                        }}
                        className="p-1 rounded hover:bg-white/10"
                      >
                        {page.bgPhoto.locked ? <Lock className="w-3 h-3 text-blue-400" /> : <Unlock className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ARTBOARD 9: AI STUDIO */}
              {railTab === 'ai' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-slate-300">Smart Studio Generator</div>
                    <textarea
                      rows={2}
                      value={aiPrompt}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      className="w-full p-2.5 rounded-lg bg-[#0A0C10] border border-white/10 text-xs text-white outline-none focus:border-blue-500"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleProceduralGenerate(aiPrompt)}
                        className="px-4 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-bold text-white shadow shadow-blue-600/25"
                      >
                        Generate
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-slate-400">One-Click Actions</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleApplyCutoutToActive(false)}
                        disabled={isBusy}
                        className="py-2 px-2 rounded-lg bg-[#0A0C10] border border-white/10 hover:border-blue-500 text-[11px] text-slate-200"
                      >
                        Remove Background
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyCutoutToActive(true)}
                        disabled={isBusy}
                        className="py-2 px-2 rounded-lg bg-[#0A0C10] border border-white/10 hover:border-blue-500 text-[11px] text-slate-200"
                      >
                        Subject Extraction
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRunImagePro('scale_2x')}
                        disabled={isBusy}
                        className="py-2 px-2 rounded-lg bg-[#0A0C10] border border-white/10 hover:border-blue-500 text-[11px] text-slate-200"
                      >
                        Enhance 4K / HD
                      </button>
                      <button
                        type="button"
                        onClick={() => applyAiVariant('A')}
                        className="py-2 px-2 rounded-lg bg-[#0A0C10] border border-white/10 hover:border-blue-500 text-[11px] text-slate-200"
                      >
                        Auto Redesign
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-400">High-CTR Hook Suggestions</div>
                    {analytics.hookSuggestions.map((hk, i) => (
                      <button
                        key={hk.text}
                        type="button"
                        onClick={() => {
                          if (firstTextLayer) {
                            updateCurrentPage(
                              (p) => ({
                                ...p,
                                layers: p.layers.map((l) =>
                                  l.id === firstTextLayer.id ? { ...l, text: hk.text } : l
                                ),
                              }),
                              true
                            );
                          } else {
                            addTextLayer(hk.text, 108, 'Anton');
                          }
                        }}
                        className="w-full px-2.5 py-2 rounded-lg bg-[#0A0C10] border border-white/10 hover:border-blue-500 flex items-center justify-between text-[11px]"
                      >
                        <span className="font-semibold text-white truncate">
                          {i + 1}. {hk.text}
                        </span>
                        <span className="text-emerald-400 font-mono shrink-0 ml-2">{hk.ctr}% CTR</span>
                      </button>
                    ))}
                  </div>

                  <div className="p-2.5 rounded-xl bg-[#0A0C10] border border-blue-500/30 space-y-1">
                    <div className="text-[10px] font-bold uppercase text-blue-400">Composition Guide</div>
                    <div className="text-[11px] text-slate-300 leading-snug">{analytics.compositionAdvice}</div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-400">Recommended Color Palettes</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {AI_COLOR_PALETTES.map((pal) => (
                        <button
                          key={pal.name}
                          type="button"
                          onClick={() =>
                            updateCurrentPage(
                              (p) => ({
                                ...p,
                                bgMode: 'gradient',
                                bgColor: pal.bg1,
                                bgColor2: pal.bg2,
                                layers: p.layers.map((l) =>
                                  l.kind === 'text' ? { ...l, color: pal.text } : l
                                ),
                              }),
                              true
                            )
                          }
                          className="p-1.5 rounded-lg bg-[#0A0C10] border border-white/10 hover:border-blue-500 flex items-center gap-1"
                        >
                          <span style={{ backgroundColor: pal.bg1 }} className="w-4 h-4 rounded" />
                          <span style={{ backgroundColor: pal.bg2 }} className="w-4 h-4 rounded" />
                          <span style={{ backgroundColor: pal.text }} className="w-4 h-4 rounded" />
                          <span style={{ backgroundColor: pal.accent }} className="w-4 h-4 rounded" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* DRAW / RETOUCH / OBJECT INPAINT */}
              {railTab === 'draw' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'draw', label: 'Brush' },
                        { id: 'retouch', label: 'Soften' },
                        { id: 'erase_obj', label: 'Object Erase' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDrawSubTool(t.id)}
                        className={`py-2 rounded-lg text-[11px] font-semibold border ${
                          drawSubTool === t.id
                            ? 'bg-[#2563EB] border-blue-500 text-white'
                            : 'bg-[#0A0C10] border-white/10 text-slate-300'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">Brush Color</span>
                      <input
                        type="color"
                        value={brushColor}
                        onChange={(e) => setBrushColor(e.target.value)}
                        className="w-7 h-5 bg-transparent cursor-pointer"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span>Size</span>
                        <span className="font-mono text-white">{brushSize}px</span>
                      </div>
                      <input
                        type="range"
                        min={6}
                        max={90}
                        value={brushSize}
                        onChange={(e) => setBrushSize(Number(e.target.value))}
                        className="w-full h-1.5 rounded bg-[#0A0C10] accent-[#3B82F6]"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span>Opacity</span>
                        <span className="font-mono text-white">{Math.round(brushOpacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={100}
                        value={Math.round(brushOpacity * 100)}
                        onChange={(e) => setBrushOpacity(Number(e.target.value) / 100)}
                        className="w-full h-1.5 rounded bg-[#0A0C10] accent-[#3B82F6]"
                      />
                    </div>
                  </div>

                  {drawSubTool === 'erase_obj' && (
                    <button
                      type="button"
                      onClick={handleRunObjectInpaint}
                      disabled={isBusy}
                      className="w-full py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-bold text-white flex items-center justify-center gap-1.5"
                    >
                      <Eraser className="w-3.5 h-3.5" />
                      <span>Remove Marked Object (OpenCV)</span>
                    </button>
                  )}

                  {page.strokes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => updateCurrentPage((p) => ({ ...p, strokes: [] }), true)}
                      className="w-full py-2 rounded-lg bg-[#0A0C10] border border-white/10 text-xs text-slate-300"
                    >
                      Clear Freehand Strokes ({page.strokes.length})
                    </button>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* 3. CENTER OBSIDIAN STUDIO VIEWPORT */}
        <main
          className="flex-1 flex flex-col justify-between relative overflow-hidden"
          style={{
            backgroundColor: '#07080B',
            backgroundImage: 'radial-gradient(rgba(148,163,184,0.16) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        >
          {/* Optional Pixel Rulers */}
          {showRulers && (
            <div className="h-5 bg-[#0E1016] border-b border-white/[0.07] px-8 flex items-center justify-between text-[9px] font-mono text-slate-500">
              <span>0</span>
              <span>{Math.round(page.canvasW * 0.25)}</span>
              <span>{Math.round(page.canvasW * 0.5)}</span>
              <span>{Math.round(page.canvasW * 0.75)}</span>
              <span>{page.canvasW}px</span>
            </div>
          )}

          {/* Multi-Page Bar (when >1 page or compact switcher) */}
          <div className="px-4 pt-2.5 flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-1.5 flex-wrap">
              {pages.map((pg, idx) => (
                <button
                  key={pg.id}
                  type="button"
                  onClick={() => {
                    setActivePageIdx(idx);
                    setSelectedId(null);
                  }}
                  className={`px-2.5 py-1 rounded-md font-medium border transition ${
                    idx === activePageIdx
                      ? 'bg-[#2563EB]/20 border-[#3B82F6] text-blue-300'
                      : 'bg-[#111319] border-white/[0.08] text-slate-400 hover:text-white'
                  }`}
                >
                  {pg.title}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  const nextPages = [...pages, createBlankPage(pages.length + 1, page.canvasW, page.canvasH)];
                  setPages(nextPages);
                  setActivePageIdx(nextPages.length - 1);
                  commitHistory(nextPages, nextPages.length - 1);
                }}
                className="px-2 py-1 rounded-md bg-[#111319] border border-white/[0.08] text-slate-300 hover:text-white flex items-center gap-1"
                title="Add Page"
              >
                <FilePlus2 className="w-3 h-3 text-blue-400" />
                <span>+ Page</span>
              </button>
            </div>

            {page.bgPhoto.src && (
              <button
                type="button"
                onMouseDown={() => setCompareHold(true)}
                onMouseUp={() => setCompareHold(false)}
                onMouseLeave={() => setCompareHold(false)}
                className="px-2.5 py-1 rounded-md bg-[#111319] border border-white/10 text-[10px] font-medium text-slate-300 hover:text-white"
              >
                Hold: Compare Original
              </button>
            )}
          </div>

          {/* Interactive Canvas Stage */}
          <div className="flex-1 flex items-center justify-center p-5 overflow-auto">
            <div className="relative inline-block">
              {/* Subtle Studio Corner Crop Brackets */}
              <div className="pointer-events-none absolute -top-2.5 -left-2.5 w-4 h-4 border-t-2 border-l-2 border-slate-600/70" />
              <div className="pointer-events-none absolute -top-2.5 -right-2.5 w-4 h-4 border-t-2 border-r-2 border-slate-600/70" />
              <div className="pointer-events-none absolute -bottom-2.5 -left-2.5 w-4 h-4 border-b-2 border-l-2 border-slate-600/70" />
              <div className="pointer-events-none absolute -bottom-2.5 -right-2.5 w-4 h-4 border-b-2 border-r-2 border-slate-600/70" />

              <canvas
                ref={canvasRef}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerLeave={handleCanvasPointerUp}
                style={{
                  width: `min(${Math.round((page.canvasW * zoomPct) / 100)}px, 100%, calc((100vh - 185px) * ${(
                    page.canvasW / Math.max(1, page.canvasH)
                  ).toFixed(4)}))`,
                  maxWidth: '100%',
                  height: 'auto',
                }}
                className="rounded shadow-[0_24px_65px_rgba(0,0,0,0.85)] border border-white/15 cursor-crosshair touch-none"
              />
            </div>
          </div>

          {/* Floating AI Variations Strip (Artboard #9) */}
          {railTab === 'ai' && (
            <div className="mx-auto mb-2 px-3 py-2 rounded-xl bg-[#12141B]/95 border border-white/15 shadow-2xl flex items-center gap-3">
              <div className="text-[11px] font-semibold text-blue-300 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" /> Variations (3)
              </div>
              {(
                [
                  { id: 'A' as const, label: 'Variant A (Left Hook)' },
                  { id: 'B' as const, label: 'Variant B (Split Pill)' },
                  { id: 'C' as const, label: 'Variant C (Hero Neon)' },
                ] as const
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => applyAiVariant(v.id)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#0A0C10] hover:bg-[#2563EB]/25 border border-white/10 hover:border-blue-500 text-[10px] font-medium text-slate-200 transition"
                >
                  {v.label}
                </button>
              ))}
            </div>
          )}

          {/* BOTTOM FLOATING BAR */}
          <div className="px-4 py-2.5 border-t border-white/[0.08] bg-[#0D0F14]/95 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="font-mono text-slate-400">
              {page.layers.length} layers • Canvas: {page.canvasW} × {page.canvasH}
            </div>

            <div className="flex items-center gap-1.5 bg-[#141720] border border-white/[0.08] rounded-xl px-2 py-1">
              <button
                type="button"
                onClick={() => setZoomPct(page.canvasH > page.canvasW ? 32 : 64)}
                className="px-2 py-1 rounded-lg hover:bg-white/[0.06] text-slate-300 inline-flex items-center gap-1"
              >
                <Maximize2 className="w-3 h-3" /> Fit to Screen
              </button>
              <button
                type="button"
                onClick={() => setShowSafeZones((s) => !s)}
                className={`px-2 py-1 rounded-lg inline-flex items-center gap-1 ${
                  showSafeZones ? 'bg-[#2563EB]/25 text-blue-300' : 'text-slate-400'
                }`}
              >
                <Shield className="w-3 h-3" /> Safe Zones
              </button>
              <button
                type="button"
                onClick={() => setShowGrid((g) => !g)}
                className={`px-2 py-1 rounded-lg inline-flex items-center gap-1 ${
                  showGrid ? 'bg-[#2563EB]/25 text-blue-300' : 'text-slate-400'
                }`}
              >
                <Grid3X3 className="w-3 h-3" /> Grid
              </button>
              <button
                type="button"
                onClick={() => setSnappingEnabled((s) => !s)}
                className={`px-2 py-1 rounded-lg inline-flex items-center gap-1 ${
                  snappingEnabled ? 'bg-[#2563EB]/25 text-blue-300' : 'text-slate-400'
                }`}
              >
                <Magnet className="w-3 h-3" /> Snapping
              </button>
            </div>

            <div className="flex items-center gap-1 bg-[#141720] border border-white/[0.08] rounded-xl px-2 py-1">
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.max(20, z - 8))}
                className="px-1.5 text-slate-300 hover:text-white"
              >
                −
              </button>
              <span className="font-mono text-white w-9 text-center">{zoomPct}%</span>
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.min(120, z + 8))}
                className="px-1.5 text-slate-300 hover:text-white"
              >
                +
              </button>
            </div>
          </div>
        </main>

        {/* 4. RIGHT CONTEXT-SENSITIVE PROPERTIES INSPECTOR */}
        <ThumbnailRightInspector
          railTab={railTab}
          canvasSubTab={canvasSubTab}
          page={page}
          selectedId={selectedId}
          selectedLayer={selectedLayer}
          onSelectLayer={setSelectedId}
          updateCurrentPage={updateCurrentPage}
          updateSelectedLayer={updateSelectedLayer}
          onAlignSelected={handleAlignSelected}
          onMoveLayerOrder={handleMoveLayerOrder}
          onDeleteSelected={handleDeleteSelected}
          onApplyCutout={handleApplyCutoutToActive}
          onRunImagePro={handleRunImagePro}
          onTriggerBgUpload={() => bgPhotoInputRef.current?.click()}
          isBusy={isBusy}
          snapTolerance={snapTolerance}
          setSnapTolerance={setSnapTolerance}
          defaultExportFmt={defaultExportFmt}
          setDefaultExportFmt={setDefaultExportFmt}
          analytics={analytics}
          mobilePreviewDataUrl={mobilePreviewDataUrl}
          onApplyAllAiSuggestions={handleApplyAllAiSuggestions}
        />
      </div>

      {/* ARTBOARD 10: EXPORT THUMBNAIL MODAL */}
      <ThumbnailExportModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        designTitle={designTitle}
        canvasW={page.canvasW}
        canvasH={page.canvasH}
        renderPreviewDataUrl={renderExportDataUrl}
        clipFilename={clipFilename}
        onSaveClipCover={clipFilename ? handleSaveToClip : undefined}
        isBusy={isBusy}
      />

      {/* CLEAN FEED PREVIEW OVERLAY (Top Bar Preview Button) */}
      {showPreviewModal && (
        <div
          className="fixed inset-0 z-[65] bg-black/85 backdrop-blur-md flex items-center justify-center p-6"
          onClick={() => setShowPreviewModal(false)}
        >
          <div
            className="max-w-3xl w-full rounded-2xl bg-[#111319] border border-white/15 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-white">Live YouTube Feed Preview ({page.canvasW}×{page.canvasH})</div>
              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-xl overflow-hidden bg-black border border-white/10 aspect-video relative">
              {mobilePreviewDataUrl && (
                <img src={mobilePreviewDataUrl} alt="Clean preview" className="w-full h-full object-contain" />
              )}
              <span className="absolute bottom-3 right-3 px-2 py-0.5 rounded bg-black/85 text-xs font-mono text-white">
                08:42
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ThumbnailStudioTool;
