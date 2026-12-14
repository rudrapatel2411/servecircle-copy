import React from 'react';
import { HiOutlineInbox } from 'react-icons/hi2';
import { PrimaryButton } from './PrimaryButton.jsx';
import { IconTile } from './IconTile.jsx';

export function EmptyState({
  title,
  description,
  actionText,
  onAction,
  icon: Icon = HiOutlineInbox,
  tone = 'inf',
  className = '',
  style = {},
}) {
  return (
    <div
      className={`gl gl-static ${className}`}
      style={{
        padding: '36px 24px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        gap: '10px',
        width: '100%',
        borderRadius: '24px',
        ...style,
      }}
    >
      <IconTile icon={Icon} tone={tone} size="lg" style={{ marginBottom: '4px' }} />
      {title ? <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: 'var(--ink)' }}>{title}</h3> : null}
      {description ? (
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--sub)', maxWidth: '420px', lineHeight: 1.5 }}>
          {description}
        </p>
      ) : null}
      {actionText && onAction ? (
        <PrimaryButton size="s" onClick={onAction} style={{ marginTop: '6px' }}>
          {actionText}
        </PrimaryButton>
      ) : null}
    </div>
  );
}

export default EmptyState;
