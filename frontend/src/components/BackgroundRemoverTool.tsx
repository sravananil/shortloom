import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Brush,
  Camera,
  Check,
  Download,
  Eraser,
  Eye,
  Image as ImageIcon,
  Layers,
  Loader2,
  Redo2,
  RotateCcw,
  Sliders,
  Sparkles,
  Undo2,
  Upload,
} from 'lucide-react';
import { API_BASE_URL, makeAuthenticatedRequest } from '../auth';

export interface BackgroundCutoutResult {
  filename: string;
  url: string;
  resultDataUrl: string;
  cutoutDataUrl: string;
  engineUsed: string;
  width: number;
  height: number;
}

interface BgHistorySnapshot {
  method: 'auto' | 'chroma' | 'grabcut';
  threshold: number;
  chromaColor: string;
  tolerance: number;
  spill: number;
  bgMode: 'transparent' | 'solid' | 'gradient' | 'blur' | 'custom_image';
  bgColor: string;
  bgColor2: string;
  blurStrength: number;
  outlineSize: number;
  outlineColor: string;
  result: BackgroundCutoutResult | null;
}

interface BackgroundRemoverToolProps {
  isDark?: boolean;
  clipFilename?: string;
  currentTime?: number;
  onAddOverlayToTimeline?: (res: BackgroundCutoutResult) => void;
  onApplyVideoBgRemoval?: (cfg: {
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
  }) => void;
}

