import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  HiOutlineBellAlert,
  HiOutlineBolt,
  HiOutlineCheckCircle,
  HiOutlineClock,
  HiOutlineMapPin,
  HiOutlineSpeakerWave,
  HiOutlineSpeakerXMark,
  HiOutlineXMark,
} from 'react-icons/hi2';
import { getSession } from '../utils/authSession';
import {
  fetchWorkerJobsBundle,
  getWorkerSession,
  respondToJobRequest,
  saveWorkerNotificationPrefs,
  sendWorkerHeartbeat,
} from '../pages/worker/workerApi';
import {
  emitWorkerHeartbeat,
  getRealtimePrefs,
  playAlertSound,
  requestBrowserNotificationPermission,
  setRealtimePrefs,
  showBrowserNotification,
  subscribeRealtimeEvent,
  triggerAlertVibration,
  unlockAlertAudio,
} from '../utils/realtimeClient';

const ACTIVE_BOOKING_STATUSES = [
  'ACCEPTED',
  'CONFIRMED',
  'ASSIGNED',
  'EN_ROUTE',
  'ARRIVED',
  'OTP_VERIFIED',
  'IN_PROGRESS',
];

function distanceMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatCountdown(expiresAt) {
  if (!expiresAt) return '00:00';
  const sec = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export default function WorkerFastPopupOverlay() {
  const navigate = useNavigate();
  const workerSession = getWorkerSession() || getSession();
  const token = workerSession?.token;
  const user = workerSession?.user;
  const canOperate = Boolean(user?.workerAccess?.canAccessJobRequests);
  const canAcceptIndependent = Boolean(user?.workerAccess?.canAccessIndependentJobs);

  const [requests, setRequests] = useState([]);
  const [prefs, setPrefs] = useState(() => getRealtimePrefs());
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [feedback, setFeedback] = useState('');
  const [gpsWarning, setGpsWarning] = useState('');
  const [hasActiveBooking, setHasActiveBooking] = useState(false);
  const [dutyStatusLocal, setDutyStatusLocal] = useState(() =>
    String(user?.dutyStatus || 'offline').toLowerCase()
  );
  const [tick, setTick] = useState(0);
  const seenIdsRef = useRef(new Set());
  const lastSentGpsRef = useRef({ lat: null, lng: null, ts: 0 });

  const showNotice = (msg) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 4500);
  };

  const triggerUrgentFeedback = async (reqItem) => {
    const soundRes = await playAlertSound('URGENT');
    if (soundRes?.reason === 'autoplay_blocked') {
      setAudioBlocked(true);
    }
    triggerAlertVibration('URGENT');
    showBrowserNotification(
      `New ${reqItem.bookingMode || 'FAST'} Job: ${reqItem.serviceName}`,
      `${reqItem.approxLocation || ''} · Est. ₹${reqItem.estimatedEarning || ''}`,
      () => navigate('/worker/jobs')
    );
  };

  // Sync valid pending requests + active booking flag initially & via Socket.IO
  useEffect(() => {
    if (!token || !canOperate) return undefined;

    const syncBundle = () => {
      fetchWorkerJobsBundle(token)
        .then((bundle) => {
          const list = (bundle.pendingRequests || []).filter((r) => r.bookingMode === 'FAST');
          setRequests(list);
          for (const r of list) {
            seenIdsRef.current.add(r.bookingId);
          }
          const active = (bundle.jobs || []).some((j) => ACTIVE_BOOKING_STATUSES.includes(j.status));
          setHasActiveBooking(active);
          if (bundle.presence?.dutyStatus) {
            setDutyStatusLocal(String(bundle.presence.dutyStatus).toLowerCase());
          }
        })
        .catch(() => { });
    };

    syncBundle();
    const onDutyEvt = (e) => {
      if (e.detail?.dutyStatus) {
        setDutyStatusLocal(String(e.detail.dutyStatus).toLowerCase());
      }
    };
    window.addEventListener('servecircle:duty-changed', onDutyEvt);
    window.addEventListener('servecircle:worker-job-updated', syncBundle);

    const unsubSync = subscribeRealtimeEvent('booking:requests:sync', (payload) => {
      const validFast = (payload?.requests || []).filter((r) => r.bookingMode === 'FAST');
      setRequests(validFast);
      for (const r of validFast) {
        if (!seenIdsRef.current.has(r.bookingId)) {
          seenIdsRef.current.add(r.bookingId);
          triggerUrgentFeedback(r);
        }
      }
    });

    const unsubNew = subscribeRealtimeEvent('booking:fast_request', (payload) => {
      if (!payload?.bookingId) return;
      setRequests((prev) => {
        if (prev.some((x) => x.bookingId === payload.bookingId)) return prev;
        return [payload, ...prev];
      });
      if (!seenIdsRef.current.has(payload.bookingId)) {
        seenIdsRef.current.add(payload.bookingId);
        triggerUrgentFeedback(payload);
      }
    });

    const unsubRemoved = subscribeRealtimeEvent('booking:request_removed', (payload) => {
      if (!payload?.bookingId && !payload?.requestId) return;
      setRequests((prev) =>
        prev.filter(
          (r) =>
            r.bookingId !== payload.bookingId &&
            (!payload.requestId || r.requestId !== payload.requestId)
        )
      );
      if (payload.reason === 'ALREADY_ASSIGNED') {
        showNotice('Job was just claimed by another Senior specialist.');
      } else if (payload.reason === 'CANCELLED') {
        showNotice('Customer cancelled that request.');
      }
    });

    const unsubEmergency = subscribeRealtimeEvent('booking:emergency_assigned', (payload) => {
      if (!payload?.bookingId) return;
      playAlertSound('URGENT');
      triggerAlertVibration('URGENT');
      showBrowserNotification(
        `🚨 Admin Emergency Dispatch: ${payload.serviceName || 'Urgent Job'}`,
        `${payload.customerName || 'Customer'} (${payload.address || ''})`,
        () => navigate('/worker/jobs')
      );
      showNotice(
        `🚨 Admin Dispatched ${payload.serviceName || 'Emergency Job'} (${payload.bookingCode || ''}) — Open Active Jobs!`
      );
      syncBundle();
      window.dispatchEvent(new CustomEvent('servecircle:worker-job-updated'));
    });

    const unsubJuniorAssigned = subscribeRealtimeEvent('booking:junior_assigned', (payload) => {
      if (!payload?.bookingId) return;
      if (!payload.removed) {
        playAlertSound('URGENT');
        triggerAlertVibration('URGENT');
        showBrowserNotification(
          `Supervised Job Assigned by ${payload.seniorName || 'Senior Mentor'}`,
          `${payload.serviceName || 'Field Job'} · ${payload.siteSummary || ''}`,
          () => navigate('/worker/jobs?tab=supervised')
        );
        showNotice(
          `🤝 Senior ${payload.seniorName || ''} assigned you to ${payload.serviceName || 'a supervised job'} (${payload.bookingCode || ''}) — Open Supervised Jobs!`
        );
      } else {
        showNotice(`Supervised companion assignment updated for ${payload.bookingCode || 'booking'}.`);
      }
      syncBundle();
      window.dispatchEvent(new CustomEvent('servecircle:worker-job-updated'));
    });

    const unsubJuniorAck = subscribeRealtimeEvent('booking:junior_acknowledged', (payload) => {
      if (!payload?.bookingId) return;
      playAlertSound('NORMAL');
      showNotice(
        `✅ ${payload.juniorName || 'Junior'} confirmed (${payload.ackStatus === 'WITH_SENIOR' ? 'Joined on Site' : 'Ready to Accompany'}) for ${payload.bookingCode || ''}.`
      );
      syncBundle();
      window.dispatchEvent(new CustomEvent('servecircle:worker-job-updated'));
    });

    const unsubPromoted = subscribeRealtimeEvent('worker:promoted_senior', (payload) => {
      playAlertSound('URGENT');
      showNotice(
        `🎉 Promoted to SENIOR Worker (${payload?.completedCount || 20}/${payload?.requiredCount || 20} services approved)! Refreshing cockpit...`
      );
      window.dispatchEvent(new CustomEvent('servecircle:worker-profile-refreshed'));
      window.dispatchEvent(new CustomEvent('servecircle:worker-job-updated'));
    });

    const unsubHold = subscribeRealtimeEvent('worker:junior_review_hold', (payload) => {
      playAlertSound('NORMAL');
      showNotice(
        `📝 Senior Review Feedback received (${payload?.completedCount || ''}/${payload?.extendedRequired || 25} services required). Open Supervised Jobs to view details.`
      );
      syncBundle();
      window.dispatchEvent(new CustomEvent('servecircle:worker-job-updated'));
    });

    return () => {
      window.removeEventListener('servecircle:duty-changed', onDutyEvt);
      window.removeEventListener('servecircle:worker-job-updated', syncBundle);
      unsubSync();
      unsubNew();
      unsubRemoved();
      unsubEmergency();
      unsubJuniorAssigned();
      unsubJuniorAck();
      unsubPromoted();
      unsubHold();
    };
  }, [token, canOperate]);

  // 1s UI countdown ticker (auto-hides expired requests locally; server remains source of truth)
  useEffect(() => {
    if (requests.length === 0) return undefined;
    const timer = setInterval(() => {
      setTick((v) => v + 1);
      const now = Date.now();
      setRequests((prev) => prev.filter((r) => !r.expiresAt || new Date(r.expiresAt).getTime() > now));
    }, 1000);
    return () => clearInterval(timer);
  }, [requests.length]);

  // Movement-based & interval-throttled live GPS tracking while online OR during an active booking
  useEffect(() => {
    const shouldTrack = Boolean(token && canOperate && (dutyStatusLocal === 'online' || hasActiveBooking));
    if (!shouldTrack) {
      setGpsWarning('');
      return undefined;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsWarning('GPS unavailable in this browser. FAST matching paused.');
      sendWorkerHeartbeat(token, { locationPermissionState: 'unavailable' }).catch(() => { });
      return undefined;
    }

    const transmitLocation = (coords) => {
      const now = Date.now();
      const prev = lastSentGpsRef.current;
      const movedM =
        prev.lat !== null && prev.lng !== null
          ? distanceMeters(prev.lat, prev.lng, coords.latitude, coords.longitude)
          : Infinity;

      // Throttle: send only if moved >= 25 meters OR >= 25 seconds since last update
      if (movedM < 25 && now - prev.ts < 25000) return;

      lastSentGpsRef.current = { lat: coords.latitude, lng: coords.longitude, ts: now };
      setGpsWarning('');

      const payload = {
        latitude: Number(coords.latitude.toFixed(6)),
        longitude: Number(coords.longitude.toFixed(6)),
        accuracyMeters: Math.round(coords.accuracy || 0),
        locationPermissionState: 'granted',
      };
      window.dispatchEvent(
        new CustomEvent('servecircle:worker-gps-updated', {
          detail: {
            permission: 'granted',
            lat: payload.latitude,
            lng: payload.longitude,
            accuracyM: payload.accuracyMeters,
            updatedAt: new Date(now).toISOString(),
          },
        })
      );
      const sentSocket = emitWorkerHeartbeat(payload);
      if (!sentSocket) {
        sendWorkerHeartbeat(token, payload).catch(() => { });
      }
    };

    const watchId = navigator.geolocation.watchPosition(
      (pos) => transmitLocation(pos.coords),
      (geoErr) => {
        if (geoErr?.code === 1) {
          setGpsWarning('GPS permission revoked — unavailable for new FAST jobs until re-enabled.');
          window.dispatchEvent(new CustomEvent('servecircle:worker-gps-updated', { detail: { permission: 'denied' } }));
          sendWorkerHeartbeat(token, { locationPermissionState: 'denied' }).catch(() => { });
          return;
        }
        // On laptop high-accuracy timeout/unavailable, try standard Wi-Fi location before marking unavailable
        navigator.geolocation.getCurrentPosition(
          (pos) => transmitLocation(pos.coords),
          (fallbackErr) => {
            if (fallbackErr?.code === 1) {
              setGpsWarning('GPS permission revoked — unavailable for new FAST jobs until re-enabled.');
              window.dispatchEvent(new CustomEvent('servecircle:worker-gps-updated', { detail: { permission: 'denied' } }));
              sendWorkerHeartbeat(token, { locationPermissionState: 'denied' }).catch(() => { });
              return;
            }
            setGpsWarning('Device location temporarily slow — keeping last known GPS...');
            // Do not wipe active worker pin from customer map on transient timeout when we already have a GPS fix
            if (lastSentGpsRef.current.lat === null && fallbackErr?.code === 2) {
              window.dispatchEvent(new CustomEvent('servecircle:worker-gps-updated', { detail: { permission: 'unavailable' } }));
              sendWorkerHeartbeat(token, { locationPermissionState: 'unavailable' }).catch(() => { });
            }
          },
          { enableHighAccuracy: false, maximumAge: 60000, timeout: 8000 }
        );
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 8000 }
    );

    // Periodic heartbeat keep-alive every 25s even if stationary
    const keepAlive = setInterval(() => {
      const now = Date.now();
      if (now - lastSentGpsRef.current.ts >= 25000) {
        navigator.geolocation.getCurrentPosition(
          (pos) => transmitLocation(pos.coords),
          () => { },
          { enableHighAccuracy: true, maximumAge: 15000, timeout: 8000 }
        );
      }
    }, 25000);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      clearInterval(keepAlive);
    };
  }, [token, canOperate, dutyStatusLocal, hasActiveBooking]);

  const handleToggleSound = async () => {
    const next = setRealtimePrefs({ soundEnabled: !prefs.soundEnabled });
    setPrefs(next);
    if (next.soundEnabled) {
      await unlockAlertAudio();
      await requestBrowserNotificationPermission();
      setAudioBlocked(false);
    }
    if (token) {
      saveWorkerNotificationPrefs(token, next).catch(() => { });
    }
  };

  const handleEnableAudio = async () => {
    const ok = await unlockAlertAudio();
    await requestBrowserNotificationPermission();
    if (ok) {
      setAudioBlocked(false);
      await playAlertSound('NORMAL');
    }
  };

  const handleAccept = async (reqItem) => {
    if (!token) return;
    setBusyId(reqItem.bookingId);
    try {
      await respondToJobRequest(token, reqItem.bookingId, 'accept');
      setRequests((prev) => prev.filter((r) => r.bookingId !== reqItem.bookingId));
      window.dispatchEvent(new CustomEvent('servecircle:worker-job-updated'));
      showNotice(`Accepted ${reqItem.serviceName}! Redirecting to Job Cockpit...`);
      navigate('/worker/jobs');
    } catch (err) {
      showNotice(err.message || 'Could not claim this request.');
      if (String(err.message || '').toLowerCase().includes('assigned') || String(err.message || '').toLowerCase().includes('expired')) {
        setRequests((prev) => prev.filter((r) => r.bookingId !== reqItem.bookingId));
      }
    } finally {
      setBusyId('');
    }
  };

  const handleIgnore = async (reqItem) => {
    if (!token) return;
    setBusyId(reqItem.bookingId);
    try {
      await respondToJobRequest(token, reqItem.bookingId, 'ignore');
      setRequests((prev) => prev.filter((r) => r.bookingId !== reqItem.bookingId));
    } catch {
      setRequests((prev) => prev.filter((r) => r.bookingId !== reqItem.bookingId));
    } finally {
      setBusyId('');
    }
  };

  if (!canOperate) return null;
  if (requests.length === 0 && !audioBlocked && !feedback && !gpsWarning) return null;

  void tick;

  return (
    <div
      style={{
        position: 'fixed',
        right: '16px',
        bottom: '84px',
        zIndex: 1500,
        width: 'min(390px, calc(100vw - 28px))',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
      }}
    >
      {gpsWarning && (
        <div
          style={{
            background: '#fef2f2',
            color: '#991b1b',
            border: '1px solid #fecaca',
            padding: '10px 14px',
            borderRadius: '14px',
            fontSize: '0.8rem',
            fontWeight: 700,
            boxShadow: '0 10px 24px rgba(0,0,0,0.12)',
          }}
        >
          {gpsWarning}
        </div>
      )}
      {audioBlocked && (
        <div
          style={{
            background: '#1e293b',
            color: '#fff',
            padding: '10px 14px',
            borderRadius: '14px',
            boxShadow: '0 14px 30px rgba(15, 23, 42, 0.28)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            fontSize: '0.8rem',
          }}
        >
          <span>Browser muted job chimes until first click.</span>
          <button
            type="button"
            onClick={handleEnableAudio}
            style={{
              background: '#f59e0b',
              color: '#0f172a',
              border: 'none',
              borderRadius: '8px',
              padding: '6px 10px',
              fontWeight: 800,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            Enable Chime
          </button>
        </div>
      )}

      {feedback && (
        <div
          style={{
            background: '#ecfdf5',
            color: '#065f46',
            border: '1px solid #a7f3d0',
            padding: '10px 14px',
            borderRadius: '14px',
            fontSize: '0.84rem',
            fontWeight: 700,
            boxShadow: '0 10px 24px rgba(0,0,0,0.12)',
          }}
        >
          <HiOutlineCheckCircle style={{ verticalAlign: 'middle', marginRight: '6px' }} />
          {feedback}
        </div>
      )}

      {requests.map((req) => (
        <div
          key={req.bookingId}
          style={{
            background: '#ffffff',
            borderRadius: '18px',
            border: '2px solid #2563eb',
            boxShadow: '0 20px 44px rgba(15, 23, 42, 0.22)',
            padding: '16px',
            animation: 'fadeInUp 0.2s ease',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                background: '#dbeafe',
                color: '#1d4ed8',
                padding: '4px 10px',
                borderRadius: '999px',
                fontSize: '0.72rem',
                fontWeight: 800,
              }}
            >
              <HiOutlineBolt /> URGENT FAST REQUEST
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#dc2626', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                <HiOutlineClock /> {formatCountdown(req.expiresAt)}
              </span>
              <button
                type="button"
                onClick={handleToggleSound}
                title={prefs.soundEnabled ? 'Mute alert chime' : 'Enable alert chime'}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#475569', fontSize: '1.05rem', padding: 0 }}
              >
                {prefs.soundEnabled ? <HiOutlineSpeakerWave /> : <HiOutlineSpeakerXMark />}
              </button>
            </div>
          </div>

          <h4 style={{ margin: '0 0 4px 0', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
            {req.serviceName}
          </h4>
          <div style={{ fontSize: '0.78rem', color: '#475569', marginBottom: '8px' }}>
            {req.categoryName} · Est. Take-Home <strong style={{ color: '#047857' }}>₹{req.estimatedEarning}</strong>
          </div>

          <div style={{ fontSize: '0.82rem', color: '#334155', background: '#f8fafc', padding: '10px', borderRadius: '10px', marginBottom: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px', fontWeight: 600 }}>
              <HiOutlineMapPin /> {req.approxLocation}
              {typeof req.distanceKm === 'number' ? ` (${req.distanceKm.toFixed(1)} km away)` : ''}
            </div>
            <div style={{ color: '#475569' }}>{req.workDescription}</div>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ flex: 1 }}
              disabled={busyId === req.bookingId}
              onClick={() => handleIgnore(req)}
            >
              <HiOutlineXMark /> Ignore
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ flex: 1.8 }}
              disabled={busyId === req.bookingId || !canAcceptIndependent}
              onClick={() => handleAccept(req)}
            >
              <HiOutlineBellAlert />{' '}
              {busyId === req.bookingId ? 'Claiming...' : canAcceptIndependent ? 'Accept Job' : 'Senior Required'}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
