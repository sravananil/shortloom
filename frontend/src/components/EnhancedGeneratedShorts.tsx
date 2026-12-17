import React, { useState, useRef } from 'react';
import {
  Download,
  Share2,
  Copy,
  MessageCircle,
  Sparkles,
  TrendingUp,
  Hash,
  FileText,
  Check,
  SlidersHorizontal,
  Trash2,
  Wand2,
  Flame,
  Link,
  MessageSquare,
} from 'lucide-react';
import { API_BASE_URL, makeAuthenticatedRequest } from '../auth';
import DownloadModal from './DownloadModal';
import AIMetadataStudioModal from './AIMetadataStudioModal';
import { VideoClip as BaseVideoClip } from '../types/ai';

export interface VideoClip extends BaseVideoClip {
  start_time: number;
  end_time: number;
  duration: number;
  score: number;
  srtUrl?: string | null;
  thumbnail_url?: string | null;
  engagement?: {
    predictedViews: number;
    predictedLikes: number;
    predictedShares: number;
    viralPotential: number;
  };
}

const EnhancedClipCard: React.FC<{
  clip: VideoClip;
  onDelete?: (clipId: string) => void;
  onClipUpdated?: (updated: Partial<VideoClip> & { id?: string; filename?: string }) => void;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: (clipId: string) => void;
}> = ({ clip, onDelete, onClipUpdated, selectable, selected, onToggleSelect }) => {
  const [copied, setCopied] = useState<string | null>(null);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [showAiStudio, setShowAiStudio] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  const titleText = clip.title || 'Generated Short Clip';
  const titleOptions = Array.isArray(clip.titles) && clip.titles.length > 1 ? clip.titles : [];
  const descText = clip.description || 'Optimized short clip ready for publishing.';
  const hashtags = Array.isArray(clip.hashtags) && clip.hashtags.length > 0 ? clip.hashtags : ['#shorts'];
  const engagement = clip.engagement || {
    predictedViews: Math.floor((clip.score || 75) * 100),
    predictedLikes: Math.floor((clip.score || 75) * 10),
    predictedShares: Math.floor(clip.score || 75),
    viralPotential: Math.round(clip.score || 75),
  };

  const handleSelectAbTitle = async (pickedTitle: string) => {
    if (onClipUpdated) {
      onClipUpdated({ id: clip.id, filename: clip.filename, title: pickedTitle });
    }
    if (clip.id) {
      try {
        await makeAuthenticatedRequest(`${API_BASE_URL}/clips/${clip.id}/metadata`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: pickedTitle }),
        });
      } catch {
        // UI state already updated
      }
    }
  };

  const copyToClipboard = async (text: string, type: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(type);
    setTimeout(() => setCopied(null), 2000);
  };

  const handleShare = async () => {
    const shareUrl = `${API_BASE_URL}${clip.url}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: titleText, text: descText, url: shareUrl });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await copyToClipboard(shareUrl, 'share');
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const formatNumber = (num: number) => (num >= 1000 ? `${(num / 1000).toFixed(1)}K` : num.toString());

  const getScoreColor = (score: number) => {
    if (score >= 85) return 'bg-emerald-500';
    if (score >= 70) return 'bg-amber-500';
    return 'bg-rose-500';
  };

  return (
    <div
      className={`flex flex-col lg:flex-row gap-6 p-6 bg-white dark:bg-gray-800 border rounded-2xl shadow-lg hover:shadow-xl transition-all duration-300 ${
        selected
          ? 'border-[#FF5C35] ring-2 ring-[#FF5C35]/30'
          : 'border-gray-200 dark:border-gray-700'
      }`}
    >
      {/* Video Section */}
      <div className="lg:w-80 shrink-0">
        {selectable && clip.id && onToggleSelect && (
          <label className="mb-2 inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-gray-600 dark:text-gray-300">
            <input
              type="checkbox"
              checked={Boolean(selected)}
              onChange={() => onToggleSelect(clip.id!)}
              className="w-4 h-4 accent-[#FF5C35]"
            />
            <span>{selected ? 'Selected for Batch Export' : 'Select for Batch Queue'}</span>
          </label>
        )}
        <div
          className="relative bg-black rounded-xl overflow-hidden"
          style={{ aspectRatio: clip.aspect_ratio || '9 / 16', maxWidth: '320px', margin: '0 auto' }}
        >
          <div
            className={`absolute top-3 right-3 ${getScoreColor(
              clip.score
            )} text-white px-2.5 py-1 rounded-full text-xs font-bold z-10 shadow`}
          >
            {Math.round(clip.score)}%
          </div>

          <div className="absolute top-3 left-3 flex flex-wrap gap-1 z-10">
            {clip.quality && (
              <span className="bg-blue-600/90 text-white px-2 py-0.5 rounded text-[11px] font-medium">
                {clip.quality}
              </span>
            )}
            {clip.category && clip.category !== 'general' && (
              <span className="bg-slate-800/90 text-white px-2 py-0.5 rounded text-[11px] font-medium capitalize">
                {clip.category}
              </span>
            )}
            {clip.captions_added && (
              <span className="bg-emerald-600/90 text-white px-2 py-0.5 rounded text-[11px] font-medium">
                CC (EN)
              </span>
            )}
            {clip.thumbnail_url && (
              <span className="bg-[#FF5C35]/90 text-white px-2 py-0.5 rounded text-[11px] font-medium">
                Cover Ready
              </span>
            )}
          </div>

          <video
            ref={videoRef}
            src={`${API_BASE_URL}${clip.url}`}
            className="w-full h-full object-contain"
            controls
            preload="metadata"
            style={{ background: '#000' }}
          >
            {clip.srtUrl && (
              <track label="English" kind="subtitles" srcLang="en" src={`${API_BASE_URL}${clip.srtUrl}`} default />
            )}
          </video>
        </div>

        <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400 mt-2 px-1">
          <span>
            {formatTime(clip.start_time)} – {formatTime(clip.end_time)}
          </span>
          <span>Duration: {formatTime(clip.duration)}</span>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-2 mt-3">
          <button
            onClick={() => {
              const targetClip = clip.base_filename || clip.filename;
              window.open(`/?editor=1&clip=${encodeURIComponent(targetClip)}`, '_blank');
            }}
            className="flex-1 bg-slate-900 hover:bg-slate-800 text-white py-2 px-3 rounded-lg font-medium transition-all flex items-center justify-center gap-1.5 text-sm"
            title="Open ShortLoom Studio"
          >
            <SlidersHorizontal className="w-4 h-4 text-[#FF5C35]" />
            <span>Edit</span>
          </button>

          <button
            onClick={() => setShowDownloadModal(true)}
            className="flex-1 bg-gradient-to-r from-purple-500 to-pink-500 text-white py-2 px-3 rounded-lg font-medium hover:shadow-lg transition-all flex items-center justify-center gap-1.5 text-sm"
          >
            <Download className="w-4 h-4" />
            <span>Download</span>
          </button>

          <button
            onClick={handleShare}
            title={copied === 'share' ? 'Link copied!' : 'Share clip link'}
            className="bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 p-2 rounded-lg transition-colors"
          >
            {copied === 'share' ? <Check className="w-4 h-4 text-emerald-500" /> : <Share2 className="w-4 h-4" />}
          </button>

          {onDelete && clip.id && (
            <button
              onClick={() => onDelete(clip.id!)}
              title="Delete clip"
              className="bg-red-50 dark:bg-red-900/30 hover:bg-red-100 dark:hover:bg-red-900/50 text-red-600 dark:text-red-400 p-2 rounded-lg transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <DownloadModal
        isOpen={showDownloadModal}
        onClose={() => setShowDownloadModal(false)}
        videoUrl={`${API_BASE_URL}${clip.url}`}
        defaultFilename={clip.filename}
        duration={clip.duration}
        aspectRatio={clip.aspect_ratio}
        hasCaptions={clip.captions_added}
      />

      <AIMetadataStudioModal
        isOpen={showAiStudio}
        clip={clip}
        onClose={() => setShowAiStudio(false)}
        onSaved={(updated) => {
          if (onClipUpdated) onClipUpdated(updated);
        }}
      />

      {/* Metadata & Insights */}
      <div className="flex-1 min-w-0 flex flex-col justify-between space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-purple-500" />
              <span>AI Metadata &amp; Viral Trends</span>
            </h3>
            {clip.ai_model && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 font-mono">
                {clip.ai_model}
              </span>
            )}
            {clip.trend_insights && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 font-medium inline-flex items-center gap-1">
                <Flame className="w-3 h-3" />
                Apify Trends ({clip.trend_insights.source === 'apify_live' ? 'Live' : 'Niche'})
              </span>
            )}
            {clip.reference_style && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300 font-medium inline-flex items-center gap-1">
                <Link className="w-3 h-3" />
                Ref Matched
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {clip.platform && (
              <span className="text-xs px-2.5 py-1 rounded-full bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 font-medium capitalize">
                {clip.platform}
              </span>
            )}
            <button
              type="button"
              onClick={() => copyToClipboard(`${titleText}\n\n${descText}\n\n${hashtags.join(' ')}`, 'all')}
              className="text-xs px-2.5 py-1 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-1"
            >
              {copied === 'all' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied === 'all' ? 'Copied All' : 'Copy All'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAiStudio(true)}
              className="text-xs px-3 py-1 rounded-lg bg-gradient-to-r from-purple-600 to-pink-600 hover:opacity-95 text-white font-semibold flex items-center gap-1.5 shadow-sm"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>AI Studio / Regenerate</span>
            </button>
          </div>
        </div>

        {/* Title + A/B Options + Hook Line */}
        <div className="bg-amber-50/70 dark:bg-gray-700/60 rounded-xl p-4 border border-amber-200 dark:border-gray-600 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" />
              Suggested Title
            </span>
            <button
              onClick={() => copyToClipboard(titleText, 'title')}
              className="text-amber-700 dark:text-amber-300 hover:opacity-75 p-1"
            >
              {copied === 'title' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
          <p className="text-gray-900 dark:text-white font-semibold">{titleText}</p>
          {titleOptions.length > 0 && (
            <div className="pt-1 flex flex-wrap gap-1.5">
              {titleOptions.map((opt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectAbTitle(opt)}
                  className={`text-[11px] px-2.5 py-1 rounded-lg border text-left transition-colors ${
                    opt === titleText
                      ? 'bg-purple-600 text-white border-purple-600 font-semibold'
                      : 'bg-white/70 dark:bg-gray-800/70 border-amber-300/70 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:border-purple-400'
                  }`}
                >
                  A/B #{idx + 1}: {opt.length > 48 ? `${opt.slice(0, 48)}…` : opt}
                </button>
              ))}
            </div>
          )}
          {clip.hook_line && (
            <div className="pt-1 flex items-center justify-between gap-2 text-xs">
              <span className="px-2 py-0.5 rounded bg-orange-500/15 text-orange-700 dark:text-orange-300 font-semibold">
                On-Screen 0–3s Hook: {clip.hook_line}
              </span>
              <button
                type="button"
                onClick={() => copyToClipboard(clip.hook_line || '', 'hook')}
                className="text-[11px] text-amber-700 dark:text-amber-300 hover:underline"
              >
                {copied === 'hook' ? 'Copied' : 'Copy Hook'}
              </button>
            </div>
          )}
        </div>

        {/* Description */}
        <div className="bg-amber-50/70 dark:bg-gray-700/60 rounded-xl p-4 border border-amber-200 dark:border-gray-600">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <MessageCircle className="w-3.5 h-3.5" />
              Description
            </span>
            <button
              onClick={() => copyToClipboard(descText, 'description')}
              className="text-amber-700 dark:text-amber-300 hover:opacity-75 p-1"
            >
              {copied === 'description' ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
          <p className="text-gray-800 dark:text-gray-200 text-sm leading-relaxed">{descText}</p>
        </div>

        {/* Hashtags */}
        <div className="bg-amber-50/70 dark:bg-gray-700/60 rounded-xl p-4 border border-amber-200 dark:border-gray-600">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <Hash className="w-3.5 h-3.5" />
              Trending Hashtags
            </span>
            <button
              onClick={() => copyToClipboard(hashtags.join(' '), 'hashtags')}
              className="text-amber-700 dark:text-amber-300 hover:opacity-75 p-1 text-xs flex items-center gap-1"
            >
              {copied === 'hashtags' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {hashtags.map((tag, idx) => (
              <span
                key={idx}
                onClick={() => copyToClipboard(tag, `tag-${idx}`)}
                className="bg-amber-200/80 dark:bg-gray-600 text-amber-900 dark:text-gray-100 px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer hover:opacity-80"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>

        {clip.pinned_comment && (
          <div className="bg-emerald-50/70 dark:bg-emerald-900/20 rounded-xl px-4 py-3 border border-emerald-200 dark:border-emerald-700/40 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                <MessageSquare className="w-3 h-3" />
                <span>Pinned Comment CTA</span>
              </div>
              <p className="text-xs text-gray-800 dark:text-gray-200 truncate">{clip.pinned_comment}</p>
            </div>
            <button
              type="button"
              onClick={() => copyToClipboard(clip.pinned_comment || '', 'pinned')}
              className="text-emerald-700 dark:text-emerald-300 hover:opacity-75 p-1 shrink-0"
            >
              {copied === 'pinned' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}

        {/* Engagement Score */}
        <div className="bg-blue-50/70 dark:bg-gray-700/60 rounded-xl p-3.5 border border-blue-200 dark:border-gray-600">
          <div className="flex items-center gap-2 mb-2 text-xs font-semibold text-blue-800 dark:text-blue-300">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Clip Score Breakdown</span>
          </div>
          <div className="grid grid-cols-4 gap-2 text-center text-xs">
            <div className="bg-white/75 dark:bg-gray-800 rounded-lg p-2">
              <div className="font-bold text-gray-900 dark:text-white">{formatNumber(engagement.predictedViews)}</div>
              <div className="text-gray-500 dark:text-gray-400">Est. Views</div>
            </div>
            <div className="bg-white/75 dark:bg-gray-800 rounded-lg p-2">
              <div className="font-bold text-gray-900 dark:text-white">{formatNumber(engagement.predictedLikes)}</div>
              <div className="text-gray-500 dark:text-gray-400">Est. Likes</div>
            </div>
            <div className="bg-white/75 dark:bg-gray-800 rounded-lg p-2">
              <div className="font-bold text-gray-900 dark:text-white">{formatNumber(engagement.predictedShares)}</div>
              <div className="text-gray-500 dark:text-gray-400">Est. Shares</div>
            </div>
            <div className="bg-white/75 dark:bg-gray-800 rounded-lg p-2">
              <div className="font-bold text-gray-900 dark:text-white">{engagement.viralPotential}%</div>
              <div className="text-gray-500 dark:text-gray-400">Score</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const EnhancedGeneratedShorts: React.FC<{
  clips: VideoClip[];
  heading?: string;
  subtitle?: string;
  onDeleteClip?: (clipId: string) => void;
  onClipUpdated?: (updated: Partial<VideoClip> & { id?: string; filename?: string }) => void;
  selectable?: boolean;
  selectedIds?: string[];
  onToggleSelect?: (clipId: string) => void;
}> = ({ clips, heading, subtitle, onDeleteClip, onClipUpdated, selectable, selectedIds, onToggleSelect }): React.ReactElement => {
  if (clips.length === 0) return <></>;

  return (
    <section className="py-12 px-4 bg-gray-50 dark:bg-gray-900">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-10">
          <h2 className="text-3xl sm:text-4xl font-bold mb-2 text-gray-900 dark:text-white">
            {heading || 'Your Generated Shorts'}
          </h2>
          <p className="text-base sm:text-lg text-gray-600 dark:text-gray-400">
            {subtitle || `${clips.length} short clip(s) ready to edit, download, and publish`}
          </p>
        </div>
        <div className="space-y-6">
          {clips.map((clip, index) => (
            <EnhancedClipCard
              key={clip.id || clip.filename || index}
              clip={clip}
              onDelete={onDeleteClip}
              onClipUpdated={onClipUpdated}
              selectable={selectable}
              selected={Boolean(clip.id && selectedIds?.includes(clip.id))}
              onToggleSelect={onToggleSelect}
            />
          ))}
        </div>
      </div>
    </section>
  );
};

export default EnhancedGeneratedShorts;
