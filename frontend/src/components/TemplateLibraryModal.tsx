import React, { useMemo, useState } from 'react';
import { Check, Layers, Loader2, Play, Sparkles, Volume2, X } from 'lucide-react';
import { API_BASE_URL, makeAuthenticatedRequest } from '../auth';

export interface TemplateStepDetail {
  step: number;
  feature: string;
  where: string;
  detail: string;
}

export interface CreatorTemplateSpec {
  id: string;
  title: string;
  category: string;
  duration: number;
  accent: string;
  behindText: string;
  headline: string;
  badge: string;
  sfxFilename: string;
  sfxName: string;
  sfxDuration: number;
  transition: 'none' | 'fade' | 'flash' | 'slide' | 'zoom';
  summary: string;
  tags: string[];
  patchSettings: {
    depthBlur?: number;
    textBehind?: {
      text: string;
      yPercent: number;
      fontSize: number;
      color: string;
      opacity: number;
    };
    progressBar?: boolean;
    waveformBar?: boolean;
    autoZoom?: boolean;
    cropLayout?: 'auto' | 'face_track' | 'split_two';
    filterPreset?: string;
    callout: {
      text: string;
      textColor: string;
      bgColor: string;
      badgeStyle: 'pill' | 'callout' | 'neon' | 'plain';
    };
  };
  steps: TemplateStepDetail[];
}

export interface AppliedTemplatePayload {
  spec: CreatorTemplateSpec;
  clipFilename: string;
  clipDuration: number;
}

