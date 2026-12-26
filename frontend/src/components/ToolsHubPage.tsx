import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Captions,
  Eraser,
  FileArchive,
  FileImage,
  FileText,
  Film,
  Headphones,
  Image as ImageIcon,
  Lock,
  LogOut,
  Mic,
  Scissors,
  Search,
  ShieldCheck,
  Sparkles,
  Volume2,
  Wrench,
} from 'lucide-react';
import BackgroundRemoverTool from './BackgroundRemoverTool';
import CaptionsGeneratorTool from './CaptionsGeneratorTool';
import CaptionsWelcomeSupportPopup, { WELCOME_POPUP_DISMISSED_KEY } from './CaptionsWelcomeSupportPopup';
import ThumbnailStudioTool from './ThumbnailStudioTool';
import VoiceTemplateTool from './VoiceTemplateTool';
import { AccountProfile } from '../auth';

export type ToolId =
  | 'home'
  | 'ai-captions'
  | 'shorts-generator'
  | 'background-remover'
  | 'thumbnail-creator'
  | 'voice-changer';

type ToolCategory = 'all' | 'image-video' | 'thumbnails' | 'audio-voice' | 'documents';

interface ToolCardSpec {
  id: string;
  target?: ToolId;
  publicAvailable?: boolean;
  name: string;
  category: Exclude<ToolCategory, 'all'>;
  categoryLabel: string;
  description: string;
  privateBadge: 'Live' | 'No AI' | 'Planned';
  icon: React.ComponentType<{ className?: string }>;
  gradient: string;
}

const TOOLS_CATALOG: ToolCardSpec[] = [
  {
    id: 'ai-captions',
    target: 'ai-captions',
    publicAvailable: true,
    name: 'AI Captions & Subtitle Generator',
    category: 'image-video',
    categoryLabel: 'Captions & Subtitles',
    description:
      'Multilingual speech recognition with Phonetic Romanized Transliteration (Telugu, Hindi, Tamil, Kannada, Malayalam), 30 creator presets, direct canvas editor & MP4/SRT/VTT/TXT export.',
    privateBadge: 'Live',
    icon: Captions,
    gradient: 'from-violet-600 to-fuchsia-600',
  },
  {
    id: 'shorts-generator',
    target: 'shorts-generator',
    publicAvailable: false,
    name: 'Shorts Generator',
    category: 'image-video',
    categoryLabel: 'Video & Shorts',
    description:
      'Turn long-form videos or YouTube links into viral vertical Shorts with AI highlight extraction, split-screen reframing, 3D B-Roll & multi-track Studio.',
    privateBadge: 'Live',
    icon: Scissors,
    gradient: 'from-purple-500 to-pink-600',
  },
  {
    id: 'thumbnail-creator',
    target: 'thumbnail-creator',
    publicAvailable: false,
    name: 'Thumbnail Creator',
    category: 'thumbnails',
    categoryLabel: 'Thumbnails',
    description:
      'Full interactive thumbnail editor: YouTube 16:9 / Shorts 9:16 templates, person cutout, outline glow, bold text, stickers & badges.',
    privateBadge: 'Live',
    icon: ImageIcon,
    gradient: 'from-[#2563EB] to-[#38BDF8]',
  },
  {
    id: 'background-remover',
    target: 'background-remover',
    publicAvailable: false,
    name: 'Background Remover',
    category: 'image-video',
    categoryLabel: 'Image & Video',
    description:
      'Remove or replace backgrounds cleanly with Hybrid Depth Matte + GrabCut or Chroma Key, sticker outlines & transparent PNG.',
    privateBadge: 'Live',
    icon: Eraser,
    gradient: 'from-emerald-500 to-teal-600',
  },
  {
    id: 'voice-changer',
    target: 'voice-changer',
    publicAvailable: false,
    name: 'Voice Changer & TTS Templates',
    category: 'audio-voice',
    categoryLabel: 'Audio & Voice',
    description:
      'Convert uploaded/mic recordings OR typed text (offline SAPI5) into 7 fixed creator voice templates without cloud AI.',
    privateBadge: 'No AI',
    icon: Volume2,
    gradient: 'from-purple-500 to-indigo-600',
  },
  {
    id: 'audio-recorder-trim',
    target: 'voice-changer',
    publicAvailable: false,
    name: 'Voiceover Recorder & Enhancer',
    category: 'audio-voice',
    categoryLabel: 'Audio & Voice',
    description: 'Record microphone commentary in-browser and normalize to -14 LUFS.',
    privateBadge: 'No AI',
    icon: Mic,
    gradient: 'from-rose-500 to-pink-600',
  },
  {
    id: 'video-cover-frame',
    target: 'background-remover',
    publicAvailable: false,
    name: 'Video Frame Sticker Cutout',
    category: 'image-video',
    categoryLabel: 'Image & Video',
    description: 'Turn any video photo into a transparent sticker cutout with border strokes.',
    privateBadge: 'Live',
    icon: Film,
    gradient: 'from-teal-500 to-cyan-600',
  },
  {
    id: 'image-to-pdf',
    publicAvailable: false,
    name: 'Image to PDF Converter',
    category: 'documents',
    categoryLabel: 'Documents',
    description: 'Combine JPG, PNG, and WEBP scans into a multi-page PDF document.',
    privateBadge: 'Planned',
    icon: FileImage,
    gradient: 'from-sky-500 to-blue-600',
  },
  {
    id: 'word-to-pdf',
    publicAvailable: false,
    name: 'Word to PDF Converter',
    category: 'documents',
    categoryLabel: 'Documents',
    description: 'Convert DOCX scripts, creator briefs, and media kits into clean PDFs.',
    privateBadge: 'Planned',
    icon: FileText,
    gradient: 'from-blue-600 to-cyan-600',
  },
  {
    id: 'pdf-compress-merge',
    publicAvailable: false,
    name: 'PDF Merge & Compress',
    category: 'documents',
    categoryLabel: 'Documents',
    description: 'Merge storyboards, contracts, or invoices and shrink PDF size cleanly.',
    privateBadge: 'Planned',
    icon: FileArchive,
    gradient: 'from-amber-500 to-orange-600',
  },
];

