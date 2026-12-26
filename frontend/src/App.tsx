import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  API_BASE_URL,
  AccountProfile,
  fetchAccountProfile,
  isLoggedIn,
  getCurrentUser,
  logout,
  getTokens,
  refreshTokenIfNeeded,
  makeAuthenticatedRequest,
  getPrivateWorkspaceToken,
  verifyPrivateWorkspaceSession,
  logoutPrivateWorkspace,
} from './auth';
import {
  Upload,
  Play,
  Download,
  Check,
  X,
  Moon,
  Sun,
  Zap,
  Clock,
  Sparkles,
  Star,
  ArrowRight,
  Menu,
  Settings,
  Heart,
  Laugh,
  Smile,
  LogOut,
  Captions,
  FolderOpen,
  User,
  Loader2,
  RefreshCw,
  Link,
  Flame,
  Cpu,
  Wrench,
  Lock,
  ShieldCheck,
  Headphones,
} from 'lucide-react';
import { FaWhatsapp, FaTelegram, FaTwitter, FaLink } from "react-icons/fa";
import editorsHallLogo from './assets/editoshall logo.png';
import SupportCenterPage from './components/SupportCenterPage';
import ProWaitlistModal from './components/ProWaitlistModal';
import PrivateAdminDashboard from './components/PrivateAdminDashboard';
import {
  AIModelOption,
  DEFAULT_AI_MODELS,
  ReferenceStyle,
  TONE_OPTIONS,
  TrendInsights,
  formatModelQuotaOption,
} from './types/ai';
import ToolsHubPage from './components/ToolsHubPage';
import PrivateWorkspaceAuthModal from './components/PrivateWorkspaceAuthModal';

import AuthSplitScreen from "./components/AuthSplitScreen";
import EnhancedGeneratedShorts from './components/EnhancedGeneratedShorts';
import ClipEditorWindow from './components/ClipEditorWindow';

// TypeScript interfaces
interface VideoClip {
  id?: string;
  url: string;
  filename: string;
  base_filename?: string;
  start_time: number;
  end_time: number;
  duration: number;
  score: number;
  srtUrl?: string | null;
  quality?: string;
  aspect_ratio?: string;
  emotion_filter?: string;
  category?: string;
  platform?: string;
  captions_added?: boolean;
  title?: string;
  titles?: string[];
  hook_line?: string;
  description?: string;
  hashtags?: string[];
  pinned_comment?: string;
  ai_model?: string;
  tone?: string;
  video_context?: string;
  reference_url?: string;
  trend_insights?: TrendInsights | null;
  reference_style?: ReferenceStyle | null;
  engagement?: any;
}

interface ProcessingOptions {
  file: File;
  useSentiment: boolean;
  sentiment: string;
  aspectRatio: string;
  quality: string;
  addCaptions: boolean;
  category: string;
  platform: string;
  topicHint: string;
  videoContext: string;
  referenceUrl: string;
  aiModel: string;
  tone: string;
  useApifyTrends: boolean;
  splitScreen?: boolean;
}

// Theme context
const ThemeContext = React.createContext<{
  isDark: boolean;
  toggleTheme: () => void;
}>({
  isDark: false,
  toggleTheme: () => { },
});

