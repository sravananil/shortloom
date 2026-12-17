import {
  BgStyleMode,
  TexturePresetId,
  ThumbDrawStroke,
  ThumbLayer,
  ThumbTextLayer,
} from '../types/thumbnailTemplates';

export interface AdjustSettings {
  brightness: number;
  exposure: number;
  contrast: number;
  saturation: number;
  vibrance: number;
  temperature: number;
  tint: number;
  hue: number;
  highlights: number;
  shadows: number;
  sharpen: number;
  blur: number;
  grain: number;
  vignette: number;
  bloom: number;
}

export const DEFAULT_ADJUST: AdjustSettings = {
  brightness: 0,
  exposure: 0,
  contrast: 0,
  saturation: 0,
  vibrance: 0,
  temperature: 0,
  tint: 0,
  hue: 0,
  highlights: 0,
  shadows: 0,
  sharpen: 0,
  blur: 0,
  grain: 0,
  vignette: 18,
  bloom: 0,
};

export type FilterEffectType =
  | 'none'
  | 'hdr'
  | 'bokeh'
  | 'reflect'
  | 'dispersion'
  | 'glitch'
  | 'colorize';

export type LutPresetId =
  | 'none'
  | 'cinematic_blue'
  | 'high_contrast'
  | 'neon_glow'
  | 'extrude_3d'
  | 'duotone_cobalt'
  | 'teal_blue';

export interface LayerGroupMeta {
  id: string;
  name: string;
  collapsed?: boolean;
}

export interface PageState {
  id: string;
  title: string;
  canvasW: number;
  canvasH: number;
  bgMode: BgStyleMode;
  bgColor: string;
  bgColor2: string;
  bgGradientAngle: number;
  bgTexture: TexturePresetId;
  bgBlurPx: number;
  bgPhoto: {
    src: string | null;
    xPct: number;
    yPct: number;
    scale: number;
    rotateDeg: number;
    opacity: number;
    flipH: boolean;
    flipV: boolean;
    locked: boolean;
    hidden?: boolean;
  };
  layers: ThumbLayer[];
  groups: LayerGroupMeta[];
  strokes: ThumbDrawStroke[];
  adjust: AdjustSettings;
  filterEffect: FilterEffectType;
  lutPreset: LutPresetId;
  effectIntensity: number;
  glitchPreset: 'GL1' | 'GL2' | 'GL3' | 'GL4';
  colorizeColors: [string, string, string];
  notes: string;
}

export interface LayerBounds {
  id: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
  rotateDeg: number;
}

export interface RenderOptions {
  loadHtmlImage: (src: string | null) => HTMLImageElement | null;
  compareHold?: boolean;
  selectedId?: string | null;
  showGrid?: boolean;
  showSafeZones?: boolean;
  showDurationOverlay?: boolean;
  snapCenterX?: boolean;
  snapCenterY?: boolean;
  objMaskCanvas?: HTMLCanvasElement | null;
  showObjMask?: boolean;
  isExport?: boolean;
  transparentExport?: boolean;
}

