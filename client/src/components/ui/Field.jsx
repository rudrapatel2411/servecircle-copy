import React from 'react';
import { HiOutlineCheck, HiOutlineExclamationTriangle, HiOutlineXMark } from 'react-icons/hi2';

export function Field({
  label,
  error,
  helper,
  success,
  disabled = false,
  icon = null,
  trailing = null,
  onClear = null,
  className = '',
  wrapperClassName = '',
  style = {},
  children,
  ...rest
}) {
  const stateCls = disabled ? 'dis' : error ? 'er' : success ? 'ok' : '';
  const helperTone = error ? 'er' : success ? 'ok' : '';
  const helperMsg = error || (typeof success === 'string' ? success : '') || helper;

  return (
    <div className={className} style={style} {...rest}>
      {label ? <span className="lb">{label}</span> : null}
      <div className={`fw ${stateCls} ${wrapperClassName}`.trim()}>
        {icon}
        {children}
        {onClear && (
          <button type="button" className="xb" onClick={onClear} aria-label="Clear">
            <HiOutlineXMark className="ti" />
          </button>
        )}
        {trailing || (error ? (
          <span className="tr"><HiOutlineExclamationTriangle className="ti" /></span>
        ) : success ? (
          <span className="tr"><HiOutlineCheck className="ti" /></span>
        ) : null)}
      </div>
      {helperMsg ? <div className={`hp ${helperTone}`}>{helperMsg}</div> : null}
    </div>
  );
}
