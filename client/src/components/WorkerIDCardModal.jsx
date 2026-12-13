import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import QRCode from 'qrcode';
import {
  HiXMark,
  HiPrinter,
  HiOutlineArrowDownTray,
  HiOutlineCamera,
  HiOutlineShieldCheck,
  HiOutlineLockClosed,
} from 'react-icons/hi2';

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

const WorkerIDCardModal = ({ idCard, onClose, onPhotoSelect, photoBusy = false }) => {
  const printRef = useRef(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    if (!idCard?.encryptedQrPayload) {
      setQrDataUrl('');
      return undefined;
    }
    QRCode.toDataURL(idCard.encryptedQrPayload, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [idCard?.encryptedQrPayload]);

  if (!idCard) return null;

  const workerIdCode = idCard.workerCode || 'SC-WORKER';
  const name = idCard.fullName || 'ServeCircle Worker';
  const role =
    idCard.approvedSkills?.map((s) => s.name).slice(0, 2).join(', ') || 'Verified ServeCircle Partner';
  const photo = idCard.avatarUrl || '';
  const isVerified = Boolean(idCard.isApprovedWorker || idCard.approvedSkills?.length);
  const jrSummary = idCard.juniorMentorshipSummary;
  const levelLabel = idCard.highestLevel || (jrSummary?.isJunior ? 'JUNIOR' : 'PRO');
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || 'SC';

  const handleDownloadPng = async () => {
    setDownloading(true);
    try {
      const W = 1040;
      const H = 640;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');

      // Outer background
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(0, 0, W, H);

      // Card container with rounded clip + navy gradient
      const pad = 28;
      const cw = W - pad * 2;
      const ch = H - pad * 2;
      drawRoundedRect(ctx, pad, pad, cw, ch, 34);
      const grad = ctx.createLinearGradient(pad, pad, pad + cw, pad + ch);
      grad.addColorStop(0, '#1e3a5f');
      grad.addColorStop(1, '#0f172a');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#38bdf8';
      ctx.stroke();

      // Header Brand + Level Badge
      drawRoundedRect(ctx, pad + 36, pad + 32, 60, 60, 14);
      ctx.fillStyle = '#2563eb';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SC', pad + 66, pad + 63);

      ctx.textAlign = 'left';
      ctx.font = '900 36px sans-serif';
      ctx.fillText('ServeCircle', pad + 114, pad + 63);

      const badgeText = isVerified ? `VERIFIED ${levelLabel}` : 'PENDING';
      ctx.font = '800 20px sans-serif';
      const badgeW = Math.max(190, ctx.measureText(badgeText).width + 44);
      drawRoundedRect(ctx, pad + cw - 36 - badgeW, pad + 40, badgeW, 44, 22);
      ctx.fillStyle = isVerified ? '#16a34a' : '#f59e0b';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(badgeText, pad + cw - 36 - badgeW / 2, pad + 63);

      // Photo or Monogram Avatar
      const ax = pad + 38;
      const ay = pad + 130;
      const aw = 185;
      const ah = 205;
      ctx.save();
      drawRoundedRect(ctx, ax, ay, aw, ah, 22);
      ctx.clip();
      let photoDrawn = false;
      if (photo) {
        try {
          const avatarImg = await loadImage(photo);
          const scale = Math.max(aw / avatarImg.width, ah / avatarImg.height);
          const dw = avatarImg.width * scale;
          const dh = avatarImg.height * scale;
          ctx.drawImage(avatarImg, ax + (aw - dw) / 2, ay + (ah - dh) / 2, dw, dh);
          photoDrawn = true;
        } catch {
          photoDrawn = false;
        }
      }
      if (!photoDrawn) {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(ax, ay, aw, ah);
        ctx.fillStyle = '#93c5fd';
        ctx.font = '900 64px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(initials, ax + aw / 2, ay + ah / 2);
      }
      ctx.restore();
      drawRoundedRect(ctx, ax, ay, aw, ah, 22);
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#38bdf8';
      ctx.stroke();

      // Worker Text Details
      const tx = ax + aw + 30;
      const maxTextW = 420;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.font = '700 16px sans-serif';
      ctx.fillText('WORKER NAME', tx, ay + 24);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 34px sans-serif';
      ctx.fillText(name.slice(0, 26), tx, ay + 62, maxTextW);

      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.font = '700 16px sans-serif';
      ctx.fillText('WORKER ID', tx, ay + 106);
      ctx.fillStyle = '#fef08a';
      ctx.font = '900 28px sans-serif';
      ctx.fillText(workerIdCode, tx, ay + 140, maxTextW);

      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.font = '700 16px sans-serif';
      ctx.fillText('APPROVED SKILLS', tx, ay + 184);
      ctx.fillStyle = '#93c5fd';
      ctx.font = '700 24px sans-serif';
      ctx.fillText(role.slice(0, 34), tx, ay + 216, maxTextW);

      if (idCard.city) {
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 20px sans-serif';
        ctx.fillText(`Hub City: ${idCard.city}`, tx, ay + 252, maxTextW);
      }

      // Large High-Contrast QR Box (Scannable by WorkerVerifyModal photo scanner!)
      const qSize = 248;
      const qx = pad + cw - 38 - qSize;
      const qy = ay - 6;
      drawRoundedRect(ctx, qx, qy, qSize, qSize, 22);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      if (qrDataUrl) {
        try {
          const qrImg = await loadImage(qrDataUrl);
          ctx.drawImage(qrImg, qx + 14, qy + 14, qSize - 28, qSize - 28);
        } catch {
          // ignore
        }
      }

      // Optional Junior Mentorship Strip
      if (jrSummary?.isJunior) {
        const my = pad + ch - 146;
        drawRoundedRect(ctx, pad + 38, my, cw - 76, 54, 14);
        ctx.fillStyle = 'rgba(255,255,255,0.11)';
        ctx.fill();
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '700 20px sans-serif';
        ctx.textAlign = 'left';
        const mentorText = jrSummary.primaryMentor
          ? `Supervised Progress: ${jrSummary.progress?.completed ?? 0}/${jrSummary.progress?.required ?? 20}   ·   Senior Mentor: ${jrSummary.primaryMentor.fullName} (${jrSummary.primaryMentor.workerCode})`
          : `Supervised Progress: ${jrSummary.progress?.completed ?? 0}/${jrSummary.progress?.required ?? 20} Services`;
        ctx.fillText(mentorText.slice(0, 82), pad + 56, my + 34, cw - 112);
      }

      // Footer
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pad + 38, pad + ch - 72);
      ctx.lineTo(pad + cw - 38, pad + ch - 72);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.86)';
      ctx.font = '600 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('AES-256 Encrypted Official ServeCircle ID · Scan inside ServeCircle App to verify', W / 2, pad + ch - 34);

      const url = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = url;
      link.download = `ServeCircle-ID-${workerIdCode}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloading(false);
    }
  };

  const handlePrint = () => {
    const printWindow = window.open('', '_blank', 'width=800,height=900');
    if (!printWindow) {
      alert('Please allow popups to print ID card.');
      return;
    }

    const avatarHtml = photo
      ? `<img class="avatar" src="${photo}" alt="${name}" />`
      : `<div class="avatar avatar-fallback">${initials}</div>`;

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>ServeCircle Official ID Card - ${name}</title>
          <style>
            @page { size: A4 portrait; margin: 15mm; }
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
              background: #f8fafc;
              color: #0f172a;
              padding: 20px;
              margin: 0;
              display: flex;
              flex-direction: column;
              align-items: center;
            }
            .header-print { text-align: center; margin-bottom: 24px; }
            .header-print h2 { margin: 0 0 6px 0; color: #1e3a5f; font-size: 22px; }
            .header-print p { margin: 0; color: #64748b; font-size: 13px; }
            .id-card {
              width: 92mm;
              min-height: 58mm;
              background: linear-gradient(135deg, #1e3a5f 0%, #0f172a 100%);
              border-radius: 12px;
              padding: 14px;
              color: white;
              box-shadow: 0 10px 25px rgba(0, 0, 0, 0.2);
              box-sizing: border-box;
              border: 1.5px solid #38bdf8;
            }
            .card-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
            .brand { display: flex; align-items: center; gap: 6px; font-weight: 900; font-size: 15px; }
            .badge { background: #22c55e; color: white; font-size: 9px; font-weight: 800; padding: 2px 8px; border-radius: 10px; }
            .card-body { display: flex; gap: 10px; align-items: center; }
            .avatar { width: 54px; height: 54px; border-radius: 8px; object-fit: cover; border: 2px solid #38bdf8; }
            .avatar-fallback { background: #1e293b; color: #93c5fd; font-weight: 900; font-size: 18px; display: flex; align-items: center; justify-content: center; }
            .info { flex: 1; font-size: 11px; min-width: 0; }
            .info .label { font-size: 8px; opacity: 0.7; text-transform: uppercase; }
            .info .val-name { font-size: 13px; font-weight: 800; color: white; margin-bottom: 3px; }
            .info .val-id { font-size: 11px; font-weight: 800; color: #fef08a; margin-bottom: 3px; }
            .qr-box { background: white; padding: 4px; border-radius: 8px; width: 62px; height: 62px; flex-shrink: 0; }
            .qr-box img { width: 100%; height: 100%; display: block; }
            .card-footer { margin-top: 8px; padding-top: 6px; border-top: 1px solid rgba(255,255,255,0.15); font-size: 8px; opacity: 0.85; text-align: center; }
            @media print { body { background: white; padding: 0; } .no-print { display: none; } }
          </style>
        </head>
        <body>
          <div class="header-print no-print">
            <h2>ServeCircle Encrypted Worker ID Card</h2>
            <p>Scannable inside the ServeCircle platform (15-second security view)</p>
            <button onclick="window.print()" style="margin-top:12px; padding:10px 20px; background:#2563eb; color:white; border:none; border-radius:6px; font-weight:700; cursor:pointer;">
              Print / Save as PDF
            </button>
          </div>
          <div class="id-card">
            <div class="card-header">
              <div class="brand"><span style="background:#2563eb; padding:2px 6px; border-radius:4px;">SC</span> ServeCircle</div>
              <span class="badge">${isVerified ? `VERIFIED ${levelLabel}` : 'PENDING'}</span>
            </div>
            <div class="card-body">
              ${avatarHtml}
              <div class="info">
                <div class="label">Worker Name</div>
                <div class="val-name">${name}</div>
                <div class="label">Worker ID</div>
                <div class="val-id">${workerIdCode}</div>
                <div class="label">Approved Skills</div>
                <div style="color:#93c5fd; font-weight:700;">${role}</div>
              </div>
              <div class="qr-box">${qrDataUrl ? `<img src="${qrDataUrl}" alt="Encrypted QR" />` : ''}</div>
            </div>
            ${jrSummary?.isJunior ? `<div style="margin-top:6px; font-size:8px; color:#e2e8f0;">Supervised: ${jrSummary.progress?.completed ?? 0}/${jrSummary.progress?.required ?? 20}${jrSummary.primaryMentor ? ` · Mentor: ${jrSummary.primaryMentor.fullName} (${jrSummary.primaryMentor.workerCode})` : ''}</div>` : ''}
            <div class="card-footer">Encrypted ServeCircle-Only ID · Scan inside ServeCircle App to verify</div>
          </div>
          <script>setTimeout(() => window.print(), 500);</script>
        </body>
      </html>
    `;

    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.8)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1200,
          padding: '16px',
        }}
      >
        <motion.div
          initial={{ scale: 0.92, y: 16 }}
          animate={{ scale: 1, y: 0 }}
          exit={{ scale: 0.92, y: 16 }}
          style={{
            background: 'white',
            borderRadius: '22px',
            padding: '22px',
            maxWidth: '460px',
            width: '100%',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.28)',
            maxHeight: '90dvh',
            overflowY: 'auto',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 800, margin: 0, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                ServeCircle Official ID Card
                <HiOutlineShieldCheck style={{ color: '#2563eb', fontSize: '1.25rem' }} />
              </h3>
              <p style={{ fontSize: '0.76rem', color: '#64748b', margin: '2px 0 0' }}>
                Encrypted QR · Download PNG or Print · Scannable inside ServeCircle
              </p>
            </div>
            <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.3rem', color: '#64748b' }}>
              <HiXMark />
            </button>
          </div>

          <div
            ref={printRef}
            style={{
              background: 'linear-gradient(135deg, #1e3a5f 0%, #0f172a 100%)',
              borderRadius: '16px',
              padding: '18px',
              color: 'white',
              border: '2px solid #38bdf8',
              boxShadow: '0 12px 24px rgba(0, 0, 0, 0.28)',
              marginBottom: '14px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ background: '#2563eb', color: 'white', width: '30px', height: '30px', borderRadius: '8px', fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.85rem' }}>
                  SC
                </div>
                <span style={{ fontWeight: 900, fontSize: '1.05rem' }}>ServeCircle</span>
              </div>
              <span style={{ fontSize: '0.65rem', background: isVerified ? '#22c55e' : '#f59e0b', color: 'white', fontWeight: 800, padding: '3px 10px', borderRadius: '999px' }}>
                {isVerified ? `VERIFIED ${levelLabel}` : 'PENDING'}
              </span>
            </div>

            <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
              {photo ? (
                <img
                  src={photo}
                  alt={name}
                  style={{ width: '64px', height: '64px', borderRadius: '10px', objectFit: 'cover', border: '2px solid #38bdf8', flexShrink: 0 }}
                />
              ) : (
                <div style={{ width: '64px', height: '64px', borderRadius: '10px', background: '#1e293b', border: '2px solid #38bdf8', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem', fontWeight: 800, color: '#93c5fd', flexShrink: 0 }}>
                  {initials}
                </div>
              )}

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '0.65rem', opacity: 0.7, textTransform: 'uppercase' }}>Worker Name</div>
                <div style={{ fontSize: '1.05rem', fontWeight: 900, color: 'white', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</div>

                <div style={{ fontSize: '0.65rem', opacity: 0.7, textTransform: 'uppercase', marginTop: '3px' }}>Worker ID</div>
                <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#fef08a' }}>{workerIdCode}</div>

                <div style={{ fontSize: '0.65rem', opacity: 0.7, textTransform: 'uppercase', marginTop: '3px' }}>Approved Skills</div>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#93c5fd', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{role}</div>
              </div>

              <div style={{ background: 'white', padding: '5px', borderRadius: '10px', flexShrink: 0, width: '78px', height: '78px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="Encrypted ServeCircle QR" style={{ width: '100%', height: '100%', display: 'block' }} />
                ) : (
                  <span style={{ fontSize: '0.62rem', color: '#475569', textAlign: 'center' }}>QR Inactive</span>
                )}
              </div>
            </div>

            {jrSummary?.isJunior && (
              <div style={{ marginTop: '10px', padding: '8px 10px', borderRadius: '10px', background: 'rgba(255,255,255,0.1)', fontSize: '0.7rem', color: '#e2e8f0', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                <div>
                  <strong>Supervised Progress:</strong> {jrSummary.progress?.completed ?? 0} / {jrSummary.progress?.required ?? 20} Services
                  {jrSummary.avgMentorRating != null ? ` · Avg Rating: ${jrSummary.avgMentorRating}/5 ★` : ''}
                </div>
                {jrSummary.primaryMentor && (
                  <div>
                    <strong>Senior Mentor:</strong> {jrSummary.primaryMentor.fullName} ({jrSummary.primaryMentor.workerCode})
                  </div>
                )}
              </div>
            )}

            <div style={{ marginTop: '12px', paddingTop: '8px', borderTop: '1px solid rgba(255,255,255,0.15)', fontSize: '0.66rem', opacity: 0.88, textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}>
              <HiOutlineLockClosed size={12} /> AES-256 Encrypted · ServeCircle Scanner Only (15s view limit)
            </div>
          </div>

          {onPhotoSelect && (
            <div style={{ marginBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', background: '#f8fafc', padding: '8px 12px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              <span style={{ fontSize: '0.76rem', color: '#475569', fontWeight: 600 }}>
                {photo ? 'Photo changes update your ID Card immediately.' : 'Add your profile photo to complete your ID Card.'}
              </span>
              <label
                htmlFor="id-card-modal-photo-input"
                className="btn btn-outline btn-sm"
                style={{ cursor: photoBusy ? 'wait' : 'pointer', flexShrink: 0 }}
              >
                <HiOutlineCamera size={15} /> {photoBusy ? 'Saving...' : photo ? 'Change Photo' : 'Add Photo'}
              </label>
              <input
                id="id-card-modal-photo-input"
                type="file"
                accept="image/*"
                capture="user"
                disabled={photoBusy}
                onChange={onPhotoSelect}
                style={{ display: 'none' }}
              />
            </div>
          )}

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1.4, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              onClick={handleDownloadPng}
              disabled={downloading || !qrDataUrl}
            >
              <HiOutlineArrowDownTray size={17} /> {downloading ? 'Preparing...' : 'Download PNG'}
            </button>
            <button
              type="button"
              className="btn btn-outline"
              style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              onClick={handlePrint}
              disabled={!qrDataUrl}
            >
              <HiPrinter size={17} /> Print / PDF
            </button>
            <button type="button" className="btn btn-outline" onClick={onClose}>
              Close
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

export default WorkerIDCardModal;
