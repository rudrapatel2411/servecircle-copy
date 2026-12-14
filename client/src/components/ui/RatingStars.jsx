import React from 'react';

export function RatingStars({ rating = 5, max = 5, showValue = true, onRate = null, className = '' }) {
  const numeric = Number(rating) || 0;
  return (
    <div className={`stars ${className}`.trim()}>
      {Array.from({ length: max }).map((_, i) => {
        const starVal = i + 1;
        const filled = starVal <= Math.round(numeric);
        return (
          <svg
            key={i}
            className={`ti ${filled ? '' : 'off'}`}
            viewBox="0 0 24 24"
            aria-hidden={!onRate}
            style={onRate ? { cursor: 'pointer' } : undefined}
            onClick={onRate ? () => onRate(starVal) : undefined}
          >
            <path d="M12 17.75l-6.17 3.25 1.18-6.88-5-4.87 6.9-1L12 2l3.09 6.25 6.9 1-5 4.87 1.18 6.88z" />
          </svg>
        );
      })}
      {showValue && (
        <span style={{ fontSize: '12.5px', color: 'var(--sub)', marginLeft: '6px', fontWeight: 600 }}>
          {numeric.toFixed(1)}
        </span>
      )}
    </div>
  );
}
