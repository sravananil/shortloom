import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Eraser,
  FileArchive,
  FileImage,
  FileText,
  Film,
  Image as ImageIcon,
  Mic,
  Search,
  Sparkles,
  Volume2,
  Wrench,
} from 'lucide-react';
import BackgroundRemoverTool from './BackgroundRemoverTool';
import ThumbnailStudioTool from './ThumbnailStudioTool';
import VoiceTemplateTool from './VoiceTemplateTool';

type ToolId = 'home' | 'background-remover' | 'thumbnail-creator' | 'voice-changer';
type ToolCategory = 'all' | 'image-video' | 'thumbnails' | 'audio-voice' | 'documents';

interface ToolCardSpec {
  id: string;
  target?: ToolId;
  name: string;
  category: Exclude<ToolCategory, 'all'>;
  categoryLabel: string;
  description: string;
  badge: 'Live' | 'No AI' | 'Planned';
  icon: React.ComponentType<{ className?: string }>;
  gradient: string;
}

const TOOLS_CATALOG: ToolCardSpec[] = [
  {
    id: 'background-remover',
    target: 'background-remover',
    name: 'Background Remover',
    category: 'image-video',
    categoryLabel: 'Image & Video',
    description:
      'Remove or replace backgrounds cleanly with Hybrid Depth Matte + GrabCut or Chroma Key, sticker outlines & transparent PNG.',
    badge: 'Live',
    icon: Eraser,
    gradient: 'from-emerald-500 to-teal-600',
  },
  {
    id: 'thumbnail-creator',
    target: 'thumbnail-creator',
    name: 'A–Z Thumbnail Creator',
    category: 'thumbnails',
    categoryLabel: 'Thumbnails',
    description:
      'Full interactive thumbnail editor: YouTube 16:9 / Shorts 9:16 templates, person cutout, outline glow, bold text, stickers & badges.',
    badge: 'Live',
    icon: ImageIcon,
    gradient: 'from-[#2563EB] to-[#38BDF8]',
  },
  {
    id: 'voice-changer',
    target: 'voice-changer',
    name: 'Voice Changer & TTS Templates',
    category: 'audio-voice',
    categoryLabel: 'Audio & Voice',
    description:
      'Convert uploaded/mic recordings OR typed text (offline SAPI5) into 7 fixed creator voice templates without cloud AI.',
    badge: 'No AI',
    icon: Volume2,
    gradient: 'from-purple-500 to-indigo-600',
  },
  {
    id: 'image-to-pdf',
    name: 'Image to PDF Converter',
    category: 'documents',
    categoryLabel: 'Documents',
    description: 'Combine JPG, PNG, and WEBP scans into a crisp multi-page PDF document (planned next).',
    badge: 'Planned',
    icon: FileImage,
    gradient: 'from-sky-500 to-blue-600',
  },
  {
    id: 'word-to-pdf',
    name: 'Word to PDF Converter',
    category: 'documents',
    categoryLabel: 'Documents',
    description: 'Convert DOCX scripts, creator briefs, and media kits into clean PDFs (planned next).',
    badge: 'Planned',
    icon: FileText,
    gradient: 'from-blue-600 to-cyan-600',
  },
  {
    id: 'pdf-compress-merge',
    name: 'PDF Merge & Compress',
    category: 'documents',
    categoryLabel: 'Documents',
    description: 'Merge storyboards, contracts, or invoices and shrink PDF size cleanly (planned next).',
    badge: 'Planned',
    icon: FileArchive,
    gradient: 'from-amber-500 to-orange-600',
  },
  {
    id: 'audio-recorder-trim',
    name: 'Voiceover Recorder & Enhancer',
    category: 'audio-voice',
    categoryLabel: 'Audio & Voice',
    description: 'Record laptop mic commentary directly in-browser and normalize to -14 LUFS inside Voice Changer.',
    badge: 'No AI',
    target: 'voice-changer',
    icon: Mic,
    gradient: 'from-rose-500 to-pink-600',
  },
  {
    id: 'video-cover-frame',
    name: 'Video Frame Sticker Cutout',
    category: 'image-video',
    categoryLabel: 'Image & Video',
    description: 'Turn any video photo into a transparent sticker cutout with YouTube border strokes.',
    badge: 'Live',
    target: 'background-remover',
    icon: Film,
    gradient: 'from-teal-500 to-cyan-600',
  },
];

interface ToolsHubPageProps {
  isDark: boolean;
}

