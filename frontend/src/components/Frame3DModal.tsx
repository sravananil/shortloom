import React, { useEffect, useRef, useState } from 'react';
import { Box, Camera, Check, Compass, Eye, Loader2, Sparkles, Upload, X } from 'lucide-react';
import { API_BASE_URL, makeAuthenticatedRequest } from '../auth';
import CustomDepthStudioModal from './CustomDepthStudioModal';

export interface Generated3DClip {
  filename: string;
  url: string;
  depth_url: string | null;
  duration: number;
  mode: string;
  insertMode: 'playhead' | 'append';
  engine?: string;
  resolution?: string;
  fps?: number;
}

interface Frame3DModalProps {
  isOpen: boolean;
  onClose: () => void;
  clipFilename: string;
  currentTime: number;
  aspectRatio: string;
  videoElement: HTMLVideoElement | null;
  onInsertClip: (clip: Generated3DClip) => void;
}

const MODES = [
  { id: 'orbit', label: 'Studio Orbit', desc: 'Smooth L ↔ R depth pan' },
  { id: 'dolly', label: '3D Push-In', desc: 'Cinematic Z-dolly focus' },
  { id: 'arc', label: 'Wide Curved Arc', desc: 'Panoramic horizon sweep' },
  { id: 'handheld', label: 'Handheld Parallax', desc: 'Natural creator float' },
] as const;

