import React from 'react';

export function IconButton({ active = false, size = 48, className = '', children, 'aria-label': ariaLabel, style = {}, ...rest }) {
  const cls = ['nt', 'gl', 'sm', active ? 'on active' : '', className].filter(Boolean).join(' ');
  return (
    <button
      type="button"
      className={cls}
      aria-label={ariaLabel}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: size <= 44 ? '16px' : '20px',
        ...style,
      }}
      {...rest}
    >
      {children}
    </button>
  );
}