const ToolsHubPage: React.FC<ToolsHubPageProps> = ({ isDark }) => {
  const [activeTool, setActiveTool] = useState<ToolId>('home');
  const [category, setCategory] = useState<ToolCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [plannedToast, setPlannedToast] = useState<string | null>(null);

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
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [category, searchQuery]);

  if (activeTool === 'thumbnail-creator') {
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
    return (
      <div className="pt-20 pb-8 px-3 sm:px-5 max-w-[1520px] mx-auto space-y-4">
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
            <span>Back to All Tools</span>
          </button>
          <div className="flex items-center gap-2">
            {(['thumbnail-creator', 'background-remover', 'voice-changer'] as ToolId[]).map((tid) => {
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
                  onClick={() => setActiveTool(tid)}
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
          </div>
        </div>

        {meta && (
          <div className="flex items-center gap-2 text-xs text-purple-400 font-medium">
            <Wrench className="w-3.5 h-3.5" />
            <span>Tools Session / {meta.name}</span>
          </div>
        )}

        {activeTool === 'background-remover' && <BackgroundRemoverTool isDark={isDark} />}
        {activeTool === 'thumbnail-creator' && <ThumbnailStudioTool isDark={isDark} />}
        {activeTool === 'voice-changer' && <VoiceTemplateTool isDark={isDark} />}
      </div>
    );
  }

  return (
    <div className="pt-24 pb-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-8">
      {/* Header */}
      <div className="text-center max-w-2xl mx-auto space-y-3">
        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-purple-500/15 text-purple-400 text-xs font-semibold">
          <Sparkles className="w-3.5 h-3.5" />
          <span>ShortLoom A–Z Creator Utility Hub</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
          Creator Tools Workspace
        </h1>
        <p className={`text-sm sm:text-base ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
          Launch offline creator tools right inside this page — no external AI keys needed for thumbnails, background cutouts, or voice templates.
        </p>
      </div>

      {/* Search & Category Filter */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search A–Z tools (background, thumbnail, voice, pdf)..."
            className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm ${
              isDark
                ? 'bg-gray-800 border-gray-700 text-white placeholder-gray-400'
                : 'bg-white border-gray-300 text-gray-900'
            }`}
          />
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {[
            { id: 'all', label: 'All A–Z' },
            { id: 'thumbnails', label: 'Thumbnails' },
            { id: 'image-video', label: 'Image & Video' },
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

      {/* A-Z Tools Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredTools.map((tool) => {
          const Icon = tool.icon;
          const isReady = Boolean(tool.target);
          return (
            <div
              key={tool.id}
              onClick={() => {
                if (tool.target) {
                  setPlannedToast(null);
                  setActiveTool(tool.target);
                } else {
                  setPlannedToast(`${tool.name} is scheduled for a future document utility release.`);
                }
              }}
              className={`group rounded-2xl border p-5 transition-all cursor-pointer flex flex-col justify-between ${
                isDark
                  ? 'bg-gray-800/80 border-gray-700 hover:border-purple-500/60 hover:bg-gray-800'
                  : 'bg-white border-gray-200 hover:border-purple-400 shadow-sm hover:shadow-md'
              } ${!isReady ? 'opacity-80' : ''}`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div
                    className={`w-11 h-11 rounded-xl bg-gradient-to-br ${tool.gradient} flex items-center justify-center text-white shadow-lg`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <span
                    className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold ${
                      tool.badge === 'Planned'
                        ? 'bg-gray-500/20 text-gray-400'
                        : tool.badge === 'No AI'
                        ? 'bg-sky-500/15 text-sky-400'
                        : 'bg-emerald-500/15 text-emerald-400'
                    }`}
                  >
                    {tool.badge}
                  </span>
                </div>

                <div>
                  <div className="text-[11px] uppercase tracking-wider text-purple-400 font-semibold">
                    {tool.categoryLabel}
                  </div>
                  <h3 className="text-lg font-bold mt-0.5 group-hover:text-purple-400 transition-colors">
                    {tool.name}
                  </h3>
                  <p className={`text-xs mt-1.5 leading-relaxed ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                    {tool.description}
                  </p>
                </div>
              </div>

              <div className="pt-4 mt-4 border-t border-white/[0.07] flex items-center justify-between text-xs font-semibold">
                <span className={isReady ? 'text-purple-400' : 'text-gray-500'}>
                  {isReady ? 'Open Tool Inline →' : 'Coming Soon'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default ToolsHubPage;
