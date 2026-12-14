import React, { useId } from 'react';

export function ProgressRing({ percent = 75, size = 92, label = '', value = '' }) {
  const gradId = useId();
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  const circumference = 314;
  const offset = circumference - (circumference * clamped) / 100;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
      <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={`${clamped} percent`}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#4C86FF" />
            <stop offset="1" stopColor="#1646D6" />
          </linearGradient>
        </defs>
        <circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,.85)" strokeWidth="12" />
        <circle
          className="ring"
          cx="60"
          cy="60"
          r="50"
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 60 60)"
        />
        <text x="60" y="67" textAnchor="middle" fontSize="22" fontWeight="600" fill="#0B1E4F">
          {Math.round(clamped)}%
        </text>
      </svg>
      {(value || label) && (
        <div style={{ minWidth: 0 }}>
          {value && <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--ink)' }}>{value}</div>}
          {label && <div style={{ fontSize: '13px', color: 'var(--sub)' }}>{label}</div>}
        </div>
      )}
    </div>
  );
}