// VideoProcessingOptions Component
const VideoProcessingOptions: React.FC<{
  uploadedFile?: File;
  youtubeUrl?: string;
  onProcess: (options: ProcessingOptions) => void;
  onCancel: () => void;
  isDark: boolean;
  hideSentiment?: boolean;
}> = ({ uploadedFile, youtubeUrl, onProcess, onCancel, isDark, hideSentiment }) => {
  const [useSentiment, setUseSentiment] = useState(false);
  const [selectedSentiment, setSelectedSentiment] = useState('happy');
  const [aspectRatio, setAspectRatio] = useState('9:16');
  const [quality, setQuality] = useState('1080p');
  const [addCaptions, setAddCaptions] = useState(true);
  const [splitScreen, setSplitScreen] = useState(false);
  const [category, setCategory] = useState('education');
  const [platform, setPlatform] = useState(youtubeUrl ? 'youtube' : 'tiktok');
  const [topicHint, setTopicHint] = useState('');
  const [videoContext, setVideoContext] = useState('');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [aiModel, setAiModel] = useState('auto');
  const [tone, setTone] = useState('viral');
  const [useApifyTrends, setUseApifyTrends] = useState(true);
  const [aiModels, setAiModels] = useState<AIModelOption[]>(DEFAULT_AI_MODELS);
  const [previewTrends, setPreviewTrends] = useState<TrendInsights | null>(null);
  const [previewRefStyle, setPreviewRefStyle] = useState<ReferenceStyle | null>(null);
  const [isLoadingTrends, setIsLoadingTrends] = useState(false);
  const [trendError, setTrendError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_BASE_URL}/ai-models`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.models) && data.models.length > 0) {
          setAiModels(data.models);
        }
      })
      .catch(() => { });
  }, []);

  const handleFetchLivePreview = async (forceRefresh = true) => {
    setIsLoadingTrends(true);
    setTrendError(null);
    try {
      const resp = await makeAuthenticatedRequest(`${API_BASE_URL}/trends/live`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform,
          category,
          topic_hint: topicHint.trim(),
          reference_url: referenceUrl.trim(),
          force_refresh: forceRefresh,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.error || 'Could not fetch live Apify trends.');
      }
      if (data.trends) setPreviewTrends(data.trends);
      if (data.reference_style !== undefined) setPreviewRefStyle(data.reference_style);
    } catch (err) {
      setTrendError(err instanceof Error ? err.message : 'Live trend check failed');
    } finally {
      setIsLoadingTrends(false);
    }
  };

  const categoryOptions = [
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

  const platformOptions = [
    { value: 'youtube', label: 'YouTube Shorts' },
    { value: 'instagram', label: 'Instagram Reels' },
    { value: 'tiktok', label: 'TikTok' },
  ];

  const sentimentOptions = [
    { value: 'happy', label: 'Happy & Joyful', icon: Smile, color: 'text-yellow-500' },
    { value: 'funny', label: 'Funny & Comedy', icon: Laugh, color: 'text-green-500' },
    { value: 'emotional', label: 'Emotional & Touching', icon: Heart, color: 'text-pink-500' }
  ];

  const aspectRatioOptions = [
    { value: '9:16', label: 'Vertical (9:16)', description: 'Perfect for TikTok, Instagram Reels' },
    { value: '16:9', label: 'Horizontal (16:9)', description: 'Great for YouTube, Facebook' },
    { value: '1:1', label: 'Square (1:1)', description: 'Ideal for Instagram Posts' }
  ];

  const qualityOptions = [
    { value: '720p', label: '720p HD', description: 'Good quality, smaller file size' },
    { value: '1080p', label: '1080p Full HD', description: 'High quality, balanced size' },
    { value: '4k', label: '4K Ultra HD', description: 'Best quality, larger file size' }
  ];

  const handleProcess = () => {
    const options: ProcessingOptions = {
      file: uploadedFile!,
      useSentiment,
      sentiment: useSentiment ? selectedSentiment : 'all',
      aspectRatio,
      quality,
      addCaptions,
      category,
      platform,
      topicHint: topicHint.trim(),
      videoContext: videoContext.trim(),
      referenceUrl: referenceUrl.trim(),
      aiModel,
      tone,
      useApifyTrends,
      splitScreen: aspectRatio === '9:16' && splitScreen,
    };
    onProcess(options);
  };

  const handleProcessYoutube = () => {
    const options: ProcessingOptions = {
      file: undefined as any, // not used for YouTube
      useSentiment: false,
      sentiment: 'all',
      aspectRatio,
      quality,
      addCaptions,
      category,
      platform,
      topicHint: topicHint.trim(),
      videoContext: videoContext.trim(),
      referenceUrl: referenceUrl.trim(),
      aiModel,
      tone,
      useApifyTrends,
      splitScreen: aspectRatio === '9:16' && splitScreen,
    };
    onProcess(options);
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className={`max-w-2xl w-full rounded-2xl shadow-2xl max-h-[90vh] overflow-y-auto  ${isDark ? 'bg-gray-800 border border-gray-700' : 'bg-white border border-gray-200'
        }`}>
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700">
          <div>
            <h2 className={`text-2xl font-bold ${isDark ? 'text-white' : 'text-gray-900'}`}>
              Processing Options
            </h2>
            <p className={`text-sm mt-1 ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
              Customize how you want your video processed
            </p>
          </div>
          <button
            onClick={onCancel}
            className={`p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 ${isDark ? 'text-gray-400' : 'text-gray-600'
              }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-8">
          {/* File Info or YouTube Info */}
          {uploadedFile && (
            <div className={`p-4 rounded-lg ${isDark ? 'bg-gray-700' : 'bg-gray-50'}`}>
              <div className="flex items-center space-x-3">
                <Play className="w-5 h-5 text-purple-500" />
                <div>
                  <p className={`font-medium ${isDark ? 'text-white' : 'text-gray-900'}`}>
                    {uploadedFile.name}
                  </p>
                  <p className={`text-sm ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                    {(uploadedFile.size / (1024 * 1024)).toFixed(1)} MB
                  </p>
                </div>
              </div>
            </div>
          )}
          {youtubeUrl && (
            <div className={`p-4 rounded-lg ${isDark ? 'bg-gray-700' : 'bg-gray-50'}`}>
              <div className="flex items-center space-x-3">
                <Play className="w-5 h-5 text-purple-500" />
                <div>
                  <p className={`font-medium ${isDark ? 'text-white' : 'text-gray-900'}`}>
                    YouTube Import
                  </p>
                  <p className={`text-sm break-all ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                    {youtubeUrl}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Sentiment Analysis Option (hide for YouTube) */}
          {!hideSentiment && (
            <div className="space-y-4">
              <h3 className={`text-lg font-semibold ${isDark ? 'text-white' : 'text-gray-900'}`}>
                Content Analysis
              </h3>
              <div className="space-y-3">
                <label className="flex items-center space-x-3 cursor-pointer">
                  <input
                    type="radio"
                    name="sentiment-option"
                    checked={!useSentiment}
                    onChange={() => setUseSentiment(false)}
                    className="w-4 h-4 text-purple-600"
                  />
                  <div>
                    <span className={`font-medium ${isDark ? 'text-white' : 'text-gray-900'}`}>
                      Proceed without Sentiment Analysis
                    </span>
                    <p className={`text-sm ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                      Find the best moments based on faces, motion, and overall quality
                    </p>
                  </div>
                </label>
                <label className="flex items-center space-x-3 cursor-pointer">
                  <input
                    type="radio"
                    name="sentiment-option"
                    checked={useSentiment}
                    onChange={() => setUseSentiment(true)}
                    className="w-4 h-4 text-purple-600"
                  />
                  <div>
                    <span className={`font-medium ${isDark ? 'text-white' : 'text-gray-900'}`}>
                      Process with Sentiment Analysis
                    </span>
                    <p className={`text-sm ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                      Find moments that match specific emotions and feelings
                    </p>
                  </div>
                </label>
              </div>
              {/* Sentiment Selection */}
              {useSentiment && (
                <div className={`mt-4 p-4 rounded-lg border-2 border-dashed ${isDark ? 'border-gray-600 bg-gray-700/50' : 'border-gray-300 bg-gray-50/50'
                  }`}>
                  <p className={`text-sm font-medium mb-3 ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>
                    Select the type of moments you want to find:
                  </p>
                  <div className="grid grid-cols-1 gap-3">
                    {sentimentOptions.map((option) => (
                      <label key={option.value} className="flex items-center space-x-3 cursor-pointer">
                        <input
                          type="radio"
                          name="sentiment-type"
                          value={option.value}
                          checked={selectedSentiment === option.value}
                          onChange={(e) => setSelectedSentiment(e.target.value)}
                          className="w-4 h-4 text-purple-600"
                        />
                        <option.icon className={`w-5 h-5 ${option.color}`} />
                        <span className={`font-medium ${isDark ? 'text-white' : 'text-gray-900'}`}>
                          {option.label}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Aspect Ratio Selection */}
          <div className="space-y-4">
            <h3 className={`text-lg font-semibold ${isDark ? 'text-white' : 'text-gray-900'}`}>
              Aspect Ratio
            </h3>
            <div className="grid grid-cols-1 gap-3">
              {aspectRatioOptions.map((option) => (
                <label key={option.value} className="flex items-center space-x-3 cursor-pointer">
                  <input
                    type="radio"
                    name="aspect-ratio"
                    value={option.value}
                    checked={aspectRatio === option.value}
                    onChange={(e) => setAspectRatio(e.target.value)}
                    className="w-4 h-4 text-purple-600"
                  />
                  <div>
                    <span className={`font-medium ${isDark ? 'text-white' : 'text-gray-900'}`}>
                      {option.label}
                    </span>
                    <p className={`text-sm ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                      {option.description}
                    </p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Quality Selection */}
          <div className="space-y-4">
            <h3 className={`text-lg font-semibold ${isDark ? 'text-white' : 'text-gray-900'}`}>
              Export Quality
            </h3>
            <div className="grid grid-cols-1 gap-3">
              {qualityOptions.map((option) => (
                <label key={option.value} className="flex items-center space-x-3 cursor-pointer">
                  <input
                    type="radio"
                    name="quality"
                    value={option.value}
                    checked={quality === option.value}
                    onChange={(e) => setQuality(e.target.value)}
                    className="w-4 h-4 text-purple-600"
                  />
                  <div>
                    <span className={`font-medium ${isDark ? 'text-white' : 'text-gray-900'}`}>
                      {option.label}
                    </span>
                    <p className={`text-sm ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                      {option.description}
                    </p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Video Category & Platform (for content-aware clipping & live trend tags) */}
          <div className="space-y-4">
            <h3 className={`text-lg font-semibold ${isDark ? 'text-white' : 'text-gray-900'}`}>
              Video Type &amp; Target Platform
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={`block text-xs font-medium mb-1.5 ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>
                  Content Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className={`w-full px-3 py-2.5 rounded-lg border text-sm ${isDark ? 'bg-gray-700 border-gray-600 text-white' : 'bg-white border-gray-300 text-gray-900'
                    }`}
                >
                  {categoryOptions.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={`block text-xs font-medium mb-1.5 ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>
                  Target Platform
                </label>
                <select
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                  className={`w-full px-3 py-2.5 rounded-lg border text-sm ${isDark ? 'bg-gray-700 border-gray-600 text-white' : 'bg-white border-gray-300 text-gray-900'
                    }`}
                >
                  {platformOptions.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className={`block text-xs font-medium mb-1.5 ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>
                Topic / Song / Keyword Hint (optional — helps trending hashtags)
              </label>
              <input
                type="text"
                value={topicHint}
                onChange={(e) => setTopicHint(e.target.value)}
                placeholder="e.g. Python loops, hip hop choreography, standup clip"
                className={`w-full px-3 py-2.5 rounded-lg border text-sm ${isDark
                    ? 'bg-gray-700 border-gray-600 text-white placeholder-gray-400'
                    : 'bg-white border-gray-300 text-gray-900'
                  }`}
              />
            </div>

            {/* Creator Video Summary ("What is this video about?") */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className={`text-xs font-medium ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>
                  What Does This Video Cover? (Paragraph for AI Title, Description &amp; Hashtags)
                </label>
                <span className="text-[11px] text-purple-400 font-medium">
                  Used + Spoken Captions
                </span>
              </div>
              <textarea
                rows={3}
                value={videoContext}
                onChange={(e) => setVideoContext(e.target.value)}
                placeholder="Explain what happens in this Short/Reel (e.g., 'Step-by-step tutorial showing how I cut 2 hours of coding into 5 minutes using Python list comprehensions, plus a surprise benchmark at the end'). Essential for dance, songs, or B-roll clips!"
                className={`w-full px-3 py-2.5 rounded-lg border text-sm resize-y ${isDark
                    ? 'bg-gray-700 border-gray-600 text-white placeholder-gray-400'
                    : 'bg-white border-gray-300 text-gray-900'
                  }`}
              />
            </div>
          </div>

          {/* Gemini + Apify Viral Metadata Studio (Pre-Processing) */}
          <div className={`space-y-4 p-4 rounded-xl border ${isDark ? 'bg-gray-900/50 border-purple-500/30' : 'bg-purple-50/50 border-purple-200'
            }`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-purple-500" />
                <h3 className={`text-base font-semibold ${isDark ? 'text-white' : 'text-gray-900'}`}>
                  AI Title &amp; Viral Intelligence (Gemini + Apify)
                </h3>
              </div>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-400 font-medium">
                Live Trends + Style Match
              </span>
            </div>

            {/* Model selector with explicit limits + Tone */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className={`flex items-center gap-1.5 text-xs font-medium mb-1.5 ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>
                  <Cpu className="w-3.5 h-3.5 text-purple-400" />
                  <span>Gemini Model (Free Limits Shown)</span>
                </label>
                <select
                  value={aiModel}
                  onChange={(e) => setAiModel(e.target.value)}
                  className={`w-full px-3 py-2.5 rounded-lg border text-xs sm:text-sm ${isDark ? 'bg-gray-700 border-gray-600 text-white' : 'bg-white border-gray-300 text-gray-900'
                    }`}
                >
                  {aiModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {formatModelQuotaOption(m)}
                    </option>
                  ))}
                </select>
                {(() => {
                  const chosen = aiModels.find((m) => m.id === aiModel);
                  return chosen ? (
                    <p className={`text-[11px] mt-1 ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                      {chosen.description}
                    </p>
                  ) : null;
                })()}
              </div>
              <div>
                <label className={`block text-xs font-medium mb-1.5 ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>
                  Writing Tone
                </label>
                <select
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  className={`w-full px-3 py-2.5 rounded-lg border text-xs sm:text-sm ${isDark ? 'bg-gray-700 border-gray-600 text-white' : 'bg-white border-gray-300 text-gray-900'
                    }`}
                >
                  {TONE_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Apify Use Case 1: Live Viral Hook & Hashtag Intelligence */}
            <div className={`p-3.5 rounded-lg border space-y-2.5 ${isDark ? 'bg-gray-800/80 border-gray-700' : 'bg-white border-gray-200'
              }`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useApifyTrends}
                    onChange={(e) => setUseApifyTrends(e.target.checked)}
                    className="w-4 h-4 accent-purple-500 rounded"
                  />
                  <div>
                    <div className={`text-sm font-medium flex items-center gap-1.5 ${isDark ? 'text-white' : 'text-gray-900'}`}>
                      <Flame className="w-4 h-4 text-orange-400" />
                      <span>Live Viral Hook &amp; Hashtag Intelligence (Apify)</span>
                    </div>
                    <p className={`text-xs ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                      Scrapes top performing hooks &amp; niche hashtags for {platform} / {category} to feed Gemini real examples
                    </p>
                  </div>
                </label>
                <button
                  type="button"
                  onClick={() => handleFetchLivePreview(true)}
                  disabled={isLoadingTrends}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${isDark
                      ? 'bg-gray-700 hover:bg-gray-600 border-gray-600 text-purple-300'
                      : 'bg-purple-50 hover:bg-purple-100 border-purple-200 text-purple-700'
                    } disabled:opacity-50`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingTrends ? 'animate-spin' : ''}`} />
                  <span>{isLoadingTrends ? 'Scraping Live...' : 'Fetch Live Trends'}</span>
                </button>
              </div>

              {trendError && (
                <p className="text-xs text-red-400">{trendError}</p>
              )}

              {previewTrends && (
                <div className={`pt-2 border-t text-xs space-y-2 ${isDark ? 'border-gray-700' : 'border-gray-200'}`}>
                  <div className="flex items-center justify-between text-[11px] text-gray-400">
                    <span>
                      Source: <strong className="text-emerald-400">{previewTrends.source}</strong>
                      {previewTrends.cached ? ' (cached)' : ' (fresh)'}
                    </span>
                    <span>Query: {previewTrends.query}</span>
                  </div>
                  {previewTrends.top_hooks?.length > 0 && (
                    <div>
                      <div className={`font-medium mb-1 ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>
                        Top Performing Hooks in Niche:
                      </div>
                      <ul className={`space-y-0.5 list-disc list-inside ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                        {previewTrends.top_hooks.slice(0, 3).map((hook, idx) => (
                          <li key={idx} className="truncate">{hook}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {previewTrends.trending_hashtags?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {previewTrends.trending_hashtags.slice(0, 8).map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded-full text-[11px] bg-purple-500/15 text-purple-400 font-medium"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Apify Use Case 2: Creator / Reference Style Matching */}
            <div className={`p-3.5 rounded-lg border space-y-2 ${isDark ? 'bg-gray-800/80 border-gray-700' : 'bg-white border-gray-200'
              }`}>
              <div className="flex items-center justify-between gap-2">
                <label className={`text-sm font-medium flex items-center gap-1.5 ${isDark ? 'text-white' : 'text-gray-900'}`}>
                  <Link className="w-4 h-4 text-sky-400" />
                  <span>Creator / Reference Style URL (Optional)</span>
                </label>
                {referenceUrl.trim() && (
                  <button
                    type="button"
                    onClick={() => handleFetchLivePreview(true)}
                    disabled={isLoadingTrends}
                    className="text-xs font-semibold text-sky-400 hover:underline disabled:opacity-50"
                  >
                    {isLoadingTrends ? 'Inspecting...' : 'Inspect Reference'}
                  </button>
                )}
              </div>
              <input
                type="url"
                value={referenceUrl}
                onChange={(e) => setReferenceUrl(e.target.value)}
                placeholder="Paste a public YouTube Short, Instagram Reel, or TikTok URL to mirror its hook/CTA style..."
                className={`w-full px-3 py-2 rounded-lg border text-sm ${isDark
                    ? 'bg-gray-700 border-gray-600 text-white placeholder-gray-400'
                    : 'bg-white border-gray-300 text-gray-900'
                  }`}
              />
              {previewRefStyle && (
                <div className={`text-xs p-2.5 rounded border ${isDark ? 'bg-sky-900/20 border-sky-500/30 text-sky-200' : 'bg-sky-50 border-sky-200 text-sky-900'
                  }`}>
                  <div className="font-semibold truncate">
                    Matched Reference: {previewRefStyle.title || previewRefStyle.url}
                  </div>
                  <div className="text-[11px] opacity-80 mt-0.5">
                    {previewRefStyle.author ? `By ${previewRefStyle.author} • ` : ''}
                    Style: {previewRefStyle.style_summary}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Add Captions Toggle (English - Vosk) */}
          <div className="space-y-3">
            <h3 className={`text-lg font-semibold ${isDark ? 'text-white' : 'text-gray-900'}`}>
              Captions
            </h3>
            <div className={`p-4 rounded-xl border flex items-center justify-between gap-4 ${addCaptions
                ? isDark
                  ? 'border-purple-500 bg-purple-900/25'
                  : 'border-purple-500 bg-purple-50'
                : isDark
                  ? 'border-gray-700 bg-gray-700/40'
                  : 'border-gray-200 bg-gray-50'
              }`}>
              <div className="flex items-start space-x-3">
                <Captions className={`w-5 h-5 mt-0.5 ${addCaptions ? 'text-purple-500' : isDark ? 'text-gray-400' : 'text-gray-500'}`} />
                <div>
                  <div className={`font-medium ${isDark ? 'text-white' : 'text-gray-900'}`}>
                    Add English Captions
                  </div>
                  <p className={`text-sm ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                    Automatically transcribe speech with Vosk and burn English captions into your clips
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAddCaptions((prev) => !prev)}
                aria-pressed={addCaptions}
                className={`px-4 py-2 rounded-lg font-semibold text-sm transition-all flex items-center space-x-2 shrink-0 ${addCaptions
                    ? 'bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow'
                    : isDark
                      ? 'bg-gray-600 hover:bg-gray-500 text-gray-100'
                      : 'bg-gray-200 hover:bg-gray-300 text-gray-800'
                  }`}
              >
                {addCaptions && <Check className="w-4 h-4" />}
                <span>{addCaptions ? 'Captions On' : 'Add Captions'}</span>
              </button>
            </div>

            {aspectRatio === '9:16' && (
              <div className={`p-4 rounded-xl border flex items-center justify-between gap-4 ${splitScreen
                  ? isDark
                    ? 'border-purple-500 bg-purple-900/25'
                    : 'border-purple-500 bg-purple-50'
                  : isDark
                    ? 'border-gray-700 bg-gray-700/40'
                    : 'border-gray-200 bg-gray-50'
                }`}>
                <div>
                  <div className={`font-medium ${isDark ? 'text-white' : 'text-gray-900'}`}>
                    Two-Face Split-Screen Crop (Podcast / Interview)
                  </div>
                  <p className={`text-sm ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                    Auto-stack two speakers top &amp; bottom when cropping 16:9 to 9:16
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSplitScreen((s) => !s)}
                  className={`px-4 py-2 rounded-lg font-semibold text-sm shrink-0 ${splitScreen
                      ? 'bg-[#FF5C35] text-white shadow'
                      : isDark
                        ? 'bg-gray-600 text-gray-100'
                        : 'bg-gray-200 text-gray-800'
                    }`}
                >
                  {splitScreen ? 'Split On' : 'Off'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between p-6 border-t border-gray-200 dark:border-gray-700">
          <button
            onClick={onCancel}
            className={`px-4 py-2 rounded-lg font-medium ${isDark
                ? 'text-gray-400 hover:text-gray-300 hover:bg-gray-700'
                : 'text-gray-600 hover:text-gray-700 hover:bg-gray-100'
              }`}
          >
            Cancel
          </button>
          {youtubeUrl ? (
            <button
              onClick={handleProcessYoutube}
              className="bg-gradient-to-r from-purple-500 to-pink-500 text-white px-6 py-3 rounded-lg font-semibold hover:shadow-lg transition-all duration-300 flex items-center space-x-2"
            >
              <span>Import & Generate Shorts</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={handleProcess}
              className="bg-gradient-to-r from-purple-500 to-pink-500 text-white px-6 py-3 rounded-lg font-semibold hover:shadow-lg transition-all duration-300 flex items-center space-x-2"
            >
              <span>Generate Shorts</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

// Navigation Component
const Navigation: React.FC<{
  userEmail?: string | null;
  profile: AccountProfile | null;
  activeView: 'create' | 'library' | 'tools' | 'how-it-works' | 'support';
  setActiveView: (v: 'create' | 'library' | 'tools' | 'how-it-works' | 'support') => void;
  libraryCount: number;
  privateAuthorized: boolean;
  onOpenAccount: () => void;
  onLogout: () => void;
}> = ({
  userEmail,
  profile,
  activeView,
  setActiveView,
  libraryCount,
  privateAuthorized,
  onOpenAccount,
  onLogout,
}) => {
    const { isDark, toggleTheme } = React.useContext(ThemeContext);
    const [isMenuOpen, setIsMenuOpen] = useState(false);

    return (
      <nav className={`fixed top-0 w-full z-50 transition-all duration-300 ${isDark ? 'bg-gray-900/95 border-gray-800' : 'bg-white/95 border-gray-200'
        } backdrop-blur-md border-b`}>
        <div className="w-full px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center">
              <div className="flex items-center space-x-2.5 cursor-pointer" onClick={() => setActiveView('tools')}>
                <img
                  src={editorsHallLogo}
                  alt="EditorsHall Logo"
                  className="h-9 w-auto object-contain rounded-lg shrink-0"
                />
                <span
                  className="text-xl font-bold bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-500 bg-clip-text text-transparent drop-shadow-lg"
                  style={{ fontFamily: 'Plus Jakarta Sans, Inter, sans-serif' }}
                >
                  EditorsHall
                </span>
              </div>
            </div>

            {/* Desktop Menu */}
            <div className="hidden md:flex items-center space-x-5">
              {privateAuthorized && activeView === 'create' && (
                <button
                  type="button"
                  onClick={() => setActiveView('tools')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 hover:bg-emerald-500/25 transition"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Private Tools</span>
                </button>
              )}
              <button
                onClick={() => setActiveView('tools')}
                className={`text-sm font-medium transition-colors ${activeView === 'tools'
                    ? 'text-purple-500'
                    : isDark
                      ? 'text-gray-300 hover:text-purple-400'
                      : 'text-gray-600 hover:text-purple-600'
                  }`}
              >
                Creator Tools
              </button>
              <button
                onClick={() => setActiveView('library')}
                className={`flex items-center space-x-1.5 text-sm font-medium transition-colors ${activeView === 'library'
                    ? 'text-purple-500'
                    : isDark
                      ? 'text-gray-300 hover:text-purple-400'
                      : 'text-gray-600 hover:text-purple-600'
                  }`}
              >
                <FolderOpen className="w-4 h-4" />
                <span>My Library</span>
                <span className="px-1.5 py-0.5 text-xs rounded-full bg-purple-500/15 text-purple-500">
                  {libraryCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('how-it-works')}
                className={`text-sm font-medium transition-colors ${activeView === 'how-it-works'
                    ? 'text-purple-500'
                    : isDark
                      ? 'text-gray-300 hover:text-purple-400'
                      : 'text-gray-600 hover:text-purple-600'
                  }`}
              >
                How It Works
              </button>
              <button
                type="button"
                onClick={() => setActiveView('support')}
                className={`inline-flex items-center gap-1.5 text-sm font-medium transition-colors ${activeView === 'support'
                    ? 'text-purple-400'
                    : isDark
                      ? 'text-gray-300 hover:text-purple-400'
                      : 'text-gray-600 hover:text-purple-600'
                  }`}
              >
                <Headphones className="w-3.5 h-3.5" />
                <span>Support</span>
              </button>
              <button
                onClick={toggleTheme}
                aria-label="Toggle theme"
                className={`p-2 rounded-lg transition-colors ${isDark ? 'hover:bg-gray-800 text-gray-300' : 'hover:bg-gray-100 text-gray-600'
                  }`}
              >
                {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>
              <button
                onClick={onOpenAccount}
                className={`flex items-center space-x-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${isDark
                    ? 'bg-gray-800 border-gray-700 hover:bg-gray-700 text-gray-200'
                    : 'bg-gray-50 border-gray-200 hover:bg-gray-100 text-gray-700'
                  }`}
                title={userEmail || 'Account'}
              >
                <User className="w-3.5 h-3.5 text-purple-500" />
                <span className="truncate max-w-[120px]">{userEmail || 'Account'}</span>
                {profile && (
                  <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-500 uppercase text-[10px]">
                    {profile.plan}
                  </span>
                )}
              </button>
              <button
                onClick={onLogout}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${isDark ? 'bg-gray-800 hover:bg-gray-700 text-gray-200' : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                  }`}
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>

            {/* Mobile Menu Button */}
            <div className="md:hidden flex items-center space-x-2">
              <button
                onClick={toggleTheme}
                aria-label="Toggle theme"
                className={`p-2 rounded-lg transition-colors ${isDark ? 'hover:bg-gray-800 text-gray-300' : 'hover:bg-gray-100 text-gray-600'
                  }`}
              >
                {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>
              <button
                onClick={() => setIsMenuOpen(!isMenuOpen)}
                aria-label="Toggle menu"
                className={`p-2 rounded-lg transition-colors ${isDark ? 'hover:bg-gray-800 text-gray-300' : 'hover:bg-gray-100 text-gray-600'
                  }`}
              >
                <Menu className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Mobile Menu */}
          {isMenuOpen && (
            <div className={`md:hidden border-t ${isDark ? 'border-gray-800 bg-gray-900' : 'border-gray-200 bg-white'}`}>
              <div className="px-2 pt-2 pb-3 space-y-1">
                <button
                  onClick={() => { setActiveView('tools'); setIsMenuOpen(false); }}
                  className={`w-full text-left block px-3 py-2 rounded-md hover:bg-purple-500/10 ${isDark ? 'text-gray-300' : 'text-gray-600'}`}
                >
                  Creator Tools
                </button>
                <button
                  onClick={() => { setActiveView('library'); setIsMenuOpen(false); }}
                  className={`w-full text-left block px-3 py-2 rounded-md hover:bg-purple-500/10 ${isDark ? 'text-gray-300' : 'text-gray-600'}`}
                >
                  My Library ({libraryCount})
                </button>
                <button
                  onClick={() => { setActiveView('how-it-works'); setIsMenuOpen(false); }}
                  className={`w-full text-left block px-3 py-2 rounded-md hover:bg-purple-500/10 ${isDark ? 'text-gray-300' : 'text-gray-600'}`}
                >
                  How It Works
                </button>
                <button
                  onClick={() => { setActiveView('support'); setIsMenuOpen(false); }}
                  className={`w-full text-left flex items-center space-x-2 px-3 py-2 rounded-md hover:bg-purple-500/10 ${isDark ? 'text-gray-300' : 'text-gray-600'}`}
                >
                  <Headphones className="w-4 h-4 text-purple-400" />
                  <span>Support</span>
                </button>
                {privateAuthorized && activeView === 'create' && (
                  <button
                    onClick={() => { setActiveView('tools'); setIsMenuOpen(false); }}
                    className="w-full text-left block px-3 py-2 rounded-md text-emerald-400 hover:bg-emerald-500/10"
                  >
                    Back to Private Tools
                  </button>
                )}
                <button
                  onClick={() => { onOpenAccount(); setIsMenuOpen(false); }}
                  className={`w-full text-left block px-3 py-2 rounded-md hover:bg-purple-500/10 ${isDark ? 'text-gray-300' : 'text-gray-600'}`}
                >
                  Account &amp; Plan
                </button>
                <button
                  onClick={onLogout}
                  className={`w-full text-left flex items-center space-x-2 px-3 py-2 rounded-md hover:bg-purple-500/10 ${isDark ? 'text-gray-300' : 'text-gray-600'}`}
                >
                  <LogOut className="w-4 h-4" />
                  <span>Logout</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </nav>
    );
  };

// Hero Section (unchanged from your original)
const Hero: React.FC<{ onScrollToUpload: () => void }> = ({ onScrollToUpload }) => {
  const { isDark } = React.useContext(ThemeContext);

  return (
    <section id="home" className={`pt-20 pb-16 px-4 ${isDark ? 'bg-gray-900' : 'bg-white'}`}>
      <div className="max-w-7xl mx-auto text-center">
        <div className="max-w-4xl mx-auto">
          <h1 className={`text-4xl sm:text-5xl md:text-7xl font-bold mb-6 ${isDark ? 'text-white' : 'text-gray-900'}`}>
            Turn Your Videos Into
            <span className="bg-gradient-to-r from-purple-500 to-pink-500 bg-clip-text text-transparent">
              {' '}Viral Shorts
            </span>
          </h1>
          <p className={`text-xl md:text-2xl mb-8 leading-relaxed ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
            AI-powered video editing that automatically finds the best moments from your long-form content and creates engaging short clips ready for social media.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
            <button
              onClick={onScrollToUpload}
              className="bg-gradient-to-r from-purple-500 to-pink-500 text-white px-8 py-4 rounded-xl font-semibold text-lg hover:shadow-lg hover:scale-105 transition-all duration-300 flex items-center space-x-2"
            >
              <Upload className="w-5 h-5" />
              <span>Start Creating Shorts</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

// Updated Upload Form Component (simplified to show options modal)
const UploadForm: React.FC<{
  onUpload: (file: File) => void;
  isProcessing: boolean;
  progress: number;
  stageLabel: string;
  error: string | null;
  youtubeUrl: string;
  setYoutubeUrl: (url: string) => void;
  handleYoutubeImport: () => void;
  isImporting: boolean;
  importError: string | null;
  token: string | null;
}> = ({ onUpload, isProcessing, progress, stageLabel, error, youtubeUrl, setYoutubeUrl, handleYoutubeImport, isImporting, importError }) => {
  const { isDark } = React.useContext(ThemeContext);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    const files = e.dataTransfer.files;
    if (files && files[0]) {
      onUpload(files[0]);
    }
  }, [onUpload]);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files[0]) {
      onUpload(files[0]);
    }
  }, [onUpload]);

  return (
    <section id="upload-section" className={`py-16 px-4 ${isDark ? 'bg-gray-800' : 'bg-gray-50'}`}>
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-12">
          <h2 className={`text-4xl font-bold mb-4 ${isDark ? 'text-white' : 'text-gray-900'}`}>
            Upload Your Video
          </h2>
          <p className={`text-xl ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
            Drop your video file and let our AI work its magic
          </p>
        </div>

        <div
          className={`relative border-2 border-dashed rounded-2xl p-6 sm:p-12 text-center transition-all duration-300 ${dragActive
              ? 'border-purple-500 bg-purple-500/10'
              : error
                ? 'border-red-500'
                : isDark
                  ? 'border-gray-600 hover:border-purple-500'
                  : 'border-gray-300 hover:border-purple-500'
            }`}
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            onChange={handleFileSelect}
            className="hidden"
            disabled={isProcessing}
          />

          {!isProcessing ? (
            <>
              <div className={`w-16 h-16 mx-auto mb-6 rounded-full flex items-center justify-center ${isDark ? 'bg-gray-700' : 'bg-gray-100'
                }`}>
                <Upload className={`w-8 h-8 ${isDark ? 'text-gray-400' : 'text-gray-500'}`} />
              </div>
              <h3 className={`text-xl font-semibold mb-2 ${isDark ? 'text-white' : 'text-gray-900'}`}>
                Drop your video here
              </h3>
              <p className={`mb-6 ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                Or click to browse files (MP4, MOV, AVI supported)
              </p>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="bg-gradient-to-r from-purple-500 to-pink-500 text-white px-6 py-3 rounded-lg font-semibold hover:shadow-lg transition-all duration-300"
              >
                Choose File
              </button>
            </>
          ) : (
            <div className="space-y-4">
              <div className={`w-16 h-16 mx-auto rounded-full flex items-center justify-center ${isDark ? 'bg-purple-900' : 'bg-purple-100'
                }`}>
                <Zap className="w-8 h-8 text-purple-500 animate-pulse" />
              </div>
              <h3 className={`text-xl font-semibold ${isDark ? 'text-white' : 'text-gray-900'}`}>
                {stageLabel || 'Processing your video...'}
              </h3>
              <div className={`w-full bg-gray-200 rounded-full h-3 ${isDark ? 'bg-gray-700' : ''}`}>
                <div
                  className="bg-gradient-to-r from-purple-500 to-pink-500 h-3 rounded-full transition-all duration-500"
                  style={{ width: `${Math.round(progress)}%` }}
                />
              </div>
              <p className={`text-sm ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                {Math.round(progress)}% complete
              </p>
            </div>
          )}

          {error && (
            <div className="mt-4 p-4 bg-red-100 border border-red-300 rounded-lg">
              <div className="flex items-center space-x-2 text-red-700">
                <X className="w-5 h-5" />
                <span>{error}</span>
              </div>
            </div>
          )}
        </div>

        {/* YouTube URL import section */}
        <div className="mt-8">
          <h3 className={`text-xl font-semibold mb-2 ${isDark ? 'text-white' : 'text-gray-900'}`}>
            Or import from YouTube
          </h3>
          <p className={`mb-4 ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
            Paste the link to your YouTube video and we'll do the rest.
          </p>
          <div className="flex flex-col sm:flex-row gap-4">
            <input
              type="text"
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              placeholder="Enter YouTube video URL"
              className={`flex-1 px-4 py-3 rounded-lg border transition-colors mb-2 sm:mb-0 ${isDark
                  ? 'bg-gray-800 border-gray-600 text-white placeholder-gray-400'
                  : 'bg-white border-gray-300 text-gray-900'
                }`}
            />
            <button
              onClick={handleYoutubeImport}
              className="bg-gradient-to-r from-purple-500 to-pink-500 text-white px-6 py-3 rounded-lg font-semibold hover:shadow-lg transition-all duration-300 flex items-center justify-center space-x-2"
              disabled={isImporting}
            >
              {isImporting ? (
                <>
                  <svg className="animate-spin h-5 w-5 mr-3 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4.293 12.293a1 1 0 011.414 0L12 18.586l6.293-6.293a1 1 0 011.414 1.414l-7 7a1 1 0 01-1.414 0l-7-7a1 1 0 010-1.414z"></path>
                  </svg>
                  <span>{stageLabel || 'Importing...'}</span>
                </>
              ) : (
                <>
                  <Upload className="w-5 h-5" />
                  <span>Import Video</span>
                </>
              )}
            </button>
          </div>

          {importError && (
            <div className="mt-4 p-4 bg-red-100 border border-red-300 rounded-lg">
              <div className="flex items-center space-x-2 text-red-700">
                <X className="w-5 h-5" />
                <span>{importError}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

// Clip Card Component (unchanged from your original with fullscreen fix)
const ClipCard: React.FC<{ clip: VideoClip }> = ({ clip }) => {
  const { isDark } = React.useContext(ThemeContext);
  const [isHovered, setIsHovered] = useState(false);
  const [copied, setCopied] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Fullscreen aspect ratio handler
  const handleFullscreenChange = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (document.fullscreenElement === video) {
      video.style.width = 'auto';
      video.style.height = '100vh';
      video.style.maxWidth = 'calc(100vh * 9/16)';
      video.style.margin = '0 auto';
      video.style.objectFit = 'contain';
    } else {
      video.style.width = '100%';
      video.style.height = '100%';
      video.style.maxWidth = 'none';
      video.style.margin = '0';
      video.style.objectFit = 'cover';
    }
  }, []);

  useEffect(() => {
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
    };
  }, [handleFullscreenChange]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const getScoreColor = (score: number) => {
    if (score >= 80) return 'text-green-500';
    if (score >= 60) return 'text-yellow-500';
    return 'text-red-500';
  };

  return (
    <div
      className={`rounded-xl overflow-hidden transition-all duration-300 hover:scale-105 ${isDark ? 'bg-gray-800 border border-gray-700' : 'bg-white border border-gray-200'
        } shadow-lg hover:shadow-xl`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div
        className="relative bg-black"
        style={{
          aspectRatio: clip.aspect_ratio || '9 / 16',
          width: '100%',
          maxWidth: '360px',
          margin: 'auto',
          borderRadius: '12px',
          overflow: 'hidden',
        }}
      >
        <video
          ref={videoRef}
          src={`${API_BASE_URL}${clip.url}`}
          className="w-full h-full"
          muted
          preload="metadata"
          controls
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            background: '#000',
            aspectRatio: clip.aspect_ratio || '9/16',
          }}
        >
          {clip.srtUrl && (
            <track
              label="English"
              kind="subtitles"
              srcLang="en"
              src={`${API_BASE_URL}${clip.srtUrl}`}
              default
            />
          )}
        </video>
        {/* Watermark visual overlay */}
        <div className="absolute bottom-2 right-2 bg-white/70 px-2 py-1 rounded text-xs font-bold text-purple-600 pointer-events-none select-none">
          EditorsHall
        </div>
        <div className="absolute top-3 right-3 bg-black/60 backdrop-blur-sm px-2 py-1 rounded text-white text-sm">
          {formatTime(clip.duration)}
        </div>
        {/* Show processing options on video */}
        <div className="absolute top-3 left-3 flex space-x-1">
          {clip.quality && (
            <div className="bg-blue-500/80 px-1 py-0.5 rounded text-xs text-white">
              {clip.quality}
            </div>
          )}
          {clip.emotion_filter && clip.emotion_filter !== 'all' && (
            <div className="bg-pink-500/80 px-1 py-0.5 rounded text-xs text-white">
              {clip.emotion_filter}
            </div>
          )}
        </div>
      </div>

      <div className="p-3 sm:p-4">
        <div className="flex items-center justify-between mb-2 sm:mb-3">
          <h4 className={`font-semibold truncate text-sm sm:text-base ${isDark ? 'text-white' : 'text-gray-900'}`}>
            {clip.filename}
          </h4>
          <div className={`text-xs sm:text-sm font-bold ${getScoreColor(clip.score)}`}>
            {clip.score?.toFixed(1) || '0.0'}%
          </div>
        </div>

        <div className={`text-xs sm:text-sm mb-3 sm:mb-4 ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
          <div className="flex items-center space-x-2 sm:space-x-4">
            <span>Start: {formatTime(clip.start_time)}</span>
            <span>End: {formatTime(clip.end_time)}</span>
          </div>
          {/* Show processing info */}
          <div className="mt-1 text-xs opacity-75">
            {clip.aspect_ratio} • {clip.quality} {clip.emotion_filter && clip.emotion_filter !== 'all' && `• ${clip.emotion_filter}`}
          </div>
        </div>

        <button
          onClick={() => {
            const link = document.createElement('a');
            link.href = `${API_BASE_URL}${clip.url}`;
            link.download = clip.filename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
          }}
          className="w-full bg-gradient-to-r from-purple-500 to-pink-500 text-white py-1.5 sm:py-2 px-3 sm:px-4 rounded-lg font-semibold hover:shadow-lg transition-all duration-300 flex items-center justify-center space-x-2 text-sm sm:text-base"
        >
          <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span>Download</span>
        </button>

        {/* Share buttons */}
        <div className="flex gap-1 sm:gap-2 mt-2">
          <a href={`https://wa.me/?text=${encodeURIComponent(`${API_BASE_URL}${clip.url}`)}`} target="_blank" rel="noopener" className="p-1.5 sm:p-2 rounded bg-green-500 text-white text-xs sm:text-sm"><FaWhatsapp /></a>
          <a href={`https://t.me/share/url?url=${encodeURIComponent(`${API_BASE_URL}${clip.url}`)}`} target="_blank" rel="noopener" className="p-1.5 sm:p-2 rounded bg-blue-500 text-white text-xs sm:text-sm"><FaTelegram /></a>
          <a href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(`${API_BASE_URL}${clip.url}`)}`} target="_blank" rel="noopener" className="p-1.5 sm:p-2 rounded bg-blue-400 text-white text-xs sm:text-sm"><FaTwitter /></a>
          <button
            onClick={() => {
              navigator.clipboard.writeText(`${API_BASE_URL}${clip.url}`);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="p-1.5 sm:p-2 rounded bg-gray-300 text-gray-700 text-xs sm:text-sm"
          >
            <FaLink />
            {copied && <span className="ml-1 sm:ml-2 text-xs text-green-600">Copied!</span>}
          </button>
        </div>
      </div>
    </div>
  );
};

// Generated Shorts Section (unchanged from your original)
const GeneratedShorts: React.FC<{ clips: VideoClip[] }> = ({ clips }) => {
  const { isDark } = React.useContext(ThemeContext);

  if (clips.length === 0) return null;

  return (
    <section className={`py-16 px-4 ${isDark ? 'bg-gray-900' : 'bg-white'}`}>
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-12">
          <h2 className={`text-4xl font-bold mb-4 ${isDark ? 'text-white' : 'text-gray-900'}`}>
            Your Generated Shorts
          </h2>
          <p className={`text-xl ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
            AI found {clips.length} amazing moments in your video
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-8">
          {clips.map((clip, index) => (
            <ClipCard key={index} clip={clip} />
          ))}
        </div>
      </div>
    </section>
  );
};

const HowItWorks: React.FC = () => {
  const { isDark } = React.useContext(ThemeContext);

  const steps = [
    {
      icon: Upload,
      title: "Upload Your Video",
      description: "Drag and drop MP4, MOV, or WebM clips up to 90 seconds with automatic audio & ratio checks."
    },
    {
      icon: Captions,
      title: "Speech Recognition & Romanization",
      description: "Transcribe spoken Telugu, Hindi, Tamil, Kannada, Malayalam & English into synchronized Romanized captions."
    },
    {
      icon: Settings,
      title: "Customize on Interactive Canvas",
      description: "Pick from 30 creator presets, drag or resize captions directly on video, and fine-tune word highlights."
    },
    {
      icon: Download,
      title: "Export Burned MP4 & Subtitles",
      description: "Download WYSIWYG captioned MP4 preserving original audio alongside SRT, VTT & Romanized TXT."
    }
  ];

  return (
    <section id="how-it-works" className={`py-12 sm:py-16 px-4 ${isDark ? 'bg-gray-800' : 'bg-gray-50'}`}>
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-10 sm:mb-16">
          <h2 className={`text-3xl sm:text-4xl font-bold mb-3 sm:mb-4 ${isDark ? 'text-white' : 'text-gray-900'}`}>
            How It Works
          </h2>
          <p className={`text-lg sm:text-xl max-w-2xl mx-auto ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
            Transform your content in four simple steps
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6 sm:gap-8">
          {steps.map((step, index) => (
            <div key={index} className="text-center">
              <div className={`w-16 h-16 sm:w-20 sm:h-20 mx-auto mb-4 sm:mb-6 rounded-full flex items-center justify-center ${isDark ? 'bg-gray-700' : 'bg-white'
                } shadow-lg`}>
                <step.icon className="w-8 h-8 sm:w-10 sm:h-10 text-purple-500" />
              </div>
              <h3 className={`text-lg sm:text-xl font-semibold mb-2 sm:mb-4 ${isDark ? 'text-white' : 'text-gray-900'}`}>
                {step.title}
              </h3>
              <p className={`text-sm sm:text-base ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                {step.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

const Features: React.FC = () => {
  const { isDark } = React.useContext(ThemeContext);

  const features = [
    {
      icon: Captions,
      title: "Phonetic Romanization",
      description: "Convert regional speech into natural Romanized captions while keeping original pronunciation and meaning."
    },
    {
      icon: Sparkles,
      title: "30 Creator Presets",
      description: "Apply distinct multi-color, outline, and active-word styles built for reels, podcasts, and explainers."
    },
    {
      icon: Settings,
      title: "Interactive Canvas Positioning",
      description: "Drag, snap, and resize captions directly on the preview frame with synchronized side controls."
    },
    {
      icon: Clock,
      title: "Word-Level Sync",
      description: "Accurate timestamp alignment with visual timeline scrubbing and per-segment regeneration."
    },
    {
      icon: ShieldCheck,
      title: "Private Media Access",
      description: "Authenticated ownership enforcement protects every uploaded video, thumbnail, and exported subtitle."
    },
    {
      icon: Download,
      title: "WYSIWYG MP4 & Subtitle Export",
      description: "Burn customized styles cleanly into MP4 without losing audio quality, plus SRT, VTT, and TXT exports."
    }
  ];

  return (
    <section className={`py-16 px-4 ${isDark ? 'bg-gray-900' : 'bg-white'}`}>
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-16">
          <h2 className={`text-4xl font-bold mb-4 ${isDark ? 'text-white' : 'text-gray-900'}`}>
            Powerful Features
          </h2>
          <p className={`text-xl max-w-2xl mx-auto ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
            Everything you need to create viral content
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {features.map((feature, index) => (
            <div key={index} className={`p-6 rounded-xl transition-all duration-300 hover:scale-105 ${isDark ? 'bg-gray-800 border border-gray-700' : 'bg-gray-50 hover:bg-white hover:shadow-lg'
              }`}>
              <feature.icon className="w-12 h-12 text-purple-500 mb-4" />
              <h3 className={`text-lg font-semibold mb-2 ${isDark ? 'text-white' : 'text-gray-900'}`}>
                {feature.title}
              </h3>
              <p className={`${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                {feature.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

// Pricing & Pro Waitlist Launch Showcase
const Pricing: React.FC<{ onOpenProWaitlist: (source?: string) => void }> = ({ onOpenProWaitlist }) => {
  const { isDark } = React.useContext(ThemeContext);

  return (
    <section id="pricing" className={`py-16 px-4 ${isDark ? 'bg-gray-800' : 'bg-gray-50'}`}>
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-12">
          <h2 className={`text-4xl font-bold mb-4 ${isDark ? 'text-white' : 'text-gray-900'}`}>
            Simple, Creator-Friendly Plans
          </h2>
          <p className={`text-lg ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
            Start free today—affordable Pro plans are coming soon with zero payment required now.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Free Plan */}
          <div
            className={`relative p-8 rounded-2xl transition-all duration-300 ${
              isDark ? 'bg-gray-900 border border-gray-700' : 'bg-white border border-gray-200'
            } shadow-xl flex flex-col justify-between`}
          >
            <div>
              <div className="text-center mb-8">
                <h3 className={`text-2xl font-bold mb-2 ${isDark ? 'text-white' : 'text-gray-900'}`}>
                  Free Creator
                </h3>
                <div className="flex items-center justify-center">
                  <span className={`text-5xl font-bold ${isDark ? 'text-white' : 'text-gray-900'}`}>$0</span>
                  <span className={`ml-2 ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>/forever</span>
                </div>
              </div>

              <ul className="space-y-4 mb-8">
                {[
                  'Alternating daily IST schedule (Day 1: 3, Day 2: 1)',
                  'Up to 90-second video uploads',
                  'Phonetic Romanization + Original Script captions',
                  '30 Creator Style Presets & canvas positioning',
                  'MP4, SRT, VTT & TXT exports',
                ].map((feature, featureIndex) => (
                  <li key={featureIndex} className="flex items-center space-x-3">
                    <Check className="w-5 h-5 text-green-500 shrink-0" />
                    <span className={isDark ? 'text-gray-300' : 'text-gray-700'}>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className={`w-full py-3 px-6 rounded-lg font-semibold transition-all duration-300 ${
                isDark ? 'bg-gray-800 text-white hover:bg-gray-700' : 'bg-gray-900 text-white hover:bg-gray-800'
              }`}
            >
              Active Plan — Start Creating
            </button>
          </div>

          {/* Pro Plan (Coming Soon — Waitlist Only, No Fake Pricing) */}
          <div className="relative p-8 rounded-2xl bg-gradient-to-br from-purple-600 to-pink-600 text-white shadow-xl flex flex-col justify-between">
            <div className="absolute -top-4 left-1/2 transform -translate-x-1/2">
              <div className="bg-amber-400 text-black px-4 py-1 rounded-full text-sm font-bold">
                Coming Soon
              </div>
            </div>

            <div>
              <div className="text-center mb-8">
                <h3 className="text-2xl font-bold mb-2 text-white">Pro Creator</h3>
                <div className="text-2xl font-extrabold text-white/95">Pricing Announced at Launch</div>
                <p className="text-xs text-white/80 mt-1">Affordable creator pricing currently in preparation</p>
              </div>

              <ul className="space-y-4 mb-8">
                {[
                  'Longer video durations & larger daily limits',
                  'Batch caption workflows & priority processing',
                  '4K export presets & early-bird waitlist perks',
                  'No payment or card details required to join',
                ].map((feature, featureIndex) => (
                  <li key={featureIndex} className="flex items-center space-x-3">
                    <Check className="w-5 h-5 text-white shrink-0" />
                    <span className="text-white">{feature}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onOpenProWaitlist('pricing_section')}
              className="w-full py-3 px-6 rounded-lg font-semibold bg-white text-purple-700 hover:bg-gray-100 transition-all duration-300 shadow"
            >
              Upgrade to Pro
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

const Newsletter: React.FC<{ onOpenProWaitlist: (source?: string) => void; onOpenSupport: () => void }> = ({
  onOpenProWaitlist,
  onOpenSupport,
}) => {
  const { isDark } = React.useContext(ThemeContext);

  return (
    <section className={`py-16 px-4 ${isDark ? 'bg-gray-900' : 'bg-white'}`}>
      <div className="max-w-4xl mx-auto text-center space-y-5">
        <h2 className={`text-3xl sm:text-4xl font-bold ${isDark ? 'text-white' : 'text-gray-900'}`}>
          Built With Creators, Improved With Your Feedback
        </h2>
        <p className={`text-base sm:text-lg max-w-2xl mx-auto ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
          Need help with caption timing, want to share a feature idea, or want early access when Pro plans launch? Reach out directly or join the waitlist.
        </p>

        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => onOpenProWaitlist('homepage')}
            className="bg-gradient-to-r from-purple-500 to-pink-500 text-white px-6 py-3 rounded-xl font-semibold hover:shadow-lg transition-all duration-300 inline-flex items-center space-x-2"
          >
            <Sparkles className="w-4 h-4" />
            <span>Join Pro Waitlist</span>
          </button>
          <button
            type="button"
            onClick={onOpenSupport}
            className={`px-6 py-3 rounded-xl font-semibold border transition inline-flex items-center space-x-2 ${
              isDark
                ? 'bg-gray-800 border-gray-700 text-gray-200 hover:border-purple-500'
                : 'bg-gray-50 border-gray-300 text-gray-800 hover:border-purple-500'
            }`}
          >
            <Headphones className="w-4 h-4" />
            <span>Contact Support</span>
          </button>
        </div>
      </div>
    </section>
  );
};

const Footer: React.FC<{
  onOpenPrivateWorkspace: () => void;
  onOpenSupport: () => void;
  privateAuthorized: boolean;
}> = ({ onOpenPrivateWorkspace, onOpenSupport, privateAuthorized }) => {
  const { isDark } = React.useContext(ThemeContext);

  return (
    <footer className={`py-12 px-4 border-t ${isDark ? 'bg-gray-900 border-gray-800' : 'bg-gray-50 border-gray-200'}`}>
      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-8">
          <div>
            <div className="flex items-center space-x-2.5 mb-4">
              <img
                src={editorsHallLogo}
                alt="EditorsHall Logo"
                className="h-8 w-auto object-contain rounded-lg"
              />
              <span className={`text-xl font-bold ${isDark ? 'text-white' : 'text-gray-900'}`}>
                EditorsHall
              </span>
            </div>
            <p className={`${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
              AI-powered captions and creator tools for modern video storytellers.
            </p>
          </div>

          <div>
            <h4 className={`font-semibold mb-4 ${isDark ? 'text-white' : 'text-gray-900'}`}>
              Product
            </h4>
            <ul className="space-y-2">
              <li><a href="#" className={`hover:text-purple-500 transition-colors ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>AI Captions</a></li>
              <li><a href="#" className={`hover:text-purple-500 transition-colors ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>Creator Presets</a></li>
              <li><a href="#" className={`hover:text-purple-500 transition-colors ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>Phonetic Transliteration</a></li>
            </ul>
          </div>

          <div>
            <h4 className={`font-semibold mb-4 ${isDark ? 'text-white' : 'text-gray-900'}`}>
              Company
            </h4>
            <ul className="space-y-2">
              <li><a href="#" className={`hover:text-purple-500 transition-colors ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>About</a></li>
              <li><a href="#" className={`hover:text-purple-500 transition-colors ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>Blog</a></li>
              <li><a href="#" className={`hover:text-purple-500 transition-colors ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>Careers</a></li>
            </ul>
          </div>

          <div>
              <h4 className={`font-semibold mb-4 ${isDark ? 'text-white' : 'text-gray-900'}`}>
              Support
            </h4>
            <ul className="space-y-2">
              <li>
                <button type="button" onClick={onOpenSupport} className={`hover:text-purple-500 transition-colors ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                  Help Center
                </button>
              </li>
              <li>
                <button type="button" onClick={onOpenSupport} className={`hover:text-purple-500 transition-colors ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                  Contact
                </button>
              </li>
              <li><a href="#" className={`hover:text-purple-500 transition-colors ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>Status</a></li>
              <li>
                <button
                  type="button"
                  onClick={onOpenPrivateWorkspace}
                  className={`inline-flex items-center gap-1.5 text-left hover:text-purple-500 transition-colors ${privateAuthorized ? 'text-emerald-400 font-medium' : isDark ? 'text-gray-400' : 'text-gray-600'
                    }`}
                >
                  <Lock className="w-3 h-3 opacity-70" />
                  <span>{privateAuthorized ? 'Private Workspace (Active)' : 'Private Workspace'}</span>
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className={`mt-8 pt-8 border-t text-center ${isDark ? 'border-gray-800 text-gray-400' : 'border-gray-200 text-gray-600'}`}>
          <p>&copy; 2026 EditorsHall. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
};

// Main App Component with Processing Options Integration
const ShortLoomApp: React.FC = () => {
  const [isDark, setIsDark] = useState(true);
  const [clips, setClips] = useState<VideoClip[]>([]);
  const [libraryClips, setLibraryClips] = useState<VideoClip[]>([]);
  const [activeView, setActiveView] = useState<'create' | 'library' | 'tools' | 'how-it-works' | 'support' | 'admin'>(() => {
    if (window.location.pathname === '/support') return 'support';
    if (window.location.pathname === '/admin') return 'admin';
    return 'tools';
  });

  const navigateView = useCallback((v: 'create' | 'library' | 'tools' | 'how-it-works' | 'support' | 'admin') => {
    setActiveView(v);
    try {
      const targetPath = v === 'support' ? '/support' : v === 'admin' ? '/admin' : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    } catch {
      // Ignore history restrictions
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      if (window.location.pathname === '/support') {
        setActiveView('support');
      } else if (window.location.pathname === '/admin') {
        setActiveView('admin');
      } else {
        setActiveView((prev) => (prev === 'support' || prev === 'admin' ? 'tools' : prev));
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [privateAuthorized, setPrivateAuthorized] = useState<boolean>(false);
  const [privateChecked, setPrivateChecked] = useState<boolean>(false);
  const [showPrivateModal, setShowPrivateModal] = useState<boolean>(false);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showWaitlistModal, setShowWaitlistModal] = useState(false);
  const [waitlistSource, setWaitlistSource] = useState<string>('account_modal');

  const openProWaitlist = (source = 'account_modal') => {
    setWaitlistSource(source);
    setShowAccountModal(false);
    setShowWaitlistModal(true);
  };

  // My Library Batch Export Queue
  const [selectedLibraryIds, setSelectedLibraryIds] = useState<string[]>([]);
  const [batchRatio, setBatchRatio] = useState<'keep' | '9:16' | '16:9' | '1:1'>('keep');
  const [batchVoiceEnhance, setBatchVoiceEnhance] = useState(true);
  const [batchAutoZoom, setBatchAutoZoom] = useState(false);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [batchProgressText, setBatchProgressText] = useState<string | null>(null);

  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stageLabel, setStageLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  // AI content state
  const [aiTitle, setAiTitle] = useState<string | null>(null);
  const [aiDescription, setAiDescription] = useState<string | null>(null);
  const [aiHashtags, setAiHashtags] = useState<string[]>([]);

  // NEW: Processing options modal state
  const [showProcessingOptions, setShowProcessingOptions] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  // For YouTube modal
  const [showYoutubeOptions, setShowYoutubeOptions] = useState(false);
  const [pendingYoutubeUrl, setPendingYoutubeUrl] = useState<string | null>(null);

  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const toggleTheme = () => setIsDark(!isDark);

  const scrollToUpload = () => {
    setActiveView('create');
    setTimeout(() => document.getElementById('upload-section')?.scrollIntoView({ behavior: 'smooth' }), 50);
  };

  const refreshLibraryAndProfile = useCallback(async () => {
    if (!isLoggedIn()) return;
    try {
      const [me, libRes] = await Promise.all([
        fetchAccountProfile().catch(() => null),
        makeAuthenticatedRequest(`${API_BASE_URL}/my-clips`).then((r) => r.json()).catch(() => null),
      ]);
      if (me) setProfile(me);
      if (libRes?.clips && Array.isArray(libRes.clips)) {
        setLibraryClips(libRes.clips);
      }
    } catch {
      // Ignore background refresh error
    }
  }, []);

  const pollJobUntilDone = async (jobId: string) => {
    while (true) {
      await new Promise((r) => setTimeout(r, 1000));
      const statusRes = await makeAuthenticatedRequest(`${API_BASE_URL}/job-status/${jobId}`);
      const statusData = await statusRes.json().catch(() => ({}));
      if (!statusRes.ok) {
        throw new Error(statusData.error || 'Failed to check processing status');
      }
      if (typeof statusData.progress === 'number') setProgress(statusData.progress);
      if (statusData.stage_label) setStageLabel(statusData.stage_label);
      if (statusData.status === 'completed') {
        return statusData.result;
      }
      if (statusData.status === 'failed') {
        throw new Error(statusData.error || 'Processing failed');
      }
    }
  };

  // UPDATED: Upload now validates file size and shows options modal
  const handleUpload = async (file: File) => {
    setError(null);
    if (file.size > 500 * 1024 * 1024) {
      setError('Video exceeds 500 MB upload limit. Please select a smaller video.');
      return;
    }
    setUploadedFile(file);
    setShowProcessingOptions(true);
  };

  // NEW: Show modal for YouTube import options
  const handleYoutubeImportModal = () => {
    setImportError(null);
    const ytRegex = /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/.+$/;
    if (!ytRegex.test(youtubeUrl.trim())) {
      setImportError('Please enter a valid YouTube link.');
      return;
    }
    setPendingYoutubeUrl(youtubeUrl.trim());
    setShowYoutubeOptions(true);
  };

  // For YouTube import with options (uses real async job polling)
  const handleProcessYoutubeWithOptions = async (options: ProcessingOptions) => {
    setShowYoutubeOptions(false);
    setIsImporting(true);
    setImportError(null);
    setProgress(5);
    setStageLabel('Starting YouTube import...');
    try {
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/youtube-upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: pendingYoutubeUrl,
          aspect_ratio: options.aspectRatio,
          quality: options.quality,
          category: options.category,
          platform: options.platform,
          topic_hint: options.topicHint,
          video_context: options.videoContext,
          reference_url: options.referenceUrl,
          ai_model: options.aiModel,
          tone: options.tone,
          use_apify_trends: options.useApifyTrends,
          add_captions: options.addCaptions,
          split_screen: Boolean(options.splitScreen),
          async: true,
        }),
      });
      const initialData = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(initialData.error || 'Failed to import video. Please check the link or try again.');
      }
      const data = initialData.job_id ? await pollJobUntilDone(initialData.job_id) : initialData;
      setClips(data.clips || []);
      setAiTitle(data.title || null);
      setAiDescription(data.description || null);
      setAiHashtags(Array.isArray(data.hashtags) ? data.hashtags : []);
      localStorage.setItem('shortloom_clips', JSON.stringify(data.clips || []));
      refreshLibraryAndProfile();
      setTimeout(() => {
        const resultsSection = document.querySelector('#generated-shorts');
        resultsSection?.scrollIntoView({ behavior: 'smooth' });
      }, 500);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed. Please try again.');
    } finally {
      setIsImporting(false);
      setStageLabel('');
      setPendingYoutubeUrl(null);
    }
  };

  // For file upload (uses real async job polling)
  const handleProcessWithOptions = async (options: ProcessingOptions) => {
    setShowProcessingOptions(false);
    setIsProcessing(true);
    setProgress(5);
    setStageLabel('Uploading video...');
    setError(null);
    setClips([]);

    try {
      const formData = new FormData();
      formData.append('video', options.file);
      formData.append('aspect_ratio', options.aspectRatio);
      formData.append('quality', options.quality);
      formData.append('emotion_filter', options.sentiment);
      formData.append('category', options.category);
      formData.append('platform', options.platform);
      formData.append('topic_hint', options.topicHint);
      formData.append('video_context', options.videoContext);
      formData.append('reference_url', options.referenceUrl);
      formData.append('ai_model', options.aiModel);
      formData.append('tone', options.tone);
      formData.append('use_apify_trends', String(options.useApifyTrends));
      formData.append('add_captions', String(options.addCaptions));
      formData.append('split_screen', String(Boolean(options.splitScreen)));
      formData.append('async', 'true');

      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/upload`, {
        method: 'POST',
        body: formData,
      });

      const initialData = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(initialData.error || `Upload failed (${response.status}). Please try again.`);
      }

      const data = initialData.job_id ? await pollJobUntilDone(initialData.job_id) : initialData;
      const processedClips: VideoClip[] = Array.isArray(data?.clips) ? data.clips : [];

      if (processedClips.length === 0) {
        throw new Error('No clips were returned by the server.');
      }

      setProgress(100);
      setClips(processedClips);
      setAiTitle(data.title || null);
      setAiDescription(data.description || null);
      setAiHashtags(Array.isArray(data.hashtags) ? data.hashtags : []);
      localStorage.setItem('shortloom_clips', JSON.stringify(processedClips));
      refreshLibraryAndProfile();

      setTimeout(() => {
        const resultsSection = document.querySelector('#generated-shorts');
        resultsSection?.scrollIntoView({ behavior: 'smooth' });
      }, 500);
    } catch (err) {
      console.error('Upload error:', err);
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
      setClips([]);
      setAiTitle(null);
      setAiDescription(null);
      setAiHashtags([]);
    } finally {
      setIsProcessing(false);
      setStageLabel('');
    }
  };

  const handleToggleLibrarySelect = (clipId: string) => {
    setSelectedLibraryIds((prev) =>
      prev.includes(clipId) ? prev.filter((id) => id !== clipId) : [...prev, clipId]
    );
  };

  const handleBatchExport = async () => {
    const queue = libraryClips.filter((c) => c.id && selectedLibraryIds.includes(c.id));
    if (queue.length === 0) return;
    setIsBatchRunning(true);
    let doneCount = 0;
    try {
      for (const clip of queue) {
        doneCount += 1;
        setBatchProgressText(`Batch rendering ${doneCount} of ${queue.length}...`);
        const baseFile = clip.base_filename || clip.filename;
        const projRes = await makeAuthenticatedRequest(
          `${API_BASE_URL}/clip-project/${encodeURIComponent(baseFile)}`
        );
        const projData = await projRes.json().catch(() => ({}));
        const proj = projData?.project;
        if (!proj) continue;
        await makeAuthenticatedRequest(`${API_BASE_URL}/render-clip`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename: proj.base_filename,
            aspect_ratio: batchRatio === 'keep' ? proj.aspect_ratio : batchRatio,
            cues: proj.cues || [],
            style: proj.style || {},
            segments: proj.segments || [],
            filter: proj.filter || 'none',
            adjustments: proj.adjustments || {},
            volume: proj.volume ?? 1,
            voice_enhance: batchVoiceEnhance,
            auto_zoom: batchAutoZoom,
            crop_layout: proj.crop_layout || 'auto',
            hook_banner: proj.hook_banner,
            bg_music: proj.bg_music || null,
            audio_segments: proj.audio_segments,
            music_volume: proj.music_volume ?? 0.25,
            duck_music: proj.duck_music ?? true,
          }),
        });
      }
      setBatchProgressText(`Completed batch render (${queue.length} clip${queue.length > 1 ? 's' : ''})!`);
      await refreshLibraryAndProfile();
      setSelectedLibraryIds([]);
      setTimeout(() => setBatchProgressText(null), 4000);
    } finally {
      setIsBatchRunning(false);
    }
  };

  const handleDeleteClip = async (clipId: string) => {
    try {
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/clips/${clipId}`, { method: 'DELETE' });
      if (res.ok) {
        setLibraryClips((prev) => prev.filter((c) => c.id !== clipId));
        setClips((prev) => prev.filter((c) => c.id !== clipId));
        refreshLibraryAndProfile();
      }
    } catch {
      // Ignore delete error
    }
  };

  // NEW: Cancel processing options
  const handleCancelProcessing = () => {
    setShowProcessingOptions(false);
    setUploadedFile(null);
  };

  const handleYoutubeImport = async () => {
    setIsImporting(true);
    setImportError(null);

    const ytRegex = /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/.+$/;
    if (!ytRegex.test(youtubeUrl.trim())) {
      setImportError('Please enter a valid YouTube link.');
      setIsImporting(false);
      return;
    }

    try {
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/youtube-upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: youtubeUrl.trim() }),
      });
      if (!response.ok) {
        throw new Error('Failed to import video. Please check the link or try again.');
      }
      const data = await response.json();
      setClips(data.clips || []);
      localStorage.setItem('shortloom_clips', JSON.stringify(data.clips || []));

      setTimeout(() => {
        const resultsSection = document.querySelector('#generated-shorts');
        resultsSection?.scrollIntoView({ behavior: 'smooth' });
      }, 500);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed. Please try again.');
    } finally {
      setIsImporting(false);
    }
  };

  // Load saved clips from localStorage on initial render & listen for Studio renders
  useEffect(() => {
    const loadFromStorage = () => {
      try {
        const savedClips = localStorage.getItem('shortloom_clips');
        if (savedClips) {
          const parsed = JSON.parse(savedClips);
          if (Array.isArray(parsed)) {
            setClips(parsed);
          }
        }
      } catch {
        localStorage.removeItem('shortloom_clips');
      }
    };
    loadFromStorage();

    const onStorage = (e: StorageEvent) => {
      if (e.key === 'shortloom_clips') {
        loadFromStorage();
      }
    };
    window.addEventListener('storage', onStorage);

    let channel: BroadcastChannel | null = null;
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel('shortloom_editor');
      channel.onmessage = (ev) => {
        if (ev.data?.type === 'clip_rendered') {
          setClips((prev) =>
            prev.map((c) =>
              c.base_filename === ev.data.base_filename || c.filename === ev.data.base_filename
                ? {
                  ...c,
                  url: ev.data.url,
                  filename: ev.data.filename,
                  base_filename: ev.data.base_filename,
                  captions_added: ev.data.captions_added,
                  srtUrl: ev.data.srtUrl,
                  duration: ev.data.duration ?? c.duration,
                }
                : c
            )
          );
        }
      };
    }

    return () => {
      window.removeEventListener('storage', onStorage);
      if (channel) channel.close();
    };
  }, []);

  // Authentication state using new auth utility
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState(getCurrentUser());
  const [token, setToken] = useState<string | null>(getTokens()?.access_token || null);

  useEffect(() => {
    const checkSession = async () => {
      if (isLoggedIn()) {
        setUser(getCurrentUser());
        setToken(getTokens()?.access_token || null);
        refreshLibraryAndProfile();
        if (getPrivateWorkspaceToken()) {
          const okPriv = await verifyPrivateWorkspaceSession();
          setPrivateAuthorized(okPriv);
        } else {
          const okCookie = await verifyPrivateWorkspaceSession();
          setPrivateAuthorized(okCookie);
        }
      } else if (getTokens()?.refresh_token) {
        const newAccessToken = await refreshTokenIfNeeded();
        if (newAccessToken) {
          setUser(getCurrentUser());
          setToken(newAccessToken);
          refreshLibraryAndProfile();
          const okPriv = await verifyPrivateWorkspaceSession();
          setPrivateAuthorized(okPriv);
        } else {
          setUser(null);
          setToken(null);
        }
      } else {
        setUser(null);
        setToken(null);
      }
      setPrivateChecked(true);
      setAuthChecked(true);
    };
    checkSession();
  }, [refreshLibraryAndProfile]);

  const handleLoginSuccess = () => {
    setUser(getCurrentUser());
    setToken(getTokens()?.access_token || null);
    refreshLibraryAndProfile();
  };

  // Set up body classes for proper theming
  React.useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
      document.body.style.backgroundColor = '#111827';
    } else {
      document.documentElement.classList.remove('dark');
      document.body.style.backgroundColor = '#ffffff';
    }
  }, [isDark]);

  if (!authChecked || !privateChecked) {
    return null;
  }
  if (!isLoggedIn()) {
    return <AuthSplitScreen onLogin={handleLoginSuccess} />;
  }

  const searchParams = new URLSearchParams(window.location.search);
  const editorClip = searchParams.get('editor') === '1' ? searchParams.get('clip') : null;
  if (editorClip && privateAuthorized) {
    return <ClipEditorWindow clipFilename={editorClip} />;
  }

  const effectiveView =
    (activeView === 'create' || activeView === 'admin') && !privateAuthorized ? 'tools' : activeView;

  return (
    <ThemeContext.Provider value={{ isDark, toggleTheme }}>
      <div className={`min-h-screen transition-colors duration-300 overflow-x-hidden ${isDark ? 'bg-gray-900 text-white' : 'bg-white text-gray-900'
        }`}>
        <Navigation
          userEmail={user?.email}
          profile={profile}
          activeView={effectiveView === 'admin' ? 'tools' : effectiveView}
          setActiveView={(v) => {
            if (v === 'create' && !privateAuthorized) {
              navigateView('tools');
              return;
            }
            navigateView(v);
            if (v === 'library') refreshLibraryAndProfile();
          }}
          libraryCount={libraryClips.length}
          privateAuthorized={privateAuthorized}
          onOpenAccount={() => {
            refreshLibraryAndProfile();
            setShowAccountModal(true);
          }}
          onLogout={logout}
        />

        {effectiveView === 'admin' && privateAuthorized ? (
          <PrivateAdminDashboard
            isDark={isDark}
            onBackToWorkspace={() => navigateView('tools')}
          />
        ) : effectiveView === 'support' ? (
          <SupportCenterPage
            isDark={isDark}
            userEmail={user?.email}
            isPrivateMode={privateAuthorized}
            onBackToStudio={() => navigateView('tools')}
          />
        ) : effectiveView === 'tools' ? (
          <ToolsHubPage
            isDark={isDark}
            isPrivateMode={privateAuthorized}
            userEmail={user?.email}
            accountProfile={profile}
            onQuotaUpdated={refreshLibraryAndProfile}
            onOpenProWaitlist={openProWaitlist}
            onOpenShortsGenerator={() => {
              if (privateAuthorized) navigateView('create');
            }}
            onOpenAdminDashboard={() => {
              if (privateAuthorized) navigateView('admin');
            }}
            onOpenSupport={() => navigateView('support')}
            onExitPrivateMode={async () => {
              await logoutPrivateWorkspace();
              setPrivateAuthorized(false);
              navigateView('tools');
            }}
          />
        ) : effectiveView === 'how-it-works' ? (
          <div className="pt-20 min-h-screen">
            <section className={`py-16 px-4 ${isDark ? 'bg-gray-900' : 'bg-white'}`}>
              <div className="max-w-5xl mx-auto text-center space-y-4 mb-12">
                <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-purple-500/15 text-purple-400 text-xs font-semibold">
                  <Sparkles className="w-3.5 h-3.5" />
                  EditorsHall Captions Workflow
                </span>
                <h1 className="text-3xl sm:text-4xl font-extrabold">
                  How EditorsHall AI Captions Works
                </h1>
                <p className={`text-sm sm:text-base max-w-2xl mx-auto ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                  Upload your video, automatically detect spoken language, generate Romanized phonetic captions or native subtitles, customize visually on the canvas, and export.
                </p>
              </div>
              <div className="max-w-6xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {[
                  {
                    icon: Upload,
                    title: '1. Upload Video',
                    desc: 'Drop MP4, MOV, or WebM clips with automatic aspect-ratio detection (9:16, 16:9, 1:1, 4:5).',
                  },
                  {
                    icon: Captions,
                    title: '2. Phonetic Transliteration',
                    desc: 'Recognizes Telugu, Hindi, Tamil, Kannada, Malayalam & English and renders spoken Romanized captions.',
                  },
                  {
                    icon: Settings,
                    title: '3. Drag, Resize & Style',
                    desc: 'Pick from 30 creator presets, drag or resize captions directly on canvas, and tweak thin controls.',
                  },
                  {
                    icon: Download,
                    title: '4. Export MP4 & Subtitles',
                    desc: 'Export WYSIWYG burned MP4 keeping original audio untouched, plus SRT, VTT & Romanized TXT.',
                  },
                ].map((step, i) => (
                  <div
                    key={i}
                    className={`p-6 rounded-2xl border text-center ${isDark ? 'bg-gray-800/70 border-gray-700' : 'bg-gray-50 border-gray-200'
                      }`}
                  >
                    <div className="w-14 h-14 mx-auto mb-4 rounded-xl bg-purple-600/20 text-purple-400 flex items-center justify-center">
                      <step.icon className="w-7 h-7" />
                    </div>
                    <h3 className="font-bold mb-2">{step.title}</h3>
                    <p className={`text-xs leading-relaxed ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                      {step.desc}
                    </p>
                  </div>
                ))}
              </div>
              <div className="text-center mt-10">
                <button
                  type="button"
                  onClick={() => setActiveView('tools')}
                  className="px-6 py-3 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-bold text-sm shadow-lg"
                >
                  Open AI Captions Studio →
                </button>
              </div>
            </section>
          </div>
        ) : effectiveView === 'library' ? (
          <div className="pt-20 min-h-screen">
            {libraryClips.length === 0 ? (
              <div className="max-w-2xl mx-auto py-24 px-4 text-center">
                <FolderOpen className="w-14 h-14 mx-auto text-purple-500 mb-4" />
                <h2 className="text-2xl font-bold mb-2">Your Library is Empty</h2>
                <p className={`mb-6 ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                  {privateAuthorized
                    ? 'Upload a video or import a YouTube link to generate clips saved to your library.'
                    : 'Open the AI Captions Studio to upload videos and export synchronized captions and subtitles.'}
                </p>
                <button
                  onClick={() => navigateView(privateAuthorized ? 'create' : 'tools')}
                  className="bg-gradient-to-r from-purple-500 to-pink-500 text-white px-6 py-3 rounded-xl font-semibold"
                >
                  {privateAuthorized ? 'Create Your First Short' : 'Open AI Captions Studio'}
                </button>
              </div>
            ) : (
              <div>
                {/* Batch Export Queue Bar */}
                <div className="max-w-7xl mx-auto px-4 pt-6">
                  <div
                    className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${isDark ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200 shadow-sm'
                      }`}
                  >
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          const allIds = libraryClips.map((c) => c.id).filter(Boolean) as string[];
                          setSelectedLibraryIds(
                            selectedLibraryIds.length === allIds.length ? [] : allIds
                          );
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${isDark
                            ? 'bg-gray-700 border-gray-600 text-gray-200'
                            : 'bg-gray-100 border-gray-300 text-gray-800'
                          }`}
                      >
                        {selectedLibraryIds.length === libraryClips.length && libraryClips.length > 0
                          ? 'Deselect All'
                          : 'Select All'}
                      </button>
                      <span className="text-sm font-medium">
                        {selectedLibraryIds.length} clip(s) selected for Batch Export
                      </span>
                      {batchProgressText && (
                        <span className="text-xs font-semibold text-emerald-500">
                          {batchProgressText}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <select
                        value={batchRatio}
                        onChange={(e) => setBatchRatio(e.target.value as typeof batchRatio)}
                        className={`px-2.5 py-1.5 rounded-lg border ${isDark ? 'bg-gray-700 border-gray-600 text-white' : 'bg-white border-gray-300 text-gray-900'
                          }`}
                      >
                        <option value="keep">Keep Ratio</option>
                        <option value="9:16">Batch 9:16</option>
                        <option value="16:9">Batch 16:9</option>
                        <option value="1:1">Batch 1:1</option>
                      </select>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={batchVoiceEnhance}
                          onChange={(e) => setBatchVoiceEnhance(e.target.checked)}
                          className="accent-[#FF5C35]"
                        />
                        <span>Voice Enhance</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={batchAutoZoom}
                          onChange={(e) => setBatchAutoZoom(e.target.checked)}
                          className="accent-[#FF5C35]"
                        />
                        <span>Auto-Zoom</span>
                      </label>
                      <button
                        type="button"
                        onClick={handleBatchExport}
                        disabled={isBatchRunning || selectedLibraryIds.length === 0}
                        className="px-4 py-2 rounded-xl bg-[#FF5C35] hover:bg-[#FF6E4B] text-white font-semibold flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {isBatchRunning ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isBatchRunning
                            ? 'Processing Queue...'
                            : `Batch Export (${selectedLibraryIds.length})`}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                <EnhancedGeneratedShorts
                  clips={libraryClips}
                  heading="My Saved Clips Library"
                  subtitle={`${libraryClips.length} saved clip(s) synced to your account`}
                  onDeleteClip={handleDeleteClip}
                  onClipUpdated={(updated) => {
                    setLibraryClips((prev) =>
                      prev.map((c) => (c.id === updated.id || c.filename === updated.filename ? { ...c, ...updated } : c))
                    );
                  }}
                  selectable={true}
                  selectedIds={selectedLibraryIds}
                  onToggleSelect={handleToggleLibrarySelect}
                />
              </div>
            )}
          </div>
        ) : (
          <>
            <Hero onScrollToUpload={scrollToUpload} />
            <UploadForm
              onUpload={handleUpload}
              isProcessing={isProcessing}
              progress={progress}
              stageLabel={stageLabel}
              error={error}
              youtubeUrl={youtubeUrl}
              setYoutubeUrl={setYoutubeUrl}
              handleYoutubeImport={handleYoutubeImportModal}
              isImporting={isImporting}
              importError={importError}
              token={token}
            />

            {showProcessingOptions && uploadedFile && (
              <VideoProcessingOptions
                uploadedFile={uploadedFile}
                onProcess={handleProcessWithOptions}
                onCancel={handleCancelProcessing}
                isDark={isDark}
              />
            )}
            {showYoutubeOptions && pendingYoutubeUrl && (
              <VideoProcessingOptions
                youtubeUrl={pendingYoutubeUrl}
                hideSentiment={true}
                onProcess={handleProcessYoutubeWithOptions}
                onCancel={() => { setShowYoutubeOptions(false); setPendingYoutubeUrl(null); }}
                isDark={isDark}
              />
            )}

            <div id="generated-shorts">
              <EnhancedGeneratedShorts
                clips={clips.map((clip) => ({
                  ...clip,
                  title: clip.title || aiTitle || 'ShortLoom Short',
                  description: clip.description || aiDescription || 'Enjoy this moment!',
                  hashtags: clip.hashtags || aiHashtags || ['#ShortLoom', '#Shorts'],
                  engagement: typeof clip.engagement === 'object' && clip.engagement !== null
                    ? clip.engagement
                    : {
                      predictedViews: Math.floor((clip.score || 80) * 100),
                      predictedLikes: Math.floor((clip.score || 80) * 10),
                      predictedShares: Math.floor((clip.score || 80)),
                      viralPotential: Math.round(clip.score || 80),
                    },
                }))}
                onDeleteClip={handleDeleteClip}
                onClipUpdated={(updated) => {
                  setClips((prev) => {
                    const next = prev.map((c) =>
                      (c.id && updated.id && c.id === updated.id) || c.filename === updated.filename
                        ? { ...c, ...updated }
                        : c
                    );
                    localStorage.setItem('shortloom_clips', JSON.stringify(next));
                    return next;
                  });
                }}
              />
            </div>
            <HowItWorks />
            <Features />
            <Pricing onOpenProWaitlist={openProWaitlist} />
            <Newsletter onOpenProWaitlist={openProWaitlist} onOpenSupport={() => navigateView('support')} />
          </>
        )}

        {/* Account & Quota Modal */}
        {showAccountModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className={`max-w-md w-full rounded-2xl p-6 shadow-2xl border ${isDark ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-200 text-gray-900'
              }`}>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xl font-bold">Account &amp; Usage</h3>
                <button onClick={() => setShowAccountModal(false)} className="p-1.5 rounded-lg hover:bg-gray-500/20">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-4 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-gray-400">Signed in as</span>
                  <span className="font-medium truncate">{profile?.email || user?.email}</span>
                </div>
                {profile?.user_id && (
                  <div className="flex justify-between gap-3">
                    <span className="text-gray-400">Account ID</span>
                    <span className="font-mono text-xs text-gray-300">{profile.user_id}</span>
                  </div>
                )}
                <div className="flex justify-between items-center gap-3">
                  <span className="text-gray-400">Account Status</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                      (profile?.account_status || 'Active').toLowerCase() === 'suspended'
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    }`}
                  >
                    {profile?.account_status || 'Active'}
                  </span>
                </div>
                <div className="flex justify-between items-center gap-3">
                  <span className="text-gray-400">Email Verification</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                      profile?.email_verified
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    }`}
                  >
                    {profile?.email_verified ? 'Verified' : 'Unverified'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Current Plan</span>
                  <span className="font-bold uppercase text-purple-400">{profile?.plan || 'free'}</span>
                </div>
                {profile?.created_at && (
                  <div className="flex justify-between gap-3 text-xs">
                    <span className="text-gray-400">Member Since</span>
                    <span className="text-gray-300 font-mono">{profile.created_at}</span>
                  </div>
                )}
                {profile?.last_login_at && (
                  <div className="flex justify-between gap-3 text-xs">
                    <span className="text-gray-400">Last Login</span>
                    <span className="text-gray-300 font-mono">{profile.last_login_at}</span>
                  </div>
                )}

                {profile ? (
                  <>
                    <div className="p-3.5 rounded-xl bg-gray-900/60 border border-gray-700/80 space-y-2.5">
                      <div className="flex justify-between items-center">
                        <span className="text-gray-300 font-medium">
                          Today&apos;s Quota (Day {profile.day_number})
                        </span>
                        <span className="font-mono font-bold">
                          {profile.daily_used} / {profile.daily_limit}
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-gray-700 overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            profile.daily_remaining <= 0
                              ? 'bg-rose-500'
                              : 'bg-gradient-to-r from-purple-500 to-pink-500'
                          }`}
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round((profile.daily_used / Math.max(1, profile.daily_limit)) * 100)
                            )}%`,
                          }}
                        />
                      </div>
                      <div className="flex justify-between text-xs text-gray-400">
                        <span>
                          Remaining today:{' '}
                          <strong className={profile.daily_remaining > 0 ? 'text-emerald-400' : 'text-rose-400'}>
                            {profile.daily_remaining}
                          </strong>
                        </span>
                        <span>Resets at 12:00 AM IST</span>
                      </div>
                      {profile.daily_reserved > 0 && (
                        <div className="text-[11px] text-amber-300">
                          {profile.daily_reserved} generation currently in progress
                        </div>
                      )}
                    </div>

                    {profile.daily_remaining <= 0 ? (
                      <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
                        You have used all {profile.daily_limit} generation{profile.daily_limit === 1 ? '' : 's'} for Day {profile.day_number}. Next reset: 12:00 AM IST ({profile.quota_date_ist}).
                      </div>
                    ) : (
                      <div className="text-xs text-gray-400">
                        Free accounts follow our alternating IST schedule (Day 1: 3, Day 2: 1, Day 3: 3, Day 4: 1...). Lifetime successful generations: <strong className="text-gray-200">{profile.lifetime_generations ?? profile.clips_generated}</strong>.
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-xs text-gray-400">Loading live usage from backend...</div>
                )}

                {profile?.plan !== 'pro' && (
                  <div className="pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => openProWaitlist('account_modal')}
                      className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white text-xs font-bold shadow-lg inline-flex items-center justify-center gap-2 transition"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Upgrade to Pro</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <ProWaitlistModal
          isOpen={showWaitlistModal}
          onClose={() => setShowWaitlistModal(false)}
          isDark={isDark}
          profile={profile}
          isAuthenticated={isLoggedIn()}
          initialSource={waitlistSource}
          onRequireAuth={() => {
            logout();
          }}
        />

        <Footer
          privateAuthorized={privateAuthorized}
          onOpenSupport={() => navigateView('support')}
          onOpenPrivateWorkspace={() => {
            if (privateAuthorized) {
              navigateView('tools');
            } else {
              setShowPrivateModal(true);
            }
          }}
        />

        <PrivateWorkspaceAuthModal
          isOpen={showPrivateModal}
          onClose={() => setShowPrivateModal(false)}
          onAuthenticated={() => {
            setPrivateAuthorized(true);
            setActiveView('tools');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          isDark={isDark}
        />
      </div>
    </ThemeContext.Provider>
  );
};

export default ShortLoomApp;