import React from 'react';

export function GlassButton({ active = false, size = 'm', tone = '', className = '', children, ...rest }) {
  const sizeCls = size === 's' || size === 'sm' ? 'sz-s' : size === 'l' || size === 'lg' ? 'sz-l' : '';
  const toneCls = tone ? `tb ${tone}` : '';
  const cls = ['sb', 'gl', 'sm', sizeCls, toneCls, active ? 'on active' : '', className].filter(Boolean).join(' ');
  return (
    <button type="button" className={cls} {...rest}>
      {children}
    </button>
  );
}
