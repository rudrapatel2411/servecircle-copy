import React from 'react';

export const LoadingSpinner = ({ size = 40, color = '#1646D6' }) => (
  <div
    className="sp2"
    style={{
      width: `${size}px`,
      height: `${size}px`,
      borderTopColor: color,
    }}
    role="status"
    aria-label="Loading"
  />
);

const LoadingScreen = ({ message = 'Finding the best match for you…', fullScreen = false }) => {
  if (fullScreen) {
    return (
      <div className="ov" role="status" aria-live="polite">
        <div className="gl gl-static logo-emblem">SC</div>
        <div style={{ fontSize: '16px', fontWeight: 600, color: 'var(--ink)' }}>ServeCircle</div>
        <div style={{ fontSize: '13px', color: 'var(--sub)' }}>{message}</div>
        <div className="pg sk pg-indeterminate" style={{ width: '200px' }}>
          <i />
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: '50dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '14px',
        padding: '32px 16px',
      }}
    >
      <div className="gl gl-static logo-emblem" style={{ width: '76px', height: '76px', borderRadius: '26px', fontSize: '24px' }}>
        SC
      </div>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--ink)' }}>{message}</div>
        <div style={{ fontSize: '12.5px', color: 'var(--sub)', marginTop: '4px' }}>ServeCircle</div>
      </div>
      <div className="pg sk pg-indeterminate" style={{ width: '180px' }}>
        <i />
      </div>
    </div>
  );
};

export default LoadingScreen;
