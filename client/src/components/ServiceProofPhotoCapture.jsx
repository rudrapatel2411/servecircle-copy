import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  HiOutlineArrowPath,
  HiOutlineCamera,
  HiOutlineCheckCircle,
  HiOutlinePhoto,
  HiOutlineTrash,
  HiOutlineXMark,
} from 'react-icons/hi2';
import {
  compressImageToDataUrl,
  deleteBookingProof,
  uploadBookingProof,
} from '../pages/worker/workerApi';

function resizeVideoFrameToDataUrl(videoEl, maxDim = 960) {
  const vw = videoEl.videoWidth || 1280;
  const vh = videoEl.videoHeight || 720;
  const scale = Math.min(1, maxDim / Math.max(vw, vh));
  const w = Math.max(1, Math.round(vw * scale));
  const h = Math.max(1, Math.round(vh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(videoEl, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.82);
}

export default function ServiceProofPhotoCapture({
  token,
  job,
  busy = false,
  onNotify,
  onUploaded,
  allowBefore = true,
  allowAfter = true,
}) {
  const wf = job?.service?.workflowConfig || {};
  const proofs = job?.proofs || [];
  const beforeProofs = proofs.filter((p) => p.stage === 'BEFORE_SERVICE');
  const afterProofs = proofs.filter((p) => p.stage === 'AFTER_SERVICE');

  const [uploadingStage, setUploadingStage] = useState('');
  const [removingId, setRemovingId] = useState('');
  const [captions, setCaptions] = useState({ BEFORE_SERVICE: '', AFTER_SERVICE: '' });
  const [zoomPhoto, setZoomPhoto] = useState(null);

  // Live Camera Modal state
  const [cameraStage, setCameraStage] = useState(null); // 'BEFORE_SERVICE' | 'AFTER_SERVICE' | null
  const [facingMode, setFacingMode] = useState('environment');
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const nativeCameraInputRefs = useRef({});

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!cameraStage) {
      stopCameraStream();
      return undefined;
    }
    let active = true;
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Live camera not supported in this browser; opening native file/camera selector.');
      const fallbackEl = nativeCameraInputRefs.current[cameraStage];
      setCameraStage(null);
      fallbackEl?.click();
      return undefined;
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode }, audio: false })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      })
      .catch(() => {
        if (!active) return;
        setCameraError('Camera permission denied or unavailable. Use Gallery upload or native camera picker below.');
      });

    return () => {
      active = false;
      stopCameraStream();
    };
  }, [cameraStage, facingMode]);

  const submitProofImage = async (stage, dataUrl) => {
    setUploadingStage(stage);
    try {
      await uploadBookingProof(token, job.id, {
        stage,
        imageUrl: dataUrl,
        caption:
          captions[stage]?.trim() ||
          (stage === 'BEFORE_SERVICE' ? 'Before service condition' : 'After completion check'),
      });
      setCaptions((c) => ({ ...c, [stage]: '' }));
      onNotify?.(`${stage === 'BEFORE_SERVICE' ? 'Before' : 'After'} Service photo uploaded!`);
      await onUploaded?.();
    } catch (err) {
      onNotify?.(err.message || 'Could not upload service proof photo.');
    } finally {
      setUploadingStage('');
    }
  };

  const handleFileInputChange = async (stage, e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingStage(stage);
    try {
      const dataUrl = await compressImageToDataUrl(file, 960);
      await submitProofImage(stage, dataUrl);
    } catch (err) {
      onNotify?.(err.message || 'Could not read image file.');
      setUploadingStage('');
    }
  };

  const handleCaptureSnapshot = async () => {
    if (!videoRef.current || !cameraStage) return;
    const stage = cameraStage;
    const dataUrl = resizeVideoFrameToDataUrl(videoRef.current, 960);
    setCameraStage(null);
    stopCameraStream();
    await submitProofImage(stage, dataUrl);
  };

  const handleDeleteProof = async (proofId) => {
    setRemovingId(proofId);
    try {
      await deleteBookingProof(token, job.id, proofId);
      onNotify?.('Photo removed. You can capture or upload a fresh one.');
      await onUploaded?.();
    } catch (err) {
      onNotify?.(err.message || 'Could not remove photo.');
    } finally {
      setRemovingId('');
    }
  };

  const slots = [
    allowBefore && {
      stage: 'BEFORE_SERVICE',
      title: 'Before Service Photo',
      required: Boolean(wf.requiresBeforePhoto),
      items: beforeProofs,
      blockedReason: '',
    },
    allowAfter && {
      stage: 'AFTER_SERVICE',
      title: 'After Service Photo',
      required: Boolean(wf.requiresAfterPhoto),
      items: afterProofs,
      blockedReason:
        job.status === 'OTP_VERIFIED'
          ? 'Click "Start Doorstep Service" first before taking After photo.'
          : wf.requiresBeforePhoto && beforeProofs.length === 0
            ? 'Upload Before Service photo first.'
            : '',
    },
  ].filter(Boolean);

  return (
    <div style={{ padding: '14px', borderRadius: '14px', background: '#f8fafc', border: '1px solid #cbd5e1', display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <strong style={{ fontSize: '0.88rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <HiOutlineCamera style={{ color: '#2563eb' }} /> Before &amp; After Service Proof Photos (Camera / Gallery)
        </strong>
        <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569' }}>
          Before: <strong>{beforeProofs.length}</strong> · After: <strong>{afterProofs.length}</strong>
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: '12px' }}>
        {slots.map((slot) => {
          const isBusy = busy || uploadingStage === slot.stage;
          const isBlocked = Boolean(slot.blockedReason);
          const galleryInputId = `gallery-${job.id}-${slot.stage}`;
          const cameraFallbackId = `camera-native-${job.id}-${slot.stage}`;

          return (
            <div
              key={slot.stage}
              style={{
                background: '#ffffff',
                borderRadius: '12px',
                border: slot.items.length > 0 ? '1.5px solid #86efac' : slot.required ? '1.5px solid #fcd34d' : '1px solid #e2e8f0',
                padding: '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                <strong style={{ fontSize: '0.84rem', color: '#0f172a' }}>{slot.title}</strong>
                {slot.items.length > 0 ? (
                  <span className="pill s-ok" style={{ fontSize: '0.7rem' }}>
                    <HiOutlineCheckCircle style={{ verticalAlign: 'middle' }} /> Uploaded ({slot.items.length})
                  </span>
                ) : slot.required ? (
                  <span className="pill s-warn" style={{ fontSize: '0.7rem' }}>Required</span>
                ) : (
                  <span className="pill" style={{ background: '#f1f5f9', color: '#64748b', fontSize: '0.7rem' }}>Optional</span>
                )}
              </div>

              {isBlocked ? (
                <div style={{ fontSize: '0.76rem', color: '#92400e', background: '#fffbeb', padding: '8px 10px', borderRadius: '8px', border: '1px solid #fde68a' }}>
                  {slot.blockedReason}
                </div>
              ) : (
                <>
                  <input
                    className="input-field"
                    style={{ fontSize: '0.78rem', padding: '6px 10px' }}
                    placeholder={`Caption for ${slot.title.toLowerCase()} (optional)...`}
                    value={captions[slot.stage] || ''}
                    onChange={(e) => setCaptions((c) => ({ ...c, [slot.stage]: e.target.value }))}
                  />
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={isBusy}
                      onClick={() => setCameraStage(slot.stage)}
                    >
                      <HiOutlineCamera style={{ marginRight: '4px' }} />
                      {uploadingStage === slot.stage ? 'Uploading...' : 'Camera'}
                    </button>

                    <label
                      htmlFor={galleryInputId}
                      className="btn btn-outline btn-sm"
                      style={{ cursor: isBusy ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    >
                      <HiOutlinePhoto /> Gallery
                    </label>
                    <input
                      id={galleryInputId}
                      type="file"
                      accept="image/*"
                      disabled={isBusy}
                      onChange={(e) => handleFileInputChange(slot.stage, e)}
                      style={{ display: 'none' }}
                    />
                    <input
                      id={cameraFallbackId}
                      ref={(el) => {
                        nativeCameraInputRefs.current[slot.stage] = el;
                      }}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      disabled={isBusy}
                      onChange={(e) => handleFileInputChange(slot.stage, e)}
                      style={{ display: 'none' }}
                    />
                  </div>
                </>
              )}

              {slot.items.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: '8px', marginTop: '4px' }}>
                  {slot.items.map((pf) => (
                    <div
                      key={pf.id}
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: '10px',
                        overflow: 'hidden',
                        background: '#f8fafc',
                        display: 'flex',
                        flexDirection: 'column',
                      }}
                    >
                      <img
                        src={pf.imageUrl}
                        alt={slot.title}
                        onClick={() => setZoomPhoto(pf)}
                        style={{ width: '100%', height: '84px', objectFit: 'cover', cursor: 'zoom-in' }}
                      />
                      <div style={{ padding: '4px 6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px' }}>
                        <span style={{ fontSize: '0.68rem', color: '#475569', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {pf.caption || slot.stage.replace('_', ' ')}
                        </span>
                        <button
                          type="button"
                          title="Delete / Retake"
                          disabled={removingId === pf.id}
                          onClick={() => handleDeleteProof(pf.id)}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', padding: '2px' }}
                        >
                          <HiOutlineTrash size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Live Camera Modal */}
      {cameraStage &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1300,
              background: 'rgba(15, 23, 42, 0.85)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
            }}
            onClick={() => setCameraStage(null)}
          >
            <div
              className="card"
              style={{
                width: '100%',
                maxWidth: '500px',
                background: '#ffffff',
                borderRadius: '20px',
                padding: '18px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '1rem', color: '#0f172a' }}>
                  📷 Capture {cameraStage === 'BEFORE_SERVICE' ? 'Before Service' : 'After Service'} Photo
                </strong>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setCameraStage(null)}>
                  <HiOutlineXMark /> Close
                </button>
              </div>

              {cameraError ? (
                <div style={{ padding: '14px', borderRadius: '12px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.82rem', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <span>{cameraError}</span>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        const target = nativeCameraInputRefs.current[cameraStage];
                        setCameraStage(null);
                        target?.click();
                      }}
                    >
                      Open Device Camera / File Picker
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div style={{ borderRadius: '14px', overflow: 'hidden', background: '#0f172a', aspectRatio: '4 / 3', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                    >
                      <HiOutlineArrowPath /> Flip Camera
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleCaptureSnapshot}
                    >
                      <HiOutlineCamera style={{ marginRight: '6px' }} /> Capture &amp; Upload
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Zoom Preview Modal */}
      {zoomPhoto &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1350,
              background: 'rgba(15, 23, 42, 0.88)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
            }}
            onClick={() => setZoomPhoto(null)}
          >
            <div style={{ maxWidth: '720px', width: '100%', background: '#ffffff', borderRadius: '16px', padding: '12px' }} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <strong>{zoomPhoto.stage.replace('_', ' ')} {zoomPhoto.caption ? `· ${zoomPhoto.caption}` : ''}</strong>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setZoomPhoto(null)}>Close</button>
              </div>
              <img src={zoomPhoto.imageUrl} alt={zoomPhoto.stage} style={{ width: '100%', maxHeight: '75vh', objectFit: 'contain', borderRadius: '10px' }} />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
