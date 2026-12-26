import React, { useCallback, useRef, useState } from 'react';

interface PremiumSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  formatValue?: (val: number) => string;
  onChange: (val: number) => void;
  onChangeEnd?: (val: number) => void;
  isDark?: boolean;
}

const PremiumSlider: React.FC<PremiumSliderProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  formatValue,
  onChange,
  onChangeEnd,
  isDark = true,
}) => {
  const [isHovering, setIsHovering] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);

  const clamped = Math.max(min, Math.min(max, value));
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0;
  const displayVal = formatValue ? formatValue(clamped) : `${clamped}${unit}`;

  const computeValueFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return clamped;
      const rect = el.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const raw = min + frac * (max - min);
      const snapped = Math.round(raw / step) * step;
      // Avoid IEEE-754 decimal noise (e.g. 0.30000000004)
      const decimals = (String(step).split('.')[1] || '').length;
      return Number(Math.max(min, Math.min(max, snapped)).toFixed(decimals));
    },
    [clamped, max, min, step]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    const next = computeValueFromClientX(e.clientX);
    onChange(next);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const next = computeValueFromClientX(e.clientX);
    onChange(next);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setIsDragging(false);
    const next = computeValueFromClientX(e.clientX);
    onChange(next);
    if (onChangeEnd) onChangeEnd(next);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const bigStep = step * 5;
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      next = Math.min(max, clamped + (e.shiftKey ? bigStep : step));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      next = Math.max(min, clamped - (e.shiftKey ? bigStep : step));
    }
    if (next !== null) {
      e.preventDefault();
      const decimals = (String(step).split('.')[1] || '').length;
      const clean = Number(next.toFixed(decimals));
      onChange(clean);
      if (onChangeEnd) onChangeEnd(clean);
    }
  };

  return (
    <div
      className="select-none group"
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className={`text-[11px] font-medium ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
          {label}
        </span>
        <span
          className={`text-[11px] font-mono tabular-nums transition-colors ${
            isDragging
              ? 'text-violet-400 font-semibold'
              : isDark
              ? 'text-gray-300'
              : 'text-gray-700'
          }`}
        >
          {displayVal}
        </span>
      </div>

      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={clamped}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative h-5 flex items-center cursor-pointer outline-none rounded-full ${
          isFocused ? 'ring-1 ring-violet-500/45' : ''
        }`}
      >
        {/* 3px Neutral Inactive Track */}
        <div
          className={`w-full h-[3px] rounded-full overflow-hidden ${
            isDark ? 'bg-white/15' : 'bg-gray-300'
          }`}
        >
          {/* Refined Violet Active Track */}
          <div
            className="h-full rounded-full bg-gradient-to-r from-violet-500 to-purple-400"
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* Floating Value Tooltip while Dragging */}
        {isDragging && (
          <div
            className="pointer-events-none absolute -top-6 -translate-x-1/2 px-1.5 py-0.5 rounded bg-violet-600 text-white text-[10px] font-mono font-semibold shadow-md whitespace-nowrap"
            style={{ left: `${pct}%` }}
          >
            {displayVal}
          </div>
        )}

        {/* Small Circular Thumb */}
        <div
          className={`pointer-events-none absolute -translate-x-1/2 rounded-full transition-all duration-100 ${
            isDragging
              ? 'w-3.5 h-3.5 bg-white border-2 border-violet-500 shadow-[0_0_0_4px_rgba(139,92,246,0.28)]'
              : isHovering || isFocused
              ? 'w-3 h-3 bg-white border-2 border-violet-400 shadow-[0_0_0_3px_rgba(139,92,246,0.18)]'
              : 'w-2.5 h-2.5 bg-gray-100 border border-violet-400/80 shadow-sm'
          }`}
          style={{ left: `${pct}%` }}
        />
      </div>
    </div>
  );
};

export default PremiumSlider;
