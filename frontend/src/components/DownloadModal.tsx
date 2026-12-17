import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileVideo,
  Film,
  Loader2,
  Music,
  Captions,
  X,
} from 'lucide-react';

export interface DownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
  videoUrl: string;
  defaultFilename: string;
  duration?: number;
  aspectRatio?: string;
  width?: number;
  height?: number;
  hasCaptions?: boolean;
  bgMusic?: string | null;
}

const stripMp4 = (name: string) => name.replace(/\.mp4$/i, '').trim() || 'shortloom_clip';

const sanitizeStem = (stem: string) =>
  stem
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '') || 'shortloom_clip';

const formatDuration = (secs?: number) => {
  if (!secs || !Number.isFinite(secs)) return '--:--';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
};

const formatBytes = (bytes: number | null) => {
  if (!bytes || bytes <= 0) return 'MP4 Video';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const DownloadModal: React.FC<DownloadModalProps> = ({
  isOpen,
  onClose,
  videoUrl,
  defaultFilename,
  duration,
  aspectRatio,
  width,
  height,
  hasCaptions,
  bgMusic,
}) => {
  const [fileStem, setFileStem] = useState(() => stripMp4(defaultFilename));
  const [fileSizeBytes, setFileSizeBytes] = useState<number | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFileStem(stripMp4(defaultFilename));
    setDownloadError(null);
    let cancelled = false;

    fetch(videoUrl, { method: 'HEAD' })
      .then((res) => {
        const len = res.headers.get('Content-Length');
        if (!cancelled && len) {
          const parsed = Number(len);
          if (Number.isFinite(parsed) && parsed > 0) setFileSizeBytes(parsed);
        }
      })
      .catch(() => {
        // Ignore size probe errors
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, videoUrl, defaultFilename]);

  useEffect(() => {
    if (!isOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const finalFilename = `${sanitizeStem(fileStem)}.mp4`;

  const handleDirectDownload = async () => {
    setIsDownloading(true);
    setDownloadError(null);
    const attachmentUrl = `${videoUrl}${videoUrl.includes('?') ? '&' : '?'}download=1&name=${encodeURIComponent(
      finalFilename
    )}`;

    try {
      const resp = await fetch(attachmentUrl);
      if (!resp.ok) throw new Error('Download failed');
      const blob = await resp.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = finalFilename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      onClose();
    } catch {
      try {
        const a = document.createElement('a');
        a.href = attachmentUrl;
        a.download = finalFilename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        onClose();
      } catch (err) {
        setDownloadError(err instanceof Error ? err.message : 'Unable to download file');
      }
    } finally {
      setIsDownloading(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(videoUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#111216] border border-white/10 rounded-xl shadow-2xl overflow-hidden text-[#F4F4F6]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 bg-[#15171D] border-b border-white/[0.07] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#FF5C35]/15 border border-[#FF5C35]/40 flex items-center justify-center">
              <FileVideo className="w-4 h-4 text-[#FF5C35]" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white leading-tight">Download Exported Video</h3>
              <p className="text-[11px] text-gray-400">Preview details &amp; rename before saving</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/[0.06]"
            title="Cancel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3.5">
          {/* Video Mini Preview */}
          <div className="relative bg-black rounded-lg overflow-hidden border border-white/10 flex items-center justify-center">
            <video
              src={videoUrl}
              controls
              preload="metadata"
              className="w-full max-h-52 object-contain bg-black"
            />
          </div>

          {/* Rename Input */}
          <div>
            <label className="block text-[11px] font-medium text-gray-300 mb-1">File Name</label>
            <div className="flex items-center bg-[#181A20] border border-white/10 focus-within:border-[#FF5C35] rounded-lg overflow-hidden">
              <input
                type="text"
                value={fileStem}
                onChange={(e) => setFileStem(e.target.value)}
                placeholder="Enter filename"
                className="flex-1 bg-transparent px-3 py-2 text-xs text-white focus:outline-none"
              />
              <span className="px-2.5 py-2 text-[11px] font-mono text-gray-400 bg-white/[0.04] border-l border-white/[0.07]">
                .mp4
              </span>
            </div>
          </div>

          {/* Video Details */}
          <div className="bg-[#16181F] border border-white/[0.07] rounded-lg p-3 space-y-2 text-[11px]">
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center justify-between bg-[#101216] px-2.5 py-1.5 rounded border border-white/[0.05]">
                <span className="text-gray-400">Duration</span>
                <span className="font-mono text-gray-100">{formatDuration(duration)}</span>
              </div>
              <div className="flex items-center justify-between bg-[#101216] px-2.5 py-1.5 rounded border border-white/[0.05]">
                <span className="text-gray-400">Size</span>
                <span className="font-mono text-gray-100">{formatBytes(fileSizeBytes)}</span>
              </div>
              <div className="flex items-center justify-between bg-[#101216] px-2.5 py-1.5 rounded border border-white/[0.05]">
                <span className="text-gray-400">Aspect</span>
                <span className="font-mono text-gray-100">{aspectRatio || '9:16'}</span>
              </div>
              <div className="flex items-center justify-between bg-[#101216] px-2.5 py-1.5 rounded border border-white/[0.05]">
                <span className="text-gray-400">Resolution</span>
                <span className="font-mono text-gray-100">
                  {width && height ? `${width}×${height}` : 'HD MP4'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.05] text-gray-300 text-[10px]">
                <Film className="w-3 h-3 text-[#FF5C35]" /> H.264 / AAC
              </span>
              {hasCaptions && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.05] text-gray-300 text-[10px]">
                  <Captions className="w-3 h-3 text-[#FF5C35]" /> Captions Included
                </span>
              )}
              {bgMusic && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.05] text-gray-300 text-[10px]">
                  <Music className="w-3 h-3 text-emerald-400" /> BG Audio Mixed
                </span>
              )}
            </div>
          </div>

          {downloadError && (
            <div className="text-[11px] text-red-400 bg-red-500/10 border border-red-500/25 rounded px-2.5 py-1.5">
              {downloadError}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 bg-[#15171D] border-t border-white/[0.07] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleCopyLink}
            className="px-2.5 py-1.5 rounded-lg bg-[#1D2028] hover:bg-[#252934] border border-white/10 text-gray-300 text-xs flex items-center gap-1.5 transition-colors"
            title="Copy direct video URL"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedLink ? 'Copied' : 'Copy URL'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg bg-[#1D2028] hover:bg-[#252934] border border-white/10 text-gray-300 text-xs font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDirectDownload}
              disabled={isDownloading}
              className="px-4 py-1.5 rounded-lg bg-[#FF5C35] hover:bg-[#FF6E4B] text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-[#FF5C35]/20 disabled:opacity-60 transition-colors"
            >
              {isDownloading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Downloading...</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DownloadModal;
