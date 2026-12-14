import React from 'react';

const TONE_MAP = {
  ok: 'ok',
  success: 'ok',
  wn: 'wn',
  warn: 'wn',
  warning: 'wn',
  er: 'er',
  bad: 'er',
  danger: 'er',
  error: 'er',
  inf: 'inf',
  info: 'inf',
  tl: 'tl',
  teal: 'tl',
  vi: 'vi',
  violet: 'vi',
  rs: 'rs',
  rose: 'rs',
  sl: 'sl',
  slate: 'sl',
};

export function IconTile({ icon: Icon, tone = 'inf', size = 'm', className = '', style = {}, children, ...rest }) {
  const resolvedTone = TONE_MAP[tone] || 'inf';
  const sizeCls = size === 'lg' ? 'tile-lg' : '';
  const cls = ['tile', resolvedTone, sizeCls, className].filter(Boolean).join(' ');
  return (
    <div className={cls} style={style} {...rest}>
      {Icon ? <Icon className="ti" /> : children}
    </div>
  );
}
