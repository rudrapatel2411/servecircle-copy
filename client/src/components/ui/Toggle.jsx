import React from 'react';

export function Toggle({ checked = false, onChange, small = false, className = '', ...rest }) {
  const cls = ['tg', 'sk', small ? 'tg-sm' : '', checked ? 'on' : '', className].filter(Boolean).join(' ');
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange && onChange(!checked)}
      className={cls}
      {...rest}
    >
      <span className="kn" />
    </button>
  );
}