function drawPolygon(
  ctx: CanvasRenderingContext2D,
  sides: number,
  radius: number,
  rotationOffset = -Math.PI / 2
) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rotationOffset + (i * Math.PI * 2) / sides;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawStarPath(ctx: CanvasRenderingContext2D, outerR: number, innerR: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const ang = (Math.PI / 5) * i - Math.PI / 2;
    const px = Math.cos(ang) * r;
    const py = Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawTextureOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  texture: TexturePresetId
) {
  if (texture === 'none') return;
  ctx.save();
  if (texture === 'bokeh') {
    const spots: Array<[number, number, number, string]> = [
      [0.14, 0.22, 0.11, 'rgba(59,130,246,0.22)'],
      [0.82, 0.18, 0.15, 'rgba(56,189,248,0.18)'],
      [0.72, 0.78, 0.13, 'rgba(37,99,235,0.24)'],
      [0.26, 0.82, 0.09, 'rgba(96,165,250,0.16)'],
      [0.52, 0.45, 0.18, 'rgba(30,64,175,0.14)'],
    ];
    spots.forEach(([px, py, pr, col]) => {
      const rx = px * w;
      const ry = py * h;
      const rad = pr * Math.min(w, h);
      const rg = ctx.createRadialGradient(rx, ry, 0, rx, ry, rad);
      rg.addColorStop(0, col);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(rx, ry, rad, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (texture === 'grid') {
    ctx.strokeStyle = 'rgba(56,189,248,0.11)';
    ctx.lineWidth = 1.5;
    const step = Math.max(36, Math.round(w / 24));
    for (let x = 0; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  } else if (texture === 'grunge') {
    for (let i = 0; i < 42; i++) {
      const rx = ((i * 197) % 100) * 0.01 * w;
      const ry = ((i * 313) % 100) * 0.01 * h;
      const rr = ((i % 7) + 3) * 14;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.arc(rx, ry, rr, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (texture === 'noise') {
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    for (let i = 0; i < 260; i++) {
      const x = ((i * 7919) % 1000) * 0.001 * w;
      const y = ((i * 104729) % 1000) * 0.001 * h;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  ctx.restore();
}

function applyTextTransform(txt: string, l: ThumbTextLayer): string {
  const mode = l.textTransform ?? (l.uppercase ? 'uppercase' : 'none');
  if (mode === 'uppercase') return txt.toUpperCase();
  if (mode === 'lowercase') return txt.toLowerCase();
  if (mode === 'capitalize') {
    return txt.replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return txt;
}

export function renderThumbnailComposition(
  ctx: CanvasRenderingContext2D,
  page: PageState,
  opts: RenderOptions
): LayerBounds[] {
  const w = page.canvasW;
  const h = page.canvasH;
  const computedBounds: LayerBounds[] = [];
  ctx.clearRect(0, 0, w, h);

  const adj = opts.compareHold ? DEFAULT_ADJUST : page.adjust;
  const lutFactor = Math.max(0.1, (page.effectIntensity ?? 85) / 100);
  const brightPct = Math.max(
    20,
    100 +
      adj.brightness +
      adj.exposure * 0.6 +
      (page.lutPreset === 'high_contrast' ? 6 * lutFactor : 0)
  );
  const contPct = Math.max(
    20,
    100 +
      adj.contrast +
      (page.filterEffect === 'hdr' ? 28 : 0) +
      (page.lutPreset === 'high_contrast' ? 35 * lutFactor : 0) +
      (page.lutPreset === 'cinematic_blue' ? 16 * lutFactor : 0)
  );
  const satPct = Math.max(
    0,
    100 +
      adj.saturation +
      adj.vibrance * 0.7 +
      (page.lutPreset === 'neon_glow' ? 28 * lutFactor : 0) +
      (page.lutPreset === 'high_contrast' ? -15 * lutFactor : 0)
  );
  const blurPx =
    page.filterEffect === 'bokeh' || page.bgMode === 'blur'
      ? Math.max(10, page.bgBlurPx || adj.blur)
      : Math.max(0, adj.blur * 0.4);
  const filterCss = `brightness(${brightPct}%) contrast(${contPct}%) saturate(${satPct}%) hue-rotate(${
    adj.hue + adj.tint * 0.6
  }deg) sepia(${Math.max(0, adj.temperature * 0.4)}%) ${
    blurPx > 0.2 ? `blur(${blurPx.toFixed(1)}px)` : ''
  }`;

  // 1. Canvas / Background Fill (skip only if transparentExport or explicit transparent mode)
  if (opts.transparentExport || page.bgMode === 'transparent') {
    if (!opts.isExport) {
      // Dark checkerboard backdrop indicator for transparency
      const sq = 24;
      for (let y = 0; y < h; y += sq) {
        for (let x = 0; x < w; x += sq) {
          ctx.fillStyle = ((x / sq + y / sq) | 0) % 2 === 0 ? '#12151E' : '#181C28';
          ctx.fillRect(x, y, sq, sq);
        }
      }
    }
  } else if (page.bgMode === 'solid') {
    ctx.fillStyle = page.bgColor;
    ctx.fillRect(0, 0, w, h);
  } else {
    const rad = ((page.bgGradientAngle ?? 135) * Math.PI) / 180;
    const dx = Math.cos(rad) * (w / 2);
    const dy = Math.sin(rad) * (h / 2);
    const g = ctx.createLinearGradient(w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy);
    g.addColorStop(0, page.bgColor);
    g.addColorStop(1, page.bgColor2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  // 2. Transformable Background Photo
  const bgImg = opts.loadHtmlImage(page.bgPhoto.src);
  if (bgImg && !page.bgPhoto.hidden && (page.bgMode === 'photo' || page.bgMode === 'blur')) {
    const coverScale = Math.max(w / bgImg.width, h / bgImg.height) * page.bgPhoto.scale;
    const dw = bgImg.width * coverScale;
    const dh = bgImg.height * coverScale;
    const bx = (page.bgPhoto.xPct / 100) * w;
    const by = (page.bgPhoto.yPct / 100) * h;

    ctx.save();
    ctx.filter = filterCss;
    ctx.globalAlpha = page.bgPhoto.opacity;
    ctx.translate(bx, by);
    ctx.rotate((page.bgPhoto.rotateDeg * Math.PI) / 180);
    ctx.scale(page.bgPhoto.flipH ? -1 : 1, page.bgPhoto.flipV ? -1 : 1);
    if (page.filterEffect === 'reflect') {
      ctx.drawImage(bgImg, -dw / 2, -dh / 2, dw / 2, dh);
      ctx.scale(-1, 1);
      ctx.drawImage(bgImg, -dw / 2, -dh / 2, dw / 2, dh);
    } else {
      ctx.drawImage(bgImg, -dw / 2, -dh / 2, dw, dh);
    }
    ctx.restore();

    computedBounds.push({
      id: 'bg_photo',
      cx: bx,
      cy: by,
      w: dw,
      h: dh,
      rotateDeg: page.bgPhoto.rotateDeg,
    });
  }

  // Background Textures & Film Grain
  if (!opts.transparentExport) {
    drawTextureOverlay(ctx, w, h, page.bgTexture || 'none');
    if (adj.grain > 2) {
      drawTextureOverlay(ctx, w, h, 'noise');
    }
  }

  // LUT Overlays
  if (!opts.compareHold && !opts.transparentExport && page.lutPreset !== 'none') {
    ctx.save();
    if (page.lutPreset === 'duotone_cobalt') {
      ctx.globalCompositeOperation = 'color';
      ctx.globalAlpha = 0.55 * lutFactor;
      const dg = ctx.createLinearGradient(0, 0, w, h);
      dg.addColorStop(0, '#0F172A');
      dg.addColorStop(1, '#2563EB');
      ctx.fillStyle = dg;
      ctx.fillRect(0, 0, w, h);
    } else if (page.lutPreset === 'teal_blue' || page.lutPreset === 'cinematic_blue') {
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.18 * lutFactor;
      const tg = ctx.createLinearGradient(0, 0, w, h);
      tg.addColorStop(0, '#0EA5E9');
      tg.addColorStop(1, '#1E3A8A');
      ctx.fillStyle = tg;
      ctx.fillRect(0, 0, w, h);
    } else if (page.lutPreset === 'neon_glow') {
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.22 * lutFactor;
      const ng = ctx.createRadialGradient(w * 0.72, h * 0.45, 40, w * 0.72, h * 0.45, w * 0.65);
      ng.addColorStop(0, '#38BDF8');
      ng.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ng;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  // Vignette & Optional Colorize / Glitch
  if (adj.vignette > 1 && !opts.transparentExport) {
    const rad = ctx.createRadialGradient(w / 2, h / 2, w * 0.16, w / 2, h / 2, w * 0.78);
    rad.addColorStop(0, 'rgba(0,0,0,0)');
    rad.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, adj.vignette / 100)})`);
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  }

  if (!opts.compareHold && page.filterEffect === 'colorize') {
    ctx.save();
    ctx.globalCompositeOperation = 'color';
    const cg = ctx.createLinearGradient(0, 0, w, h);
    cg.addColorStop(0, page.colorizeColors[0]);
    cg.addColorStop(0.5, page.colorizeColors[1]);
    cg.addColorStop(1, page.colorizeColors[2]);
    ctx.fillStyle = cg;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  if (!opts.compareHold && page.filterEffect === 'glitch') {
    ctx.save();
    ctx.globalAlpha = 0.24;
    const stepY = page.glitchPreset === 'GL2' ? 14 : 22;
    for (let y = 0; y < h; y += stepY) {
      ctx.fillStyle = (y / stepY) % 2 === 0 ? 'rgba(56,189,248,0.28)' : 'rgba(37,99,235,0.22)';
      ctx.fillRect((y % 3) * 8 - 8, y, w, 4);
    }
    ctx.restore();
  }

  // 3. Foreground Multi-Layers
  page.layers.forEach((layer) => {
    if (layer.hidden) return;
    const cx = (layer.xPct / 100) * w;
    const cy = (layer.yPct / 100) * h;
    ctx.save();
    ctx.globalAlpha = layer.opacity ?? 1;
    if (layer.blendMode) ctx.globalCompositeOperation = layer.blendMode;
    ctx.translate(cx, cy);

    if (layer.kind === 'text') {
      ctx.rotate((layer.rotateDeg * Math.PI) / 180);
      const content = applyTextTransform(layer.text, layer) || 'TEXT';
      const lines = content.split('\n');
      const fontStyle = layer.italic ? 'italic ' : '';
      const weight = layer.fontWeight || '900';
      ctx.font = `${fontStyle}${weight} ${layer.fontSize}px "${layer.fontFamily}", Impact, sans-serif`;
      const letterSp = layer.letterSpacing ?? 0;
      if ('letterSpacing' in ctx) {
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${letterSp}px`;
      }
      ctx.textAlign = layer.align || 'center';
      ctx.textBaseline = 'middle';
      const lineH = layer.fontSize * (layer.lineHeight ?? 1.08);
      const maxW = Math.max(...lines.map((ln) => ctx.measureText(ln).width), 60);
      const totalH = lines.length * lineH;

      const padX = layer.bgOpacity > 0.04 ? layer.fontSize * 0.45 : 22;
      const padY = layer.bgOpacity > 0.04 ? layer.fontSize * 0.25 : 14;
      const bw = maxW + padX * 2;
      const bh = totalH + padY * 2;

      if (layer.bgOpacity > 0.04) {
        ctx.save();
        ctx.globalAlpha = (layer.opacity ?? 1) * layer.bgOpacity;
        ctx.fillStyle = layer.bgColor;
        ctx.beginPath();
        ctx.roundRect(-bw / 2, -bh / 2, bw, bh, Math.round(layer.fontSize * 0.24));
        ctx.fill();
        ctx.restore();
      }

      const shAng = ((layer.shadowAngle ?? 135) * Math.PI) / 180;
      const shDist = layer.shadowDistance ?? 10;
      if (layer.shadow) {
        ctx.shadowColor = layer.shadowColor || 'rgba(0,0,0,0.88)';
        ctx.shadowBlur = layer.shadowBlur ?? 18;
        ctx.shadowOffsetX = Math.cos(shAng) * shDist;
        ctx.shadowOffsetY = Math.sin(shAng) * shDist;
      }

      if (layer.glowEnabled) {
        ctx.shadowColor = layer.glowColor || '#3B82F6';
        ctx.shadowBlur = layer.glowRadius ?? 24;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      }

      const anchorX =
        layer.align === 'left' ? -maxW / 2 : layer.align === 'right' ? maxW / 2 : 0;

      // Curved Text Rendering (if curvePct !== 0)
      if (layer.curvePct && Math.abs(layer.curvePct) > 2 && lines.length === 1) {
        const str = lines[0];
        const curveRatio = layer.curvePct / 100;
        const arcR = Math.max(layer.fontSize * 1.6, 520 / Math.max(0.25, Math.abs(curveRatio)));
        const chars = str.split('');
        const widths = chars.map((c) => Math.max(12, ctx.measureText(c).width + letterSp));
        const totalArcLen = widths.reduce((a, b) => a + b, 0);
        const totalAngle = totalArcLen / arcR;
        let curAngle = -totalAngle / 2;

        chars.forEach((ch, idx) => {
          const cw = widths[idx];
          const midAngle = curAngle + cw / 2 / arcR;
          curAngle += cw / arcR;
          ctx.save();
          if (curveRatio > 0) {
            ctx.rotate(midAngle);
            ctx.translate(0, -arcR + arcR * 0.85);
          } else {
            ctx.rotate(-midAngle);
            ctx.translate(0, arcR - arcR * 0.85);
          }
          if (layer.strokeWidth > 0) {
            ctx.lineJoin = 'round';
            ctx.lineWidth = layer.strokeWidth;
            ctx.strokeStyle = layer.strokeColor;
            ctx.strokeText(ch, 0, 0);
          }
          ctx.fillStyle = layer.color;
          ctx.fillText(ch, 0, 0);
          ctx.restore();
        });
      } else {
        lines.forEach((ln, i) => {
          const ly = (i - (lines.length - 1) / 2) * lineH;

          // Optional 3D Extrude
          if (layer.extrude3d) {
            ctx.save();
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#0F172A';
            for (let d = 10; d >= 2; d -= 2) {
              ctx.fillText(ln, anchorX + d * 0.7, ly + d);
            }
            ctx.restore();
          }

          if (layer.strokeWidth > 0) {
            ctx.lineJoin = 'round';
            ctx.lineWidth = layer.strokeWidth;
            ctx.strokeStyle = layer.strokeColor;
            ctx.strokeText(ln, anchorX, ly);
          }

          if (layer.gradientEnabled) {
            const tg = ctx.createLinearGradient(0, ly - layer.fontSize / 2, 0, ly + layer.fontSize / 2);
            tg.addColorStop(0, layer.color);
            tg.addColorStop(1, layer.gradientColor2 || '#38BDF8');
            ctx.fillStyle = tg;
          } else {
            ctx.fillStyle = layer.color;
          }
          ctx.fillText(ln, anchorX, ly);

          if (layer.underline) {
            const lw = ctx.measureText(ln).width;
            const lx =
              layer.align === 'left'
                ? -maxW / 2
                : layer.align === 'right'
                ? maxW / 2 - lw
                : -lw / 2;
            ctx.fillRect(lx, ly + layer.fontSize * 0.45, lw, Math.max(4, Math.round(layer.fontSize * 0.06)));
          }
        });
      }

      computedBounds.push({ id: layer.id, cx, cy, w: bw, h: bh, rotateDeg: layer.rotateDeg });
    } else if (layer.kind === 'badge') {
      ctx.rotate((layer.rotateDeg * Math.PI) / 180);
      ctx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
      const sz = layer.fontSize;
      let bw = sz * 2.4;
      let bh = sz * 1.5;

      if (layer.shadow) {
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = layer.shadowBlur ?? 14;
        ctx.shadowOffsetY = 5;
      }
      if (layer.glowEnabled) {
        ctx.shadowColor = layer.glowColor || layer.bgColor || '#3B82F6';
        ctx.shadowBlur = layer.glowRadius ?? 20;
        ctx.shadowOffsetY = 0;
      }
      if (layer.lineStyle === 'dashed') {
        ctx.setLineDash([10, 6]);
      }

      const drawBorderIfSet = () => {
        if (layer.strokeWidth && layer.strokeWidth > 0) {
          ctx.lineWidth = layer.strokeWidth;
          ctx.strokeStyle = layer.strokeColor || '#FFFFFF';
          ctx.stroke();
        }
      };

      if (layer.shape === 'rect' || layer.shape === 'rounded') {
        bw = sz * 3.1;
        bh = sz * 1.85;
        const rad = layer.cornerRadius ?? (layer.shape === 'rounded' ? 18 : 4);
        ctx.fillStyle = layer.bgColor;
        ctx.beginPath();
        ctx.roundRect(-bw / 2, -bh / 2, bw, bh, rad);
        ctx.fill();
        drawBorderIfSet();
        if (layer.text) {
          ctx.shadowBlur = 0;
          ctx.font = `900 ${Math.round(sz * 0.72)}px Inter, Arial Black, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = layer.color;
          ctx.fillText(layer.text, 0, 1);
        }
      } else if (layer.shape === 'circle') {
        bw = sz * 2.4;
        bh = sz * 2.4;
        ctx.fillStyle = layer.bgColor;
        ctx.beginPath();
        ctx.arc(0, 0, sz * 1.15, 0, Math.PI * 2);
        ctx.fill();
        drawBorderIfSet();
      } else if (layer.shape === 'triangle') {
        bw = sz * 2.4;
        bh = sz * 2.2;
        ctx.fillStyle = layer.bgColor;
        drawPolygon(ctx, 3, sz * 1.25);
        ctx.fill();
        drawBorderIfSet();
      } else if (layer.shape === 'hexagon') {
        bw = sz * 2.4;
        bh = sz * 2.4;
        ctx.fillStyle = layer.bgColor;
        drawPolygon(ctx, 6, sz * 1.2);
        ctx.fill();
        drawBorderIfSet();
      } else if (layer.shape === 'star') {
        bw = sz * 2.4;
        bh = sz * 2.4;
        ctx.fillStyle = layer.bgColor;
        drawStarPath(ctx, sz * 1.15, sz * 0.5);
        ctx.fill();
        drawBorderIfSet();
      } else if (layer.shape === 'heart') {
        bw = sz * 2.4;
        bh = sz * 2.2;
        ctx.font = `${sz * 2}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = layer.bgColor;
        ctx.fillText('❤', 0, 0);
      } else if (layer.shape === 'ring') {
        bw = sz * 2.8;
        bh = sz * 2.8;
        ctx.strokeStyle = layer.bgColor;
        ctx.lineWidth = layer.strokeWidth || Math.max(8, Math.round(sz * 0.16));
        ctx.beginPath();
        ctx.arc(0, 0, sz * 1.3, 0, Math.PI * 2);
        ctx.stroke();
      } else if (layer.shape === 'border') {
        bw = sz * 4.4;
        bh = sz * 2.9;
        ctx.strokeStyle = layer.bgColor;
        ctx.lineWidth = layer.strokeWidth || Math.max(8, Math.round(sz * 0.14));
        ctx.beginPath();
        ctx.roundRect(-bw / 2, -bh / 2, bw, bh, layer.cornerRadius ?? 12);
        ctx.stroke();
      } else if (layer.shape === 'curved_arrow') {
        bw = sz * 3.2;
        bh = sz * 1.9;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = layer.color || '#3B82F6';
        ctx.lineWidth = Math.max(10, Math.round(sz * 0.19));
        ctx.beginPath();
        ctx.moveTo(-bw * 0.42, bh * 0.18);
        ctx.quadraticCurveTo(0, bh * 0.56, bw * 0.34, -bh * 0.24);
        ctx.stroke();

        // Arrowhead
        const hx = bw * 0.34;
        const hy = -bh * 0.24;
        const angle = -0.78;
        const headLen = sz * 0.55;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx - headLen * Math.cos(angle - 0.55), hy - headLen * Math.sin(angle - 0.55));
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx - headLen * Math.cos(angle + 0.55), hy - headLen * Math.sin(angle + 0.55));
        ctx.stroke();
      } else if (layer.shape === 'arrow' || layer.shape === 'sticker') {
        bw = sz * 1.5;
        bh = sz * 1.5;
        ctx.font = `900 ${sz}px Impact, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = layer.color;
        ctx.fillText(layer.text, 0, 0);
      } else {
        ctx.font = `900 ${sz}px Inter, Arial Black, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const tw = ctx.measureText(layer.text).width;
        bw = tw + sz * 1.15;
        bh = sz * 1.55;
        ctx.fillStyle = layer.bgColor;
        ctx.beginPath();
        ctx.roundRect(-bw / 2, -bh / 2, bw, bh, layer.cornerRadius ?? bh / 2);
        ctx.fill();
        drawBorderIfSet();
        ctx.shadowBlur = 0;
        ctx.fillStyle = layer.color;
        ctx.fillText(layer.text, 0, 2);
      }
      computedBounds.push({ id: layer.id, cx, cy, w: bw, h: bh, rotateDeg: layer.rotateDeg });
    } else if (layer.kind === 'image') {
      const lImg = opts.loadHtmlImage(layer.src);
      const targetW = (layer.scalePct / 100) * w;
      const targetH = lImg ? targetW * (lImg.height / Math.max(1, lImg.width)) : targetW;
      ctx.rotate((layer.rotateDeg * Math.PI) / 180);
      ctx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
      if (lImg) {
        ctx.save();
        const mask = layer.maskShape || 'none';
        if (mask !== 'none') {
          ctx.beginPath();
          if (mask === 'circle') ctx.arc(0, 0, Math.min(targetW, targetH) / 2, 0, Math.PI * 2);
          else if (mask === 'square') ctx.rect(-targetW / 2, -targetH / 2, targetW, targetH);
          else if (mask === 'triangle') drawPolygon(ctx, 3, Math.min(targetW, targetH) * 0.55);
          else if (mask === 'star') drawStarPath(ctx, Math.min(targetW, targetH) * 0.5, Math.min(targetW, targetH) * 0.24);
          else ctx.roundRect(-targetW / 2, -targetH / 2, targetW, targetH, 28);
          ctx.clip();
        }
        if (layer.glowEnabled) {
          ctx.shadowColor = layer.glowColor || '#38BDF8';
          ctx.shadowBlur = layer.glowRadius ?? 28;
        } else if (layer.shadow !== false) {
          ctx.shadowColor = 'rgba(0,0,0,0.55)';
          ctx.shadowBlur = layer.shadowBlur ?? 18;
        }
        ctx.drawImage(lImg, -targetW / 2, -targetH / 2, targetW, targetH);
        ctx.restore();
      }
      computedBounds.push({
        id: layer.id,
        cx,
        cy,
        w: targetW,
        h: targetH,
        rotateDeg: layer.rotateDeg,
      });
    }
    ctx.restore();
  });

  // 4. Freehand Drawing Strokes
  page.strokes.forEach((st) => {
    if (st.points.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = st.color;
    ctx.lineWidth = st.size;
    ctx.globalAlpha = st.opacity;
    if (st.softness > 0.05) {
      ctx.shadowColor = st.color;
      ctx.shadowBlur = st.size * st.softness;
    }
    ctx.beginPath();
    st.points.forEach((pt, idx) => {
      const px = (pt.xPct / 100) * w;
      const py = (pt.yPct / 100) * h;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  });

  if (opts.showObjMask && opts.objMaskCanvas) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.drawImage(opts.objMaskCanvas, 0, 0, w, h);
    ctx.restore();
  }

  // Interactive Editor Overlays (skip on export!)
  if (!opts.isExport) {
    // Rule of Thirds Grid
    if (opts.showGrid) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56,189,248,0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(w / 3, 0);
      ctx.lineTo(w / 3, h);
      ctx.moveTo((w * 2) / 3, 0);
      ctx.lineTo((w * 2) / 3, h);
      ctx.moveTo(0, h / 3);
      ctx.lineTo(w, h / 3);
      ctx.moveTo(0, (h * 2) / 3);
      ctx.lineTo(w, (h * 2) / 3);
      ctx.stroke();
      ctx.restore();
    }

    // Center Snap Guides
    if (opts.snapCenterX || opts.snapCenterY) {
      ctx.save();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      if (opts.snapCenterX) {
        ctx.beginPath();
        ctx.moveTo(w / 2, 0);
        ctx.lineTo(w / 2, h);
        ctx.stroke();
      }
      if (opts.snapCenterY) {
        ctx.beginPath();
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w, h / 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // YouTube Safe Zones & Duration Overlay
    if (opts.showSafeZones || opts.showDurationOverlay) {
      ctx.save();
      ctx.strokeStyle = 'rgba(59,130,246,0.38)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      if (w >= h) {
        if (opts.showSafeZones) {
          ctx.strokeRect(Math.round(w * 0.045), Math.round(h * 0.06), Math.round(w * 0.91), Math.round(h * 0.88));
        }
        if (opts.showDurationOverlay !== false) {
          ctx.setLineDash([]);
          ctx.fillStyle = 'rgba(8,10,16,0.82)';
          ctx.beginPath();
          ctx.roundRect(w - 134, h - 56, 114, 38, 8);
          ctx.fill();
          ctx.strokeStyle = 'rgba(59,130,246,0.45)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = '#F8FAFC';
          ctx.font = 'bold 21px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('08:42', w - 77, h - 36);
        }
      } else {
        ctx.strokeRect(24, h * 0.14, w - 120, h * 0.62);
      }
      ctx.restore();
    }

    // Electric Blue Selection Box + 8 Handles + Rotate Knob
    if (opts.selectedId) {
      const selBox = computedBounds.find((b) => b.id === opts.selectedId);
      if (selBox) {
        ctx.save();
        ctx.translate(selBox.cx, selBox.cy);
        ctx.rotate((selBox.rotateDeg * Math.PI) / 180);
        const hw = Math.min(w * 0.96, selBox.w) / 2;
        const hh = Math.min(h * 0.96, selBox.h) / 2;

        const lyr = page.layers.find((l) => l.id === opts.selectedId);
        const isCutout = lyr?.kind === 'image' && lyr.isSubjectCutout;
        if (isCutout) ctx.setLineDash([8, 6]);
        ctx.strokeStyle = '#3B82F6';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
        ctx.setLineDash([]);

        const handles: Array<[number, number]> = [
          [-hw, -hh],
          [0, -hh],
          [hw, -hh],
          [hw, 0],
          [hw, hh],
          [0, hh],
          [-hw, hh],
          [-hw, 0],
        ];
        handles.forEach(([hx, hy]) => {
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#2563EB';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(hx, hy, 7.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });

        // Rotation knob below box
        ctx.beginPath();
        ctx.moveTo(0, hh);
        ctx.lineTo(0, hh + 26);
        ctx.strokeStyle = '#3B82F6';
        ctx.stroke();
        ctx.fillStyle = '#2563EB';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, hh + 30, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  return computedBounds;
}

export interface StudioAnalyticsResult {
  score: number;
  contrastLabel: string;
  contrastPass: boolean;
  readabilityLabel: string;
  compositionAdvice: string;
  hookSuggestions: Array<{ text: string; ctr: number }>;
}

export function computeStudioAnalytics(page: PageState): StudioAnalyticsResult {
  const texts = page.layers.filter((l): l is ThumbTextLayer => l.kind === 'text' && !l.hidden);
  const images = page.layers.filter((l) => l.kind === 'image' && !l.hidden);
  const hasSubject = images.length > 0 || Boolean(page.bgPhoto.src);
  const wordCount = texts
    .map((t) => t.text.trim().split(/\s+/).filter(Boolean).length)
    .reduce((a, b) => a + b, 0);
  const avgFont =
    texts.length > 0
      ? texts.reduce((acc, t) => acc + t.fontSize, 0) / texts.length
      : 0;
  const hasStrongStroke = texts.some((t) => t.strokeWidth >= 6 || t.shadow || t.bgOpacity > 0.5);

  let score = 58;
  if (hasSubject) score += 12;
  if (texts.length > 0 && wordCount <= 6) score += 12;
  else if (texts.length > 0) score += 6;
  if (avgFont >= 78) score += 10;
  else if (avgFont >= 50) score += 5;
  if (hasStrongStroke) score += 6;
  score = Math.min(98, Math.max(42, score));

  const mainText = texts[0];
  let advice = 'Layout balanced! Subject and headline occupy opposite thirds.';
  if (!mainText) {
    advice = 'Add a bold 2–4 word hook headline on the left third for higher CTR.';
  } else if (wordCount > 6) {
    advice = 'Shorten headline to 3–5 punchy words so mobile viewers read it in 0.4s.';
  } else if (mainText.xPct > 42 && mainText.xPct < 58 && !images.length) {
    advice = 'Shift headline left (28%) and subject right (+8% X) for classic YouTube balance.';
  } else if (mainText.strokeWidth < 5 && !mainText.shadow) {
    advice = 'Enable 8px dark stroke or drop shadow to boost readability against background.';
  }

  return {
    score,
    contrastLabel: hasStrongStroke ? 'Pass (AAA)' : 'Boost Stroke',
    contrastPass: hasStrongStroke,
    readabilityLabel: wordCount <= 5 && avgFont >= 72 ? 'Excellent' : texts.length ? 'Good' : 'Needs Headline',
    compositionAdvice: advice,
    hookSuggestions: [
      { text: 'I QUIT MY JOB', ctr: 94 },
      { text: 'WHY I LEFT TECH.', ctr: 91 },
      { text: 'THE TRUTH ABOUT THIS', ctr: 89 },
    ],
  };
}