const BackgroundRemoverTool: React.FC<BackgroundRemoverToolProps> = ({
  isDark = true,
  clipFilename,
  currentTime = 0,
  onAddOverlayToTimeline,
  onApplyVideoBgRemoval,
}) => {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourcePreview, setSourcePreview] = useState<string | null>(null);
  const [bgFile, setBgFile] = useState<File | null>(null);
  const [method, setMethod] = useState<'auto' | 'chroma' | 'grabcut'>('auto');
  const [threshold, setThreshold] = useState(0.45);
  const [chromaColor, setChromaColor] = useState('#00FF00');
  const [tolerance, setTolerance] = useState(0.22);
  const [spill, setSpill] = useState(0.12);
  const [bgMode, setBgMode] = useState<'transparent' | 'solid' | 'gradient' | 'blur' | 'custom_image'>('transparent');
  const [bgColor, setBgColor] = useState('#0F172A');
  const [bgColor2, setBgColor2] = useState('#6D28D9');
  const [blurStrength, setBlurStrength] = useState(0.65);
  const [outlineSize, setOutlineSize] = useState(0);
  const [outlineColor, setOutlineColor] = useState('#FFFFFF');

  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BackgroundCutoutResult | null>(null);
  const [uploadedBgFilename, setUploadedBgFilename] = useState<string | null>(null);

  // Brush refinement (Keep / Remove) & Compare
  const [brushMode, setBrushMode] = useState<'off' | 'remove' | 'keep'>('off');
  const [brushSize, setBrushSize] = useState(26);
  const [compareOriginal, setCompareOriginal] = useState(false);

  // Undo / Redo Stack
  const [history, setHistory] = useState<BgHistorySnapshot[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);

  const imgInputRef = useRef<HTMLInputElement>(null);
  const bgImgInputRef = useRef<HTMLInputElement>(null);
  const refineCanvasRef = useRef<HTMLCanvasElement>(null);
  const isBrushingRef = useRef(false);
  const sourceImgObjRef = useRef<HTMLImageElement | null>(null);

  const pushSnapshot = useCallback(
    (overrides?: Partial<BgHistorySnapshot>) => {
      const snap: BgHistorySnapshot = {
        method: overrides?.method ?? method,
        threshold: overrides?.threshold ?? threshold,
        chromaColor: overrides?.chromaColor ?? chromaColor,
        tolerance: overrides?.tolerance ?? tolerance,
        spill: overrides?.spill ?? spill,
        bgMode: overrides?.bgMode ?? bgMode,
        bgColor: overrides?.bgColor ?? bgColor,
        bgColor2: overrides?.bgColor2 ?? bgColor2,
        blurStrength: overrides?.blurStrength ?? blurStrength,
        outlineSize: overrides?.outlineSize ?? outlineSize,
        outlineColor: overrides?.outlineColor ?? outlineColor,
        result: overrides?.result !== undefined ? overrides.result : result,
      };
      setHistory((prev) => {
        const next = [...prev.slice(0, historyIdx + 1), snap].slice(-25);
        setHistoryIdx(next.length - 1);
        return next;
      });
    },
    [
      method,
      threshold,
      chromaColor,
      tolerance,
      spill,
      bgMode,
      bgColor,
      bgColor2,
      blurStrength,
      outlineSize,
      outlineColor,
      result,
      historyIdx,
    ]
  );

  const restoreSnapshot = useCallback((snap: BgHistorySnapshot) => {
    setMethod(snap.method);
    setThreshold(snap.threshold);
    setChromaColor(snap.chromaColor);
    setTolerance(snap.tolerance);
    setSpill(snap.spill);
    setBgMode(snap.bgMode);
    setBgColor(snap.bgColor);
    setBgColor2(snap.bgColor2);
    setBlurStrength(snap.blurStrength);
    setOutlineSize(snap.outlineSize);
    setOutlineColor(snap.outlineColor);
    setResult(snap.result);
  }, []);

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx >= 0 && historyIdx < history.length - 1;

  const handleUndo = () => {
    if (!canUndo) return;
    const nextIdx = historyIdx - 1;
    setHistoryIdx(nextIdx);
    restoreSnapshot(history[nextIdx]);
  };

  const handleRedo = () => {
    if (!canRedo) return;
    const nextIdx = historyIdx + 1;
    setHistoryIdx(nextIdx);
    restoreSnapshot(history[nextIdx]);
  };

  useEffect(() => {
    if (!sourcePreview) {
      sourceImgObjRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      sourceImgObjRef.current = img;
    };
    img.src = sourcePreview;
  }, [sourcePreview]);

  // Draw cutout result onto refineCanvas whenever result updates
  useEffect(() => {
    if (!result || !refineCanvasRef.current) return;
    const canvas = refineCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      canvas.width = img.width;
      canvas.height = img.height;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
    };
    img.src = result.resultDataUrl;
  }, [result]);

  const handleSelectSource = (file: File) => {
    setSourceFile(file);
    setResult(null);
    setError(null);
    setBrushMode('off');
    const reader = new FileReader();
    reader.onload = () => setSourcePreview(String(reader.result || ''));
    reader.readAsDataURL(file);
    pushSnapshot({ result: null });
  };

  const handleSelectBgImage = async (file: File) => {
    setBgFile(file);
    setBgMode('custom_image');
    pushSnapshot({ bgMode: 'custom_image' });
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/upload-overlay`, {
        method: 'POST',
        body: fd,
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.filename) setUploadedBgFilename(d.filename);
    } catch {
      // Standalone image processing uses bgFile directly
    }
  };

  const handleRunCutout = async (useClipFrame = false) => {
    if (!useClipFrame && !sourceFile && !clipFilename) {
      setError('Upload an image first (or capture the current Studio clip frame).');
      return;
    }
    setIsProcessing(true);
    setError(null);
    try {
      const fd = new FormData();
      if (useClipFrame && clipFilename) {
        fd.append('filename', clipFilename);
        fd.append('timestamp', String(currentTime));
      } else if (sourceFile) {
        fd.append('image', sourceFile);
      } else if (clipFilename) {
        fd.append('filename', clipFilename);
        fd.append('timestamp', String(currentTime));
      }

      fd.append('method', method);
      fd.append('threshold', String(threshold));
      fd.append('chroma_color', chromaColor);
      fd.append('tolerance', String(tolerance));
      fd.append('spill', String(spill));
      fd.append('bg_mode', bgMode);
      fd.append('bg_color', bgColor);
      fd.append('bg_color2', bgColor2);
      fd.append('blur_strength', String(blurStrength));
      fd.append('outline_size', String(outlineSize));
      fd.append('outline_color', outlineColor);
      if (bgMode === 'custom_image' && bgFile) {
        fd.append('bg_file', bgFile);
      }

      const resp = await makeAuthenticatedRequest(`${API_BASE_URL}/remove-background`, {
        method: 'POST',
        body: fd,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Background removal failed');
      }
      const nextRes: BackgroundCutoutResult = {
        filename: data.filename,
        url: data.url,
        resultDataUrl: data.result_data_url,
        cutoutDataUrl: data.cutout_data_url,
        engineUsed: data.engine_used,
        width: data.width,
        height: data.height,
      };
      setResult(nextRes);
      pushSnapshot({ result: nextRes });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Background removal failed');
    } finally {
      setIsProcessing(false);
    }
  };

  const paintBrushAt = (clientX: number, clientY: number) => {
    const canvas = refineCanvasRef.current;
    if (!canvas || brushMode === 'off') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * canvas.width;
    const y = ((clientY - rect.top) / rect.height) * canvas.height;
    const r = (brushSize / 2) * (canvas.width / Math.max(1, rect.width));

    ctx.save();
    if (brushMode === 'remove') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (brushMode === 'keep' && sourceImgObjRef.current) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(sourceImgObjRef.current, 0, 0, canvas.width, canvas.height);
    }
    ctx.restore();
  };

  const handleBrushEnd = () => {
    if (!isBrushingRef.current || !refineCanvasRef.current || !result) return;
    isBrushingRef.current = false;
    const updatedUrl = refineCanvasRef.current.toDataURL('image/png');
    const nextRes = { ...result, resultDataUrl: updatedUrl, cutoutDataUrl: updatedUrl };
    setResult(nextRes);
    pushSnapshot({ result: nextRes });
  };

  const handleDownloadPng = () => {
    if (!result) return;
    const url = refineCanvasRef.current ? refineCanvasRef.current.toDataURL('image/png') : result.resultDataUrl;
    const a = document.createElement('a');
    a.href = url;
    a.download = `shortloom_cutout_${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const cardBg = isDark
    ? 'bg-[#12141C] border-white/10 text-gray-100'
    : 'bg-white border-gray-200 text-gray-900 shadow-sm';
  const subPanel = isDark ? 'bg-[#181B25] border-white/[0.08]' : 'bg-gray-50 border-gray-200';
  const inputCls = isDark ? 'bg-[#0F1117] border-white/10 text-white' : 'bg-white border-gray-300 text-gray-900';

  return (
    <div className={`rounded-2xl border p-5 space-y-5 ${cardBg}`}>
      <input
        ref={imgInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleSelectSource(f);
          e.target.value = '';
        }}
      />
      <input
        ref={bgImgInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleSelectBgImage(f);
          e.target.value = '';
        }}
      />

      {/* Header + Undo/Redo */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white">
            <Eraser className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-bold text-base">Background Remover &amp; Backdrop Studio</h3>
            <p className={`text-xs ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
              Hybrid Depth + GrabCut, Keep/Remove Edge Refine Brush &amp; Zero-AI Chroma Key
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            title="Undo"
            className={`p-2 rounded-xl border disabled:opacity-35 transition ${inputCls}`}
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!canRedo}
            title="Redo"
            className={`p-2 rounded-xl border disabled:opacity-35 transition ${inputCls}`}
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => imgInputRef.current?.click()}
            className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{sourceFile ? 'Change Image' : 'Upload Photo'}</span>
          </button>
          {clipFilename && (
            <button
              type="button"
              onClick={() => handleRunCutout(true)}
              disabled={isProcessing}
              className="px-3.5 py-2 rounded-xl bg-[#FF5C35] hover:bg-[#FF6E4B] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Cut Out Frame ({currentTime.toFixed(1)}s)</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Controls */}
        <div className={`lg:col-span-5 rounded-xl border p-4 space-y-4 ${subPanel}`}>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Cutout Method</label>
            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              {[
                { id: 'auto', label: 'Best Hybrid' },
                { id: 'chroma', label: 'Chroma Key' },
                { id: 'grabcut', label: 'GrabCut' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    const next = m.id as typeof method;
                    setMethod(next);
                    pushSnapshot({ method: next });
                  }}
                  className={`py-2 px-2 rounded-lg border font-medium transition ${
                    method === m.id
                      ? 'bg-emerald-600 text-white border-emerald-500'
                      : isDark
                      ? 'bg-[#10121A] border-white/10 text-gray-300 hover:border-white/25'
                      : 'bg-white border-gray-200 text-gray-700'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {method === 'auto' && (
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span>Subject Depth Cutoff</span>
                <span className="font-mono text-emerald-400">{Math.round(threshold * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.18}
                max={0.82}
                step={0.02}
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
                onPointerUp={() => pushSnapshot()}
                className="w-full accent-emerald-500"
              />
            </div>
          )}

          {method === 'chroma' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span>Key Screen Color</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { setChromaColor('#00FF00'); pushSnapshot({ chromaColor: '#00FF00' }); }}
                    className="px-2 py-0.5 rounded bg-green-600 text-white text-[10px]"
                  >
                    Green
                  </button>
                  <button
                    type="button"
                    onClick={() => { setChromaColor('#0044FF'); pushSnapshot({ chromaColor: '#0044FF' }); }}
                    className="px-2 py-0.5 rounded bg-blue-600 text-white text-[10px]"
                  >
                    Blue
                  </button>
                  <input
                    type="color"
                    value={chromaColor}
                    onChange={(e) => { setChromaColor(e.target.value); pushSnapshot({ chromaColor: e.target.value }); }}
                    className="w-6 h-6 bg-transparent border-0 p-0 cursor-pointer"
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-[11px] opacity-80">
                  <span>Similarity Tolerance</span>
                  <span>{Math.round(tolerance * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.55}
                  step={0.02}
                  value={tolerance}
                  onChange={(e) => setTolerance(Number(e.target.value))}
                  onPointerUp={() => pushSnapshot()}
                  className="w-full accent-emerald-500"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] opacity-80">
                  <span>Edge Feather / Spill</span>
                  <span>{Math.round(spill * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.03}
                  max={0.3}
                  step={0.01}
                  value={spill}
                  onChange={(e) => setSpill(Number(e.target.value))}
                  onPointerUp={() => pushSnapshot()}
                  className="w-full accent-emerald-500"
                />
              </div>
            </div>
          )}

          {/* Background Replacement Mode */}
          <div className="space-y-2 pt-2 border-t border-white/[0.08]">
            <label className="block text-xs font-semibold">Replacement Background</label>
            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              {[
                { id: 'transparent', label: 'Transparent' },
                { id: 'solid', label: 'Solid Color' },
                { id: 'gradient', label: 'Gradient' },
                { id: 'blur', label: 'Studio Blur' },
                { id: 'custom_image', label: 'Custom BG' },
              ].map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    const next = b.id as typeof bgMode;
                    setBgMode(next);
                    pushSnapshot({ bgMode: next });
                  }}
                  className={`py-1.5 px-2 rounded-lg border font-medium ${
                    bgMode === b.id
                      ? 'bg-purple-600 text-white border-purple-500'
                      : isDark
                      ? 'bg-[#10121A] border-white/10 text-gray-300'
                      : 'bg-white border-gray-200 text-gray-700'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            {(bgMode === 'solid' || bgMode === 'gradient') && (
              <div className="flex items-center gap-3 pt-1">
                <label className="flex items-center gap-1.5 text-xs">
                  <input
                    type="color"
                    value={bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                    onBlur={() => pushSnapshot()}
                    className="w-6 h-6 bg-transparent border-0 p-0 cursor-pointer"
                  />
                  <span>{bgMode === 'gradient' ? 'Top' : 'Color'}</span>
                </label>
                {bgMode === 'gradient' && (
                  <label className="flex items-center gap-1.5 text-xs">
                    <input
                      type="color"
                      value={bgColor2}
                      onChange={(e) => setBgColor2(e.target.value)}
                      onBlur={() => pushSnapshot()}
                      className="w-6 h-6 bg-transparent border-0 p-0 cursor-pointer"
                    />
                    <span>Bottom</span>
                  </label>
                )}
              </div>
            )}

            {bgMode === 'blur' && (
              <div>
                <div className="flex justify-between text-[11px]">
                  <span>Backdrop Blur</span>
                  <span>{Math.round(blurStrength * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={1}
                  step={0.05}
                  value={blurStrength}
                  onChange={(e) => setBlurStrength(Number(e.target.value))}
                  onPointerUp={() => pushSnapshot()}
                  className="w-full accent-purple-500"
                />
              </div>
            )}

            {bgMode === 'custom_image' && (
              <button
                type="button"
                onClick={() => bgImgInputRef.current?.click()}
                className={`w-full py-2 px-3 rounded-lg border border-dashed text-xs flex items-center justify-center gap-2 ${inputCls}`}
              >
                <ImageIcon className="w-3.5 h-3.5 text-purple-400" />
                <span>{bgFile ? bgFile.name : 'Choose Custom Background Image'}</span>
              </button>
            )}
          </div>

          {/* Sticker Outline */}
          <div className="space-y-2 pt-2 border-t border-white/[0.08]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-amber-400" />
                <span>Sticker Outline Stroke</span>
              </span>
              <div className="flex items-center gap-2">
                <span className="font-mono">{outlineSize}px</span>
                <input
                  type="color"
                  value={outlineColor}
                  onChange={(e) => setOutlineColor(e.target.value)}
                  className="w-5 h-5 bg-transparent border-0 p-0 cursor-pointer"
                />
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={20}
              step={1}
              value={outlineSize}
              onChange={(e) => setOutlineSize(Number(e.target.value))}
              onPointerUp={() => pushSnapshot()}
              className="w-full accent-amber-400"
            />
          </div>

          {/* Brush Edge Refinement */}
          {result && (
            <div className="space-y-2 pt-2 border-t border-white/[0.08]">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <Brush className="w-3.5 h-3.5 text-sky-400" />
                  <span>Manual Cutout Refine Brush</span>
                </span>
                <span className="text-[11px] font-mono">{brushSize}px</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                {[
                  { id: 'off', label: 'Pan / Off' },
                  { id: 'remove', label: 'Erase BG' },
                  { id: 'keep', label: 'Restore FG' },
                ].map((bm) => (
                  <button
                    key={bm.id}
                    type="button"
                    onClick={() => setBrushMode(bm.id as typeof brushMode)}
                    className={`py-1.5 rounded-lg border font-medium ${
                      brushMode === bm.id ? 'bg-sky-600 text-white border-sky-500' : inputCls
                    }`}
                  >
                    {bm.label}
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={8}
                max={72}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-full accent-sky-400"
              />
            </div>
          )}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleRunCutout(false)}
              disabled={isProcessing || (!sourceFile && !clipFilename)}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:opacity-95 text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>{isProcessing ? 'Removing Background...' : 'Remove Background'}</span>
            </button>

            {onApplyVideoBgRemoval && method !== 'grabcut' && (
              <button
                type="button"
                onClick={() =>
                  onApplyVideoBgRemoval({
                    enabled: true,
                    method: method === 'chroma' ? 'chroma' : 'depth',
                    bgMode:
                      bgMode === 'custom_image'
                        ? 'image'
                        : bgMode === 'transparent'
                        ? 'black'
                        : bgMode,
                    bgColor,
                    bgColor2,
                    bgImageFilename: uploadedBgFilename,
                    chromaColor,
                    similarity: tolerance,
                    blend: spill,
                    threshold,
                  })
                }
                className="w-full py-2 rounded-xl bg-[#FF5C35]/15 hover:bg-[#FF5C35]/25 border border-[#FF5C35]/50 text-[#FF7D5C] text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Apply to Full Video Render</span>
              </button>
            )}
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>

        {/* Preview Column */}
        <div className={`lg:col-span-7 rounded-xl border p-4 flex flex-col justify-between min-h-[340px] ${subPanel}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <span className="text-xs font-semibold">
              {result ? `Output Ready (${result.engineUsed})` : 'Preview Stage'}
            </span>
            {result && (
              <div className="flex flex-wrap items-center gap-2">
                {sourcePreview && (
                  <button
                    type="button"
                    onMouseDown={() => setCompareOriginal(true)}
                    onMouseUp={() => setCompareOriginal(false)}
                    onMouseLeave={() => setCompareOriginal(false)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 ${inputCls}`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Hold to Compare</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleRunCutout(false)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 ${inputCls}`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
                {onAddOverlayToTimeline && (
                  <button
                    type="button"
                    onClick={() => onAddOverlayToTimeline(result)}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Add Cutout to Timeline</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PNG</span>
                </button>
              </div>
            )}
          </div>

          <div
            className="flex-1 rounded-xl border border-white/10 overflow-hidden flex items-center justify-center p-4 min-h-[260px]"
            style={{
              backgroundImage:
                'linear-gradient(45deg, #222633 25%, transparent 25%), linear-gradient(-45deg, #222633 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #222633 75%), linear-gradient(-45deg, transparent 75%, #222633 75%)',
              backgroundSize: '20px 20px',
              backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
              backgroundColor: '#161923',
            }}
          >
            {compareOriginal && sourcePreview ? (
              <img
                src={sourcePreview}
                alt="Original compare"
                className="max-h-[380px] object-contain rounded-lg shadow-xl"
              />
            ) : result ? (
              <canvas
                ref={refineCanvasRef}
                onPointerDown={(e) => {
                  if (brushMode === 'off') return;
                  isBrushingRef.current = true;
                  paintBrushAt(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (isBrushingRef.current) paintBrushAt(e.clientX, e.clientY);
                }}
                onPointerUp={handleBrushEnd}
                onPointerLeave={handleBrushEnd}
                className={`max-h-[380px] max-w-full object-contain rounded-lg shadow-xl ${
                  brushMode !== 'off' ? 'cursor-crosshair' : ''
                }`}
              />
            ) : sourcePreview ? (
              <img
                src={sourcePreview}
                alt="Source upload"
                className="max-h-[380px] object-contain rounded-lg shadow-xl"
              />
            ) : (
              <div className="text-center text-gray-400 space-y-2 py-8">
                <ImageIcon className="w-10 h-10 mx-auto opacity-50" />
                <p className="text-xs">
                  Upload a portrait, product, or studio frame — choose Transparent PNG, Custom Backdrop, or Sticker Outline.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default BackgroundRemoverTool;
