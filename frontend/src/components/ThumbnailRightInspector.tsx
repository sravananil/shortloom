import React from 'react';
import {
  AlignCenter,
  AlignHorizontalDistributeCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalDistributeCenter,
  ArrowDownToLine,
  ArrowUpToLine,
  Bold,
  ChevronRight,
  Copy,
  FlipHorizontal,
  FlipVertical,
  Italic,
  Lock,
  RefreshCw,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  Underline,
  Unlock,
} from 'lucide-react';
import {
  LayerBlendMode,
  STUDIO_FONT_LIBRARY,
  ThumbBadgeLayer,
  ThumbImageLayer,
  ThumbLayer,
  ThumbTextLayer,
} from '../types/thumbnailTemplates';
import {
  AdjustSettings,
  DEFAULT_ADJUST,
  LutPresetId,
  PageState,
  StudioAnalyticsResult,
} from '../utils/thumbnailCanvasRenderer';

export type StudioRailTab =
  | 'canvas'
  | 'text'
  | 'image'
  | 'background'
  | 'elements'
  | 'effects'
  | 'layers'
  | 'ai'
  | 'draw';

interface ThumbnailRightInspectorProps {
  railTab: StudioRailTab;
  canvasSubTab: 'overview' | 'size';
  page: PageState;
  selectedId: string | null;
  selectedLayer: ThumbLayer | null;
  onSelectLayer: (id: string | null) => void;
  updateCurrentPage: (updater: (p: PageState) => PageState, commit?: boolean) => void;
  updateSelectedLayer: (patch: Record<string, unknown>, commit?: boolean) => void;
  onAlignSelected: (mode: 'left' | 'center_h' | 'right' | 'top' | 'center_v' | 'bottom') => void;
  onMoveLayerOrder: (id: string, dir: 'front' | 'back') => void;
  onDeleteSelected: () => void;
  onApplyCutout: (invert?: boolean) => void;
  onRunImagePro: (mode: 'hdr' | 'super_sharp' | 'denoise' | 'scale_2x' | 'scale_4x') => void;
  onTriggerBgUpload: () => void;
  isBusy: boolean;
  snapTolerance: number;
  setSnapTolerance: (v: number) => void;
  defaultExportFmt: string;
  setDefaultExportFmt: (v: string) => void;
  analytics: StudioAnalyticsResult;
  mobilePreviewDataUrl: string;
  onApplyAllAiSuggestions: () => void;
}

const MiniSlider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, unit = '', onChange }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-[11px]">
      <span className="text-slate-400">{label}</span>
      <span className="font-mono text-slate-200">
        {value > 0 && min < 0 ? `+${value}` : value}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full h-1.5 rounded-lg bg-[#0A0C10] appearance-none cursor-pointer accent-[#3B82F6]"
    />
  </div>
);

const ToggleRow: React.FC<{
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <button
    type="button"
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between py-1.5 text-xs text-slate-300 hover:text-white"
  >
    <span>{label}</span>
    <span
      className={`w-8 h-4 rounded-full p-0.5 transition-colors flex items-center ${
        checked ? 'bg-[#2563EB] justify-end' : 'bg-[#232632] justify-start'
      }`}
    >
      <span className="w-3 h-3 rounded-full bg-white shadow" />
    </span>
  </button>
);

const BLEND_MODES: Array<{ value: LayerBlendMode; label: string }> = [
  { value: 'source-over', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'soft-light', label: 'Soft Light' },
  { value: 'color-dodge', label: 'Color Dodge' },
];

