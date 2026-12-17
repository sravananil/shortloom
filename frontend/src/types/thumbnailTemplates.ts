export type BgStyleMode = 'photo' | 'solid' | 'gradient' | 'blur' | 'transparent';

export type LayerBlendMode =
  | 'source-over'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'soft-light'
  | 'color-dodge';

export type TexturePresetId = 'none' | 'bokeh' | 'grid' | 'grunge' | 'noise';

export interface ThumbTextLayer {
  id: string;
  kind: 'text';
  name?: string;
  groupId?: string;
  text: string;
  xPct: number;
  yPct: number;
  fontSize: number;
  fontFamily: string;
  fontWeight?: '700' | '800' | '900';
  italic?: boolean;
  underline?: boolean;
  align?: 'left' | 'center' | 'right';
  letterSpacing?: number; // px / pct feel
  lineHeight?: number; // multiplier e.g. 1.05
  textTransform?: 'uppercase' | 'lowercase' | 'capitalize' | 'none';
  curvePct?: number; // -100 to 100
  color: string;
  gradientEnabled?: boolean;
  gradientColor2?: string;
  strokeColor: string;
  strokeWidth: number;
  bgColor: string;
  bgOpacity: number;
  rotateDeg: number;
  uppercase: boolean;
  shadow: boolean;
  shadowAngle?: number;
  shadowDistance?: number;
  shadowBlur?: number;
  shadowColor?: string;
  glowEnabled?: boolean;
  glowColor?: string;
  glowRadius?: number;
  glowIntensity?: number;
  extrude3d?: boolean;
  innerShadow?: boolean;
  blendMode?: LayerBlendMode;
  opacity: number;
  locked?: boolean;
  hidden?: boolean;
}

export interface ThumbBadgeLayer {
  id: string;
  kind: 'badge';
  name?: string;
  groupId?: string;
  text: string;
  xPct: number;
  yPct: number;
  fontSize: number;
  color: string;
  bgColor: string;
  strokeColor?: string;
  strokeWidth?: number;
  cornerRadius?: number;
  lineStyle?: 'solid' | 'dashed';
  shape:
    | 'pill'
    | 'rect'
    | 'rounded'
    | 'circle'
    | 'triangle'
    | 'star'
    | 'hexagon'
    | 'heart'
    | 'arrow'
    | 'curved_arrow'
    | 'ring'
    | 'border'
    | 'sticker';
  rotateDeg: number;
  flipH?: boolean;
  flipV?: boolean;
  shadow?: boolean;
  shadowBlur?: number;
  glowEnabled?: boolean;
  glowColor?: string;
  glowRadius?: number;
  blendMode?: LayerBlendMode;
  opacity: number;
  locked?: boolean;
  hidden?: boolean;
}

export interface ThumbImageLayer {
  id: string;
  kind: 'image';
  name?: string;
  groupId?: string;
  label: string;
  src: string;
  xPct: number;
  yPct: number;
  scalePct: number;
  rotateDeg: number;
  opacity: number;
  flipH?: boolean;
  flipV?: boolean;
  locked?: boolean;
  hidden?: boolean;
  isSubjectCutout?: boolean;
  maskShape?: 'none' | 'square' | 'circle' | 'triangle' | 'star' | 'rounded';
  glowEnabled?: boolean;
  glowColor?: string;
  glowRadius?: number;
  shadow?: boolean;
  shadowBlur?: number;
  blendMode?: LayerBlendMode;
}

export interface ThumbDrawStroke {
  id: string;
  points: Array<{ xPct: number; yPct: number }>;
  color: string;
  size: number;
  opacity: number;
  softness: number;
}

export type ThumbLayer = ThumbTextLayer | ThumbBadgeLayer | ThumbImageLayer;

export interface CropPresetSpec {
  id: string;
  label: string;
  shortLabel: string;
  w: number;
  h: number;
  group: string;
}

