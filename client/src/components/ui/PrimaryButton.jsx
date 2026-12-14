import React from 'react';

export function PrimaryButton({
  danger = false,
  emergency = false,
  success = false,
  warning = false,
  loading = false,
  loadingText = 'Processing…',
  size = 'm',
  className = '',
  children,
  ...rest
}) {
  const sizeCls = size === 's' || size === 'sm' ? 'sz-s' : size === 'l' || size === 'lg' ? 'sz-l' : '';
  const variantCls = emergency ? 'sos' : danger ? 'rd' : success ? 'gn' : warning ? 'am' : '';
  const cls = ['pb', sizeCls, variantCls, loading ? 'ld' : '', className].filter(Boolean).join(' ');
  return (
    <button type="button" className={cls} {...rest}>
      {loading && <span className="sp" aria-hidden="true" />}
      {loading ? <span className="t2">{loadingText}</span> : children}
    </button>
  );
}
