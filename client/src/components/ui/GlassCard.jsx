import React from 'react';

export function GlassCard({ clickable = false, staticSurface = false, index, className = '', style = {}, children, ...rest }) {
  const cls = [
    'gl',
    'glass',
    clickable ? 'is-clickable' : '',
    staticSurface ? 'gl-static' : '',
    index !== undefined ? 'in' : '',
    className,
  ].filter(Boolean).join(' ');

  const computedStyle = {
    ...style,
    ...(index !== undefined ? { '--i': Math.min(Number(index) || 0, 14) } : {}),
  };

  return (
    <div className={cls} style={computedStyle} {...rest}>
      {children}
    </div>
  );
}