export const CROP_PRESETS: CropPresetSpec[] = [
  { id: 'yt_thumb', label: 'YouTube Thumbnail — 1280 × 720 (16:9)', shortLabel: '16:9 YouTube', w: 1280, h: 720, group: 'Primary' },
  { id: 'shorts_916', label: 'YouTube Shorts — 1080 × 1920 (9:16)', shortLabel: '9:16 Shorts', w: 1080, h: 1920, group: 'Primary' },
  { id: 'ig_reel', label: 'Instagram Reel — 1080 × 1920 (9:16)', shortLabel: '9:16 Reel', w: 1080, h: 1920, group: 'Primary' },
  { id: 'podcast_11', label: 'Podcast Cover — 1400 × 1400 (1:1)', shortLabel: '1:1 Podcast', w: 1400, h: 1400, group: 'Primary' },
  { id: 'twitter_169', label: 'Twitter / X Post — 1600 × 900 (16:9)', shortLabel: '16:9 X Post', w: 1600, h: 900, group: 'Primary' },
  { id: 'ig_portrait', label: 'Instagram Feed — 1080 × 1350 (4:5)', shortLabel: '4:5 Portrait', w: 1080, h: 1350, group: 'Social & Video' },
  { id: 'full_hd', label: 'Full HD 1920 × 1080', shortLabel: '1080p HD', w: 1920, h: 1080, group: 'Display & Web' },
  { id: 'ultra_hd', label: 'Ultra HD 4K — 3840 × 2160', shortLabel: '4K UHD', w: 3840, h: 2160, group: 'Display & Web' },
  { id: 'yt_art', label: 'YouTube Channel Art — 2560 × 1440', shortLabel: 'YT Banner', w: 2560, h: 1440, group: 'Social & Video' },
  { id: 'fb_post', label: 'Facebook Post / Ad — 1200 × 630', shortLabel: 'FB Ad', w: 1200, h: 630, group: 'Social & Video' },
  { id: 'tw_header', label: 'Twitter / X Header — 1500 × 500', shortLabel: 'X Header', w: 1500, h: 500, group: 'Social & Video' },
  { id: 'r_219', label: 'Cinemascope 21:9 — 2100 × 900', shortLabel: '21:9 Cinema', w: 2100, h: 900, group: 'Ratios' },
];

