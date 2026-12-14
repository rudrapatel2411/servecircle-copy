import React from 'react';
import {
  HiOutlineCheckCircle,
  HiOutlineClock,
  HiOutlineExclamationTriangle,
  HiOutlineInformationCircle,
} from 'react-icons/hi2';
import { IconTile } from './IconTile.jsx';

const DEFAULT_ICONS = {
  ok: HiOutlineCheckCircle,
  wn: HiOutlineClock,
  er: HiOutlineExclamationTriangle,
  inf: HiOutlineInformationCircle,
};

export function AlertBanner({ tone = 'inf', title, message, icon, action = null, className = '', style = {}, children }) {
  const IconComp = icon || DEFAULT_ICONS[tone] || HiOutlineInformationCircle;
  return (
    <div className={`gl gl-static al ${className}`.trim()} style={style} role={tone === 'er' ? 'alert' : 'status'}>
      <IconTile icon={IconComp} tone={tone} />
      <div style={{ flex: 1, minWidth: 0 }}>
        {title && <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--ink)' }}>{title}</div>}
        {message && <div style={{ fontSize: '13px', color: 'var(--sub)', marginTop: title ? '2px' : 0, lineHeight: 1.45 }}>{message}</div>}
        {children}
      </div>
      {action}
    </div>
  );
}