export const CREATOR_TEMPLATES: CreatorTemplateSpec[] = [
  {
    id: 'tech_depth_hook',
    title: 'AI Depth Hook',
    category: 'Tech & AI',
    duration: 3.5,
    accent: '#FF5C35',
    behindText: 'AI DEPTH',
    headline: '3x MORE RETENTION',
    badge: 'KEY INSIGHT',
    sfxFilename: 'bass_drop.wav',
    sfxName: 'Sub Bass Hit',
    sfxDuration: 0.85,
    transition: 'flash',
    summary: 'Big depth-masked title behind the creator, punchy bass drop, and bottom retention bar.',
    tags: ['Text Behind Person', 'Sub Bass SFX', 'Progress Bar', 'Flash Cut'],
    patchSettings: {
      depthBlur: 0.4,
      textBehind: { text: 'AI DEPTH', yPercent: 30, fontSize: 120, color: '#FFFFFF', opacity: 0.92 },
      progressBar: true,
      autoZoom: true,
      filterPreset: 'vivid',
      callout: { text: 'KEY INSIGHT', textColor: '#FFFFFF', bgColor: '#FF5C35', badgeStyle: 'pill' },
    },
    steps: [
      { step: 1, feature: 'Flash Transition Cut', where: 'Main Track → Seam Icon (⚡) → Flash', detail: 'Blends into this section with a crisp 0.35s bright flash cut.' },
      { step: 2, feature: 'Text Behind Person (AI Depth)', where: 'Left Panel → Text → Text Behind Person', detail: 'Places huge bold lettering behind your foreground silhouette using RTX 2050 Depth-Anything-V2.' },
      { step: 3, feature: 'Sub Bass Hit SFX', where: 'Left Panel → Audio → Creator Sound Effects', detail: 'Drops an 808 impact hit right at the start of the section on the Audio track.' },
      { step: 4, feature: 'Retention Progress Bar', where: 'Left Panel → Filters → Viral Retention Overlays', detail: 'Adds a live completion bar along the bottom edge to boost watch time.' },
    ],
  },
  {
    id: 'podcast_split',
    title: 'Podcast Split + Wave',
    category: 'Podcast & Talk',
    duration: 3.5,
    accent: '#38BDF8',
    behindText: 'PODCAST',
    headline: 'WAIT FOR HIS ANSWER',
    badge: '2-FACE SPLIT',
    sfxFilename: 'pop.wav',
    sfxName: 'Bubble Pop',
    sfxDuration: 0.22,
    transition: 'fade',
    summary: 'Two-speaker vertical framing paired with a live audio waveform visualizer and crisp pop SFX.',
    tags: ['2-Face Split', 'Audio Waveform', 'Bubble Pop SFX', 'Crossfade'],
    patchSettings: {
      cropLayout: 'split_two',
      waveformBar: true,
      progressBar: false,
      callout: { text: '🎙️ HOT TAKE', textColor: '#38BDF8', bgColor: '#0F172A', badgeStyle: 'neon' },
    },
    steps: [
      { step: 1, feature: '2-Face Split Framing', where: 'Left Panel → Filters → Speaker Framing Layout', detail: 'Stacks left and right speakers vertically into 9:16 Reels framing.' },
      { step: 2, feature: 'Live Audio Waveform', where: 'Left Panel → Filters → Viral Retention Overlays', detail: 'Displays a real-time cyan audio visualizer synced to voice peaks.' },
      { step: 3, feature: 'Neon Alert Callout', where: 'Left Panel → Text → Add Text Callout', detail: 'Places an independent neon-bordered badge on the Overlays track.' },
      { step: 4, feature: 'Bubble Pop SFX', where: 'Audio Track (Amber Pill)', detail: 'Syncs a clean pop sound effect as the callout appears.' },
    ],
  },
  {
    id: 'flash_hook_intro',
    title: '3s Flash Hook Intro',
    category: 'YouTube Intro',
    duration: 3.0,
    accent: '#FACC15',
    behindText: 'STOP',
    headline: 'WATCH BEFORE SCROLLING',
    badge: 'FLASH CUT',
    sfxFilename: 'whoosh.wav',
    sfxName: 'Fast Whoosh',
    sfxDuration: 0.55,
    transition: 'slide',
    summary: 'Fast-paced 3-second opener combining whip-pan slide motion, whoosh SFX, and bold headline pill.',
    tags: ['Whip Transition', 'Whoosh SFX', 'Auto-Zoom', 'Callout Badge'],
    patchSettings: {
      autoZoom: true,
      progressBar: true,
      callout: { text: 'WATCH BEFORE SCROLLING', textColor: '#FACC15', bgColor: '#111827', badgeStyle: 'callout' },
    },
    steps: [
      { step: 1, feature: 'Whip Slide Transition', where: 'Clip & Cut → Incoming Cut Transition → Whip', detail: 'Slides smoothly into the clip with kinetic whip energy.' },
      { step: 2, feature: 'Fast Whoosh SFX', where: 'Audio Track → Creator SFX', detail: 'Plays an air whoosh matched to the transition point.' },
      { step: 3, feature: 'Retention Auto-Zoom', where: 'Left Panel → Filters → Retention Auto-Zoom', detail: 'Adds subtle 1.07x punch-in rhythm every 2.5s.' },
    ],
  },
  {
    id: 'edu_pip_explainer',
    title: 'Explainer PiP Callout',
    category: 'Education',
    duration: 3.5,
    accent: '#34D399',
    behindText: 'EXPLAINED',
    headline: 'HOW THIS ACTUALLY WORKS',
    badge: 'PRO TIP 💡',
    sfxFilename: 'ding.wav',
    sfxName: 'Sparkle Ding',
    sfxDuration: 0.70,
    transition: 'fade',
    summary: 'Clean educational callout block with blurred background support and bright sparkle chime.',
    tags: ['Blur Bg Fill', 'Sparkle Ding SFX', 'Text Callout', 'Face Track'],
    patchSettings: {
      cropLayout: 'face_track',
      progressBar: true,
      callout: { text: 'PRO TIP 💡', textColor: '#FFFFFF', bgColor: '#059669', badgeStyle: 'pill' },
    },
    steps: [
      { step: 1, feature: 'Face Track Auto-Reframe', where: 'Left Panel → Filters → Face Track', detail: 'Follows the presenter smoothly across horizontal framing into 9:16.' },
      { step: 2, feature: 'Independent Pill Badge', where: 'Overlays Track (Violet Pill)', detail: 'Adds an editable "PRO TIP" callout you can drag anywhere on canvas.' },
      { step: 3, feature: 'Sparkle Ding SFX', where: 'Audio Track → Sparkle Ding', detail: 'Plays a clean harmonic chime right when the tip lands.' },
    ],
  },
  {
    id: 'product_freeze_whip',
    title: 'Freeze Frame Whip Cut',
    category: 'B-Roll & Product',
    duration: 3.0,
    accent: '#A78BFA',
    behindText: 'FREEZE',
    headline: 'SPOT THE DIFFERENCE',
    badge: '1.5s HOLD',
    sfxFilename: 'shutter.wav',
    sfxName: 'Camera Shutter',
    sfxDuration: 0.28,
    transition: 'zoom',
    summary: 'Zoom-cut emphasis card paired with camera shutter SFX and spotlight callout for product reveals.',
    tags: ['Zoom Transition', 'Camera Shutter SFX', 'Freeze Style', '2D Scale'],
    patchSettings: {
      filterPreset: 'vivid',
      callout: { text: '📸 FREEZE MOMENT', textColor: '#FFFFFF', bgColor: '#6D28D9', badgeStyle: 'callout' },
    },
    steps: [
      { step: 1, feature: 'Zoom Cut Transition', where: 'Clip & Cut → Incoming Cut Transition → Zoom', detail: 'Punches directly into the frame with a dynamic iris zoom.' },
      { step: 2, feature: 'Camera Shutter SFX', where: 'Audio Track → Camera Shutter', detail: 'Clicks cleanly like a DSLR shutter at the moment of emphasis.' },
      { step: 3, feature: 'Vivid Color Boost', where: 'Left Panel → Filters → Vivid', detail: 'Boosts product contrast and saturation (+40%) automatically.' },
    ],
  },
  {
    id: 'studio_bokeh_vlog',
    title: 'Cinema Studio Bokeh',
    category: 'Lifestyle',
    duration: 3.5,
    accent: '#FB7185',
    behindText: 'CINEMA',
    headline: 'DSLR DEPTH BLUR',
    badge: 'STUDIO 55%',
    sfxFilename: 'riser.wav',
    sfxName: 'Tension Riser',
    sfxDuration: 1.35,
    transition: 'fade',
    summary: 'Cinematic color grade + CUDA DSLR background blur and smooth tension riser audio build.',
    tags: ['Studio Depth Blur', 'Cinema Filter', 'Tension Riser SFX', 'Crossfade'],
    patchSettings: {
      depthBlur: 0.55,
      filterPreset: 'cinematic',
      textBehind: { text: 'CINEMA', yPercent: 28, fontSize: 112, color: '#FB7185', opacity: 0.85 },
      callout: { text: 'STUDIO LOOK', textColor: '#FFFFFF', bgColor: '#BE123C', badgeStyle: 'pill' },
    },
    steps: [
      { step: 1, feature: 'CUDA Studio Depth Blur', where: 'Left Panel → Filters → CUDA Depth Optics', detail: 'Graduated DSLR bokeh separates you cleanly from the room wall.' },
      { step: 2, feature: 'Cinema Color Preset', where: 'Left Panel → Filters → Cinema', detail: 'Applies filmic contrast and warm skin-tone balance.' },
      { step: 3, feature: 'Tension Riser SFX', where: 'Audio Track → Tension Riser', detail: 'Builds subtle cinematic anticipation across the transition.' },
    ],
  },
  {
    id: 'viral_quote_progress',
    title: 'Viral Quote + Progress',
    category: 'Motivation',
    duration: 3.5,
    accent: '#FBBF24',
    behindText: 'MINDSET',
    headline: 'SAVE THIS FOR LATER',
    badge: '🔥 MUST WATCH',
    sfxFilename: 'bass_drop.wav',
    sfxName: 'Sub Bass Hit',
    sfxDuration: 0.85,
    transition: 'flash',
    summary: 'High-contrast behind-person typography, golden progress tracker, and viral callout badge.',
    tags: ['Text Behind Person', 'Progress Bar', 'Flash Cut', 'Viral Badge'],
    patchSettings: {
      textBehind: { text: 'MINDSET', yPercent: 32, fontSize: 116, color: '#FBBF24', opacity: 0.9 },
      progressBar: true,
      callout: { text: '🔥 MUST WATCH', textColor: '#FACC15', bgColor: '#111827', badgeStyle: 'pill' },
    },
    steps: [
      { step: 1, feature: 'Golden Text Behind Person', where: 'Left Panel → Text → Text Behind Person', detail: 'Places large bold gold mindset text cleanly behind the speaker.' },
      { step: 2, feature: 'Top/Bottom Progress Bar', where: 'Filters → Viral Retention Overlays', detail: 'Visual pacing bar keeps viewers watching until the payoff.' },
      { step: 3, feature: 'Flash Transition + Bass Drop', where: 'Main Track Seam + Audio Track', detail: 'Adds a white flash hit synced with an 808 sub drop.' },
    ],
  },
  {
    id: 'cta_outro_closer',
    title: 'Follow CTA Outro',
    category: 'Outro & CTA',
    duration: 3.0,
    accent: '#FF5C35',
    behindText: 'PART 2',
    headline: 'FOLLOW FOR DAILY TIPS',
    badge: '🚀 SUBSCRIBE',
    sfxFilename: 'ding.wav',
    sfxName: 'Sparkle Ding',
    sfxDuration: 0.70,
    transition: 'zoom',
    summary: 'Conversion closer with Follow CTA sticker, audio waveform bar, and crisp chime sound.',
    tags: ['CTA Callout', 'Audio Waveform', 'Zoom Cut', 'Sparkle Ding SFX'],
    patchSettings: {
      waveformBar: true,
      progressBar: true,
      callout: { text: '🚀 FOLLOW FOR PART 2', textColor: '#FFFFFF', bgColor: '#FF5C35', badgeStyle: 'pill' },
    },
    steps: [
      { step: 1, feature: 'Follow CTA Pill Callout', where: 'Overlays Track (Violet Pill)', detail: 'Clean action-oriented CTA badge positioned in the safe zone.' },
      { step: 2, feature: 'Live Audio Waveform', where: 'Filters → Viral Retention Overlays', detail: 'Keeps screen motion active during your closing line.' },
      { step: 3, feature: 'Sparkle Ding SFX', where: 'Audio Track → Sparkle Ding', detail: 'Auditory reward chime encourages likes, saves, and follows.' },
    ],
  },
];

