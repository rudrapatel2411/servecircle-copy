import { io } from 'socket.io-client';
import { getSession } from './authSession';

const PREFS_STORAGE_KEY = 'sc_realtime_prefs';

const DEFAULT_PREFS = {
  soundEnabled: true,
  vibrationEnabled: true,
  pushEnabled: true,
  quietReminders: false,
};

let socketInstance = null;
let connectedToken = null;
let audioCtx = null;
let audioUnlocked = false;
let lastUrgentAlertAt = 0;

const listeners = new Map();

export function getRealtimePrefs() {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function setRealtimePrefs(nextPrefs) {
  const merged = { ...getRealtimePrefs(), ...nextPrefs };
  localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(merged));
  return merged;
}

export function isAudioUnlocked() {
  return audioUnlocked || (audioCtx && audioCtx.state === 'running');
}

export async function unlockAlertAudio() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    if (!audioCtx) {
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }
    // Silent warm-up pulse inside user gesture
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    gain.gain.value = 0.0001;
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.02);
    audioUnlocked = true;
    return true;
  } catch {
    return false;
  }
}

export async function playAlertSound(priority = 'NORMAL') {
  const prefs = getRealtimePrefs();
  if (!prefs.soundEnabled) return { played: false, reason: 'disabled' };

  const nowMs = Date.now();
  if (priority !== 'URGENT' && prefs.quietReminders) {
    return { played: false, reason: 'quiet_mode' };
  }
  // Prevent spam stacking of loud chimes within 2.5 seconds
  if (priority === 'URGENT' && nowMs - lastUrgentAlertAt < 2500) {
    return { played: false, reason: 'cooldown' };
  }

  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return { played: false, reason: 'unsupported' };
    if (!audioCtx) {
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume().catch(() => {});
    }
    if (audioCtx.state !== 'running') {
      audioUnlocked = false;
      return { played: false, reason: 'autoplay_blocked' };
    }

    audioUnlocked = true;
    if (priority === 'URGENT') {
      lastUrgentAlertAt = nowMs;
      // Distinct double-pulse urgent chime for worker job dispatch
      const pattern = [
        { freq: 880, start: 0, dur: 0.14 },
        { freq: 1174.66, start: 0.16, dur: 0.18 },
        { freq: 1318.5, start: 0.4, dur: 0.24 },
      ];
      for (const note of pattern) {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = note.freq;
        gain.gain.setValueAtTime(0.001, audioCtx.currentTime + note.start);
        gain.gain.exponentialRampToValueAtTime(0.22, audioCtx.currentTime + note.start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + note.start + note.dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(audioCtx.currentTime + note.start);
        osc.stop(audioCtx.currentTime + note.start + note.dur + 0.02);
      }
    } else {
      // Soft single chime for booking status updates / reminders
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 660;
      gain.gain.setValueAtTime(0.001, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.12, audioCtx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.18);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.2);
    }
    return { played: true };
  } catch {
    return { played: false, reason: 'autoplay_blocked' };
  }
}

export function triggerAlertVibration(priority = 'NORMAL') {
  const prefs = getRealtimePrefs();
  if (!prefs.vibrationEnabled) return false;
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    return navigator.vibrate(priority === 'URGENT' ? [220, 100, 220, 100, 320] : [120]);
  }
  return false;
}

export function showBrowserNotification(title, body, onClick) {
  const prefs = getRealtimePrefs();
  if (!prefs.pushEnabled) return null;
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return null;
  if (Notification.permission !== 'granted') return null;
  try {
    const n = new Notification(title, {
      body,
      tag: title,
    });
    if (onClick) {
      n.onclick = () => {
        window.focus();
        onClick();
        n.close();
      };
    }
    return n;
  } catch {
    return null;
  }
}

export async function requestBrowserNotificationPermission() {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission || 'denied';
  }
}

function dispatchEventToListeners(eventName, payload) {
  const set = listeners.get(eventName);
  if (set) {
    for (const cb of set) {
      try {
        cb(payload);
      } catch (err) {
        console.error(`Realtime listener error (${eventName}):`, err);
      }
    }
  }
}

const KNOWN_EVENTS = [
  'connect',
  'disconnect',
  'booking:requests:sync',
  'booking:fast_request',
  'booking:advance_request',
  'booking:emergency_request',
  'booking:emergency_assigned',
  'booking:request_removed',
  'booking:matching_stage',
  'booking:status_updated',
  'booking:otp_ready',
  'booking:quote_received',
  'booking:quote_decided',
  'booking:payment_updated',
  'booking:worker_location',
  'notification:new',
];

export function connectRealtime() {
  const session = getSession();
  if (!session?.token) return null;

  if (socketInstance && connectedToken === session.token) {
    if (!socketInstance.connected) {
      socketInstance.connect();
    }
    return socketInstance;
  }

  disconnectRealtime();

  connectedToken = session.token;
  const socketUrl = (import.meta.env?.VITE_SOCKET_URL || import.meta.env?.VITE_API_URL || '')
    .trim()
    .replace(/\/+$/, '');
  socketInstance = io(socketUrl || '/', {
    path: '/socket.io',
    auth: { token: session.token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 8000,
  });

  for (const evt of KNOWN_EVENTS) {
    socketInstance.on(evt, (payload) => {
      dispatchEventToListeners(evt, payload);
    });
  }

  return socketInstance;
}

export function disconnectRealtime() {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
  connectedToken = null;
}

export function getRealtimeSocket() {
  return socketInstance;
}

export function emitWorkerHeartbeat(coords = {}) {
  const sock = connectRealtime();
  if (sock && sock.connected) {
    sock.emit('worker:heartbeat', coords);
    return true;
  }
  return false;
}

export function subscribeRealtimeEvent(eventName, callback) {
  connectRealtime();
  if (!listeners.has(eventName)) {
    listeners.set(eventName, new Set());
  }
  listeners.get(eventName).add(callback);
  return () => {
    const set = listeners.get(eventName);
    if (set) {
      set.delete(callback);
    }
  };
}
