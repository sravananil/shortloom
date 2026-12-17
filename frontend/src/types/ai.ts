export interface AIModelOption {
  id: string;
  label: string;
  provider: string;
  rpm: number;
  tpm: string;
  rpd: string;
  tier: string;
  description: string;
}

export interface TrendExample {
  title: string;
  url?: string;
  views?: number;
  likes?: number;
  author?: string;
}

export interface TrendInsights {
  platform: string;
  category: string;
  query: string;
  source: string;
  actor?: string | null;
  top_hooks: string[];
  trending_hashtags: string[];
  examples?: TrendExample[];
  cached?: boolean;
  updated_at?: number;
}

export interface ReferenceStyle {
  platform: string;
  url: string;
  source: string;
  actor?: string | null;
  title: string;
  caption_preview?: string;
  hashtags: string[];
  author?: string;
  views?: number;
  likes?: number;
  style_summary?: string;
  cached?: boolean;
  updated_at?: number;
}

export interface VideoClip {
  id?: string;
  url: string;
  filename: string;
  base_filename?: string;
  srtUrl?: string;
  thumbnail_url?: string;
  duration?: number;
  score?: number;
  aspect_ratio?: string;
  quality?: string;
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
}

export const TONE_OPTIONS = [
  { value: 'viral', label: 'Viral & High-CTR' },
  { value: 'educational', label: 'Educational / Clear' },
  { value: 'storytelling', label: 'Storytelling' },
  { value: 'funny', label: 'Witty / Comedy' },
  { value: 'inspirational', label: 'Motivational' },
];

export const DEFAULT_AI_MODELS: AIModelOption[] = [
  {
    id: 'auto',
    label: 'Auto Quota Cascade (Recommended)',
    provider: 'gemini',
    rpm: 30,
    tpm: '250K',
    rpd: '15,400+',
    tier: 'Free Cascade',
    description: 'Uses 3.5 Flash Lite -> 3.1 Flash Lite -> Gemma 4 31B -> 26B on limit.',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    provider: 'gemini',
    rpm: 15,
    tpm: '250K',
    rpd: '500',
    tier: 'Free Fast',
    description: 'Best speed + JSON reliability.',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite',
    provider: 'gemini',
    rpm: 15,
    tpm: '250K',
    rpd: '500',
    tier: 'Free Fast',
    description: 'Fast high-quota backup.',
  },
  {
    id: 'gemma-4-31b-it',
    label: 'Gemma 4 31B',
    provider: 'gemma',
    rpm: 30,
    tpm: '16K',
    rpd: '14.4K',
    tier: 'Free Bulk',
    description: 'Massive daily limit, slower reasoning.',
  },
  {
    id: 'gemma-4-26b-a4b-it',
    label: 'Gemma 4 26B',
    provider: 'gemma',
    rpm: 30,
    tpm: '16K',
    rpd: '14.4K',
    tier: 'Free Bulk',
    description: 'Massive daily limit MoE.',
  },
  {
    id: 'gemini-3-flash-preview',
    label: 'Gemini 3 Flash',
    provider: 'gemini',
    rpm: 5,
    tpm: '250K',
    rpd: '20',
    tier: 'Free Low-Cap',
    description: 'Flagship quality, strict 20 RPD cap.',
  },
  {
    id: 'gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash Lite',
    provider: 'gemini',
    rpm: 10,
    tpm: '250K',
    rpd: '20',
    tier: 'Free Low-Cap',
    description: 'Legacy fallback, 20 RPD cap.',
  },
];

export const formatModelQuotaOption = (m: AIModelOption): string =>
  `${m.label} — ${m.tier} (${m.rpm} RPM | ${m.tpm} TPM | ${m.rpd} RPD)`;
