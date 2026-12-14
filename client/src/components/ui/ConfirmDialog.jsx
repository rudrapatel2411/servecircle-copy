import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { HiOutlineExclamationTriangle } from 'react-icons/hi2';
import { IconTile } from './IconTile.jsx';
import { GlassButton } from './GlassButton.jsx';
import { PrimaryButton } from './PrimaryButton.jsx';

export function ConfirmDialog({
  open = false,
  title = 'Are you sure?',
  message = 'This action cannot be undone.',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'er',
  emergency = false,
  busy = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onCancel?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return createPortal(
    <div className="ov ov-sheet" onClick={(e) => e.target === e.currentTarget && !busy && onCancel?.()}>
      <div
        className="gl gl-modal"
        role="dialog"
        aria-modal="true"
        style={{ borderRadius: '28px', padding: '24px', maxWidth: '360px', width: '100%', textAlign: 'center' }}
      >
        <IconTile icon={HiOutlineExclamationTriangle} tone={tone} size="lg" style={{ margin: '0 auto 12px' }} />
        <div style={{ fontSize: '17px', fontWeight: 700, color: 'var(--ink)' }}>{title}</div>
        {message && (
          <div style={{ fontSize: '13.5px', color: 'var(--sub)', margin: '6px 0 18px', lineHeight: 1.5 }}>
            {message}
          </div>
        )}
        <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
          <GlassButton size="s" disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </GlassButton>
          <PrimaryButton
            size="s"
            danger={!emergency}
            emergency={emergency}
            loading={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </PrimaryButton>
        </div>
      </div>
    </div>,
    document.body
  );
}
