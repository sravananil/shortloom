import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Flame,
  Heart,
  Pause,
  Play,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CAPTION_CATEGORIES,
  CREATOR_CAPTION_PRESETS,
  CaptionCategoryId,
  CaptionPresetSpec,
  CaptionStyleConfig,
} from '../types/captionPresets';
import CaptionOverlayPreview, { PreviewCue } from './CaptionOverlayPreview';

const FAVORITES_KEY = 'shortloom_caption_preset_favs';
const RECENT_KEY = 'shortloom_caption_preset_recent';

interface CaptionPresetsLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  activePresetId?: string;
  onApplyPreset: (preset: CaptionPresetSpec) => void;
  videoUrl?: string;
  thumbnailUrl?: string | null;
  sampleCue?: PreviewCue | null;
  aspectRatioValue: number;
  isPortrait: boolean;
  isDark?: boolean;
}

const CaptionPresetsLibraryModal: React.FC<CaptionPresetsLibraryModalProps> = ({
  isOpen,
  onClose,
  activePresetId,
  onApplyPreset,
  videoUrl,
  thumbnailUrl,
  sampleCue,
  aspectRatioValue,
  isPortrait,
  isDark = true,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CaptionCategoryId>('all');
  const [viewFilter, setViewFilter] = useState<'all' | 'trending' | 'favorites' | 'recent'>('all');
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FAVORITES_KEY);
      return raw ? JSON.parse(raw) : ['mrbeast_impact', 'hormozi_bold', 'neon_karaoke'];
    } catch {
      return ['mrbeast_impact', 'hormozi_bold', 'neon_karaoke'];
    }
  });
  const [recentIds, setRecentIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [inspectedPreset, setInspectedPreset] = useState<CaptionPresetSpec>(
    () =>
      CREATOR_CAPTION_PRESETS.find((p) => p.id === activePresetId) ||
      CREATOR_CAPTION_PRESETS[0]
  );
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewTime, setPreviewTime] = useState(0);
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const stageBoxRef = useRef<HTMLDivElement>(null);
  const [stageDims, setStageDims] = useState({ w: 280, h: 320 });

  useEffect(() => {
    if (!isOpen) return;
    const matched = CREATOR_CAPTION_PRESETS.find((p) => p.id === activePresetId);
    if (matched) setInspectedPreset(matched);
  }, [isOpen, activePresetId]);

  useEffect(() => {
    if (!isOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isOpen, onClose]);

  useEffect(() => {
    const el = stageBoxRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setStageDims({
            w: entry.contentRect.width,
            h: entry.contentRect.height,
          });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [isOpen, aspectRatioValue]);

  const toggleFavorite = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handleApply = (preset: CaptionPresetSpec) => {
    setRecentIds((prev) => {
      const next = [preset.id, ...prev.filter((x) => x !== preset.id)].slice(0, 8);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
    onApplyPreset(preset);
    onClose();
  };

  const filteredPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CREATOR_CAPTION_PRESETS.filter((p) => {
      if (selectedCategory !== 'all' && !p.categories.includes(selectedCategory)) {
        return false;
      }
      if (viewFilter === 'trending' && !p.trending) return false;
      if (viewFilter === 'favorites' && !favorites.includes(p.id)) return false;
      if (viewFilter === 'recent' && !recentIds.includes(p.id)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.categoryLabel.toLowerCase().includes(q) ||
        p.style.fontFamily.toLowerCase().includes(q)
      );
    }).sort((a, b) => {
      if (viewFilter === 'recent') {
        return recentIds.indexOf(a.id) - recentIds.indexOf(b.id);
      }
      return 0;
    });
  }, [selectedCategory, viewFilter, favorites, recentIds, searchQuery]);

  if (!isOpen) return null;

  const liveStageCue: PreviewCue = sampleCue?.text
    ? sampleCue
    : {
        id: `preview_${inspectedPreset.id}`,
        start: 0,
        end: 3.5,
        text: inspectedPreset.sampleCaption,
      };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-5">
      <div
        className={`w-full max-w-[1380px] h-[92vh] rounded-2xl border flex flex-col overflow-hidden shadow-2xl ${
          isDark
            ? 'bg-[#0D1017] border-gray-800 text-white'
            : 'bg-white border-gray-200 text-gray-900'
        }`}
      >
        {/* Top Bar */}
        <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-600 to-pink-600 flex items-center justify-center text-white shadow-lg">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">
                  Creator Style Presets
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-purple-500/20 border border-purple-500/40 text-purple-300 text-xs font-bold">
                  {CREATOR_CAPTION_PRESETS.length} Styles
                </span>
              </div>
              <p className="text-xs text-gray-400">
                Hover or click any preset to preview live on your video, then apply cleanly without changing text or timestamps.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-1 max-w-md justify-end">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search presets, fonts, styles..."
                className={`w-full pl-9 pr-3 py-2 rounded-xl border text-xs ${
                  isDark
                    ? 'bg-gray-900 border-gray-700 text-white placeholder-gray-500'
                    : 'bg-gray-50 border-gray-300 text-gray-900'
                }`}
              />
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-semibold transition"
            >
              <X className="w-4 h-4" />
              <span>Close</span>
            </button>
          </div>
        </div>

        {/* Category + Collection Filter Strip */}
        <div className="px-5 py-3 border-b border-white/10 space-y-2.5 bg-black/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Quick Collection Filters */}
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: `All (${CREATOR_CAPTION_PRESETS.length})`, icon: Sparkles },
                { id: 'trending', label: 'Trending', icon: Flame },
                { id: 'favorites', label: `Favorites (${favorites.length})`, icon: Heart },
                { id: 'recent', label: `Recent (${recentIds.length})`, icon: Clock },
              ].map((vf) => {
                const Icon = vf.icon;
                const active = viewFilter === vf.id;
                return (
                  <button
                    key={vf.id}
                    type="button"
                    onClick={() => setViewFilter(vf.id as any)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                      active
                        ? 'bg-purple-600 text-white border-purple-500'
                        : 'bg-gray-900/80 border-gray-700/80 text-gray-300 hover:border-purple-500/50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{vf.label}</span>
                  </button>
                );
              })}
            </div>

            <span className="text-[11px] text-gray-400">
              Showing {filteredPresets.length} of {CREATOR_CAPTION_PRESETS.length} presets
            </span>
          </div>

          {/* 10 Category Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {CAPTION_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-semibold border transition ${
                    active
                      ? 'bg-gradient-to-r from-purple-600 to-pink-600 text-white border-transparent'
                      : 'bg-gray-900/70 border-gray-800 text-gray-300 hover:border-gray-600'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Workspace: Left Preset Grid + Right Live Video Inspector */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
          {/* Preset Cards Grid */}
          <div className="lg:col-span-8 overflow-y-auto studio-scroll p-5">
            {filteredPresets.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center text-gray-400">
                <Sparkles className="w-8 h-8 mb-2 opacity-60" />
                <p className="text-sm font-semibold">No matching presets found</p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('all');
                    setViewFilter('all');
                    setSearchQuery('');
                  }}
                  className="mt-3 px-3 py-1.5 rounded-lg bg-purple-600/20 text-purple-300 text-xs font-semibold"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredPresets.map((preset) => {
                  const isApplied = activePresetId === preset.id;
                  const isInspected = inspectedPreset.id === preset.id;
                  const isFav = favorites.includes(preset.id);
                  const previewCue: PreviewCue = {
                    id: `card_${preset.id}`,
                    start: 0,
                    end: 3,
                    text: preset.sampleCaption,
                  };

                  return (
                    <div
                      key={preset.id}
                      onMouseEnter={() => setInspectedPreset(preset)}
                      onClick={() => setInspectedPreset(preset)}
                      className={`group rounded-2xl border overflow-hidden cursor-pointer transition-all flex flex-col justify-between ${
                        isInspected
                          ? 'border-purple-500 ring-2 ring-purple-500/30 bg-gray-900'
                          : isApplied
                          ? 'border-emerald-500/70 bg-gray-900/90'
                          : 'border-gray-800 bg-gray-900/60 hover:border-gray-600'
                      }`}
                    >
                      {/* Realistic Miniature Video Preview */}
                      <div
                        className={`relative h-36 w-full overflow-hidden bg-gradient-to-br ${preset.backdropGradient}`}
                      >
                        {thumbnailUrl && (
                          <img
                            src={thumbnailUrl}
                            alt=""
                            className="absolute inset-0 w-full h-full object-cover opacity-45 group-hover:scale-105 transition-transform duration-300"
                          />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-black/30" />

                        {/* Top badges */}
                        <div className="relative z-30 p-2.5 flex items-center justify-between">
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-black/60 border border-white/10 text-gray-200 font-semibold">
                            {preset.categoryLabel}
                          </span>
                          <div className="flex items-center gap-1">
                            {preset.trending && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold flex items-center gap-0.5">
                                <Flame className="w-2.5 h-2.5" />
                                Hot
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={(e) => toggleFavorite(preset.id, e)}
                              className={`w-6 h-6 rounded-full flex items-center justify-center transition ${
                                isFav
                                  ? 'bg-rose-500/25 text-rose-400'
                                  : 'bg-black/50 text-gray-400 hover:text-white'
                              }`}
                              title={isFav ? 'Remove favorite' : 'Favorite preset'}
                            >
                              <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
                            </button>
                          </div>
                        </div>

                        {/* Actual Styled Caption Preview inside Mini Card */}
                        <CaptionOverlayPreview
                          cue={previewCue}
                          cueIndex={0}
                          currentTime={1.2}
                          styleConfig={preset.style}
                          boxWidth={280}
                          boxHeight={144}
                          miniPreview={true}
                        />
                      </div>

                      {/* Card Details & Apply Button */}
                      <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-bold truncate">{preset.name}</h3>
                            <span className="text-[10px] font-mono text-gray-400 shrink-0">
                              {preset.style.fontFamily}
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-400 mt-1 line-clamp-2 leading-snug">
                            {preset.description}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="text-[10px] text-purple-300/80 font-medium capitalize">
                            {preset.style.animation} • {preset.style.composition.replace(/-/g, ' ')}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleApply(preset);
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition ${
                              isApplied
                                ? 'bg-emerald-600 text-white'
                                : 'bg-purple-600 hover:bg-purple-500 text-white'
                            }`}
                          >
                            {isApplied ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                Applied
                              </>
                            ) : (
                              'Apply'
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Live Video Preview Pane */}
          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-white/10 bg-black/30 p-5 flex flex-col justify-between gap-4 overflow-y-auto studio-scroll">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-purple-400 font-bold">
                    Live Style Preview
                  </div>
                  <h3 className="text-base font-extrabold">{inspectedPreset.name}</h3>
                </div>
                {videoUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      const v = previewVideoRef.current;
                      if (!v) return;
                      if (v.paused) {
                        v.play().catch(() => {});
                      } else {
                        v.pause();
                      }
                    }}
                    className="w-8 h-8 rounded-lg bg-purple-600 hover:bg-purple-500 text-white flex items-center justify-center"
                    title="Play/Pause live preview"
                  >
                    {previewPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                  </button>
                )}
              </div>

              {/* Aspect-Aware Live Preview Box */}
              <div className="w-full rounded-xl bg-black/80 border border-white/10 p-3 flex items-center justify-center min-h-[260px]">
                <div
                  ref={stageBoxRef}
                  className={`relative overflow-hidden rounded-lg bg-gradient-to-br ${inspectedPreset.backdropGradient} border border-white/10`}
                  style={{
                    aspectRatio: `${aspectRatioValue}`,
                    width: aspectRatioValue >= 1 ? '100%' : 'auto',
                    height: aspectRatioValue < 1 ? '320px' : 'auto',
                    maxHeight: '340px',
                    maxWidth: '100%',
                  }}
                >
                  {videoUrl ? (
                    <video
                      ref={previewVideoRef}
                      src={videoUrl}
                      muted
                      loop
                      playsInline
                      className="w-full h-full object-cover"
                      onPlay={() => setPreviewPlaying(true)}
                      onPause={() => setPreviewPlaying(false)}
                      onTimeUpdate={(e) =>
                        setPreviewTime((e.target as HTMLVideoElement).currentTime)
                      }
                    />
                  ) : thumbnailUrl ? (
                    <img src={thumbnailUrl} alt="" className="w-full h-full object-cover opacity-70" />
                  ) : null}

                  <CaptionOverlayPreview
                    cue={liveStageCue}
                    cueIndex={0}
                    currentTime={videoUrl ? previewTime : 1.1}
                    styleConfig={inspectedPreset.style}
                    boxWidth={stageDims.w}
                    boxHeight={stageDims.h}
                    isPortrait={isPortrait}
                  />
                </div>
              </div>

              {/* Style Spec Summary */}
              <div className="p-3 rounded-xl bg-gray-900/90 border border-gray-800 space-y-2 text-xs">
                <p className="text-gray-300 leading-relaxed">{inspectedPreset.description}</p>
                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-gray-400">
                  <div>
                    <span className="text-gray-500">Font:</span>{' '}
                    <strong className="text-white">{inspectedPreset.style.fontFamily}</strong>
                  </div>
                  <div>
                    <span className="text-gray-500">Highlight:</span>{' '}
                    <strong className="text-white">{inspectedPreset.style.highlightMode}</strong>
                  </div>
                  <div>
                    <span className="text-gray-500">Animation:</span>{' '}
                    <strong className="text-white capitalize">{inspectedPreset.style.animation}</strong>
                  </div>
                  <div>
                    <span className="text-gray-500">Position:</span>{' '}
                    <strong className="text-white capitalize">
                      {inspectedPreset.style.position} ({inspectedPreset.style.yPercent}%)
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleApply(inspectedPreset)}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white text-sm font-extrabold shadow-lg shadow-purple-500/20 transition"
            >
              Apply "{inspectedPreset.name}" to Captions
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CaptionPresetsLibraryModal;
