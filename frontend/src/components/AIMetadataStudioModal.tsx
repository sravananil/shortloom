import React, { useEffect, useState } from 'react';
import {
  Check,
  Cpu,
  Flame,
  Hash,
  Link,
  Loader2,
  MessageSquare,
  RefreshCw,
  Save,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { API_BASE_URL, makeAuthenticatedRequest } from '../auth';
import {
  AIModelOption,
  DEFAULT_AI_MODELS,
  ReferenceStyle,
  TONE_OPTIONS,
  TrendInsights,
  VideoClip,
  formatModelQuotaOption,
} from '../types/ai';

interface AIMetadataStudioModalProps {
  isOpen: boolean;
  clip: VideoClip;
  onClose: () => void;
  onSaved: (updated: Partial<VideoClip> & { id?: string; filename?: string }) => void;
}

const CATEGORY_OPTIONS = [
  { value: 'education', label: 'Education / Tutorial' },
  { value: 'dance', label: 'Dance' },
  { value: 'songs', label: 'Songs / Music' },
  { value: 'comedy', label: 'Comedy / Funny' },
  { value: 'tech', label: 'Tech / AI' },
  { value: 'vlog', label: 'Vlog / Lifestyle' },
  { value: 'gaming', label: 'Gaming' },
  { value: 'fitness', label: 'Fitness' },
  { value: 'general', label: 'Other' },
];

const PLATFORM_OPTIONS = [
  { value: 'youtube', label: 'YouTube Shorts' },
  { value: 'instagram', label: 'Instagram Reels' },
  { value: 'tiktok', label: 'TikTok' },
];

const AIMetadataStudioModal: React.FC<AIMetadataStudioModalProps> = ({
  isOpen,
  clip,
  onClose,
  onSaved,
}) => {
  const [aiModels, setAiModels] = useState<AIModelOption[]>(DEFAULT_AI_MODELS);
  const [category, setCategory] = useState(clip.category || 'general');
  const [platform, setPlatform] = useState(clip.platform || 'youtube');
  const [topicHint, setTopicHint] = useState('');
  const [videoContext, setVideoContext] = useState(clip.video_context || '');
  const [referenceUrl, setReferenceUrl] = useState(clip.reference_url || '');
  const [aiModel, setAiModel] = useState('auto');
  const [tone, setTone] = useState(clip.tone || 'viral');
  const [useApifyTrends, setUseApifyTrends] = useState(true);

  const [title, setTitle] = useState(clip.title || '');
  const [titles, setTitles] = useState<string[]>(
    Array.isArray(clip.titles) && clip.titles.length > 0
      ? clip.titles
      : clip.title
      ? [clip.title]
      : []
  );
  const [hookLine, setHookLine] = useState(clip.hook_line || '');
  const [description, setDescription] = useState(clip.description || '');
  const [hashtagsText, setHashtagsText] = useState((clip.hashtags || []).join(' '));
  const [pinnedComment, setPinnedComment] = useState(clip.pinned_comment || '');
  const [usedModelLabel, setUsedModelLabel] = useState(clip.ai_model || '');
  const [trendInsights, setTrendInsights] = useState<TrendInsights | null>(
    clip.trend_insights || null
  );
  const [refStyle, setRefStyle] = useState<ReferenceStyle | null>(
    clip.reference_style || null
  );

  const [isGenerating, setIsGenerating] = useState(false);
  const [isFetchingTrends, setIsFetchingTrends] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusOk, setStatusOk] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setCategory(clip.category || 'general');
    setPlatform(clip.platform || 'youtube');
    setVideoContext(clip.video_context || '');
    setReferenceUrl(clip.reference_url || '');
    setTone(clip.tone || 'viral');
    setTitle(clip.title || '');
    setTitles(
      Array.isArray(clip.titles) && clip.titles.length > 0
        ? clip.titles
        : clip.title
        ? [clip.title]
        : []
    );
    setHookLine(clip.hook_line || '');
    setDescription(clip.description || '');
    setHashtagsText((clip.hashtags || []).join(' '));
    setPinnedComment(clip.pinned_comment || '');
    setUsedModelLabel(clip.ai_model || '');
    setTrendInsights(clip.trend_insights || null);
    setRefStyle(clip.reference_style || null);
    setStatusError(null);
    setStatusOk(null);

    fetch(`${API_BASE_URL}/ai-models`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.models) && d.models.length > 0) {
          setAiModels(d.models);
        }
      })
      .catch(() => {});
  }, [isOpen, clip]);

  if (!isOpen) return null;

  const parseTags = (raw: string): string[] =>
    Array.from(
      new Set(
        raw
          .split(/[\s,]+/)
          .map((t) => t.replace(/[^a-zA-Z0-9_#]/g, '').replace(/^#+/, '').toLowerCase())
          .filter(Boolean)
          .map((t) => `#${t}`)
      )
    );

  const handleRefreshTrends = async () => {
    setIsFetchingTrends(true);
    setStatusError(null);
    setStatusOk(null);
    try {
      const resp = await makeAuthenticatedRequest(`${API_BASE_URL}/trends/live`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform,
          category,
          topic_hint: topicHint.trim(),
          reference_url: referenceUrl.trim(),
          force_refresh: true,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || 'Failed to fetch live Apify trends.');
      if (data.trends) setTrendInsights(data.trends);
      if (data.reference_style !== undefined) setRefStyle(data.reference_style);
      setStatusOk('Live Apify viral hooks & hashtags refreshed!');
    } catch (e) {
      setStatusError(e instanceof Error ? e.message : 'Trend refresh failed');
    } finally {
      setIsFetchingTrends(false);
    }
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    setStatusError(null);
    setStatusOk(null);
    try {
      const resp = await makeAuthenticatedRequest(`${API_BASE_URL}/generate-metadata`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clip_id: clip.id || '',
          clip_filename: clip.base_filename || clip.filename,
          platform,
          category,
          topic_hint: topicHint.trim(),
          video_context: videoContext.trim(),
          reference_url: referenceUrl.trim(),
          ai_model: aiModel,
          tone,
          use_apify_trends: useApifyTrends,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || 'Gemini generation failed.');

      const nextTitles = Array.isArray(data.titles) ? data.titles : data.title ? [data.title] : [];
      const nextTags = Array.isArray(data.hashtags) ? data.hashtags : [];
      setTitle(data.title || '');
      setTitles(nextTitles);
      setHookLine(data.hook_line || '');
      setDescription(data.description || '');
      setHashtagsText(nextTags.join(' '));
      setPinnedComment(data.pinned_comment || '');
      setUsedModelLabel(data.ai_model || aiModel);
      if (data.trend_insights) setTrendInsights(data.trend_insights);
      if (data.reference_style !== undefined) setRefStyle(data.reference_style);

      onSaved({
        id: clip.id,
        filename: clip.filename,
        category,
        platform,
        title: data.title,
        titles: nextTitles,
        hook_line: data.hook_line,
        description: data.description,
        hashtags: nextTags,
        pinned_comment: data.pinned_comment,
        ai_model: data.ai_model,
        tone,
        video_context: videoContext.trim(),
        reference_url: referenceUrl.trim(),
        trend_insights: data.trend_insights || null,
        reference_style: data.reference_style || null,
      });
      setStatusOk(`Generated via ${data.ai_model || 'Gemini'} and synced!`);
    } catch (e) {
      setStatusError(e instanceof Error ? e.message : 'Generation failed');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveManual = async () => {
    setIsSaving(true);
    setStatusError(null);
    setStatusOk(null);
    const parsedTags = parseTags(hashtagsText);
    const payload = {
      title: title.trim() || 'Generated Short Clip',
      titles,
      hook_line: hookLine.trim(),
      description: description.trim(),
      hashtags: parsedTags,
      pinned_comment: pinnedComment.trim(),
      ai_model: usedModelLabel,
      tone,
      video_context: videoContext.trim(),
      reference_url: referenceUrl.trim(),
      trend_insights: trendInsights,
      reference_style: refStyle,
    };
    try {
      if (clip.id) {
        const resp = await makeAuthenticatedRequest(`${API_BASE_URL}/clips/${clip.id}/metadata`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!resp.ok) {
          const err = await resp.json().catch(() => ({}));
          throw new Error(err.error || 'Failed to save changes.');
        }
      }
      onSaved({
        id: clip.id,
        filename: clip.filename,
        category,
        platform,
        ...payload,
      });
      setStatusOk('Saved clip metadata!');
    } catch (e) {
      setStatusError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto bg-gray-900 text-gray-100 rounded-2xl border border-gray-700 shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-gray-900/95 backdrop-blur px-6 py-4 border-b border-gray-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">
                AI Metadata &amp; Apify Trends Studio
              </h3>
              <p className="text-xs text-gray-400">
                Combines your video summary + Vosk captions + live Apify niche trends + creator style matching
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Context & Inputs */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-300 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 text-sm text-white"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-300 mb-1">Platform</label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 text-sm text-white"
              >
                {PLATFORM_OPTIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-300 mb-1">Tone</label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 text-sm text-white"
              >
                {TONE_OPTIONS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-300 mb-1">
                Topic / Song / Keyword Hint
              </label>
              <input
                type="text"
                value={topicHint}
                onChange={(e) => setTopicHint(e.target.value)}
                placeholder="e.g. FastAPI tutorial, Bollywood dance choreo, fitness myth"
                className="w-full px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 text-sm text-white placeholder-gray-500"
              />
            </div>
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-gray-300 mb-1">
                <Cpu className="w-3.5 h-3.5 text-purple-400" />
                <span>Gemini Model (Free Quota Limits)</span>
              </label>
              <select
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 text-xs sm:text-sm text-white"
              >
                {aiModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {formatModelQuotaOption(m)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Paragraph describing the video */}
          <div>
            <label className="block text-xs font-medium text-gray-300 mb-1">
              What Does This Video Cover? (Combined with Vosk Spoken Transcript)
            </label>
            <textarea
              rows={2}
              value={videoContext}
              onChange={(e) => setVideoContext(e.target.value)}
              placeholder="Explain the key moment, tutorial takeaway, dance vibe, or punchline in your Short/Reel..."
              className="w-full px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 text-sm text-white placeholder-gray-500"
            />
          </div>

          {/* Apify Trends + Reference URL */}
          <div className="p-4 rounded-xl bg-gray-800/70 border border-gray-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-white">
                <input
                  type="checkbox"
                  checked={useApifyTrends}
                  onChange={(e) => setUseApifyTrends(e.target.checked)}
                  className="w-4 h-4 accent-purple-500"
                />
                <Flame className="w-4 h-4 text-orange-400" />
                <span>Use Live Apify Viral Hook &amp; Hashtag Intelligence</span>
              </label>
              <button
                type="button"
                onClick={handleRefreshTrends}
                disabled={isFetchingTrends}
                className="px-3 py-1.5 rounded-lg bg-gray-700 hover:bg-gray-600 text-xs font-semibold text-purple-300 flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isFetchingTrends ? 'animate-spin' : ''}`} />
                <span>{isFetchingTrends ? 'Scraping Apify...' : 'Refresh Live Trends'}</span>
              </button>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-gray-300 mb-1">
                <Link className="w-3.5 h-3.5 text-sky-400" />
                <span>Creator / Reference Style URL (Optional)</span>
              </label>
              <input
                type="url"
                value={referenceUrl}
                onChange={(e) => setReferenceUrl(e.target.value)}
                placeholder="https://youtube.com/shorts/... or Instagram Reel / TikTok link to match style"
                className="w-full px-3 py-2 rounded-lg bg-gray-900 border border-gray-700 text-sm text-white placeholder-gray-500"
              />
            </div>

            {(trendInsights || refStyle) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-gray-700 text-xs">
                {trendInsights && (
                  <div className="space-y-1.5">
                    <div className="text-emerald-400 font-semibold">
                      Live Niche Trends ({trendInsights.source})
                    </div>
                    {trendInsights.top_hooks?.slice(0, 3).map((h, i) => (
                      <div key={i} className="text-gray-300 truncate">
                        • {h}
                      </div>
                    ))}
                    <div className="flex flex-wrap gap-1 pt-1">
                      {trendInsights.trending_hashtags?.slice(0, 8).map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => {
                            const cur = parseTags(hashtagsText);
                            if (!cur.includes(tag)) {
                              setHashtagsText([...cur, tag].join(' '));
                            }
                          }}
                          className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 hover:bg-purple-500/35 text-[11px]"
                          title="Click to append tag"
                        >
                          +{tag}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {refStyle && (
                  <div className="space-y-1">
                    <div className="text-sky-400 font-semibold">
                      Matched Reference ({refStyle.platform})
                    </div>
                    <div className="text-gray-200 font-medium truncate">{refStyle.title}</div>
                    <div className="text-gray-400">
                      {refStyle.author ? `@${refStyle.author} • ` : ''}
                      {refStyle.style_summary}
                    </div>
                    {refStyle.hashtags?.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {refStyle.hashtags.slice(0, 6).map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 text-[11px]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={handleGenerate}
                disabled={isGenerating}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 hover:opacity-95 text-white text-sm font-semibold flex items-center gap-2 shadow-lg disabled:opacity-50"
              >
                {isGenerating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Wand2 className="w-4 h-4" />
                )}
                <span>{isGenerating ? 'Generating with Gemini + Apify...' : 'Generate with Gemini + Apify'}</span>
              </button>
            </div>
          </div>

          {statusError && (
            <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/40 text-red-300 text-xs">
              {statusError}
            </div>
          )}
          {statusOk && (
            <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
              <Check className="w-4 h-4" />
              <span>{statusOk}</span>
            </div>
          )}

          {/* Editable Generated Results */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                Generated Metadata (Editable)
              </span>
              {usedModelLabel && (
                <span className="text-[11px] px-2 py-0.5 rounded bg-gray-800 text-purple-300 border border-gray-700">
                  Model: {usedModelLabel}
                </span>
              )}
            </div>

            {titles.length > 1 && (
              <div className="space-y-1.5">
                <span className="text-xs text-gray-400">A/B Title Ideas (click to pick):</span>
                <div className="flex flex-col gap-1.5">
                  {titles.map((opt, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setTitle(opt)}
                      className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors ${
                        title === opt
                          ? 'border-purple-500 bg-purple-500/15 text-white font-semibold'
                          : 'border-gray-700 bg-gray-800/60 text-gray-300 hover:border-gray-600'
                      }`}
                    >
                      Option {idx + 1}: {opt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-gray-300 mb-1">Primary Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">
                  Visual Hook Line (0–3s Overlay)
                </label>
                <input
                  type="text"
                  value={hookLine}
                  onChange={(e) => setHookLine(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 text-sm text-amber-300 font-semibold"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-300 mb-1">Description</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="flex items-center gap-1 text-xs font-medium text-gray-300 mb-1">
                  <Hash className="w-3.5 h-3.5 text-purple-400" />
                  <span>Hashtags</span>
                </label>
                <input
                  type="text"
                  value={hashtagsText}
                  onChange={(e) => setHashtagsText(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 text-sm text-purple-300"
                />
              </div>
              <div>
                <label className="flex items-center gap-1 text-xs font-medium text-gray-300 mb-1">
                  <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Pinned Comment CTA</span>
                </label>
                <input
                  type="text"
                  value={pinnedComment}
                  onChange={(e) => setPinnedComment(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 text-sm text-white"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-gray-900/95 backdrop-blur px-6 py-4 border-t border-gray-800 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm text-gray-300 hover:bg-gray-800"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleSaveManual}
            disabled={isSaving}
            className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-50"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Save Metadata</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default AIMetadataStudioModal;