interface ToolsHubPageProps {
  isDark: boolean;
  isPrivateMode?: boolean;
  userEmail?: string | null;
  accountProfile?: AccountProfile | null;
  onQuotaUpdated?: () => void;
  onOpenProWaitlist?: (source?: string) => void;
  onOpenShortsGenerator?: () => void;
  onOpenAdminDashboard?: () => void;
  onExitPrivateMode?: () => void;
  onOpenSupport?: () => void;
}

const ToolsHubPage: React.FC<ToolsHubPageProps> = ({
  isDark,
  isPrivateMode = false,
  userEmail,
  accountProfile,
  onQuotaUpdated,
  onOpenProWaitlist,
  onOpenShortsGenerator,
  onOpenAdminDashboard,
  onExitPrivateMode,
  onOpenSupport,
}) => {
  const [activeTool, setActiveTool] = useState<ToolId>('home');
  const [category, setCategory] = useState<ToolCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [plannedToast, setPlannedToast] = useState<string | null>(null);
  const [showWelcomePopup, setShowWelcomePopup] = useState(false);

  const dismissWelcomePopup = () => {
    setShowWelcomePopup(false);
    try {
      sessionStorage.setItem(WELCOME_POPUP_DISMISSED_KEY, '1');
    } catch {
      // Ignore storage restrictions
    }
  };

  const openToolInline = (tid: ToolId) => {
    setActiveTool(tid);
    if (tid === 'ai-captions') {
      try {
        if (sessionStorage.getItem(WELCOME_POPUP_DISMISSED_KEY) !== '1') {
          window.setTimeout(() => {
            setShowWelcomePopup(true);
          }, 180);
        }
      } catch {
        window.setTimeout(() => setShowWelcomePopup(true), 180);
      }
    }
  };

  // Security guard: prevent non-captions tools from ever rendering in Public Mode
  useEffect(() => {
    if (!isPrivateMode && activeTool !== 'home' && activeTool !== 'ai-captions') {
      setActiveTool('home');
    }
  }, [isPrivateMode, activeTool]);

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return TOOLS_CATALOG.filter((t) => {
      if (category !== 'all' && t.category !== category) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.categoryLabel.toLowerCase().includes(q)
      );
    }).sort((a, b) => {
      // Keep AI Captions first & available tools ahead of Coming Soon
      if (a.id === 'ai-captions') return -1;
      if (b.id === 'ai-captions') return 1;
      if (Boolean(a.publicAvailable) !== Boolean(b.publicAvailable)) {
        return a.publicAvailable ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
  }, [category, searchQuery]);

  if (isPrivateMode && activeTool === 'thumbnail-creator') {
    return (
      <ThumbnailStudioTool
        isDark={isDark}
        fullScreen={true}
        onBack={() => setActiveTool('home')}
      />
    );
  }

  if (activeTool !== 'home') {
    const meta = TOOLS_CATALOG.find((t) => t.target === activeTool);
    const allowedTools: ToolId[] = isPrivateMode
      ? ['ai-captions', 'thumbnail-creator', 'background-remover', 'voice-changer']
      : ['ai-captions'];

    return (
      <div className="pt-20 pb-10 px-3 sm:px-5 max-w-[1520px] mx-auto space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveTool('home')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-semibold transition ${
              isDark
                ? 'bg-gray-800 border-gray-700 text-gray-200 hover:bg-gray-700'
                : 'bg-white border-gray-200 text-gray-800 hover:bg-gray-50 shadow-sm'
            }`}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to {isPrivateMode ? 'Private Workspace' : 'All Tools'}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {allowedTools
              .filter((tid) => tid !== 'ai-captions')
              .map((tid) => {
                const label =
                  tid === 'thumbnail-creator'
                    ? 'Thumbnail Creator'
                    : tid === 'background-remover'
                    ? 'Background Remover'
                    : 'Voice Changer';
                return (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => openToolInline(tid)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      activeTool === tid
                        ? 'bg-purple-600 text-white'
                        : isDark
                        ? 'bg-gray-800 text-gray-300 hover:bg-gray-700'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            {isPrivateMode && onOpenShortsGenerator && (
              <button
                type="button"
                onClick={onOpenShortsGenerator}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-pink-600/20 border border-pink-500/40 text-pink-300 hover:bg-pink-600/30 transition"
              >
                Open Shorts Generator
              </button>
            )}
            {onOpenSupport && (
              <button
                type="button"
                onClick={() => {
                  dismissWelcomePopup();
                  onOpenSupport();
                }}
                className={`relative inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 border border-purple-300/40 transition-all shadow-lg ${
                  showWelcomePopup && activeTool === 'ai-captions'
                    ? 'ring-4 ring-purple-400/60 shadow-purple-500/50 animate-pulse scale-[1.03]'
                    : 'shadow-purple-500/25'
                }`}
              >
                <Headphones className="w-4 h-4" />
                <span>Support</span>
              </button>
            )}
          </div>
        </div>

        {meta && (
          <div className="flex items-center gap-2 text-xs text-purple-400 font-medium">
            <Wrench className="w-3.5 h-3.5" />
            <span>
              {isPrivateMode ? 'Private Workspace' : 'EditorsHall'} / {meta.name}
            </span>
          </div>
        )}

        {activeTool === 'ai-captions' && (
          <CaptionsGeneratorTool
            isDark={isDark}
            accountProfile={accountProfile}
            onQuotaUpdated={onQuotaUpdated}
            onOpenProWaitlist={onOpenProWaitlist}
          />
        )}
        {isPrivateMode && activeTool === 'background-remover' && <BackgroundRemoverTool isDark={isDark} />}
        {isPrivateMode && activeTool === 'thumbnail-creator' && <ThumbnailStudioTool isDark={isDark} />}
        {isPrivateMode && activeTool === 'voice-changer' && <VoiceTemplateTool isDark={isDark} />}

        {activeTool === 'ai-captions' && onOpenSupport && (
          <CaptionsWelcomeSupportPopup
            visible={showWelcomePopup}
            isDark={isDark}
            userEmail={userEmail}
            onDismiss={dismissWelcomePopup}
            onContactSupport={() => {
              dismissWelcomePopup();
              onOpenSupport();
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="pt-24 pb-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-8">
      {/* Private Workspace Banner when unlocked */}
      {isPrivateMode && (
        <div className="p-4 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-emerald-300">
                Internal Private Workspace Unlocked
              </div>
              <div className="text-xs text-emerald-200/80">
                Developer mode active: Shorts Generator, Thumbnail Creator, Background Remover, Voice Changer &amp; AI Captions are unlocked.
              </div>
            </div>
          </div>
          {onExitPrivateMode && (
            <div className="flex flex-wrap items-center gap-2">
              {onOpenAdminDashboard && (
                <button
                  type="button"
                  onClick={onOpenAdminDashboard}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white text-xs font-bold shadow transition"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Admin Dashboard</span>
                </button>
              )}
              {onOpenSupport && (
                <button
                  type="button"
                  onClick={onOpenSupport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-200 text-xs font-bold transition"
                >
                  <Headphones className="w-3.5 h-3.5" />
                  <span>Support &amp; Tickets</span>
                </button>
              )}
              <button
                type="button"
                onClick={onExitPrivateMode}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-xs font-bold transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Exit Private Workspace</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Header */}
      <div className="text-center max-w-3xl mx-auto space-y-3">
        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-purple-500/15 text-purple-400 text-xs font-semibold">
          <Sparkles className="w-3.5 h-3.5" />
          <span>
            {isPrivateMode
              ? 'EditorsHall — Internal Creator Suite'
              : 'EditorsHall Creator Tools Platform'}
          </span>
        </div>
        <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight">
          {isPrivateMode ? 'Private Developer Workspace' : 'Creator Tools Workspace'}
        </h1>
        <p className={`text-sm sm:text-base ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
          {isPrivateMode
            ? 'Access all internal EditorsHall / ShortLoom tools for testing and development.'
            : 'Start with our flagship AI Captions & Subtitle Generator with Phonetic Romanization, 30 Creator Presets, and WYSIWYG aspect-ratio export. More tools launching soon.'}
        </p>
      </div>

      {/* Public Featured Highlight Banner for AI Captions */}
      {!isPrivateMode && (
        <div
          onClick={() => openToolInline('ai-captions')}
          className={`rounded-2xl border p-6 cursor-pointer transition-all flex flex-col md:flex-row items-start md:items-center justify-between gap-5 ${
            isDark
              ? 'bg-gradient-to-r from-violet-950/70 via-purple-950/40 to-fuchsia-950/50 border-purple-500/40 hover:border-purple-400 shadow-xl shadow-purple-950/20'
              : 'bg-gradient-to-r from-purple-50 via-white to-pink-50 border-purple-300 hover:border-purple-500 shadow-md'
          }`}
        >
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-600 to-fuchsia-600 flex items-center justify-center text-white shadow-lg shrink-0">
              <Captions className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 text-[11px] font-bold">
                  Available Now
                </span>
                <span className="text-xs font-semibold text-purple-400">Flagship Public Release</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold">
                AI Captions &amp; Subtitle Generator
              </h2>
              <p className={`text-xs sm:text-sm max-w-2xl ${isDark ? 'text-gray-300' : 'text-gray-600'}`}>
                Convert spoken Telugu, Hindi, Tamil, Kannada, Malayalam &amp; English into synchronized Romanized phonetic captions with interactive canvas dragging, 30 creator presets, and MP4/SRT/VTT/TXT export.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openToolInline('ai-captions');
            }}
            className="shrink-0 px-5 py-3 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white text-sm font-bold shadow-lg transition"
          >
            Launch Captions Studio →
          </button>
        </div>
      )}

      {/* Search & Category Filter */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tools (captions, shorts, thumbnail, voice)..."
            className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm ${
              isDark
                ? 'bg-gray-800 border-gray-700 text-white placeholder-gray-400'
                : 'bg-white border-gray-300 text-gray-900'
            }`}
          />
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {[
            { id: 'all', label: 'All Tools' },
            { id: 'image-video', label: 'Captions & Video' },
            { id: 'thumbnails', label: 'Thumbnails' },
            { id: 'audio-voice', label: 'Audio & Voice' },
            { id: 'documents', label: 'Document Utilities' },
          ].map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id as ToolCategory)}
              className={`px-3.5 py-2 rounded-xl font-semibold border transition ${
                category === c.id
                  ? 'bg-gradient-to-r from-purple-600 to-pink-600 text-white border-transparent'
                  : isDark
                  ? 'bg-gray-800 border-gray-700 text-gray-300 hover:bg-gray-700'
                  : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {plannedToast && (
        <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-300 text-xs flex items-center justify-between">
          <span>{plannedToast}</span>
          <button type="button" onClick={() => setPlannedToast(null)} className="underline ml-3">
            Dismiss
          </button>
        </div>
      )}

      {/* Tools Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredTools.map((tool) => {
          const Icon = tool.icon;
          const isUnlocked = isPrivateMode
            ? Boolean(tool.target)
            : Boolean(tool.publicAvailable);

          const badgeText = isPrivateMode
            ? tool.privateBadge
            : tool.publicAvailable
            ? 'Available'
            : 'Coming Soon';

          const badgeClass =
            badgeText === 'Coming Soon'
              ? 'bg-amber-500/15 border border-amber-500/30 text-amber-400'
              : badgeText === 'Planned'
              ? 'bg-gray-500/20 text-gray-400'
              : badgeText === 'No AI'
              ? 'bg-sky-500/15 text-sky-400'
              : 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-400';

          const handleCardAction = () => {
            if (!isUnlocked) {
              return;
            }
            if (tool.target === 'shorts-generator') {
              if (isPrivateMode && onOpenShortsGenerator) {
                onOpenShortsGenerator();
              }
              return;
            }
            if (tool.target) {
              setPlannedToast(null);
              openToolInline(tool.target);
            } else {
              setPlannedToast(`${tool.name} is scheduled for a future document utility release.`);
            }
          };

          return (
            <div
              key={tool.id}
              onClick={handleCardAction}
              aria-disabled={!isUnlocked}
              className={`group rounded-2xl border p-5 transition-all flex flex-col justify-between ${
                isUnlocked
                  ? tool.id === 'ai-captions'
                    ? isDark
                      ? 'bg-gray-800/95 border-purple-500/50 hover:border-purple-400 cursor-pointer shadow-lg shadow-purple-950/20'
                      : 'bg-white border-purple-400 hover:border-purple-600 cursor-pointer shadow-md'
                    : isDark
                    ? 'bg-gray-800/80 border-gray-700 hover:border-purple-500/60 hover:bg-gray-800 cursor-pointer'
                    : 'bg-white border-gray-200 hover:border-purple-400 shadow-sm hover:shadow-md cursor-pointer'
                  : isDark
                  ? 'bg-gray-900/50 border-gray-800 opacity-75 cursor-not-allowed'
                  : 'bg-gray-50 border-gray-200 opacity-80 cursor-not-allowed'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div
                    className={`w-11 h-11 rounded-xl bg-gradient-to-br ${tool.gradient} flex items-center justify-center text-white shadow-lg ${
                      !isUnlocked ? 'grayscale-[35%] opacity-80' : ''
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold ${badgeClass}`}>
                    {badgeText}
                  </span>
                </div>

                <div>
                  <div className="text-[11px] uppercase tracking-wider text-purple-400 font-semibold">
                    {tool.categoryLabel}
                  </div>
                  <h3
                    className={`text-lg font-bold mt-0.5 ${
                      isUnlocked ? 'group-hover:text-purple-400 transition-colors' : ''
                    }`}
                  >
                    {tool.name}
                  </h3>
                  <p className={`text-xs mt-1.5 leading-relaxed ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                    {tool.description}
                  </p>
                </div>
              </div>

              <div className="pt-4 mt-4 border-t border-white/[0.07] flex items-center justify-between text-xs font-semibold">
                {isUnlocked ? (
                  <span className="text-purple-400">
                    {tool.target === 'shorts-generator' ? 'Open Shorts Workspace →' : 'Open Tool Inline →'}
                  </span>
                ) : (
                  <span className="text-gray-500 inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    <span>{badgeText === 'Coming Soon' ? 'Coming Soon' : 'Planned'}</span>
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default ToolsHubPage;