export const STUDIO_FONT_LIBRARY = [
  { name: 'Anton', label: 'Anton', weight: '900' as const, preview: 'Anton' },
  { name: 'Bebas Neue', label: 'Bebas Neue', weight: '800' as const, preview: 'Bebas Neue' },
  { name: 'Inter', label: 'Inter Bold', weight: '900' as const, preview: 'Inter Bold' },
  { name: 'Montserrat', label: 'Montserrat Black', weight: '900' as const, preview: 'Montserrat Black' },
  { name: 'Oswald', label: 'Oswald', weight: '700' as const, preview: 'Oswald' },
  { name: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans', weight: '800' as const, preview: 'Plus Jakarta Sans' },
  { name: 'Impact', label: 'Impact', weight: '900' as const, preview: 'Impact' },
  { name: 'Audiowide', label: 'Audiowide Tech', weight: '700' as const, preview: 'Audiowide' },
  { name: 'Saira Stencil One', label: 'Saira Stencil', weight: '700' as const, preview: 'Saira Stencil' },
];

export interface TextPresetStyle {
  id: string;
  label: string;
  fontFamily: string;
  color: string;
  gradientEnabled?: boolean;
  gradientColor2?: string;
  strokeColor: string;
  strokeWidth: number;
  bgColor: string;
  bgOpacity: number;
  shadow: boolean;
  glowEnabled?: boolean;
  glowColor?: string;
  extrude3d?: boolean;
}

export const TEXT_STYLE_PRESETS: TextPresetStyle[] = [
  {
    id: 'viral_bold',
    label: 'VIRAL BOLD',
    fontFamily: 'Anton',
    color: '#FACC15',
    strokeColor: '#000000',
    strokeWidth: 10,
    bgColor: '#000000',
    bgOpacity: 0,
    shadow: true,
  },
  {
    id: 'neon_glow',
    label: 'NEON GLOW',
    fontFamily: 'Montserrat',
    color: '#60A5FA',
    gradientEnabled: true,
    gradientColor2: '#38BDF8',
    strokeColor: '#020617',
    strokeWidth: 6,
    bgColor: '#000000',
    bgOpacity: 0,
    shadow: true,
    glowEnabled: true,
    glowColor: '#3B82F6',
  },
  {
    id: '3d_yellow',
    label: '3D YELLOW',
    fontFamily: 'Impact',
    color: '#FDE047',
    strokeColor: '#111827',
    strokeWidth: 8,
    bgColor: '#000000',
    bgOpacity: 0,
    shadow: true,
    extrude3d: true,
  },
  {
    id: 'clean_pill',
    label: 'CLEAN PILL',
    fontFamily: 'Inter',
    color: '#0F172A',
    strokeColor: '#FFFFFF',
    strokeWidth: 0,
    bgColor: '#FFFFFF',
    bgOpacity: 0.96,
    shadow: true,
  },
];

export interface EffectPresetCard {
  id: string;
  name: string;
  lut: 'none' | 'cinematic_blue' | 'high_contrast' | 'neon_glow' | 'extrude_3d' | 'duotone_cobalt' | 'teal_blue';
  accent: string;
  grad: string;
}

export const EFFECT_PRESETS: EffectPresetCard[] = [
  { id: 'cinematic_pop', name: 'Cinematic Pop', lut: 'cinematic_blue', accent: '#3B82F6', grad: 'from-slate-900 via-blue-950 to-sky-700' },
  { id: 'high_contrast', name: 'High Contrast', lut: 'high_contrast', accent: '#E2E8F0', grad: 'from-zinc-950 via-zinc-800 to-zinc-600' },
  { id: 'neon_glow', name: 'Neon Glow', lut: 'neon_glow', accent: '#38BDF8', grad: 'from-indigo-950 via-blue-900 to-cyan-600' },
  { id: '3d_extrude', name: '3D Extrude', lut: 'extrude_3d', accent: '#60A5FA', grad: 'from-slate-950 via-slate-800 to-blue-800' },
  { id: 'duotone_cobalt', name: 'Duotone Cobalt', lut: 'duotone_cobalt', accent: '#2563EB', grad: 'from-blue-950 via-blue-700 to-indigo-500' },
  { id: 'teal_blue', name: 'Teal & Blue', lut: 'teal_blue', accent: '#06B6D4', grad: 'from-teal-950 via-cyan-800 to-blue-700' },
];

export interface ThumbnailTemplateMeta {
  id: string;
  name: string;
  category: string;
  bgMode: BgStyleMode;
  bgColor: string;
  bgColor2: string;
  accent: string;
  previewHeadline: string;
  previewTag: string;
  layers: ThumbLayer[];
}

export const buildTemplatePreviewSvg = (t: ThumbnailTemplateMeta): string => {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 180'>
    <defs>
      <linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>
        <stop offset='0%' stop-color='${t.bgColor}'/>
        <stop offset='100%' stop-color='${t.bgColor2}'/>
      </linearGradient>
    </defs>
    <rect width='320' height='180' fill='url(#g)'/>
    <circle cx='252' cy='98' r='44' fill='${t.accent}' opacity='0.26'/>
    <circle cx='252' cy='72' r='22' fill='#E2E8F0' opacity='0.9'/>
    <path d='M212 180 C212 132 292 132 292 180 Z' fill='#CBD5E1' opacity='0.88'/>
    <rect x='16' y='24' rx='10' width='112' height='22' fill='${t.accent}'/>
    <text x='72' y='39' text-anchor='middle' font-family='Arial Black, sans-serif' font-size='10' font-weight='900' fill='#FFFFFF'>${esc(t.previewTag)}</text>
    <text x='18' y='92' font-family='Impact, sans-serif' font-size='26' font-weight='900' fill='#FFFFFF' stroke='#000000' stroke-width='2'>${esc(t.previewHeadline)}</text>
    <rect x='18' y='112' width='90' height='6' rx='3' fill='${t.accent}' opacity='0.9'/>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

export const THUMBNAIL_TEMPLATES: ThumbnailTemplateMeta[] = [
  {
    id: 'i_quit_my_job',
    name: 'I Quit My Job (Viral)',
    category: 'Creator Hook',
    bgMode: 'gradient',
    bgColor: '#090D16',
    bgColor2: '#1E3A8A',
    accent: '#3B82F6',
    previewHeadline: 'I QUIT MY JOB',
    previewTag: 'TECH REVIEW',
    layers: [
      { id: 't1', kind: 'text', name: 'Headline Top', text: 'I QUIT', xPct: 30, yPct: 38, fontSize: 124, fontFamily: 'Anton', color: '#FFFFFF', strokeColor: '#000000', strokeWidth: 12, bgColor: '#000000', bgOpacity: 0, rotateDeg: -2, uppercase: true, shadow: true, opacity: 1 },
      { id: 't2', kind: 'text', name: 'Headline Bottom', text: 'MY JOB', xPct: 30, yPct: 62, fontSize: 118, fontFamily: 'Anton', color: '#FACC15', strokeColor: '#000000', strokeWidth: 12, bgColor: '#000000', bgOpacity: 0, rotateDeg: -2, uppercase: true, shadow: true, opacity: 1 },
      { id: 'b1', kind: 'badge', name: 'Pointer Arrow', text: '➜', xPct: 54, yPct: 52, fontSize: 92, color: '#3B82F6', bgColor: '#3B82F6', shape: 'curved_arrow', rotateDeg: -14, glowEnabled: true, glowColor: '#38BDF8', glowRadius: 16, opacity: 1 },
    ],
  },
  {
    id: 'top5_ai_tools',
    name: 'TOP 5 Free AI Tools',
    category: 'Tech & AI',
    bgMode: 'gradient',
    bgColor: '#0F172A',
    bgColor2: '#1D4ED8',
    accent: '#38BDF8',
    previewHeadline: 'TOP 5 TOOLS',
    previewTag: 'FREE IN 2026',
    layers: [
      { id: 't1', kind: 'text', name: 'Main Title', text: 'TOP 5\nFREE TOOLS', xPct: 30, yPct: 48, fontSize: 94, fontFamily: 'Anton', color: '#FACC15', strokeColor: '#000000', strokeWidth: 10, bgColor: '#000000', bgOpacity: 0, rotateDeg: -2, uppercase: true, shadow: true, opacity: 1 },
      { id: 'b1', kind: 'badge', name: 'Badge', text: '2026 GUIDE', xPct: 26, yPct: 18, fontSize: 34, color: '#FFFFFF', bgColor: '#2563EB', shape: 'pill', rotateDeg: -2, opacity: 1 },
      { id: 'b2', kind: 'badge', name: 'Pointer', text: '➜', xPct: 56, yPct: 44, fontSize: 88, color: '#38BDF8', bgColor: '#38BDF8', shape: 'arrow', rotateDeg: -10, opacity: 1 },
    ],
  },
  {
    id: 'the_truth_tech',
    name: 'The Truth Review',
    category: 'Tech & AI',
    bgMode: 'gradient',
    bgColor: '#070B14',
    bgColor2: '#0E7490',
    accent: '#2563EB',
    previewHeadline: 'THE TRUTH.',
    previewTag: 'HONEST TEST',
    layers: [
      { id: 't1', kind: 'text', name: 'Headline', text: 'THE\nTRUTH.', xPct: 28, yPct: 48, fontSize: 122, fontFamily: 'Montserrat', color: '#FFFFFF', strokeColor: '#000000', strokeWidth: 10, bgColor: '#000000', bgOpacity: 0, rotateDeg: -3, uppercase: true, shadow: true, glowEnabled: true, glowColor: '#3B82F6', opacity: 1 },
      { id: 'b1', kind: 'badge', name: 'Tag', text: 'UNBOXING', xPct: 24, yPct: 20, fontSize: 30, color: '#FFFFFF', bgColor: '#2563EB', shape: 'pill', rotateDeg: 0, opacity: 1 },
    ],
  },
  {
    id: 'why_i_left_tech',
    name: 'Why I Left Tech',
    category: 'Creator Hook',
    bgMode: 'gradient',
    bgColor: '#0B1120',
    bgColor2: '#1E293B',
    accent: '#FACC15',
    previewHeadline: 'WHY I LEFT',
    previewTag: 'STORYTIME',
    layers: [
      { id: 't1', kind: 'text', name: 'Line 1', text: 'WHY', xPct: 24, yPct: 30, fontSize: 112, fontFamily: 'Plus Jakarta Sans', color: '#FACC15', strokeColor: '#000000', strokeWidth: 8, bgColor: '#000000', bgOpacity: 0, rotateDeg: 0, uppercase: true, shadow: true, opacity: 1 },
      { id: 't2', kind: 'text', name: 'Line 2', text: 'I LEFT\nTECH.', xPct: 28, yPct: 60, fontSize: 102, fontFamily: 'Plus Jakarta Sans', color: '#FFFFFF', strokeColor: '#000000', strokeWidth: 8, bgColor: '#000000', bgOpacity: 0, rotateDeg: 0, uppercase: true, shadow: true, opacity: 1 },
    ],
  },
  {
    id: 'podcast_spotlight',
    name: 'Podcast Spotlight',
    category: 'Podcast',
    bgMode: 'gradient',
    bgColor: '#090D16',
    bgColor2: '#1E3A8A',
    accent: '#3B82F6',
    previewHeadline: 'AI CHANGED IT',
    previewTag: 'EP. 42',
    layers: [
      { id: 't1', kind: 'text', name: 'Topic', text: 'AI CHANGED\nEVERYTHING!', xPct: 50, yPct: 74, fontSize: 78, fontFamily: 'Impact', color: '#FFFFFF', strokeColor: '#000000', strokeWidth: 9, bgColor: '#2563EB', bgOpacity: 0.94, rotateDeg: 0, uppercase: true, shadow: true, opacity: 1 },
      { id: 'b1', kind: 'badge', name: 'Episode', text: 'EP. 42', xPct: 18, yPct: 18, fontSize: 34, color: '#FFFFFF', bgColor: '#2563EB', shape: 'pill', rotateDeg: 0, opacity: 1 },
    ],
  },
  {
    id: 'before_after_split',
    name: 'Before / After Split',
    category: 'Comparison',
    bgMode: 'gradient',
    bgColor: '#0F172A',
    bgColor2: '#1E293B',
    accent: '#22C55E',
    previewHeadline: 'VS RESULT',
    previewTag: 'COMPARE',
    layers: [
      { id: 'b1', kind: 'badge', name: 'Before', text: 'BEFORE', xPct: 24, yPct: 20, fontSize: 40, color: '#FFFFFF', bgColor: '#EF4444', shape: 'pill', rotateDeg: 0, opacity: 1 },
      { id: 'b2', kind: 'badge', name: 'After', text: 'AFTER', xPct: 76, yPct: 20, fontSize: 40, color: '#052E16', bgColor: '#22C55E', shape: 'pill', rotateDeg: 0, opacity: 1 },
      { id: 'b3', kind: 'badge', name: 'VS', text: 'VS', xPct: 50, yPct: 50, fontSize: 54, color: '#FFFFFF', bgColor: '#2563EB', shape: 'pill', rotateDeg: 0, opacity: 1 },
    ],
  },
  {
    id: 'manage_money',
    name: 'Finance / How-To',
    category: 'Education',
    bgMode: 'gradient',
    bgColor: '#042F2E',
    bgColor2: '#0F172A',
    accent: '#22C55E',
    previewHeadline: 'MONEY RULES',
    previewTag: 'HOW TO',
    layers: [
      { id: 't1', kind: 'text', name: 'Lead', text: 'HOW TO MANAGE', xPct: 34, yPct: 30, fontSize: 58, fontFamily: 'Montserrat', color: '#FFFFFF', strokeColor: '#000000', strokeWidth: 6, bgColor: '#000000', bgOpacity: 0, rotateDeg: 0, uppercase: true, shadow: true, opacity: 1 },
      { id: 't2', kind: 'text', name: 'Big Word', text: 'MONEY', xPct: 34, yPct: 54, fontSize: 120, fontFamily: 'Anton', color: '#22C55E', strokeColor: '#000000', strokeWidth: 10, bgColor: '#000000', bgOpacity: 0, rotateDeg: 0, uppercase: true, shadow: true, opacity: 1 },
      { id: 'b1', kind: 'badge', name: 'Badge', text: '7 RULES', xPct: 26, yPct: 80, fontSize: 34, color: '#052E16', bgColor: '#FACC15', shape: 'pill', rotateDeg: 0, opacity: 1 },
    ],
  },
  {
    id: 'gaming_neon_highlight',
    name: 'Neon Gaming Win',
    category: 'Gaming',
    bgMode: 'gradient',
    bgColor: '#090D16',
    bgColor2: '#1E3A8A',
    accent: '#38BDF8',
    previewHeadline: 'CLUTCH 99%',
    previewTag: 'PRO PLAY',
    layers: [
      { id: 't1', kind: 'text', name: 'Victory', text: 'INSANE\nCLUTCH!', xPct: 32, yPct: 48, fontSize: 104, fontFamily: 'Anton', color: '#38BDF8', strokeColor: '#000000', strokeWidth: 10, bgColor: '#000000', bgOpacity: 0, rotateDeg: -4, uppercase: true, shadow: true, glowEnabled: true, glowColor: '#2563EB', opacity: 1 },
      { id: 'b1', kind: 'badge', name: 'Rank Badge', text: 'NO. 1', xPct: 22, yPct: 18, fontSize: 34, color: '#FFFFFF', bgColor: '#2563EB', shape: 'pill', rotateDeg: 0, opacity: 1 },
    ],
  },
];

export const ELEMENT_CATEGORIES = ['All', 'Shapes', 'Arrows', 'Badges', 'Frames'] as const;

export interface ElementPresetItem {
  id: string;
  label: string;
  category: (typeof ELEMENT_CATEGORIES)[number];
  text: string;
  color: string;
  bgColor: string;
  shape: ThumbBadgeLayer['shape'];
}

export const ELEMENT_ITEMS: ElementPresetItem[] = [
  // Basic Shapes
  { id: 'el_circle', label: 'Circle', category: 'Shapes', text: '', color: '#FFFFFF', bgColor: '#2563EB', shape: 'circle' },
  { id: 'el_rounded', label: 'Rounded Rect', category: 'Shapes', text: '', color: '#FFFFFF', bgColor: '#3B82F6', shape: 'rounded' },
  { id: 'el_rect', label: 'Square', category: 'Shapes', text: '', color: '#FFFFFF', bgColor: '#1D4ED8', shape: 'rect' },
  { id: 'el_tri', label: 'Triangle', category: 'Shapes', text: '', color: '#FFFFFF', bgColor: '#38BDF8', shape: 'triangle' },
  { id: 'el_star', label: 'Star', category: 'Shapes', text: '', color: '#FACC15', bgColor: '#FACC15', shape: 'star' },
  { id: 'el_hex', label: 'Hexagon', category: 'Shapes', text: '', color: '#FFFFFF', bgColor: '#0EA5E9', shape: 'hexagon' },

  // Arrows & Pointers
  { id: 'el_arr_curved_blue', label: 'Curved Blue', category: 'Arrows', text: '➜', color: '#3B82F6', bgColor: '#3B82F6', shape: 'curved_arrow' },
  { id: 'el_arr_curved_gold', label: 'Curved Gold', category: 'Arrows', text: '➜', color: '#FACC15', bgColor: '#FACC15', shape: 'curved_arrow' },
  { id: 'el_arr_bold_white', label: 'Sharp Arrow', category: 'Arrows', text: '➜', color: '#FFFFFF', bgColor: '#FFFFFF', shape: 'arrow' },
  { id: 'el_arr_bold_cyan', label: 'Neon Cyan', category: 'Arrows', text: '➔', color: '#38BDF8', bgColor: '#38BDF8', shape: 'arrow' },

  // Callout Badges
  { id: 'el_new', label: 'NEW', category: 'Badges', text: 'NEW', color: '#FFFFFF', bgColor: '#2563EB', shape: 'pill' },
  { id: 'el_vs', label: 'VS', category: 'Badges', text: 'VS', color: '#FACC15', bgColor: '#1E293B', shape: 'pill' },
  { id: 'el_2026', label: '2026', category: 'Badges', text: '2026', color: '#FFFFFF', bgColor: '#0F172A', shape: 'rounded' },
  { id: 'el_top5', label: 'TOP 5', category: 'Badges', text: 'TOP 5', color: '#FACC15', bgColor: '#1E3A8A', shape: 'pill' },
  { id: 'el_100', label: '100%', category: 'Badges', text: '100%', color: '#FFFFFF', bgColor: '#2563EB', shape: 'pill' },
  { id: 'el_free', label: 'FREE', category: 'Badges', text: 'FREE', color: '#FFFFFF', bgColor: '#0EA5E9', shape: 'pill' },

  // Effects & Frames
  { id: 'el_ring', label: 'Focus Ring', category: 'Frames', text: '', color: '#38BDF8', bgColor: '#38BDF8', shape: 'ring' },
  { id: 'el_border', label: 'Tech Frame', category: 'Frames', text: '', color: '#3B82F6', bgColor: '#3B82F6', shape: 'border' },
  { id: 'el_bolt', label: 'Lightning', category: 'Frames', text: '⚡', color: '#FACC15', bgColor: '#000000', shape: 'sticker' },
  { id: 'el_fire', label: 'Fire Pop', category: 'Frames', text: '🔥', color: '#FFFFFF', bgColor: '#000000', shape: 'sticker' },
  { id: 'el_shock', label: 'Shocked', category: 'Frames', text: '😱', color: '#FFFFFF', bgColor: '#000000', shape: 'sticker' },
  { id: 'el_heart', label: 'Heart', category: 'Frames', text: '', color: '#3B82F6', bgColor: '#3B82F6', shape: 'heart' },
];

export const STUDIO_GRADIENT_PRESETS: Array<{ name: string; c1: string; c2: string; angle: number }> = [
  { name: 'Obsidian Blue', c1: '#090D16', c2: '#1E3A8A', angle: 135 },
  { name: 'Electric Cobalt', c1: '#0F172A', c2: '#2563EB', angle: 120 },
  { name: 'Cyber Cyan', c1: '#020617', c2: '#0E7490', angle: 145 },
  { name: 'Midnight Steel', c1: '#0B0C10', c2: '#334155', angle: 135 },
  { name: 'Indigo Depth', c1: '#1E1B4B', c2: '#1D4ED8', angle: 135 },
  { name: 'Emerald Studio', c1: '#022C22', c2: '#0F172A', angle: 135 },
];

export const AI_COLOR_PALETTES = [
  { name: 'Electric Creator', bg1: '#090D16', bg2: '#1E3A8A', text: '#FFFFFF', accent: '#3B82F6' },
  { name: 'Viral Gold Contrast', bg1: '#0F172A', bg2: '#1E293B', text: '#FACC15', accent: '#2563EB' },
  { name: 'Cyber Cyan', bg1: '#020617', bg2: '#0C4A6E', text: '#38BDF8', accent: '#0EA5E9' },
  { name: 'Monochrome Punch', bg1: '#09090B', bg2: '#27272A', text: '#FFFFFF', accent: '#60A5FA' },
];

export const STOCK_BACKDROPS = [
  { id: 'stk_studio', label: 'Dark Creator Studio', c1: '#0B1120', c2: '#1E3A8A', texture: 'bokeh' as TexturePresetId },
  { id: 'stk_techgrid', label: 'Cyber Tech Grid', c1: '#050810', c2: '#0F172A', texture: 'grid' as TexturePresetId },
  { id: 'stk_grunge', label: 'Moody Concrete', c1: '#111827', c2: '#1F2937', texture: 'grunge' as TexturePresetId },
  { id: 'stk_ocean', label: 'Deep Cobalt Desk', c1: '#020617', c2: '#1D4ED8', texture: 'noise' as TexturePresetId },
  { id: 'stk_teal', label: 'Teal Rim Light', c1: '#042F2E', c2: '#0F172A', texture: 'bokeh' as TexturePresetId },
  { id: 'stk_clean', label: 'Matte Obsidian', c1: '#090A0E', c2: '#181A22', texture: 'none' as TexturePresetId },
];
