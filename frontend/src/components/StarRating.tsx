import React, { useState } from 'react';
import { Star } from 'lucide-react';

interface StarRatingProps {
  value: number;
  onChange?: (rating: number) => void;
  size?: 'sm' | 'md' | 'lg';
  readOnly?: boolean;
  isDark?: boolean;
  showLabel?: boolean;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Needs Work',
  2: 'Fair',
  3: 'Good',
  4: 'Very Good',
  5: 'Loved It',
};

const StarRating: React.FC<StarRatingProps> = ({
  value,
  onChange,
  size = 'md',
  readOnly = false,
  isDark = true,
  showLabel = true,
}) => {
  const [hoverVal, setHoverVal] = useState<number>(0);
  const active = hoverVal || value;

  const iconCls =
    size === 'sm' ? 'w-3.5 h-3.5' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';

  return (
    <div className="inline-flex items-center gap-2 flex-wrap">
      <div
        className="inline-flex items-center gap-1"
        onMouseLeave={() => !readOnly && setHoverVal(0)}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star <= active;
          return (
            <button
              key={star}
              type="button"
              disabled={readOnly}
              aria-label={`Rate ${star} out of 5 stars`}
              onMouseEnter={() => !readOnly && setHoverVal(star)}
              onClick={() => !readOnly && onChange && onChange(star === value ? 0 : star)}
              className={`transition-transform ${
                readOnly
                  ? 'cursor-default'
                  : 'cursor-pointer hover:scale-110 active:scale-95 focus:outline-none focus:ring-2 focus:ring-purple-500/50 rounded'
              }`}
            >
              <Star
                className={`${iconCls} transition-colors ${
                  filled
                    ? 'fill-amber-400 text-amber-400 drop-shadow-[0_0_6px_rgba(251,191,36,0.35)]'
                    : isDark
                    ? 'text-gray-600'
                    : 'text-gray-300'
                }`}
              />
            </button>
          );
        })}
      </div>
      {showLabel && active > 0 && (
        <span className="text-xs font-semibold text-amber-400">
          {active}/5 • {RATING_LABELS[active]}
        </span>
      )}
    </div>
  );
};

export default StarRating;
