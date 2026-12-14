import React from 'react';
import { statusToClass } from './statusMap.js';

export function StatusPill({ status, label, tone, className = '', children, ...rest }) {
  const toneClass = tone ? tone : statusToClass(status || label || children);
  const cls = ['pl', 'pill', toneClass, className].filter(Boolean).join(' ');
  return (
    <span className={cls} {...rest}>
      {label || children || status}
    </span>
  );
}