const ThumbnailRightInspector: React.FC<ThumbnailRightInspectorProps> = ({
  railTab,
  canvasSubTab,
  page,
  selectedId,
  selectedLayer,
  onSelectLayer,
  updateCurrentPage,
  updateSelectedLayer,
  onAlignSelected,
  onMoveLayerOrder,
  onDeleteSelected,
  onApplyCutout,
  onRunImagePro,
  onTriggerBgUpload,
  isBusy,
  snapTolerance,
  setSnapTolerance,
  defaultExportFmt,
  setDefaultExportFmt,
  analytics,
  mobilePreviewDataUrl,
  onApplyAllAiSuggestions,
}) => {
  const txtLayer = selectedLayer?.kind === 'text' ? (selectedLayer as ThumbTextLayer) : null;
  const bdgLayer = selectedLayer?.kind === 'badge' ? (selectedLayer as ThumbBadgeLayer) : null;
  const imgLayer = selectedLayer?.kind === 'image' ? (selectedLayer as ThumbImageLayer) : null;

  const firstTextLayer =
    txtLayer || (page.layers.find((l) => l.kind === 'text') as ThumbTextLayer | undefined) || null;

  // 1. AI STUDIO ANALYTICS & OPTIMIZATION (Artboard #9)
  if (railTab === 'ai') {
    const circ = 2 * Math.PI * 36;
    const dashOffset = circ * (1 - analytics.score / 100);
    return (
      <div className="w-[292px] shrink-0 bg-[#12141B] border-l border-white/[0.08] flex flex-col overflow-y-auto">
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Sparkles className="w-3.5 h-3.5 text-blue-400" />
            <span>Analytics &amp; Optimization</span>
          </div>
        </div>

        <div className="p-4 space-y-4">
          {/* Gauge */}
          <div className="rounded-xl bg-[#0B0D12] border border-white/[0.08] p-4 flex flex-col items-center">
            <div className="text-[11px] font-medium text-slate-400 mb-2">CTR &amp; Readability Score</div>
            <div className="relative w-24 h-24 flex items-center justify-center">
              <svg className="w-24 h-24 -rotate-90" viewBox="0 0 88 88">
                <circle cx="44" cy="44" r="36" stroke="#1E2230" strokeWidth="7" fill="none" />
                <circle
                  cx="44"
                  cy="44"
                  r="36"
                  stroke="#3B82F6"
                  strokeWidth="7"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={circ}
                  strokeDashoffset={dashOffset}
                />
              </svg>
              <div className="absolute text-center">
                <div className="text-2xl font-bold text-white leading-none">{analytics.score}</div>
                <div className="text-[10px] text-slate-400">/ 100</div>
              </div>
            </div>
            <div className="text-xs font-semibold text-blue-400 mt-1">
              {analytics.score >= 85 ? 'High Engagement Potential' : 'Good — Easy Tweaks Available'}
            </div>

            <div className="grid grid-cols-2 gap-2 w-full mt-3">
              <div className="rounded-lg bg-[#141722] border border-white/[0.06] p-2 text-center">
                <div className="text-[10px] text-slate-400">Contrast Check</div>
                <div
                  className={`text-[11px] font-semibold mt-0.5 ${
                    analytics.contrastPass ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {analytics.contrastLabel}
                </div>
              </div>
              <div className="rounded-lg bg-[#141722] border border-white/[0.06] p-2 text-center">
                <div className="text-[10px] text-slate-400">Readability</div>
                <div className="text-[11px] font-semibold text-emerald-400 mt-0.5">
                  {analytics.readabilityLabel}
                </div>
              </div>
            </div>
          </div>

          {/* Mobile Preview */}
          <div className="rounded-xl bg-[#0B0D12] border border-white/[0.08] p-3 space-y-2">
            <div className="text-[11px] font-medium text-slate-300">Mobile Feed Preview</div>
            <div className="relative rounded-lg overflow-hidden aspect-video bg-black border border-white/10">
              {mobilePreviewDataUrl && (
                <img src={mobilePreviewDataUrl} alt="Mobile preview" className="w-full h-full object-cover" />
              )}
              <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/85 text-[9px] font-mono text-white">
                14:20
              </span>
            </div>
          </div>

          {/* Quick Headline Settings */}
          {firstTextLayer && (
            <div className="rounded-xl bg-[#0B0D12] border border-white/[0.08] p-3 space-y-2.5">
              <div className="text-[11px] font-semibold text-slate-300">Headline Quick Fix</div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={firstTextLayer.fontFamily}
                  onChange={(e) =>
                    updateCurrentPage(
                      (p) => ({
                        ...p,
                        layers: p.layers.map((l) =>
                          l.id === firstTextLayer.id ? { ...l, fontFamily: e.target.value } : l
                        ),
                      }),
                      true
                    )
                  }
                  className="bg-[#151822] border border-white/10 rounded-lg px-2 py-1.5 text-[11px] text-white outline-none"
                >
                  {STUDIO_FONT_LIBRARY.map((f) => (
                    <option key={f.name} value={f.name}>
                      {f.label}
                    </option>
                  ))}
                </select>
                <div className="flex items-center bg-[#151822] border border-white/10 rounded-lg px-2 py-1.5 text-[11px] font-mono text-white">
                  {firstTextLayer.fontSize}px
                </div>
              </div>
              <ToggleRow
                label="Drop Shadow / Rim"
                checked={Boolean(firstTextLayer.shadow)}
                onChange={(v) =>
                  updateCurrentPage(
                    (p) => ({
                      ...p,
                      layers: p.layers.map((l) =>
                        l.id === firstTextLayer.id ? { ...l, shadow: v } : l
                      ),
                    }),
                    true
                  )
                }
              />
            </div>
          )}

          <button
            type="button"
            onClick={onApplyAllAiSuggestions}
            className="w-full py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-bold text-white shadow-lg shadow-blue-600/25 transition"
          >
            Apply All Suggestions
          </button>
        </div>
      </div>
    );
  }

  // 2. CANVAS PROPERTIES (Artboard #4)
  if (railTab === 'canvas' && canvasSubTab === 'size') {
    return (
      <div className="w-[292px] shrink-0 bg-[#12141B] border-l border-white/[0.08] flex flex-col overflow-y-auto">
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-white">Canvas Properties</div>
            <div className="text-[10px] text-slate-400 font-mono">
              Format: PNG / WebP • {page.canvasW} × {page.canvasH} px
            </div>
          </div>
        </div>
        <div className="p-4 space-y-5">
          <div className="space-y-2">
            <div className="text-[11px] font-medium text-slate-400">Alignment (Active Layer)</div>
            <div className="grid grid-cols-6 gap-1">
              {(
                [
                  { id: 'left', Icon: AlignLeft, title: 'Align Left' },
                  { id: 'center_h', Icon: AlignHorizontalDistributeCenter, title: 'Center Horizontal' },
                  { id: 'right', Icon: AlignRight, title: 'Align Right' },
                  { id: 'top', Icon: ArrowUpToLine, title: 'Align Top' },
                  { id: 'center_v', Icon: AlignVerticalDistributeCenter, title: 'Center Vertical' },
                  { id: 'bottom', Icon: ArrowDownToLine, title: 'Align Bottom' },
                ] as const
              ).map(({ id, Icon, title }) => (
                <button
                  key={id}
                  type="button"
                  title={title}
                  onClick={() => onAlignSelected(id)}
                  className="p-2 rounded-lg bg-[#0B0D12] border border-white/10 text-slate-300 hover:text-white hover:border-blue-500/50 flex items-center justify-center"
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-400">Color Space</div>
            <div className="px-3 py-2 rounded-lg bg-[#0B0D12] border border-white/10 text-xs text-slate-200">
              sRGB (Rec. 709)
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-400">Resolution</div>
            <div className="px-3 py-2 rounded-lg bg-[#0B0D12] border border-white/10 text-xs font-mono text-slate-200">
              72 DPI (Screen / YouTube)
            </div>
          </div>

          <MiniSlider
            label="Snap Tolerance"
            value={snapTolerance}
            min={0}
            max={24}
            unit="px"
            onChange={setSnapTolerance}
          />

          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-400">Export Format</div>
            <select
              value={defaultExportFmt}
              onChange={(e) => setDefaultExportFmt(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#0B0D12] border border-white/10 text-xs text-white outline-none focus:border-blue-500"
            >
              <option value="auto">Auto-Optimize for YT (&lt;2MB)</option>
              <option value="png">Lossless PNG</option>
              <option value="jpg">High-Quality JPG</option>
              <option value="webp">WebP Creator Standard</option>
            </select>
          </div>
        </div>
      </div>
    );
  }

  // 3. BACKGROUND PROPERTIES (Artboard #5)
  if (railTab === 'background') {
    return (
      <div className="w-[292px] shrink-0 bg-[#12141B] border-l border-white/[0.08] flex flex-col overflow-y-auto">
        <div className="px-4 py-3 border-b border-white/[0.08] text-xs font-semibold text-white">
          Background Properties
        </div>
        <div className="p-4 space-y-4">
          <div className="space-y-1.5">
            <div className="text-[11px] text-slate-400">Type</div>
            <select
              value={page.bgMode}
              onChange={(e) =>
                updateCurrentPage(
                  (p) => ({ ...p, bgMode: e.target.value as PageState['bgMode'] }),
                  true
                )
              }
              className="w-full px-3 py-2 rounded-lg bg-[#0B0D12] border border-white/10 text-xs text-white outline-none focus:border-blue-500"
            >
              <option value="gradient">Gradient + Texture</option>
              <option value="solid">Solid Matte Fill</option>
              <option value="photo">Uploaded / Captured Photo</option>
              <option value="blur">Blurred Studio Photo</option>
              <option value="transparent">Transparent Checkerboard</option>
            </select>
          </div>

          <MiniSlider
            label="Photo Opacity"
            value={Math.round(page.bgPhoto.opacity * 100)}
            min={0}
            max={100}
            unit="%"
            onChange={(v) =>
              updateCurrentPage((p) => ({ ...p, bgPhoto: { ...p.bgPhoto, opacity: v / 100 } }))
            }
          />
          <MiniSlider
            label="Background Blur"
            value={page.bgBlurPx}
            min={0}
            max={60}
            unit="px"
            onChange={(v) => updateCurrentPage((p) => ({ ...p, bgBlurPx: v }))}
          />
          <MiniSlider
            label="Vignette"
            value={page.adjust.vignette}
            min={0}
            max={90}
            unit="%"
            onChange={(v) =>
              updateCurrentPage((p) => ({ ...p, adjust: { ...p.adjust, vignette: v } }))
            }
          />
          <MiniSlider
            label="Noise & Grain"
            value={page.adjust.grain}
            min={0}
            max={100}
            unit="%"
            onChange={(v) =>
              updateCurrentPage((p) => ({ ...p, adjust: { ...p.adjust, grain: v } }))
            }
          />

          <div className="pt-2 border-t border-white/[0.08] space-y-3">
            <div className="text-[11px] font-semibold text-slate-300">Adjustments</div>
            <MiniSlider
              label="Brightness"
              value={page.adjust.brightness}
              min={-60}
              max={60}
              onChange={(v) =>
                updateCurrentPage((p) => ({ ...p, adjust: { ...p.adjust, brightness: v } }))
              }
            />
            <MiniSlider
              label="Contrast"
              value={page.adjust.contrast}
              min={-60}
              max={60}
              onChange={(v) =>
                updateCurrentPage((p) => ({ ...p, adjust: { ...p.adjust, contrast: v } }))
              }
            />
            <MiniSlider
              label="Saturation"
              value={page.adjust.saturation}
              min={-80}
              max={80}
              onChange={(v) =>
                updateCurrentPage((p) => ({ ...p, adjust: { ...p.adjust, saturation: v } }))
              }
            />
          </div>

          <div className="pt-2 border-t border-white/[0.08] space-y-2">
            <div className="text-[11px] font-semibold text-slate-300">Quick Actions</div>
            <button
              type="button"
              onClick={onTriggerBgUpload}
              className="w-full py-2 px-3 rounded-lg bg-[#0B0D12] hover:bg-[#191D29] border border-white/10 text-xs text-slate-200 flex items-center gap-2"
            >
              <RefreshCw className="w-3.5 h-3.5 text-blue-400" />
              <span>Replace Background Image</span>
            </button>
            <button
              type="button"
              onClick={() =>
                updateCurrentPage(
                  (p) => ({
                    ...p,
                    bgMode: 'gradient',
                    bgColor: '#090D16',
                    bgColor2: '#1E3A8A',
                    bgTexture: 'none',
                    bgBlurPx: 0,
                    adjust: { ...DEFAULT_ADJUST },
                  }),
                  true
                )
              }
              className="w-full py-2 px-3 rounded-lg bg-[#0B0D12] hover:bg-[#191D29] border border-white/10 text-xs text-slate-200 flex items-center gap-2"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
              <span>Reset to Default</span>
            </button>
            <button
              type="button"
              onClick={() =>
                updateCurrentPage(
                  (p) => ({ ...p, bgPhoto: { ...p.bgPhoto, locked: !p.bgPhoto.locked } }),
                  true
                )
              }
              className="w-full py-2 px-3 rounded-lg bg-[#0B0D12] hover:bg-[#191D29] border border-white/10 text-xs text-slate-200 flex items-center gap-2"
            >
              {page.bgPhoto.locked ? (
                <Lock className="w-3.5 h-3.5 text-blue-400" />
              ) : (
                <Unlock className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>{page.bgPhoto.locked ? 'Unlock Background Layer' : 'Lock Layer'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4. EFFECT PROPERTIES STACK (Artboard #7)
  if (railTab === 'effects') {
    const activeTxt = firstTextLayer;
    return (
      <div className="w-[292px] shrink-0 bg-[#12141B] border-l border-white/[0.08] flex flex-col overflow-y-auto">
        <div className="px-4 py-3 border-b border-white/[0.08]">
          <div className="text-xs font-semibold text-white">Effect Properties</div>
          <div className="text-[10px] text-slate-400">Layer Effects Stack</div>
        </div>

        <div className="p-4 space-y-3">
          {activeTxt && (
            <>
              <div className="px-3 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 flex items-center justify-between text-xs">
                <span className="font-medium text-white">3D Text Extrude</span>
                <button
                  type="button"
                  onClick={() =>
                    updateCurrentPage(
                      (p) => ({
                        ...p,
                        layers: p.layers.map((l) =>
                          l.id === activeTxt.id && l.kind === 'text'
                            ? { ...l, extrude3d: !l.extrude3d }
                            : l
                        ),
                      }),
                      true
                    )
                  }
                  className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                    activeTxt.extrude3d ? 'bg-[#2563EB] text-white' : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {activeTxt.extrude3d ? 'ON' : 'OFF'}
                </button>
              </div>
              <div className="px-3 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 flex items-center justify-between text-xs">
                <span className="font-medium text-white">Outer Glow</span>
                <button
                  type="button"
                  onClick={() =>
                    updateCurrentPage(
                      (p) => ({
                        ...p,
                        layers: p.layers.map((l) =>
                          l.id === activeTxt.id && l.kind === 'text'
                            ? { ...l, glowEnabled: !l.glowEnabled }
                            : l
                        ),
                      }),
                      true
                    )
                  }
                  className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                    activeTxt.glowEnabled ? 'bg-[#2563EB] text-white' : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {activeTxt.glowEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
              <div className="px-3 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 flex items-center justify-between text-xs">
                <span className="font-medium text-white">Drop Shadow</span>
                <button
                  type="button"
                  onClick={() =>
                    updateCurrentPage(
                      (p) => ({
                        ...p,
                        layers: p.layers.map((l) =>
                          l.id === activeTxt.id && l.kind === 'text'
                            ? { ...l, shadow: !l.shadow }
                            : l
                        ),
                      }),
                      true
                    )
                  }
                  className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                    activeTxt.shadow ? 'bg-[#2563EB] text-white' : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {activeTxt.shadow ? 'ON' : 'OFF'}
                </button>
              </div>
            </>
          )}

          <div className="rounded-xl bg-[#0B0D12] border border-blue-500/30 p-3 space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-white">
              <span>Color Grade LUT</span>
              <span className="text-[10px] font-mono text-blue-400 uppercase">{page.lutPreset}</span>
            </div>
            <div className="space-y-1">
              <div className="text-[11px] text-slate-400">LUT Preset</div>
              <select
                value={page.lutPreset}
                onChange={(e) =>
                  updateCurrentPage((p) => ({ ...p, lutPreset: e.target.value as LutPresetId }), true)
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#151822] border border-white/10 text-xs text-white outline-none"
              >
                <option value="none">None (Natural)</option>
                <option value="cinematic_blue">Cinematic Pop</option>
                <option value="high_contrast">High Contrast</option>
                <option value="neon_glow">Neon Glow</option>
                <option value="duotone_cobalt">Duotone Cobalt</option>
                <option value="teal_blue">Teal &amp; Blue</option>
              </select>
            </div>
            <MiniSlider
              label="Global Intensity"
              value={page.effectIntensity}
              min={10}
              max={100}
              unit="%"
              onChange={(v) => updateCurrentPage((p) => ({ ...p, effectIntensity: v }))}
            />
          </div>

          <button
            type="button"
            onClick={() =>
              updateCurrentPage(
                (p) => ({
                  ...p,
                  lutPreset: 'none',
                  filterEffect: 'none',
                  effectIntensity: 85,
                }),
                true
              )
            }
            className="w-full py-2 rounded-lg bg-[#0B0D12] hover:bg-[#191D29] border border-white/10 text-xs text-slate-300 flex items-center justify-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Effects</span>
          </button>
        </div>
      </div>
    );
  }

  // 5. IMAGE ADJUSTMENTS INSPECTOR (Artboard #3 or Image selected)
  if (railTab === 'image' || imgLayer || (selectedId === 'bg_photo' && railTab !== 'layers')) {
    const updateAdj = (k: keyof AdjustSettings, val: number) =>
      updateCurrentPage((p) => ({ ...p, adjust: { ...p.adjust, [k]: val } }));

    return (
      <div className="w-[292px] shrink-0 bg-[#12141B] border-l border-white/[0.08] flex flex-col overflow-y-auto">
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
          <span className="text-xs font-semibold text-white">Image Adjustments</span>
          <button
            type="button"
            onClick={() =>
              updateCurrentPage((p) => ({ ...p, adjust: { ...DEFAULT_ADJUST } }), true)
            }
            className="text-[11px] font-medium text-blue-400 hover:text-blue-300"
          >
            Reset All
          </button>
        </div>

        <div className="p-4 space-y-3.5">
          <MiniSlider label="Brightness" value={page.adjust.brightness} min={-70} max={70} onChange={(v) => updateAdj('brightness', v)} />
          <MiniSlider label="Contrast" value={page.adjust.contrast} min={-70} max={70} onChange={(v) => updateAdj('contrast', v)} />
          <MiniSlider label="Saturation" value={page.adjust.saturation} min={-90} max={90} onChange={(v) => updateAdj('saturation', v)} />
          <MiniSlider label="Exposure" value={page.adjust.exposure} min={-50} max={50} onChange={(v) => updateAdj('exposure', v)} />
          <MiniSlider label="Blur" value={page.adjust.blur} min={0} max={50} onChange={(v) => updateAdj('blur', v)} />
          <MiniSlider label="Temperature" value={page.adjust.temperature} min={-50} max={50} onChange={(v) => updateAdj('temperature', v)} />
          <MiniSlider label="Vignette" value={page.adjust.vignette} min={0} max={90} onChange={(v) => updateAdj('vignette', v)} />

          {/* Filter Presets 4-card grid */}
          <div className="pt-2 border-t border-white/[0.08] space-y-2">
            <div className="text-[11px] font-semibold text-slate-300">Filter Presets</div>
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { label: 'Vivid', patch: { brightness: 8, contrast: 24, saturation: 28 }, lut: 'cinematic_blue' as LutPresetId },
                { label: 'Cinema', patch: { brightness: -6, contrast: 28, saturation: -12 }, lut: 'teal_blue' as LutPresetId },
                { label: 'Cobalt', patch: { brightness: 4, contrast: 18, saturation: 12 }, lut: 'duotone_cobalt' as LutPresetId },
                { label: 'Crisp', patch: { brightness: 10, contrast: 32, saturation: 6 }, lut: 'high_contrast' as LutPresetId },
              ].map((fp) => (
                <button
                  key={fp.label}
                  type="button"
                  onClick={() =>
                    updateCurrentPage(
                      (p) => ({
                        ...p,
                        adjust: { ...p.adjust, ...fp.patch },
                        lutPreset: fp.lut,
                      }),
                      true
                    )
                  }
                  className="rounded-lg bg-[#0B0D12] border border-white/10 hover:border-blue-500 p-1.5 text-center transition"
                >
                  <div className="h-8 rounded bg-gradient-to-br from-slate-800 via-blue-900 to-sky-600 mb-1" />
                  <div className="text-[10px] font-medium text-slate-300">{fp.label}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Offline OpenCV Studio Enhancers */}
          <div className="pt-2 border-t border-white/[0.08] space-y-2">
            <div className="text-[11px] font-semibold text-slate-300">Studio Enhancement (OpenCV)</div>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { id: 'hdr' as const, label: 'HDR Tone' },
                { id: 'super_sharp' as const, label: 'Super Sharp' },
                { id: 'denoise' as const, label: 'Denoise' },
                { id: 'scale_2x' as const, label: '2x Upscale' },
              ].map((b) => (
                <button
                  key={b.id}
                  type="button"
                  disabled={isBusy}
                  onClick={() => onRunImagePro(b.id)}
                  className="py-1.5 px-2.5 rounded-lg bg-[#0B0D12] hover:bg-blue-600/20 border border-white/10 hover:border-blue-500/40 text-[11px] font-medium text-slate-200 disabled:opacity-50"
                >
                  {b.label}
                </button>
              ))}
            </div>
            {imgLayer && (
              <button
                type="button"
                onClick={onDeleteSelected}
                className="w-full py-2 rounded-lg bg-rose-600/15 border border-rose-500/30 text-rose-300 text-xs font-medium flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Selected Image</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 6. SHAPE PROPERTIES (Artboard #6 or Badge selected)
  if (bdgLayer) {
    return (
      <div className="w-[292px] shrink-0 bg-[#12141B] border-l border-white/[0.08] flex flex-col overflow-y-auto">
        <div className="px-4 py-3 border-b border-white/[0.08]">
          <div className="text-xs font-semibold text-white">Shape Properties</div>
          <div className="text-[10px] text-slate-400">Active: {bdgLayer.name || bdgLayer.shape}</div>
        </div>

        <div className="p-4 space-y-4">
          {bdgLayer.text !== '' && (
            <div className="space-y-1">
              <div className="text-[11px] text-slate-400">Badge Label</div>
              <input
                type="text"
                value={bdgLayer.text}
                onChange={(e) => updateSelectedLayer({ text: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0D12] border border-white/10 text-xs text-white outline-none focus:border-blue-500"
              />
            </div>
          )}

          <div className="space-y-2.5">
            <div className="text-[11px] font-semibold text-slate-300">Fill &amp; Stroke</div>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#0B0D12] border border-white/10 text-[11px] text-slate-300">
                <span>Fill</span>
                <input
                  type="color"
                  value={bdgLayer.bgColor}
                  onChange={(e) => updateSelectedLayer({ bgColor: e.target.value, color: bdgLayer.shape === 'curved_arrow' || bdgLayer.shape === 'arrow' ? e.target.value : bdgLayer.color }, true)}
                  className="w-5 h-5 rounded cursor-pointer bg-transparent"
                />
              </label>
              <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#0B0D12] border border-white/10 text-[11px] text-slate-300">
                <span>Text</span>
                <input
                  type="color"
                  value={bdgLayer.color}
                  onChange={(e) => updateSelectedLayer({ color: e.target.value }, true)}
                  className="w-5 h-5 rounded cursor-pointer bg-transparent"
                />
              </label>
            </div>
            <MiniSlider
              label="Stroke Width"
              value={bdgLayer.strokeWidth ?? 0}
              min={0}
              max={16}
              unit="px"
              onChange={(v) => updateSelectedLayer({ strokeWidth: v })}
            />
          </div>

          <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
            <div className="text-[11px] font-semibold text-slate-300">Adjustments</div>
            <MiniSlider
              label="Corner Radius"
              value={bdgLayer.cornerRadius ?? 12}
              min={0}
              max={48}
              unit="px"
              onChange={(v) => updateSelectedLayer({ cornerRadius: v })}
            />
            <MiniSlider
              label="Opacity"
              value={Math.round((bdgLayer.opacity ?? 1) * 100)}
              min={10}
              max={100}
              unit="%"
              onChange={(v) => updateSelectedLayer({ opacity: v / 100 })}
            />
            <ToggleRow
              label="Drop Shadow"
              checked={Boolean(bdgLayer.shadow)}
              onChange={(v) => updateSelectedLayer({ shadow: v }, true)}
            />
            <ToggleRow
              label="Neon Blue Glow"
              checked={Boolean(bdgLayer.glowEnabled)}
              onChange={(v) => updateSelectedLayer({ glowEnabled: v }, true)}
            />
          </div>

          <div className="space-y-2 pt-2 border-t border-white/[0.08]">
            <div className="text-[11px] font-semibold text-slate-300">Transform &amp; Layering</div>
            <MiniSlider
              label="Size"
              value={bdgLayer.fontSize}
              min={18}
              max={180}
              unit="px"
              onChange={(v) => updateSelectedLayer({ fontSize: v })}
            />
            <MiniSlider
              label="Rotation"
              value={bdgLayer.rotateDeg}
              min={-180}
              max={180}
              unit="°"
              onChange={(v) => updateSelectedLayer({ rotateDeg: v })}
            />
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => updateSelectedLayer({ flipH: !bdgLayer.flipH }, true)}
                className="py-1.5 rounded-lg bg-[#0B0D12] border border-white/10 text-[11px] text-slate-300 hover:text-white flex items-center justify-center gap-1"
              >
                <FlipHorizontal className="w-3.5 h-3.5" /> Flip H
              </button>
              <button
                type="button"
                onClick={() => updateSelectedLayer({ flipV: !bdgLayer.flipV }, true)}
                className="py-1.5 rounded-lg bg-[#0B0D12] border border-white/10 text-[11px] text-slate-300 hover:text-white flex items-center justify-center gap-1"
              >
                <FlipVertical className="w-3.5 h-3.5" /> Flip V
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onMoveLayerOrder(bdgLayer.id, 'front')}
                className="py-1.5 rounded-lg bg-[#0B0D12] border border-white/10 text-[11px] text-slate-300 hover:text-white"
              >
                Bring to Front
              </button>
              <button
                type="button"
                onClick={() => onMoveLayerOrder(bdgLayer.id, 'back')}
                className="py-1.5 rounded-lg bg-[#0B0D12] border border-white/10 text-[11px] text-slate-300 hover:text-white"
              >
                Send to Back
              </button>
            </div>
            <button
              type="button"
              onClick={onDeleteSelected}
              className="w-full py-2 rounded-lg bg-rose-600/15 border border-rose-500/30 text-rose-300 text-xs font-medium"
            >
              Delete Element
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 7. TEXT / TYPOGRAPHY INSPECTOR (Artboard #2 or Text Layer selected)
  if (railTab === 'text' || txtLayer) {
    const activeTxt = txtLayer || firstTextLayer;
    return (
      <div className="w-[292px] shrink-0 bg-[#12141B] border-l border-white/[0.08] flex flex-col overflow-y-auto">
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
          <span className="text-xs font-semibold text-white">T Typography</span>
          {activeTxt && (
            <button
              type="button"
              onClick={() => {
                if (activeTxt.id !== selectedId) onSelectLayer(activeTxt.id);
                onDeleteSelected();
              }}
              className="text-rose-400 hover:text-rose-300"
              title="Delete text layer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {!activeTxt ? (
          <div className="p-6 text-center text-xs text-slate-400">
            Select or add a text layer to edit typography, stroke, glow &amp; gradient.
          </div>
        ) : (
          <div className="p-4 space-y-4">
            <textarea
              rows={2}
              value={activeTxt.text}
              onChange={(e) =>
                updateCurrentPage((p) => ({
                  ...p,
                  layers: p.layers.map((l) => (l.id === activeTxt.id ? { ...l, text: e.target.value } : l)),
                }))
              }
              className="w-full px-3 py-2 rounded-lg bg-[#0B0D12] border border-white/10 text-xs font-semibold text-white outline-none focus:border-blue-500"
            />

            <div className="space-y-1.5">
              <div className="text-[11px] text-slate-400">Font Family</div>
              <select
                value={activeTxt.fontFamily}
                onChange={(e) =>
                  updateCurrentPage(
                    (p) => ({
                      ...p,
                      layers: p.layers.map((l) =>
                        l.id === activeTxt.id ? { ...l, fontFamily: e.target.value } : l
                      ),
                    }),
                    true
                  )
                }
                className="w-full px-2.5 py-2 rounded-lg bg-[#0B0D12] border border-white/10 text-xs text-white outline-none"
              >
                {STUDIO_FONT_LIBRARY.map((f) => (
                  <option key={f.name} value={f.name}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <div className="text-[10px] text-slate-400">Font Size</div>
                <input
                  type="number"
                  min={20}
                  max={260}
                  value={activeTxt.fontSize}
                  onChange={(e) =>
                    updateCurrentPage((p) => ({
                      ...p,
                      layers: p.layers.map((l) =>
                        l.id === activeTxt.id ? { ...l, fontSize: Number(e.target.value) || 48 } : l
                      ),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0D12] border border-white/10 text-xs font-mono text-white"
                />
              </div>
              <div className="space-y-1">
                <div className="text-[10px] text-slate-400">Font Weight</div>
                <select
                  value={activeTxt.fontWeight || '900'}
                  onChange={(e) =>
                    updateCurrentPage(
                      (p) => ({
                        ...p,
                        layers: p.layers.map((l) =>
                          l.id === activeTxt.id
                            ? { ...l, fontWeight: e.target.value as '700' | '800' | '900' }
                            : l
                        ),
                      }),
                      true
                    )
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0D12] border border-white/10 text-xs text-white"
                >
                  <option value="700">Bold</option>
                  <option value="800">ExtraBold</option>
                  <option value="900">Black</option>
                </select>
              </div>
            </div>

            {/* Formatting & Alignment */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <div className="text-[10px] text-slate-400">Formatting</div>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      updateCurrentPage(
                        (p) => ({
                          ...p,
                          layers: p.layers.map((l) =>
                            l.id === activeTxt.id && l.kind === 'text'
                              ? { ...l, fontWeight: l.fontWeight === '900' ? '700' : '900' }
                              : l
                          ),
                        }),
                        true
                      )
                    }
                    className={`py-1.5 rounded border flex justify-center ${
                      (activeTxt.fontWeight || '900') === '900'
                        ? 'bg-[#2563EB]/25 border-blue-500 text-blue-300'
                        : 'bg-[#0B0D12] border-white/10 text-slate-400'
                    }`}
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateCurrentPage(
                        (p) => ({
                          ...p,
                          layers: p.layers.map((l) =>
                            l.id === activeTxt.id && l.kind === 'text' ? { ...l, italic: !l.italic } : l
                          ),
                        }),
                        true
                      )
                    }
                    className={`py-1.5 rounded border flex justify-center ${
                      activeTxt.italic
                        ? 'bg-[#2563EB]/25 border-blue-500 text-blue-300'
                        : 'bg-[#0B0D12] border-white/10 text-slate-400'
                    }`}
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateCurrentPage(
                        (p) => ({
                          ...p,
                          layers: p.layers.map((l) =>
                            l.id === activeTxt.id && l.kind === 'text'
                              ? { ...l, underline: !l.underline }
                              : l
                          ),
                        }),
                        true
                      )
                    }
                    className={`py-1.5 rounded border flex justify-center ${
                      activeTxt.underline
                        ? 'bg-[#2563EB]/25 border-blue-500 text-blue-300'
                        : 'bg-[#0B0D12] border-white/10 text-slate-400'
                    }`}
                  >
                    <Underline className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-[10px] text-slate-400">Alignment</div>
                <div className="grid grid-cols-3 gap-1">
                  {(['left', 'center', 'right'] as const).map((al) => {
                    const Icon = al === 'left' ? AlignLeft : al === 'center' ? AlignCenter : AlignRight;
                    return (
                      <button
                        key={al}
                        type="button"
                        onClick={() =>
                          updateCurrentPage(
                            (p) => ({
                              ...p,
                              layers: p.layers.map((l) =>
                                l.id === activeTxt.id && l.kind === 'text' ? { ...l, align: al } : l
                              ),
                            }),
                            true
                          )
                        }
                        className={`py-1.5 rounded border flex justify-center ${
                          (activeTxt.align || 'center') === al
                            ? 'bg-[#2563EB]/25 border-blue-500 text-blue-300'
                            : 'bg-[#0B0D12] border-white/10 text-slate-400'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Text Color & Gradient */}
            <div className="pt-2 border-t border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span>Text Color</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={activeTxt.color}
                    onChange={(e) =>
                      updateCurrentPage((p) => ({
                        ...p,
                        layers: p.layers.map((l) =>
                          l.id === activeTxt.id && l.kind === 'text' ? { ...l, color: e.target.value } : l
                        ),
                      }))
                    }
                    className="w-7 h-5 rounded cursor-pointer bg-transparent"
                  />
                  <span className="font-mono text-[10px] text-slate-400 uppercase">{activeTxt.color}</span>
                </div>
              </div>
              <ToggleRow
                label="Gradient Fill"
                checked={Boolean(activeTxt.gradientEnabled)}
                onChange={(v) =>
                  updateCurrentPage(
                    (p) => ({
                      ...p,
                      layers: p.layers.map((l) =>
                        l.id === activeTxt.id && l.kind === 'text'
                          ? { ...l, gradientEnabled: v, gradientColor2: l.gradientColor2 || '#38BDF8' }
                          : l
                      ),
                    }),
                    true
                  )
                }
              />
              {activeTxt.gradientEnabled && (
                <div className="flex items-center justify-between text-[11px] text-slate-400 pl-1">
                  <span>Gradient End Color</span>
                  <input
                    type="color"
                    value={activeTxt.gradientColor2 || '#38BDF8'}
                    onChange={(e) =>
                      updateCurrentPage((p) => ({
                        ...p,
                        layers: p.layers.map((l) =>
                          l.id === activeTxt.id && l.kind === 'text'
                            ? { ...l, gradientColor2: e.target.value }
                            : l
                        ),
                      }))
                    }
                    className="w-7 h-5 rounded bg-transparent cursor-pointer"
                  />
                </div>
              )}
            </div>

            {/* Stroke / Outline */}
            <div className="pt-2 border-t border-white/[0.08] space-y-2">
              <MiniSlider
                label="Stroke / Outline"
                value={activeTxt.strokeWidth}
                min={0}
                max={24}
                unit="px"
                onChange={(v) =>
                  updateCurrentPage((p) => ({
                    ...p,
                    layers: p.layers.map((l) =>
                      l.id === activeTxt.id && l.kind === 'text' ? { ...l, strokeWidth: v } : l
                    ),
                  }))
                }
              />
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Stroke Color</span>
                <input
                  type="color"
                  value={activeTxt.strokeColor}
                  onChange={(e) =>
                    updateCurrentPage((p) => ({
                      ...p,
                      layers: p.layers.map((l) =>
                        l.id === activeTxt.id && l.kind === 'text'
                          ? { ...l, strokeColor: e.target.value }
                          : l
                      ),
                    }))
                  }
                  className="w-6 h-5 rounded bg-transparent cursor-pointer"
                />
              </div>
            </div>

            {/* Shadow, Glow, Highlight Pill */}
            <div className="pt-2 border-t border-white/[0.08] space-y-2">
              <ToggleRow
                label="Drop Shadow"
                checked={activeTxt.shadow}
                onChange={(v) =>
                  updateCurrentPage(
                    (p) => ({
                      ...p,
                      layers: p.layers.map((l) =>
                        l.id === activeTxt.id && l.kind === 'text' ? { ...l, shadow: v } : l
                      ),
                    }),
                    true
                  )
                }
              />
              {activeTxt.shadow && (
                <div className="grid grid-cols-2 gap-2 pl-1">
                  <MiniSlider
                    label="Distance"
                    value={activeTxt.shadowDistance ?? 10}
                    min={0}
                    max={36}
                    unit="px"
                    onChange={(v) =>
                      updateCurrentPage((p) => ({
                        ...p,
                        layers: p.layers.map((l) =>
                          l.id === activeTxt.id && l.kind === 'text' ? { ...l, shadowDistance: v } : l
                        ),
                      }))
                    }
                  />
                  <MiniSlider
                    label="Blur"
                    value={activeTxt.shadowBlur ?? 18}
                    min={0}
                    max={48}
                    unit="px"
                    onChange={(v) =>
                      updateCurrentPage((p) => ({
                        ...p,
                        layers: p.layers.map((l) =>
                          l.id === activeTxt.id && l.kind === 'text' ? { ...l, shadowBlur: v } : l
                        ),
                      }))
                    }
                  />
                </div>
              )}
              <ToggleRow
                label="Neon Glow"
                checked={Boolean(activeTxt.glowEnabled)}
                onChange={(v) =>
                  updateCurrentPage(
                    (p) => ({
                      ...p,
                      layers: p.layers.map((l) =>
                        l.id === activeTxt.id && l.kind === 'text' ? { ...l, glowEnabled: v } : l
                      ),
                    }),
                    true
                  )
                }
              />
              <ToggleRow
                label="Background Highlight"
                checked={activeTxt.bgOpacity > 0.05}
                onChange={(v) =>
                  updateCurrentPage(
                    (p) => ({
                      ...p,
                      layers: p.layers.map((l) =>
                        l.id === activeTxt.id && l.kind === 'text'
                          ? { ...l, bgOpacity: v ? 0.92 : 0, bgColor: l.bgColor || '#2563EB' }
                          : l
                      ),
                    }),
                    true
                  )
                }
              />
              {activeTxt.bgOpacity > 0.05 && (
                <div className="flex items-center justify-between text-[11px] text-slate-400 pl-1">
                  <span>Pill Background</span>
                  <input
                    type="color"
                    value={activeTxt.bgColor || '#2563EB'}
                    onChange={(e) =>
                      updateCurrentPage((p) => ({
                        ...p,
                        layers: p.layers.map((l) =>
                          l.id === activeTxt.id && l.kind === 'text' ? { ...l, bgColor: e.target.value } : l
                        ),
                      }))
                    }
                    className="w-7 h-5 rounded bg-transparent cursor-pointer"
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // 8. LAYER PROPERTIES & DEFAULT ARTBOARD #1 INSPECTOR
  return (
    <div className="w-[292px] shrink-0 bg-[#12141B] border-l border-white/[0.08] flex flex-col overflow-y-auto">
      <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
        <div>
          <div className="text-xs font-semibold text-white">
            {railTab === 'layers' ? 'Layer Properties' : 'Transform & Properties'}
          </div>
          <div className="text-[10px] text-slate-400 truncate max-w-[200px]">
            {selectedLayer
              ? `${selectedLayer.kind.toUpperCase()}: ${selectedLayer.name || selectedLayer.id}`
              : selectedId === 'bg_photo'
              ? 'Background Image'
              : 'Canvas Selection'}
          </div>
        </div>
        {selectedLayer && (
          <button
            type="button"
            onClick={onDeleteSelected}
            className="p-1.5 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
            title="Delete layer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="p-4 space-y-4">
        {selectedLayer ? (
          <>
            <MiniSlider
              label="Opacity"
              value={Math.round((selectedLayer.opacity ?? 1) * 100)}
              min={10}
              max={100}
              unit="%"
              onChange={(v) => updateSelectedLayer({ opacity: v / 100 })}
            />

            <div className="space-y-1">
              <div className="text-[11px] text-slate-400">Blend Mode</div>
              <select
                value={selectedLayer.blendMode || 'source-over'}
                onChange={(e) => updateSelectedLayer({ blendMode: e.target.value }, true)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0D12] border border-white/10 text-xs text-white"
              >
                {BLEND_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Position & Rotation */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <div className="text-[10px] text-slate-400">X (%)</div>
                <input
                  type="number"
                  value={Math.round(selectedLayer.xPct)}
                  onChange={(e) => updateSelectedLayer({ xPct: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0D12] border border-white/10 text-xs font-mono text-white"
                />
              </div>
              <div className="space-y-1">
                <div className="text-[10px] text-slate-400">Y (%)</div>
                <input
                  type="number"
                  value={Math.round(selectedLayer.yPct)}
                  onChange={(e) => updateSelectedLayer({ yPct: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0D12] border border-white/10 text-xs font-mono text-white"
                />
              </div>
            </div>

            <MiniSlider
              label="Rotation"
              value={selectedLayer.rotateDeg}
              min={-180}
              max={180}
              unit="°"
              onChange={(v) => updateSelectedLayer({ rotateDeg: v })}
            />

            {/* Quick Mask Actions */}
            <div className="pt-2 border-t border-white/[0.08] space-y-2">
              <div className="text-[11px] font-semibold text-slate-300">Quick Mask</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onApplyCutout(false)}
                  className="py-1.5 px-2 rounded-lg bg-[#0B0D12] hover:bg-blue-600/20 border border-white/10 text-[11px] text-slate-200 flex items-center justify-center gap-1"
                >
                  <Scissors className="w-3 h-3 text-blue-400" /> AI Cutout
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onApplyCutout(true)}
                  className="py-1.5 px-2 rounded-lg bg-[#0B0D12] hover:bg-blue-600/20 border border-white/10 text-[11px] text-slate-200 flex items-center justify-center gap-1"
                >
                  <Copy className="w-3 h-3 text-slate-400" /> Invert Cut
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="px-3 py-2 rounded-lg bg-[#0B0D12] border border-white/10">
                <div className="text-[10px] text-slate-500">Width</div>
                <div className="font-mono text-white">{page.canvasW}px</div>
              </div>
              <div className="px-3 py-2 rounded-lg bg-[#0B0D12] border border-white/10">
                <div className="text-[10px] text-slate-500">Height</div>
                <div className="font-mono text-white">{page.canvasH}px</div>
              </div>
            </div>

            <div className="pt-2 border-t border-white/[0.08] space-y-2">
              <div className="text-[11px] font-semibold text-slate-300">Effects Quick Toggle</div>
              <ToggleRow
                label="Background Blur"
                checked={page.bgMode === 'blur'}
                onChange={(v) =>
                  updateCurrentPage(
                    (p) => ({
                      ...p,
                      bgMode: v ? 'blur' : p.bgPhoto.src ? 'photo' : 'gradient',
                      bgBlurPx: v ? 18 : 0,
                    }),
                    true
                  )
                }
              />
              <ToggleRow
                label="Cinematic Glow Grade"
                checked={page.lutPreset === 'neon_glow'}
                onChange={(v) =>
                  updateCurrentPage(
                    (p) => ({ ...p, lutPreset: v ? 'neon_glow' : 'none' }),
                    true
                  )
                }
              />
            </div>

            <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">
                Layers ({page.layers.length + (page.bgPhoto.src ? 1 : 0)})
              </div>
              {[...page.layers].reverse().map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => onSelectLayer(l.id)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0B0D12] hover:bg-[#191D29] border border-white/[0.06] flex items-center justify-between text-xs text-slate-200"
                >
                  <span className="truncate">
                    {l.kind === 'text' ? `T: ${l.text}` : l.name || l.id}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ThumbnailRightInspector;
