import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, RotateCcw, Sparkles } from 'lucide-react';
import { CaptionStyleConfig, normalizeCaptionStyle } from '../types/captionPresets';

export interface PreviewWord {
  word: string;
  start: number;
  end: number;
}

export interface PreviewCue {
  id: string;
  start: number;
  end: number;
  text: string;
  words?: PreviewWord[];
  styleOverride?: Partial<CaptionStyleConfig>;
}

interface CaptionOverlayPreviewProps {
  cue: PreviewCue | null;
  cueIndex?: number;
  currentTime: number;
  styleConfig: CaptionStyleConfig;
  boxWidth: number;
  boxHeight: number;
  showSafeZones?: boolean;
  isPortrait?: boolean;
  miniPreview?: boolean;
  interactive?: boolean;
  isSelected?: boolean;
  onSelect?: () => void;
  onUpdateTransform?: (patch: Partial<CaptionStyleConfig>, commitHistory?: boolean) => void;
  onResetPosition?: () => void;
  onResetSize?: () => void;
  onApplyOverrideToAll?: () => void;
}

export function wrapCaptionPreviewLines(text: string, maxChars: number): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const limit = Math.max(12, Math.min(72, maxChars || 34));
  const lines: string[] = [];
  let cur: string[] = [];
  let curLen = 0;
  for (const w of words) {
    const add = w.length + (cur.length > 0 ? 1 : 0);
    if (cur.length > 0 && curLen + add > limit) {
      lines.push(cur.join(' '));
      cur = [w];
      curLen = w.length;
    } else {
      cur.push(w);
      curLen += add;
    }
  }
  if (cur.length > 0) lines.push(cur.join(' '));
  return lines;
}