const Frame3DModal: React.FC<Frame3DModalProps> = ({
  isOpen,
  onClose,
  clipFilename,
  currentTime,
  aspectRatio,
  videoElement,
  onInsertClip,
}) => {
  const [mode, setMode] = useState<'orbit' | 'dolly' | 'arc' | 'handheld'>('dolly');
  const [angleDeg, setAngleDeg] = useState(30);
  const [depthStrength, setDepthStrength] = useState(0.9);
  const [bokehStrength, setBokehStrength] = useState(0.0);
  const [duration, setDuration] = useState(3.0);
  const [targetRatio, setTargetRatio] = useState(aspectRatio || '9:16');
  const [quality, setQuality] = useState<'1080p' | '720p'>('1080p');
  const [fps, setFps] = useState<60 | 30>(60);
  const [insertMode, setInsertMode] = useState<'playhead' | 'append'>('playhead');

  const [capturedPreview, setCapturedPreview] = useState<string | null>(null);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [depthDataUrl, setDepthDataUrl] = useState<string | null>(null);
  const [depthEngineLabel, setDepthEngineLabel] = useState<string | null>(null);
  const [isProbingDepth, setIsProbingDepth] = useState(false);
  const [showCustomStudio, setShowCustomStudio] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Omit<Generated3DClip, 'insertMode'> | null>(null);
  const [showDepthMap, setShowDepthMap] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const srcImgDataRef = useRef<ImageData | null>(null);
  const depthValuesRef = useRef<Float32Array | null>(null);
  const tiltRef = useRef({ x: 0, y: 0 });

  // Draw depth-displaced live parallax directly on canvas when hovering/dragging!
  const renderInteractiveCanvas = (nx: number, ny: number) => {
    const canvas = previewCanvasRef.current;
    const src = srcImgDataRef.current;
    const depth = depthValuesRef.current;
    if (!canvas || !src) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    if (!depth) {
      ctx.putImageData(src, 0, 0);
      return;
    }

    const out = ctx.createImageData(w, h);
    const sData = src.data;
    const oData = out.data;
    const maxShiftX = (w * 0.045) * depthStrength * (angleDeg / 40);
    const maxShiftY = (h * 0.03) * depthStrength * (angleDeg / 40);
    const zZoom = 1.07;
    const cx = (w - 1) * 0.5;
    const cy = (h - 1) * 0.5;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const d = depth[idx] - 0.42;
        const sx = Math.max(0, Math.min(w - 1, Math.round(cx + (x - cx) / zZoom + nx * maxShiftX * d)));
        const sy = Math.max(0, Math.min(h - 1, Math.round(cy + (y - cy) / zZoom + ny * maxShiftY * d)));
        const pOut = idx * 4;
        const pSrc = (sy * w + sx) * 4;
        oData[pOut] = sData[pSrc];
        oData[pOut + 1] = sData[pSrc + 1];
        oData[pOut + 2] = sData[pSrc + 2];
        oData[pOut + 3] = 255;
      }
    }
    ctx.putImageData(out, 0, 0);
  };

  // Load pixel + AI depth buffer for real-time 3D preview
  useEffect(() => {
    if (!isOpen || !capturedPreview || result) return;
    let cancelled = false;
    srcImgDataRef.current = null;
    depthValuesRef.current = null;

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = async () => {
        if (cancelled) return;
        const ratioMap: Record<string, number> = { '9:16': 9 / 16, '16:9': 16 / 9, '1:1': 1 };
        const tRatio = ratioMap[targetRatio] || 9 / 16;
        const cw = 320;
        const ch = Math.max(80, Math.round(cw / tRatio));
        const canvas = previewCanvasRef.current;
        if (!canvas) return;
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const curRatio = img.width / Math.max(1, img.height);
        let sx = 0;
        let sy = 0;
        let sw = img.width;
        let sh = img.height;
        if (curRatio > tRatio) {
          sw = img.height * tRatio;
          sx = (img.width - sw) / 2;
        } else {
          sh = img.width / tRatio;
          sy = (img.height - sh) / 2;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
        srcImgDataRef.current = ctx.getImageData(0, 0, cw, ch);

        setIsProbingDepth(true);
        try {
          let res: Response;
          if (uploadedFile) {
            const fd = new FormData();
            fd.append('image', uploadedFile);
            fd.append('aspect_ratio', targetRatio);
            res = await makeAuthenticatedRequest(`${API_BASE_URL}/estimate-depth-map`, {
              method: 'POST',
              body: fd,
            });
          } else {
            res = await makeAuthenticatedRequest(`${API_BASE_URL}/estimate-depth-map`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                filename: clipFilename,
                timestamp: currentTime,
                aspect_ratio: targetRatio,
              }),
            });
          }
          const data = await res.json().catch(() => ({}));
          if (!cancelled && res.ok && data.depth_data_url) {
            setDepthDataUrl(data.depth_data_url);
            setDepthEngineLabel(data.engine || null);
            const dImg = new Image();
            dImg.onload = () => {
              if (cancelled) return;
              const dCan = document.createElement('canvas');
              dCan.width = cw;
              dCan.height = ch;
              const dCtx = dCan.getContext('2d');
              if (!dCtx) return;
              dCtx.drawImage(dImg, 0, 0, cw, ch);
              const raw = dCtx.getImageData(0, 0, cw, ch).data;
              const floats = new Float32Array(cw * ch);
              for (let i = 0; i < cw * ch; i++) {
                floats[i] = raw[i * 4] / 255.0;
              }
              depthValuesRef.current = floats;
              renderInteractiveCanvas(tiltRef.current.x, tiltRef.current.y);
            };
            dImg.src = data.depth_data_url;
          }
        } catch {
          // Fallback smoothly to non-displaced frame
        } finally {
          if (!cancelled) setIsProbingDepth(false);
        }
      };
      img.src = capturedPreview;
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, capturedPreview, targetRatio, uploadedFile, clipFilename, currentTime, result]);

  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    setTargetRatio(aspectRatio || '9:16');
    setError(null);
    setResult(null);
    setUploadedFile(null);
    setDepthDataUrl(null);
    setShowDepthMap(false);
    setDepthEngineLabel(null);
    setShowCustomStudio(false);
    tiltRef.current = { x: 0, y: 0 };

    if (videoElement && videoElement.videoWidth > 0 && videoElement.videoHeight > 0) {
      try {
        const c = document.createElement('canvas');
        c.width = videoElement.videoWidth;
        c.height = videoElement.videoHeight;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(videoElement, 0, 0, c.width, c.height);
          setCapturedPreview(c.toDataURL('image/jpeg', 0.88));
        }
      } catch {
        setCapturedPreview(null);
      }
    } else {
      setCapturedPreview(null);
    }
  }, [isOpen, videoElement, aspectRatio]);

  if (!isOpen) return null;

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setUploadedFile(f);
    setResult(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setCapturedPreview(reader.result);
    };
    reader.readAsDataURL(f);
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    setError(null);
    try {
      let res: Response;
      if (uploadedFile) {
        const fd = new FormData();
        fd.append('image', uploadedFile);
        fd.append('mode', mode);
        fd.append('angle_deg', String(angleDeg));
        fd.append('depth_strength', String(depthStrength));
        fd.append('bokeh', String(bokehStrength));
        fd.append('duration', String(duration));
        fd.append('aspect_ratio', targetRatio);
        fd.append('quality', quality);
        fd.append('fps', String(fps));
        res = await makeAuthenticatedRequest(`${API_BASE_URL}/generate-3d-frame`, {
          method: 'POST',
          body: fd,
        });
      } else {
        res = await makeAuthenticatedRequest(`${API_BASE_URL}/generate-3d-frame`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename: clipFilename,
            timestamp: currentTime,
            mode,
            angle_deg: angleDeg,
            depth_strength: depthStrength,
            bokeh: bokehStrength,
            duration,
            aspect_ratio: targetRatio,
            quality,
            fps,
          }),
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '3D Frame generation failed');
      if (data.engine) setDepthEngineLabel(data.engine);
      setResult({
        filename: data.filename,
        url: data.url,
        depth_url: data.depth_url || null,
        duration: data.duration || duration,
        mode: data.mode || mode,
        engine: data.engine,
        resolution: data.resolution,
        fps: data.fps,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : '3D Frame synthesis failed');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && !showCustomStudio) {
            onClose();
          }
        }}
      >
        <div
          className="w-full max-w-2xl bg-[#111216] border border-white/10 rounded-xl shadow-2xl overflow-hidden text-[#F4F4F6]"
          onClick={(e) => e.stopPropagation()}
        >
        <div className="px-4 py-3 bg-[#15171D] border-b border-white/[0.07] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#FF5C35]/15 border border-[#FF5C35]/40 flex items-center justify-center">
              <Box className="w-4 h-4 text-[#FF5C35]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-white">3D Frame Studio B-Roll</h3>
                {depthEngineLabel && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[9px] font-mono text-emerald-300">
                    {depthEngineLabel}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-gray-400">
                4-layer AI depth projection + occlusion inpainting (no hallucinated background)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/[0.06]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Interactive Depth-Displaced Preview Stage */}
          <div className="space-y-2">
            <div
              onPointerMove={(e) => {
                if (result) return;
                const r = e.currentTarget.getBoundingClientRect();
                const nx = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2;
                const ny = ((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2;
                tiltRef.current = { x: nx, y: ny };
                renderInteractiveCanvas(nx, ny);
              }}
              onPointerLeave={() => {
                tiltRef.current = { x: 0, y: 0 };
                renderInteractiveCanvas(0, 0);
              }}
              className="relative h-64 bg-black rounded-lg border border-white/10 overflow-hidden flex items-center justify-center"
            >
              {result ? (
                showDepthMap && result.depth_url ? (
                  <img
                    src={`${API_BASE_URL}${result.depth_url}`}
                    alt="Depth map"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <video
                    src={`${API_BASE_URL}${result.url}`}
                    controls
                    autoPlay
                    loop
                    playsInline
                    className="w-full h-full object-contain"
                  />
                )
              ) : capturedPreview ? (
                <canvas
                  ref={previewCanvasRef}
                  className="max-w-full max-h-full object-contain cursor-crosshair"
                />
              ) : (
                <div className="text-xs text-gray-500 flex flex-col items-center gap-2">
                  <Camera className="w-6 h-6" />
                  <span>Move playhead or upload a studio image</span>
                </div>
              )}

              {!result && capturedPreview && (
                <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/75 border border-white/10 text-[10px] text-gray-200 pointer-events-none">
                  {isProbingDepth
                    ? 'Computing AI depth layers...'
                    : depthValuesRef.current
                    ? 'Live AI Depth Parallax — move cursor'
                    : 'Move cursor to preview studio'}
                </span>
              )}
              {result?.resolution && (
                <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/75 border border-white/10 text-[9px] font-mono text-gray-200">
                  {result.resolution} • {result.fps || fps}fps
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleUploadImage}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 py-1.5 px-2.5 rounded-md bg-[#181A20] hover:bg-[#22252E] border border-white/10 text-[11px] text-gray-200 flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5 text-[#FF5C35]" />
                <span>{uploadedFile ? uploadedFile.name.slice(0, 18) : 'Upload Studio Photo'}</span>
              </button>
              {result?.depth_url && (
                <button
                  type="button"
                  onClick={() => setShowDepthMap((d) => !d)}
                  className={`px-2.5 py-1.5 rounded-md border text-[11px] flex items-center gap-1 ${
                    showDepthMap
                      ? 'bg-[#FF5C35]/15 border-[#FF5C35] text-[#FF7D5C]'
                      : 'bg-[#181A20] border-white/10 text-gray-300'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{showDepthMap ? '3D Video' : 'Depth Map'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Controls */}
          <div className="space-y-2.5 text-xs">
            <div>
              <label className="block text-[11px] text-gray-400 mb-1">Camera Motion</label>
              <div className="grid grid-cols-2 gap-1.5">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`p-2 rounded-lg border text-left transition-colors ${
                      mode === m.id
                        ? 'border-[#FF5C35] bg-[#FF5C35]/10 text-white'
                        : 'border-white/[0.08] bg-[#16181F] text-gray-300 hover:border-white/20'
                    }`}
                  >
                    <div className="text-[11px] font-semibold">{m.label}</div>
                    <div className="text-[9px] text-gray-400">{m.desc}</div>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowCustomStudio(true)}
                className="mt-1.5 w-full p-2 rounded-lg border border-[#FF5C35]/45 bg-[#FF5C35]/10 hover:bg-[#FF5C35]/20 flex items-center justify-between text-left transition-colors"
              >
                <div>
                  <div className="text-[11px] font-semibold text-white">Custom Depth</div>
                  <div className="text-[9px] text-[#FF7D5C]">edit camera movements + motion</div>
                </div>
                <Compass className="w-4 h-4 text-[#FF5C35] shrink-0" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                  <span>Angle Sweep</span>
                  <span className="font-mono text-[#FF7D5C]">±{angleDeg}°</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={60}
                  step={5}
                  value={angleDeg}
                  onChange={(e) => setAngleDeg(Number(e.target.value))}
                  className="w-full accent-[#FF5C35]"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                  <span>Depth Pop</span>
                  <span className="font-mono text-[#FF7D5C]">{depthStrength.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={1.4}
                  step={0.05}
                  value={depthStrength}
                  onChange={(e) => setDepthStrength(Number(e.target.value))}
                  className="w-full accent-[#FF5C35]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                  <span>DoF Bokeh Blur</span>
                  <span className="font-mono text-[#FF7D5C]">{Math.round(bokehStrength * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={bokehStrength}
                  onChange={(e) => setBokehStrength(Number(e.target.value))}
                  className="w-full accent-[#FF5C35]"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                  <span>B-Roll Duration</span>
                  <span className="font-mono text-[#FF7D5C]">{duration.toFixed(1)}s</span>
                </div>
                <input
                  type="range"
                  min={1.5}
                  max={6.0}
                  step={0.5}
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  className="w-full accent-[#FF5C35]"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <div>
                <label className="block text-[9px] text-gray-400 mb-0.5">Frame Crop</label>
                <select
                  value={targetRatio}
                  onChange={(e) => setTargetRatio(e.target.value)}
                  className="w-full px-2 py-1 rounded bg-[#16181F] border border-white/[0.08] text-[11px] text-gray-200"
                >
                  <option value="9:16">9:16</option>
                  <option value="16:9">16:9</option>
                  <option value="1:1">1:1</option>
                </select>
              </div>
              <div>
                <label className="block text-[9px] text-gray-400 mb-0.5">Resolution</label>
                <select
                  value={quality}
                  onChange={(e) => setQuality(e.target.value as '1080p' | '720p')}
                  className="w-full px-2 py-1 rounded bg-[#16181F] border border-white/[0.08] text-[11px] text-gray-200"
                >
                  <option value="1080p">1080p HD</option>
                  <option value="720p">720p Fast</option>
                </select>
              </div>
              <div>
                <label className="block text-[9px] text-gray-400 mb-0.5">Smoothness</label>
                <select
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value) as 60 | 30)}
                  className="w-full px-2 py-1 rounded bg-[#16181F] border border-white/[0.08] text-[11px] text-gray-200"
                >
                  <option value={60}>60 FPS</option>
                  <option value={30}>30 FPS</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[10px] text-gray-400 mb-1">Timeline Placement</label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setInsertMode('playhead')}
                  className={`py-1 rounded border text-[11px] ${
                    insertMode === 'playhead'
                      ? 'border-[#FF5C35] bg-[#FF5C35]/15 text-[#FF7D5C]'
                      : 'border-white/[0.08] bg-[#16181F] text-gray-300'
                  }`}
                >
                  Insert at Playhead
                </button>
                <button
                  type="button"
                  onClick={() => setInsertMode('append')}
                  className={`py-1 rounded border text-[11px] ${
                    insertMode === 'append'
                      ? 'border-[#FF5C35] bg-[#FF5C35]/15 text-[#FF7D5C]'
                      : 'border-white/[0.08] bg-[#16181F] text-gray-300'
                  }`}
                >
                  Append to End
                </button>
              </div>
            </div>

            {error && (
              <div className="p-2 rounded bg-red-500/10 border border-red-500/30 text-[11px] text-red-400">
                {error}
              </div>
            )}
          </div>
        </div>

        <div className="px-4 py-3 bg-[#15171D] border-t border-white/[0.07] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-[#1D2028] hover:bg-[#252934] border border-white/10 text-gray-300 text-xs"
          >
            Cancel
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating}
              className="px-3.5 py-1.5 rounded-lg bg-[#1E222B] hover:bg-[#272C37] border border-[#FF5C35]/50 text-[#FF7D5C] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Synthesizing 3D...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{result ? 'Regenerate 3D' : 'Generate 3D Video'}</span>
                </>
              )}
            </button>

            {result && (
              <button
                type="button"
                onClick={() => {
                  onInsertClip({ ...result, insertMode });
                  onClose();
                }}
                className="px-4 py-1.5 rounded-lg bg-[#FF5C35] hover:bg-[#FF6E4B] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Add to Timeline</span>
              </button>
            )}
          </div>
        </div>
        </div>
      </div>

      <CustomDepthStudioModal
        isOpen={showCustomStudio}
        onClose={() => setShowCustomStudio(false)}
        clipFilename={clipFilename}
        clipTimestamp={currentTime}
        aspectRatio={targetRatio}
        capturedDataUrl={capturedPreview}
        uploadedFile={uploadedFile}
        depthDataUrl={depthDataUrl}
        engineLabel={depthEngineLabel}
        onInsertClip={(clip) => {
          onInsertClip(clip);
          onClose();
        }}
      />
    </>
  );
};

export default Frame3DModal;
