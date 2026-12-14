import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { HiOutlineXMark, HiOutlineExclamationTriangle, HiOutlinePhone } from 'react-icons/hi2';
import { triggerWorkerSos } from '../pages/worker/workerApi';
import { AlertBanner, GlassButton, IconTile, PrimaryButton } from './ui';

export default function WorkerSosModal({
  isOpen,
  onClose,
  token,
  bookingId,
}) {
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleTrigger = async () => {
    setLoading(true);
    setError('');

    let coords = {};
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      try {
        const pos = await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 4000 });
        });
        coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      } catch {
        // Location optional in extreme emergency
      }
    }

    try {
      await triggerWorkerSos(token, {
        bookingId: bookingId || null,
        severity: 'CRITICAL',
        ...coords,
      });
      setSent(true);
    } catch (err) {
      setError(err.message || 'Emergency trigger failed');
    } finally {
      setLoading(false);
    }
  };

  return createPortal(
    <div className="ov ov-sheet" style={{ zIndex: 99999 }} onClick={(e) => e.target === e.currentTarget && !loading && onClose?.()}>
      <div
        className="gl gl-modal"
        role="dialog"
        aria-modal="true"
        style={{
          width: '100%',
          maxWidth: '420px',
          borderRadius: '28px',
          textAlign: 'center',
          padding: '24px',
          background: 'rgba(255, 255, 255, 0.92)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="xb" onClick={onClose} aria-label="Close">
            <HiOutlineXMark size={20} />
          </button>
        </div>

        <IconTile icon={HiOutlineExclamationTriangle} tone="er" size="lg" style={{ margin: '0 auto 14px' }} />

        {sent ? (
          <div>
            <h3 style={{ color: '#B64D47', margin: '0 0 8px', fontSize: '18px', fontWeight: 700 }}>
              Emergency Broadcast Active
            </h3>
            <p style={{ fontSize: '13.5px', color: 'var(--sub)', lineHeight: 1.5, marginBottom: '16px' }}>
              Your emergency signal and GPS coordinates have been sent to the ServeCircle Safety Desk and on-call coordinators.
            </p>
            <AlertBanner
              tone="er"
              icon={HiOutlinePhone}
              title="Emergency Police Helpline: 112 / 100"
              style={{ marginBottom: '16px', textAlign: 'left' }}
            />
            <PrimaryButton emergency size="s" onClick={onClose}>
              Dismiss Notice
            </PrimaryButton>
          </div>
        ) : (
          <div>
            <h3 style={{ color: 'var(--ink)', margin: '0 0 8px', fontSize: '18px', fontWeight: 700 }}>
              Trigger Worker SOS Alert
            </h3>
            <p style={{ fontSize: '13.5px', color: 'var(--sub)', lineHeight: 1.5, marginBottom: '18px' }}>
              Are you in immediate danger or facing harassment? Sending SOS immediately alerts our emergency response team with your coordinates.
            </p>

            {error && (
              <AlertBanner tone="er" message={error} style={{ marginBottom: '14px', textAlign: 'left' }} />
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <PrimaryButton
                emergency
                loading={loading}
                loadingText="Broadcasting SOS…"
                onClick={handleTrigger}
                style={{ width: '100%' }}
              >
                <HiOutlinePhone className="ti" /> Confirm &amp; Send SOS Alert
              </PrimaryButton>
              <GlassButton onClick={onClose} disabled={loading} style={{ width: '100%' }}>
                Cancel / False Alarm
              </GlassButton>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
