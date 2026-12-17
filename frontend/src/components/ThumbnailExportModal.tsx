import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  Download,
  Monitor,
  Moon,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import {
  buildPdfFromJpegDataUrl,
  estimateDataUrlBytes,
  formatByteSize,
} from '../utils/pdfExport';

export type ExportFormat = 'png' | 'jpg' | 'webp' | 'pdf';

interface ThumbnailExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  designTitle: string;
  canvasW: number;
  canvasH: number;
  renderPreviewDataUrl: (
    mime: 'image/png' | 'image/jpeg' | 'image/webp',
    quality: number,
    targetW?: number,
    targetH?: number,
    transparentBg?: boolean
  ) => Promise<string>;
  clipFilename?: string;
  onSaveClipCover?: () => Promise<void>;
  isBusy?: boolean;
}

const RESOLUTION_OPTIONS = [
  { id: 'native', label: 'Native Canvas Size', w: 0, h: 0 },
  { id: 'yt_hd', label: '1280 × 720 (YouTube HD)', w: 1280, h: 720 },
  { id: 'fhd', label: '1920 × 1080 (Full HD)', w: 1920, h: 1080 },
  { id: 'uhd', label: '3840 × 2160 (4K Ultra HD)', w: 3840, h: 2160 },
];

const ThumbnailExportModal: React.FC<ThumbnailExportModalProps> = ({
  isOpen,
  onClose,
  designTitle,
  canvasW,
  canvasH,
  renderPreviewDataUrl,
  clipFilename,
  onSaveClipCover,
  isBusy,
}) => {
  const [fileName, setFileName] = useState(designTitle);
  const [format, setFormat] = useState<ExportFormat>('png');
  const [resOptionId, setResOptionId] = useState('yt_hd');
  const [qualityPct, setQualityPct] = useState(95);
  const [colorProfile, setColorProfile] = useState<'srgb' | 'p3' | 'rec709'>('srgb');
  const [transparentBg, setTransparentBg] = useState(false);
  const [saveHistory, setSaveHistory] = useState(true);
  const [checkSafeArea, setCheckSafeArea] = useState(true);
  const [feedMode, setFeedMode] = useState<'desktop' | 'mobile' | 'dark'>('desktop');

  const [previewUrl, setPreviewUrl] = useState('');
  const [estimatedBytes, setEstimatedBytes] = useState(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setFileName(designTitle.replace(/\s+/g, '_'));
      setResOptionId(canvasW === 1280 && canvasH === 720 ? 'yt_hd' : 'native');
    }
  }, [isOpen, designTitle, canvasW, canvasH]);

  const targetRes = RESOLUTION_OPTIONS.find((r) => r.id === resOptionId) || RESOLUTION_OPTIONS[0];
  const outW = targetRes.w > 0 ? targetRes.w : canvasW;
  const outH = targetRes.h > 0 ? targetRes.h : canvasH;

  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    const timer = window.setTimeout(async () => {
      const mime =
        format === 'png'
          ? 'image/png'
          : format === 'webp'
          ? 'image/webp'
          : 'image/jpeg';
      const url = await renderPreviewDataUrl(
        mime,
        qualityPct / 100,
        outW,
        outH,
        transparentBg && format !== 'jpg'
      );
      if (!alive || !url) return;
      setPreviewUrl(url);
      setEstimatedBytes(estimateDataUrlBytes(url));
    }, 80);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [isOpen, format, qualityPct, outW, outH, transparentBg, renderPreviewDataUrl]);

  if (!isOpen) return null;

  const isUnderYtLimit = estimatedBytes === 0 || estimatedBytes <= 2 * 1024 * 1024;
  const cleanName = (fileName.trim() || 'shortloom_thumbnail').replace(/[^a-zA-Z0-9_-]+/g, '_');

  const handleDownload = async () => {
    setExporting(true);
    try {
      if (format === 'pdf') {
        const jpgUrl = await renderPreviewDataUrl('image/jpeg', Math.max(0.85, qualityPct / 100), outW, outH, false);
        if (!jpgUrl) return;
        const pdfBlob = buildPdfFromJpegDataUrl(jpgUrl, outW, outH);
        const url = URL.createObjectURL(pdfBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${cleanName}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setToastMsg(`Downloaded ${cleanName}.pdf (${outW}×${outH})`);
        return;
      }

      const mime =
        format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
      const dataUrl = await renderPreviewDataUrl(
        mime,
        qualityPct / 100,
        outW,
        outH,
        transparentBg && format !== 'jpg'
      );
      if (!dataUrl) return;
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${cleanName}.${format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setToastMsg(`Downloaded ${cleanName}.${format} (${formatByteSize(estimateDataUrlBytes(dataUrl))})`);
    } finally {
      setExporting(false);
    }
  };

  const handleCopyClipboard = async () => {
    try {
      const pngUrl = await renderPreviewDataUrl('image/png', 1, outW, outH, transparentBg);
      if (!pngUrl) return;
      const blob = await (await fetch(pngUrl)).blob();
      if (navigator.clipboard && 'ClipboardItem' in window) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setToastMsg('Copied PNG thumbnail to clipboard!');
      } else {
        setToastMsg('Clipboard image copy not supported in this browser.');
      }
    } catch {
      setToastMsg('Could not access clipboard. Use Download Thumbnail instead.');
    }
  };

  const handleShareLink = async () => {
    const shareText = `${cleanName}.${format} (${outW}×${outH}, ${colorProfile.toUpperCase()}) — created with ShortLoom Thumbnail Studio`;
    try {
      await navigator.clipboard.writeText(shareText);
      setToastMsg('Thumbnail specs & export summary copied to clipboard!');
    } catch {
      setToastMsg('Ready to share!');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-2xl bg-[#111319] border border-blue-500/35 shadow-[0_0_50px_rgba(37,99,235,0.22)] text-[#F4F5F8] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between bg-[#0D0F14]">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-white">Export Thumbnail</h2>
            <p className="text-xs text-slate-400">Ready to publish to YouTube &amp; creator feeds</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] transition"
            aria-label="Close export modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Left Preview Card */}
          <div className="md:col-span-6 flex flex-col justify-between gap-4">
            <div
              className={`rounded-xl p-3 border transition-colors ${
                feedMode === 'dark'
                  ? 'bg-[#07080B] border-white/10 text-white'
                  : feedMode === 'mobile'
                  ? 'bg-[#161820] border-white/10 text-white max-w-[300px] mx-auto w-full'
                  : 'bg-[#181B24] border-white/10 text-white'
              }`}
            >
              <div className="relative rounded-lg overflow-hidden bg-[#090A0E] aspect-video flex items-center justify-center border border-white/[0.06]">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Export feed preview"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="text-xs text-slate-500">Rendering preview...</div>
                )}
                {checkSafeArea && (
                  <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono font-bold text-white border border-white/15">
                    08:42
                  </span>
                )}
              </div>

              {feedMode !== 'desktop' && (
                <div className="mt-2.5 flex items-start gap-2.5 px-1">
                  <div className="w-7 h-7 rounded-full bg-blue-600/30 border border-blue-500/40 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{cleanName.replace(/_/g, ' ')}</div>
                    <div className="text-[10px] text-slate-400">Your Channel • 142K views • 2 hours ago</div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-col items-center gap-2.5">
              <div className="text-[11px] font-medium text-slate-400">Feed Preview</div>
              <div className="inline-flex items-center p-1 rounded-lg bg-[#0A0C10] border border-white/[0.08]">
                {(
                  [
                    { id: 'desktop', label: 'Desktop', Icon: Monitor },
                    { id: 'mobile', label: 'Mobile', Icon: Smartphone },
                    { id: 'dark', label: 'Dark Mode', Icon: Moon },
                  ] as const
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFeedMode(id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition ${
                      feedMode === id
                        ? 'bg-[#2563EB] text-white shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              <div className="text-[11px] font-mono text-slate-400">
                {outW} × {outH} px • {(outW / Math.max(1, outH)).toFixed(2)}:1
              </div>
            </div>
          </div>

          {/* Right Settings Form */}
          <div className="md:col-span-6 space-y-4">
            <div className="text-[11px] font-bold tracking-wider uppercase text-slate-400">
              Export Settings
            </div>

            {/* File Name */}
            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-4 text-xs text-slate-300">File Name</label>
              <div className="col-span-8 flex items-center bg-[#0B0D12] border border-white/10 rounded-lg overflow-hidden focus-within:border-blue-500">
                <input
                  type="text"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono text-white bg-transparent outline-none"
                />
                <span className="px-2.5 py-2 text-xs font-mono text-slate-400 bg-white/[0.04] border-l border-white/[0.08]">
                  .{format}
                </span>
              </div>
            </div>

            {/* Format */}
            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-4 text-xs text-slate-300">Format</label>
              <div className="col-span-8 grid grid-cols-4 gap-1.5">
                {(['png', 'jpg', 'webp', 'pdf'] as ExportFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setFormat(fmt)}
                    className={`py-2 rounded-lg text-xs font-bold uppercase border transition ${
                      format === fmt
                        ? 'bg-[#2563EB]/20 border-[#3B82F6] text-blue-300'
                        : 'bg-[#0B0D12] border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>

            {/* Resolution */}
            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-4 text-xs text-slate-300">Resolution</label>
              <div className="col-span-8">
                <select
                  value={resOptionId}
                  onChange={(e) => setResOptionId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0D12] border border-white/10 text-xs text-white outline-none focus:border-blue-500"
                >
                  {RESOLUTION_OPTIONS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id === 'native' ? `Native (${canvasW} × ${canvasH})` : r.label}
                    </option>
                  ))}
                </select>
                <div className="text-[10px] text-slate-500 mt-1">
                  Recommended YouTube size: 1280 × 720
                </div>
              </div>
            </div>

            {/* Quality + Size Limit Badge */}
            <div className="grid grid-cols-12 items-start gap-2">
              <label className="col-span-4 text-xs text-slate-300 pt-1">Quality</label>
              <div className="col-span-8 space-y-1.5">
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={20}
                    max={100}
                    value={qualityPct}
                    onChange={(e) => setQualityPct(Number(e.target.value))}
                    className="flex-1 accent-[#3B82F6]"
                  />
                  <span className="text-xs font-mono text-white w-9 text-right">{qualityPct}%</span>
                </div>
                <div
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium ${
                    isUnderYtLimit
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                  }`}
                >
                  <Check className="w-3 h-3" />
                  <span>
                    {formatByteSize(estimatedBytes)} —{' '}
                    {isUnderYtLimit ? 'Under 2MB YouTube limit' : 'Exceeds 2MB — lower quality or use JPG'}
                  </span>
                </div>
              </div>
            </div>

            {/* Color Profile */}
            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-4 text-xs text-slate-300">Color Profile</label>
              <div className="col-span-8">
                <select
                  value={colorProfile}
                  onChange={(e) => setColorProfile(e.target.value as 'srgb' | 'p3' | 'rec709')}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0D12] border border-white/10 text-xs text-white outline-none focus:border-blue-500"
                >
                  <option value="srgb">sRGB (Recommended)</option>
                  <option value="rec709">Rec. 709 Broadcast</option>
                  <option value="p3">Display P3 Wide</option>
                </select>
              </div>
            </div>

            {/* Checkboxes */}
            <div className="grid grid-cols-12 gap-2 pt-1">
              <div className="col-span-4" />
              <div className="col-span-8 space-y-2 text-xs text-slate-300">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={transparentBg}
                    disabled={format === 'jpg' || format === 'pdf'}
                    onChange={(e) => setTransparentBg(e.target.checked)}
                    className="rounded accent-[#2563EB]"
                  />
                  <span className={format === 'jpg' ? 'text-slate-500' : ''}>
                    Transparent Background (PNG/WEBP)
                  </span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveHistory}
                    onChange={(e) => setSaveHistory(e.target.checked)}
                    className="rounded accent-[#2563EB]"
                  />
                  <span>Save to Project History</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checkSafeArea}
                    onChange={(e) => setCheckSafeArea(e.target.checked)}
                    className="rounded accent-[#2563EB]"
                  />
                  <span>Include Safe-Area Check</span>
                </label>
              </div>
            </div>
          </div>
        </div>

        {toastMsg && (
          <div className="mx-6 mb-3 px-3.5 py-2 rounded-lg bg-blue-500/15 border border-blue-500/35 text-xs text-blue-300">
            {toastMsg}
          </div>
        )}

        {/* Footer */}
        <div className="px-6 py-4 border-t border-white/[0.08] bg-[#0D0F14] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyClipboard}
              className="px-3.5 py-2 rounded-lg bg-[#1A1D26] hover:bg-[#232734] border border-white/10 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy to Clipboard</span>
            </button>
            <button
              type="button"
              onClick={handleShareLink}
              className="px-3.5 py-2 rounded-lg bg-[#1A1D26] hover:bg-[#232734] border border-white/10 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share Link</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            {clipFilename && onSaveClipCover && (
              <button
                type="button"
                onClick={onSaveClipCover}
                disabled={isBusy}
                className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white inline-flex items-center gap-1.5 transition disabled:opacity-50"
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>Save as Clip Cover</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDownload}
              disabled={exporting}
              className="px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-bold text-white shadow-lg shadow-blue-600/30 inline-flex items-center gap-2 transition disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{exporting ? 'Exporting...' : 'Download Thumbnail'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ThumbnailExportModal;