interface TemplateLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  hasExistingVideo: boolean;
  onUseTemplate: (payload: AppliedTemplatePayload) => void;
}

const TemplateLibraryModal: React.FC<TemplateLibraryModalProps> = ({
  isOpen,
  onClose,
  hasExistingVideo,
  onUseTemplate,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [demoModal, setDemoModal] = useState<{
    spec: CreatorTemplateSpec;
    videoUrl: string;
    filename: string;
    duration: number;
  } | null>(null);

  const categories = useMemo(() => {
    const cats = Array.from(new Set(CREATOR_TEMPLATES.map((t) => t.category)));
    return ['All', ...cats];
  }, []);

  const visibleTemplates = useMemo(
    () =>
      selectedCategory === 'All'
        ? CREATOR_TEMPLATES
        : CREATOR_TEMPLATES.filter((t) => t.category === selectedCategory),
    [selectedCategory]
  );

  if (!isOpen) return null;

  const ensureTemplateAsset = async (spec: CreatorTemplateSpec) => {
    const res = await makeAuthenticatedRequest(`${API_BASE_URL}/templates/${spec.id}/asset`, {
      method: 'POST',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.filename) {
      throw new Error(data.error || 'Could not load template video');
    }
    return {
      filename: data.filename as string,
      url: `${API_BASE_URL}${data.url}`,
      duration: Number(data.duration || spec.duration),
    };
  };

  const handleOpenDemo = async (spec: CreatorTemplateSpec) => {
    setLoadingId(`demo_${spec.id}`);
    setErrorMsg(null);
    try {
      const asset = await ensureTemplateAsset(spec);
      setDemoModal({ spec, videoUrl: asset.url, filename: asset.filename, duration: asset.duration });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load demo');
    } finally {
      setLoadingId(null);
    }
  };

  const handleApplyUse = async (spec: CreatorTemplateSpec, cachedAsset?: { filename: string; duration: number }) => {
    setLoadingId(`use_${spec.id}`);
    setErrorMsg(null);
    try {
      const asset = cachedAsset || (await ensureTemplateAsset(spec));
      onUseTemplate({
        spec,
        clipFilename: asset.filename,
        clipDuration: asset.duration,
      });
      setDemoModal(null);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to apply template');
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && !demoModal) onClose();
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-5xl max-h-[88vh] bg-[#101217] border border-white/10 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-[#F4F4F6]"
        >
          {/* Modal Header */}
          <div className="px-5 py-3.5 bg-[#151820] border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#FF5C35]/15 border border-[#FF5C35]/50 flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-[#FF5C35]" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">Creator Video Templates</h2>
                <p className="text-[11px] text-gray-400">
                  Preview any template with <span className="text-gray-200 font-medium">Demo</span> to learn how each feature works, or click{' '}
                  <span className="text-[#FF7D5C] font-medium">Use</span> to append it safely{' '}
                  {hasExistingVideo ? 'to the right of your existing track' : 'to the timeline'}.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-[#1C2029] hover:bg-[#262B36] text-gray-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Category Filter Strip */}
          <div className="px-5 py-2.5 bg-[#12141B] border-b border-white/[0.06] flex items-center gap-1.5 overflow-x-auto studio-scroll shrink-0">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors ${
                  selectedCategory === cat
                    ? 'bg-[#FF5C35] text-white'
                    : 'bg-[#1A1D26] hover:bg-[#232734] text-gray-300 border border-white/[0.06]'
                }`}
              >
                {cat}
              </button>
            ))}
            {errorMsg && <span className="ml-auto text-[11px] text-red-400">{errorMsg}</span>}
          </div>

          {/* Template Grid */}
          <div className="flex-1 overflow-y-auto studio-scroll p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {visibleTemplates.map((tpl) => {
              const isDemoBusy = loadingId === `demo_${tpl.id}`;
              const isUseBusy = loadingId === `use_${tpl.id}`;
              return (
                <div
                  key={tpl.id}
                  className="bg-[#151820] border border-white/[0.08] hover:border-[#FF5C35]/50 rounded-xl overflow-hidden flex flex-col transition-colors"
                >
                  {/* Stylized Vertical Preview Artwork */}
                  <div className="relative h-44 bg-gradient-to-b from-[#1B1F2C] to-[#0B0D12] p-3 flex flex-col justify-between overflow-hidden">
                    <div
                      style={{ backgroundColor: tpl.accent }}
                      className="px-2 py-0.5 rounded text-[9px] font-extrabold text-white text-center truncate shadow"
                    >
                      {tpl.headline}
                    </div>

                    <div className="relative flex items-center justify-center my-auto">
                      <span className="text-xl font-black tracking-tight text-white/90 select-none">
                        {tpl.behindText}
                      </span>
                      <div
                        style={{ borderColor: tpl.accent }}
                        className="absolute w-10 h-10 rounded-full bg-[#1C2130]/95 border-2 shadow-lg"
                      />
                    </div>

                    <div className="flex items-center justify-between text-[9px]">
                      <span
                        style={{ borderColor: tpl.accent, color: tpl.accent }}
                        className="px-1.5 py-0.5 rounded-full bg-black/70 border font-semibold"
                      >
                        {tpl.badge}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-black/75 font-mono text-gray-300">
                        {tpl.duration.toFixed(1)}s
                      </span>
                    </div>

                    <div
                      style={{ backgroundColor: tpl.accent }}
                      className="absolute bottom-0 left-0 w-2/3 h-1"
                    />
                  </div>

                  {/* Body + Two Actions: Demo & Use */}
                  <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#FF7D5C]">
                        {tpl.category}
                      </div>
                      <h3 className="text-xs font-semibold text-white mt-0.5">{tpl.title}</h3>
                      <p className="text-[11px] text-gray-400 mt-1 line-clamp-2">{tpl.summary}</p>
                      <div className="flex flex-wrap gap-1 mt-2">
                        {tpl.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className="px-1.5 py-0.5 rounded bg-white/[0.05] text-[9px] text-gray-300"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleOpenDemo(tpl)}
                        disabled={Boolean(loadingId)}
                        className="py-1.5 px-2 rounded-lg bg-[#1D212B] hover:bg-[#262C3A] border border-white/10 text-gray-100 text-[11px] font-medium flex items-center justify-center gap-1 disabled:opacity-50"
                      >
                        {isDemoBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-sky-400" />
                        )}
                        <span>Demo</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleApplyUse(tpl)}
                        disabled={Boolean(loadingId)}
                        className="py-1.5 px-2 rounded-lg bg-[#FF5C35] hover:bg-[#FF6E4B] text-white text-[11px] font-semibold flex items-center justify-center gap-1 disabled:opacity-50"
                      >
                        {isUseBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        <span>Use</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Dedicated Template Demo Pop-Up Window (Left Video Player + Right Step-by-Step Guide) */}
      {demoModal && (
        <div
          className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDemoModal(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[88vh] bg-[#101217] border border-white/15 rounded-2xl shadow-2xl overflow-hidden flex flex-col text-[#F4F4F6]"
          >
            <div className="px-5 py-3 bg-[#151820] border-b border-white/[0.08] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#FF5C35]" />
                <span className="text-sm font-semibold text-white">{demoModal.spec.title} — Live Demo</span>
                <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-[10px] text-gray-300">
                  {demoModal.spec.category}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDemoModal(null)}
                className="p-1.5 rounded-lg bg-[#1C2029] hover:bg-[#262C3A] text-gray-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2">
              {/* Left Side: Smooth Template Demo Video Player */}
              <div className="bg-black p-4 flex flex-col items-center justify-center border-b md:border-b-0 md:border-r border-white/[0.08]">
                <div className="h-[390px] aspect-[9/16] rounded-xl overflow-hidden border border-white/10 shadow-2xl bg-[#08090C]">
                  <video
                    src={demoModal.videoUrl}
                    controls
                    autoPlay
                    loop
                    playsInline
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="mt-2.5 flex items-center gap-2 text-[11px] text-gray-400">
                  <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                  <span>Includes synced SFX ({demoModal.spec.sfxName}) • {demoModal.duration.toFixed(1)}s</span>
                </div>
              </div>

              {/* Right Side: Step-by-Step Feature & Functionality Breakdown */}
              <div className="p-5 flex flex-col min-h-0 bg-[#12141B]">
                <div className="flex-1 overflow-y-auto studio-scroll space-y-3 pr-1">
                  <div>
                    <h3 className="text-sm font-semibold text-white">How This Template Works</h3>
                    <p className="text-xs text-gray-400 mt-1">{demoModal.spec.summary}</p>
                  </div>

                  <div className="space-y-2.5">
                    {demoModal.spec.steps.map((st) => (
                      <div
                        key={st.step}
                        className="p-3 rounded-xl bg-[#171A23] border border-white/[0.07] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-white">
                            Step {st.step}: {st.feature}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-[#FF5C35]/15 text-[#FF7D5C] text-[9px] font-mono">
                            {demoModal.spec.duration.toFixed(1)}s
                          </span>
                        </div>
                        <div className="text-[10px] text-sky-300 font-medium">{st.where}</div>
                        <p className="text-[11px] text-gray-300 leading-relaxed">{st.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-4 mt-3 border-t border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDemoModal(null)}
                    className="px-3.5 py-2 rounded-lg bg-[#1B1F29] hover:bg-[#232836] border border-white/10 text-xs text-gray-300"
                  >
                    Back to Templates
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleApplyUse(demoModal.spec, {
                        filename: demoModal.filename,
                        duration: demoModal.duration,
                      })
                    }
                    disabled={Boolean(loadingId)}
                    className="px-4 py-2 rounded-lg bg-[#FF5C35] hover:bg-[#FF6E4B] text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-[#FF5C35]/20 disabled:opacity-50"
                  >
                    {loadingId === `use_${demoModal.spec.id}` ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    <span>
                      Use Template ({hasExistingVideo ? 'Place on Right Side of Track' : 'Add to Timeline'})
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default TemplateLibraryModal;
