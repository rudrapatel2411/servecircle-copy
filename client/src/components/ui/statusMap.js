/**
 * ServeCircle Single-Source-of-Truth Status Map
 * Maps raw status strings to ServeCircle Glass UI template semantic classes:
 * ok (green), wn (amber), er (coral), inf (blue), tl (teal), vi (violet), rs (rose), sl (slate)
 * plus compatibility s-* aliases.
 */
export function statusToTone(rawStatus) {
  if (!rawStatus) return 'sl';
  const s = String(rawStatus).toLowerCase().trim().replace(/_/g, '-').replace(/\s+/g, '-');

  if (['completed', 'complete', 'paid', 'verified', 'approved', 'success', 'resolved', 'active', 'analyzed', 'healthy', 'closed'].includes(s)) {
    return 'ok';
  }
  if (['pending', 'awaiting', 'awaiting-payment', 'pending-worker-acceptance', 'queued', 'due', 'warning', 'analyzing', 'processing', 'paused', 'cant-resolve', 'open', 'requested', 'searching'].includes(s)) {
    return 'wn';
  }
  if (['cancelled', 'canceled', 'failed', 'rejected', 'refunded', 'danger', 'emergency', 'error', 'not-found', 'offline', 'no-worker-found', 'worker-rejected', 'dropped-out'].includes(s)) {
    return 'er';
  }
  if (['assigned', 'allocated', 'dispatched', 'info', 'scheduled', 'readytojoin', 'uploaded', 'online'].includes(s)) {
    return 'inf';
  }
  if (['confirmed', 'accepted', 'booked'].includes(s)) {
    return 'tl';
  }
  if (['in-progress', 'ongoing', 'working', 'started', 'en-route', 'arrived', 'otp-verified', 'in-training'].includes(s)) {
    return 'vi';
  }
  if (['offer', 'promo', 'featured'].includes(s)) {
    return 'rs';
  }
  return 'sl';
}

const TONE_TO_LEGACY = {
  ok: 's-ok',
  wn: 's-warn',
  er: 's-bad',
  inf: 's-info',
  tl: 's-teal',
  vi: 's-violet',
  rs: 's-rose',
  sl: 's-slate',
};

export function statusToClass(rawStatus) {
  const tone = statusToTone(rawStatus);
  return `${tone} ${TONE_TO_LEGACY[tone] || 's-slate'}`;
}

export default statusToClass;