function hexToRgba(hex: string, opacity: number): string {
  const clean = (hex || '#000000').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, opacity))})`;
}

function buildOutlineTextShadow(
  outlineWidth: number,
  outlineColor: string,
  shadowDepth: number,
  glowColor?: string,
  glowIntensity?: number,
  isGlitch?: boolean,
  secondaryColor?: string
): string | undefined {
  const parts: string[] = [];
  if (isGlitch) {
    const c1 = glowColor || '#00F5D4';
    const c2 = secondaryColor || '#FF2A85';
    parts.push(`-2px 0 0 ${c1}`, `2px 0 0 ${c2}`);
  }
  const ow = Math.min(6, Math.max(0, outlineWidth * 0.55));
  if (ow > 0.35) {
    const offsets = [
      [-ow, -ow],
      [ow, -ow],
      [-ow, ow],
      [ow, ow],
      [0, -ow],
      [0, ow],
      [-ow, 0],
      [ow, 0],
    ];
    for (const [ox, oy] of offsets) {
      parts.push(`${ox.toFixed(1)}px ${oy.toFixed(1)}px 0 ${outlineColor}`);
    }
  }
  if (shadowDepth > 0) {
    parts.push(
      `${shadowDepth}px ${shadowDepth}px ${Math.max(2, shadowDepth * 2)}px rgba(0,0,0,0.88)`
    );
  }
  if (glowColor && (glowIntensity || 0) > 0) {
    parts.push(`0 0 ${glowIntensity}px ${glowColor}`);
  }
  return parts.length > 0 ? parts.join(', ') : undefined;
}

type HandleDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const CaptionOverlayPreview: React.FC<CaptionOverlayPreviewProps> = ({
  cue,
  cueIndex = 0,
  currentTime,
  styleConfig,
  boxWidth,
  boxHeight,
  showSafeZones = false,
  isPortrait = false,
  miniPreview = false,
  interactive = false,
  isSelected = false,
  onSelect,
  onUpdateTransform,
  onResetPosition,
  onResetSize,
  onApplyOverrideToAll,
}) => {
  const effectiveStyle = useMemo(() => {
    const merged = cue?.styleOverride ? { ...styleConfig, ...cue.styleOverride } : styleConfig;
    return normalizeCaptionStyle(merged);
  }, [styleConfig, cue?.styleOverride]);

  const [isHovered, setIsHovered] = useState(false);
  const [snapGuides, setSnapGuides] = useState<{
    vCenter: boolean;
    hCenter: boolean;
    safeTop: boolean;
    safeBottom: boolean;
    safeLeft: boolean;
    safeRight: boolean;
  }>({
    vCenter: false,
    hCenter: false,
    safeTop: false,
    safeBottom: false,
    safeLeft: false,
    safeRight: false,
  });
  const [isManipulating, setIsManipulating] = useState(false);
  const dragSessionRef = useRef<{
    type: 'move' | HandleDir;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origFontSize: number;
  } | null>(null);

  // Single Source of Truth logical scale: min(width, height) / 400
  const fontPx = useMemo(() => {
    const minDim = Math.max(100, Math.min(boxWidth || 360, boxHeight || 360));
    const scale = miniPreview ? minDim / 340 : minDim / 400;
    const raw = (effectiveStyle.fontSize || 28) * Math.max(0.32, Math.min(1.6, scale));
    return Math.max(miniPreview ? 9 : 11, Math.round(raw));
  }, [boxWidth, boxHeight, effectiveStyle.fontSize, miniPreview]);

  const animClass = useMemo(() => {
    if (miniPreview || isManipulating) return '';
    switch (effectiveStyle.animation) {
      case 'pop':
        return 'cap-anim-pop';
      case 'fade':
        return 'cap-anim-fade';
      case 'slide':
        return 'cap-anim-slide';
      case 'scale-in':
        return 'cap-anim-scale-in';
      case 'glitch':
        return 'cap-anim-glitch';
      case 'arcade':
        return 'cap-anim-arcade';
      default:
        return '';
    }
  }, [effectiveStyle.animation, miniPreview, isManipulating]);

  // Global window pointer listeners for smooth drag & resize relative to exact video canvas
  useEffect(() => {
    if (!interactive) return;

    const onPointerMove = (e: PointerEvent) => {
      const sess = dragSessionRef.current;
      if (!sess || !onUpdateTransform) return;

      const cw = Math.max(80, boxWidth || 320);
      const ch = Math.max(80, boxHeight || 320);
      const dxPct = ((e.clientX - sess.startX) / cw) * 100;
      const dyPct = ((e.clientY - sess.startY) / ch) * 100;

      if (sess.type === 'move') {
        let nx = Math.max(6, Math.min(94, sess.origX + dxPct));
        let ny = Math.max(8, Math.min(92, sess.origY + dyPct));

        // Smart snapping to centers & safe margins unless Alt held
        const guides = {
          vCenter: false,
          hCenter: false,
          safeTop: false,
          safeBottom: false,
          safeLeft: false,
          safeRight: false,
        };
        if (!e.altKey) {
          if (Math.abs(nx - 50) <= 2.0) {
            nx = 50;
            guides.vCenter = true;
          } else if (Math.abs(nx - 14) <= 1.6) {
            nx = 14;
            guides.safeLeft = true;
          } else if (Math.abs(nx - 86) <= 1.6) {
            nx = 86;
            guides.safeRight = true;
          }

          if (Math.abs(ny - 50) <= 2.0) {
            ny = 50;
            guides.hCenter = true;
          } else if (Math.abs(ny - 14) <= 1.6) {
            ny = 14;
            guides.safeTop = true;
          } else if (Math.abs(ny - 84) <= 1.6) {
            ny = 84;
            guides.safeBottom = true;
          }
        }
        setSnapGuides(guides);

        const posZone: 'top' | 'center' | 'bottom' =
          ny < 33 ? 'top' : ny <= 67 ? 'center' : 'bottom';
        onUpdateTransform(
          {
            xPercent: Number(nx.toFixed(1)),
            yPercent: Number(ny.toFixed(1)),
            position: posZone,
          },
          false
        );
      } else if (sess.type === 'e' || sess.type === 'w') {
        const sign = sess.type === 'e' ? 1 : -1;
        const nextW = Math.max(24, Math.min(94, sess.origW + sign * dxPct * 1.8));
        onUpdateTransform(
          {
            captionWidthPercent: Number(nextW.toFixed(1)),
          },
          false
        );
      } else if (sess.type === 'n' || sess.type === 's') {
        const sign = sess.type === 's' ? 1 : -1;
        const nextFs = Math.max(14, Math.min(64, sess.origFontSize + sign * (dyPct * 0.6)));
        onUpdateTransform(
          {
            fontSize: Math.round(nextFs),
          },
          false
        );
      } else {
        // Corner handle: proportional resize of fontSize + captionWidthPercent
        const xSign = sess.type.includes('e') ? 1 : -1;
        const ySign = sess.type.includes('s') ? 1 : -1;
        const delta = (xSign * dxPct + ySign * dyPct) * 0.5;
        const scaleFactor = Math.max(0.55, Math.min(2.1, 1 + delta / 35));
        const nextFs = Math.max(14, Math.min(64, Math.round(sess.origFontSize * scaleFactor)));
        const nextW = Math.max(24, Math.min(94, Number((sess.origW + xSign * dxPct * 1.4).toFixed(1))));
        onUpdateTransform(
          {
            fontSize: nextFs,
            captionWidthPercent: nextW,
          },
          false
        );
      }
    };

    const onPointerUp = () => {
      if (!dragSessionRef.current) return;
      dragSessionRef.current = null;
      setIsManipulating(false);
      setSnapGuides({
        vCenter: false,
        hCenter: false,
        safeTop: false,
        safeBottom: false,
        safeLeft: false,
        safeRight: false,
      });
      if (onUpdateTransform) {
        // Commit final state into Undo/Redo history
        onUpdateTransform({}, true);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [interactive, boxWidth, boxHeight, onUpdateTransform]);

  const startManipulation = (type: 'move' | HandleDir, e: React.PointerEvent) => {
    if (!interactive) return;
    e.stopPropagation();
    e.preventDefault();
    if (onSelect) onSelect();
    setIsManipulating(true);
    dragSessionRef.current = {
      type,
      startX: e.clientX,
      startY: e.clientY,
      origX: effectiveStyle.xPercent,
      origY: effectiveStyle.yPercent,
      origW: effectiveStyle.captionWidthPercent,
      origFontSize: effectiveStyle.fontSize,
    };
  };

  const safeZoneGuides = (
    <div className="pointer-events-none absolute inset-0 z-10">
      {showSafeZones &&
        (isPortrait ? (
          <>
            <div className="absolute top-0 inset-x-0 h-[12%] border-b border-dashed border-amber-400/50 bg-amber-500/5 flex items-end justify-center pb-1">
              <span className="text-[9px] uppercase tracking-wider text-amber-300/80 font-semibold">
                Top UI Safe Zone
              </span>
            </div>
            <div className="absolute right-0 top-[28%] bottom-[20%] w-[15%] border-l border-dashed border-amber-400/40 bg-amber-500/5" />
            <div className="absolute bottom-0 inset-x-0 h-[18%] border-t border-dashed border-amber-400/50 bg-amber-500/5 flex items-start justify-center pt-1">
              <span className="text-[9px] uppercase tracking-wider text-amber-300/80 font-semibold">
                Reels / Shorts Description Safe Zone
              </span>
            </div>
          </>
        ) : (
          <div className="absolute bottom-0 inset-x-0 h-[14%] border-t border-dashed border-sky-400/50 bg-sky-500/5 flex items-start justify-center pt-1">
            <span className="text-[9px] uppercase tracking-wider text-sky-300/80 font-semibold">
              YouTube Scrub Bar Safe Zone
            </span>
          </div>
        ))}

      {/* Smart Alignment Snap Guidelines while dragging */}
      {snapGuides.vCenter && (
        <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[1.5px] bg-fuchsia-400/90 shadow-[0_0_8px_rgba(232,121,249,0.9)]" />
      )}
      {snapGuides.hCenter && (
        <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[1.5px] bg-fuchsia-400/90 shadow-[0_0_8px_rgba(232,121,249,0.9)]" />
      )}
      {snapGuides.safeTop && (
        <div className="absolute left-0 right-0 top-[14%] border-t border-dashed border-cyan-400/90" />
      )}
      {snapGuides.safeBottom && (
        <div className="absolute left-0 right-0 top-[84%] border-t border-dashed border-cyan-400/90" />
      )}
      {snapGuides.safeLeft && (
        <div className="absolute top-0 bottom-0 left-[14%] border-l border-dashed border-cyan-400/90" />
      )}
      {snapGuides.safeRight && (
        <div className="absolute top-0 bottom-0 left-[86%] border-l border-dashed border-cyan-400/90" />
      )}
    </div>
  );

  if (!cue || !cue.text?.trim()) {
    return safeZoneGuides;
  }

  const rawText = effectiveStyle.uppercase ? cue.text.toUpperCase() : cue.text;
  // Derive effective char limit cleanly from captionWidthPercent + maxCharsPerLine
  const widthRatioFactor = effectiveStyle.captionWidthPercent / 86.0;
  const baseMaxChars = effectiveStyle.maxCharsPerLine || 34;
  const scaledChars = Math.max(12, Math.round(baseMaxChars * widthRatioFactor));
  const effectiveMaxChars = isPortrait ? Math.min(scaledChars, 30) : scaledChars;
  const lines = wrapCaptionPreviewLines(rawText, effectiveMaxChars);
  if (lines.length === 0) return safeZoneGuides;

  const words = cue.words || [];
  const tokens = rawText.split(/\s+/).filter(Boolean);
  const hasExactWords = words.length > 0 && words.length === tokens.length;

  const xPct = Math.max(6, Math.min(94, effectiveStyle.xPercent));
  const yPct = Math.max(8, Math.min(92, effectiveStyle.yPercent));

  const alignCls =
    effectiveStyle.align === 'left'
      ? 'items-start text-left'
      : effectiveStyle.align === 'right'
      ? 'items-end text-right'
      : 'items-center text-center';

  const isSpeaker2 = Boolean(effectiveStyle.speakerLabels) && cueIndex % 2 === 1;
  const speakerAccent = isSpeaker2
    ? effectiveStyle.secondaryHighlightColor || '#FB7185'
    : effectiveStyle.highlightColor || '#38BDF8';

  const textShadowCss = buildOutlineTextShadow(
    effectiveStyle.outlineWidth || 0,
    effectiveStyle.outlineColor || '#000000',
    effectiveStyle.shadowDepth || 0,
    effectiveStyle.glowColor,
    effectiveStyle.glowIntensity,
    effectiveStyle.animation === 'glitch',
    effectiveStyle.secondaryHighlightColor
  );

  let wordCursor = 0;
  const showHandles = interactive && isSelected;
  const showHoverBorder = interactive && !isSelected && isHovered;
  const hasOverride = Boolean(cue.styleOverride && Object.keys(cue.styleOverride).length > 0);
  const animIntensity = effectiveStyle.animationIntensity || 1.0;

  // Keep caption anchor centered at (xPercent, yPercent) identically to backend PIL/FFmpeg!
  return (
    <>
      {safeZoneGuides}
      <div
        onMouseEnter={() => interactive && setIsHovered(true)}
        onMouseLeave={() => interactive && setIsHovered(false)}
        onPointerDown={(e) => startManipulation('move', e)}
        onClick={(e) => {
          if (interactive) {
            e.stopPropagation();
            if (onSelect) onSelect();
          }
        }}
        className={`absolute z-20 flex flex-col ${alignCls} ${
          interactive ? 'cursor-move select-none' : 'pointer-events-none'
        }`}
        style={{
          left: `${xPct}%`,
          top: `${yPct}%`,
          width: `${effectiveStyle.captionWidthPercent}%`,
          maxWidth: '94%',
          transform: 'translate(-50%, -50%)',
        }}
      >
        {/* Selection / Hover Bounding Box */}
        <div
          className={`relative w-full flex flex-col ${alignCls} rounded-lg transition-shadow ${
            showHandles
              ? 'ring-[1.5px] ring-violet-400 shadow-[0_0_0_1px_rgba(0,0,0,0.65)]'
              : showHoverBorder
              ? 'ring-1 ring-dashed ring-violet-300/75'
              : ''
          }`}
        >
          {/* Floating Interactive Manipulation Bar when selected */}
          {showHandles && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className={`absolute ${
                yPct < 24 ? 'top-full mt-2' : 'bottom-full mb-2'
              } left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0D1017]/95 border border-violet-500/50 text-[10px] text-white shadow-xl whitespace-nowrap`}
            >
              <span className="font-mono text-violet-300">
                X:{Math.round(xPct)}% Y:{Math.round(yPct)}% W:{Math.round(effectiveStyle.captionWidthPercent)}%
              </span>
              {onResetPosition && (
                <button
                  type="button"
                  onClick={onResetPosition}
                  title="Reset position to center"
                  className="ml-1 px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9px] font-semibold inline-flex items-center gap-0.5"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  Pos
                </button>
              )}
              {onResetSize && (
                <button
                  type="button"
                  onClick={onResetSize}
                  title="Reset caption width & size"
                  className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9px] font-semibold inline-flex items-center gap-0.5"
                >
                  <Maximize2 className="w-2.5 h-2.5" />
                  Size
                </button>
              )}
              {hasOverride && onApplyOverrideToAll && (
                <button
                  type="button"
                  onClick={onApplyOverrideToAll}
                  title="Apply this cue's style & position to all captions"
                  className="px-1.5 py-0.5 rounded bg-violet-600 hover:bg-violet-500 text-[9px] font-bold inline-flex items-center gap-0.5"
                >
                  <Sparkles className="w-2.5 h-2.5" />
                  Apply All
                </button>
              )}
            </div>
          )}

          {/* 8 Interactive Resize Handles */}
          {showHandles && (
            <>
              {(
                [
                  { dir: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize w-2.5 h-2.5 rounded-sm' },
                  { dir: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize w-2.5 h-2.5 rounded-sm' },
                  { dir: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize w-2.5 h-2.5 rounded-sm' },
                  { dir: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize w-2.5 h-2.5 rounded-sm' },
                  { dir: 'n', cls: '-top-1 left-1/2 -translate-x-1/2 cursor-ns-resize w-5 h-1.5 rounded-full' },
                  { dir: 's', cls: '-bottom-1 left-1/2 -translate-x-1/2 cursor-ns-resize w-5 h-1.5 rounded-full' },
                  { dir: 'w', cls: 'top-1/2 -left-1 -translate-y-1/2 cursor-ew-resize w-1.5 h-5 rounded-full' },
                  { dir: 'e', cls: 'top-1/2 -right-1 -translate-y-1/2 cursor-ew-resize w-1.5 h-5 rounded-full' },
                ] as Array<{ dir: HandleDir; cls: string }>
              ).map((h) => (
                <div
                  key={h.dir}
                  onPointerDown={(e) => startManipulation(h.dir, e)}
                  className={`absolute z-30 bg-white border border-violet-500 shadow-md ${h.cls}`}
                />
              ))}
            </>
          )}

          {/* Rendered Caption Visual Block */}
          <div
            key={miniPreview || isManipulating ? 'static' : cue.id}
            className={`max-w-full ${animClass}`}
            style={
              {
                '--cap-dur': `${Math.round((effectiveStyle.animationDuration || 220) / Math.max(0.4, animIntensity))}ms`,
                fontFamily: `"${effectiveStyle.fontFamily}", ${effectiveStyle.fontFallback || 'sans-serif'}`,
                fontSize: `${fontPx}px`,
                fontWeight: effectiveStyle.fontWeight || (effectiveStyle.bold ? 800 : 500),
                fontStyle: effectiveStyle.italic ? 'italic' : 'normal',
                letterSpacing: `${effectiveStyle.letterSpacing ?? 0}em`,
                lineHeight: effectiveStyle.lineSpacing || 1.2,
                backgroundColor:
                  (effectiveStyle.bgOpacity || 0) > 0.03
                    ? hexToRgba(effectiveStyle.bgColor || '#000000', effectiveStyle.bgOpacity)
                    : 'transparent',
                backdropFilter:
                  (effectiveStyle.bgBlur || 0) > 0 && (effectiveStyle.bgOpacity || 0) > 0.03
                    ? `blur(${effectiveStyle.bgBlur}px)`
                    : undefined,
                borderRadius: `${effectiveStyle.bgRadius ?? 10}px`,
                padding:
                  (effectiveStyle.bgOpacity || 0) > 0.03
                    ? miniPreview
                      ? '4px 8px'
                      : '6px 12px'
                    : '2px 4px',
                textShadow: textShadowCss,
              } as React.CSSProperties
            }
          >
            {effectiveStyle.speakerLabels && (
              <div className="mb-1 flex items-center gap-1.5">
                <span
                  className="inline-block px-2 py-0.5 rounded-full uppercase tracking-wider font-extrabold"
                  style={{
                    fontSize: `${Math.max(8, Math.round(fontPx * 0.42))}px`,
                    backgroundColor: speakerAccent,
                    color: '#081018',
                    textShadow: 'none',
                  }}
                >
                  {isSpeaker2 ? 'Guest' : 'Host'}
                </span>
              </div>
            )}

            {lines.map((line, lIdx) => {
              const lineToks = line.split(/\s+/).filter(Boolean);
              return (
                <div key={lIdx} className="whitespace-pre-wrap break-words">
                  {lineToks.map((tok, tIdx) => {
                    const globalIdx = wordCursor++;
                    let isActiveWord = false;

                    if (effectiveStyle.wordHighlight && effectiveStyle.highlightMode !== 'none') {
                      if (miniPreview) {
                        isActiveWord = globalIdx === 1 || globalIdx === Math.max(0, tokens.length - 1);
                      } else if (hasExactWords) {
                        const w = words[globalIdx];
                        isActiveWord = currentTime >= w.start && currentTime <= w.end + 0.06;
                      } else if (tokens.length > 0) {
                        const frac =
                          (currentTime - cue.start) / Math.max(0.2, cue.end - cue.start);
                        const estIdx = Math.min(
                          tokens.length - 1,
                          Math.max(0, Math.floor(frac * tokens.length))
                        );
                        isActiveWord = globalIdx === estIdx;
                      }
                    }

                    const activeCol =
                      effectiveStyle.secondaryHighlightColor && globalIdx % 2 === 1
                        ? effectiveStyle.secondaryHighlightColor
                        : isSpeaker2
                        ? speakerAccent
                        : effectiveStyle.highlightColor;

                    const isPill = isActiveWord && effectiveStyle.highlightMode === 'word-pill';
                    const isScale = isActiveWord && effectiveStyle.highlightMode === 'word-scale';
                    const isGradient =
                      isActiveWord && effectiveStyle.highlightMode === 'gradient-karaoke';
                    const isBounceWord =
                      isActiveWord && effectiveStyle.animation === 'bounce' && !miniPreview;

                    const wordStyle: React.CSSProperties = {
                      display: 'inline-block',
                      transition: 'transform 110ms ease, color 90ms ease, background-color 110ms ease',
                      transform: isScale
                        ? `scale(${(1 + 0.13 * animIntensity).toFixed(2)})`
                        : effectiveStyle.animation === 'pulse' && isActiveWord
                        ? `scale(${(1 + 0.07 * animIntensity).toFixed(2)})`
                        : undefined,
                    };

                    if (isPill) {
                      wordStyle.backgroundColor = activeCol;
                      wordStyle.color = effectiveStyle.highlightTextColor || '#090D16';
                      wordStyle.padding = miniPreview ? '0px 4px' : '1px 7px';
                      wordStyle.borderRadius = '6px';
                      wordStyle.textShadow = 'none';
                    } else if (isGradient) {
                      const gradEnd = effectiveStyle.secondaryHighlightColor || '#A855F7';
                      wordStyle.backgroundImage = `linear-gradient(90deg, ${activeCol}, ${gradEnd})`;
                      wordStyle.WebkitBackgroundClip = 'text';
                      wordStyle.backgroundClip = 'text';
                      wordStyle.color = 'transparent';
                      wordStyle.textShadow = 'none';
                      if (effectiveStyle.glowColor) {
                        wordStyle.filter = `drop-shadow(0 0 8px ${effectiveStyle.glowColor})`;
                      }
                    } else {
                      wordStyle.color = isActiveWord ? activeCol : effectiveStyle.textColor;
                    }

                    return (
                      <React.Fragment key={tIdx}>
                        <span
                          className={isBounceWord ? 'cap-word-bounce' : undefined}
                          style={wordStyle}
                        >
                          {tok}
                        </span>
                        {tIdx < lineToks.length - 1 ? ' ' : ''}
                      </React.Fragment>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
};

export default CaptionOverlayPreview;
