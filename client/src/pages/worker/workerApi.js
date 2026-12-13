import { isTokenExpired, requestApi, requestAuth, saveSession, clearSession } from '../../utils/authSession.js';

const WORKER_SESSION_KEY = 'servecircle_worker_session';

export const getWorkerSession = () => {
  let raw = localStorage.getItem(WORKER_SESSION_KEY);
  if (!raw) {
    raw = localStorage.getItem('servecircle_session');
  }
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw);
    if (parsed?.token && parsed?.user?.role === 'worker') {
      if (isTokenExpired(parsed.token)) {
        clearWorkerSession();
        return null;
      }
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
};

export const setWorkerSession = (session) => {
  localStorage.setItem(WORKER_SESSION_KEY, JSON.stringify(session));
  localStorage.setItem('servecircle_session', JSON.stringify(session));
};

export const clearWorkerSession = () => {
  clearSession();
};

export const loginWorker = async (email, password) => {
  const data = await requestAuth('/api/auth/login', { email, password });
  const session = { token: data.token, user: data.user };
  saveSession(session);
  return session;
};

export const fetchCurrentAuth = async (token) => {
  const data = await requestApi('/api/auth/me', { token });
  return data.user;
};

export const fetchWorkerDashboard = async (token) =>
  requestApi('/api/worker/dashboard', { token });

export const fetchWorkerAccess = async (token) => {
  const data = await requestApi('/api/worker/access', { token });
  return data.access;
};

export const fetchWorkerProfile = async (token) => {
  const data = await requestApi('/api/worker/profile', { token });
  return data.profile;
};

export const updateWorkerProfile = async (token, updates) => {
  const data = await requestApi('/api/worker/profile', { method: 'PUT', token, body: updates });
  return data.profile;
};

export const fetchServiceCatalog = async () => {
  const data = await requestApi('/api/catalog/categories');
  return data.categories || [];
};

export const applyForSkills = async (token, payload) =>
  requestApi('/api/worker/applications', { method: 'POST', token, body: payload });

export const respondToInfoRequest = async (token, applicationId, response) =>
  requestApi(`/api/worker/applications/${applicationId}/respond-info`, {
    method: 'POST',
    token,
    body: { response },
  });

export const confirmAssessmentAppointment = async (token, appointmentId) =>
  requestApi(`/api/worker/appointments/${appointmentId}/confirm`, {
    method: 'POST',
    token,
  });

export const fetchWorkerTraining = async (token) =>
  requestApi('/api/worker/training', { token });

export const completeWorkerTraining = async (token, moduleCode) =>
  requestApi(`/api/worker/training/${moduleCode}/complete`, { method: 'POST', token });

export const fetchWorkerTrainingCatalog = async (token) =>
  requestApi('/api/worker/training/catalog', { token });

export const fetchWorkerTrainingCurrent = async (token) =>
  requestApi('/api/worker/training/current', { token });

export const requestRookieTraining = async (token, payload) =>
  requestApi('/api/worker/training/request', { method: 'POST', token, body: payload });

export const recordRookieVideoOpen = async (token, videoId) =>
  requestApi(`/api/worker/training/videos/${videoId}/open`, { method: 'POST', token });

export const fetchWorkerNotifications = async (token) => {
  const data = await requestApi('/api/worker/notifications', { token });
  return data.notifications || [];
};

export const markWorkerNotificationRead = async (token, id) =>
  requestApi(`/api/worker/notifications/${id}/read`, { method: 'PATCH', token });

export const markAllWorkerNotificationsRead = async (token) =>
  requestApi('/api/worker/notifications/read-all', { method: 'POST', token });

export const fetchWorkerJobs = async (token) => {
  const data = await requestApi('/api/worker/jobs', { token });
  return data.jobs || [];
};

export const fetchWorkerJobsBundle = async (token) =>
  requestApi('/api/worker/jobs', { token });

export const fetchWorkerSchedule = async (token) =>
  requestApi('/api/worker/schedule', { token });

export const fetchWorkerEarnings = async (token) =>
  requestApi('/api/worker/earnings', { token });

export const updateDutyStatus = async (token, payload) =>
  requestApi('/api/worker/duty-status', { method: 'PATCH', token, body: payload });

export const sendWorkerHeartbeat = async (token, payload = {}) =>
  requestApi('/api/worker/presence/heartbeat', { method: 'POST', token, body: payload });

export const saveWorkerNotificationPrefs = async (token, prefs) =>
  requestApi('/api/worker/notification-prefs', { method: 'PATCH', token, body: prefs });

export const respondToJobRequest = async (token, bookingId, action = 'accept', extra = {}) => {
  if (action === 'ignore') {
    return requestApi(`/api/worker/requests/${bookingId}/ignore`, { method: 'POST', token });
  }
  if (action === 'advance') {
    return requestApi(`/api/worker/requests/${bookingId}/advance-respond`, {
      method: 'POST',
      token,
      body: extra,
    });
  }
  return requestApi(`/api/worker/requests/${bookingId}/accept`, { method: 'POST', token });
};

export const updateWorkerJobStatus = async (token, bookingId, stage, body = {}) => {
  const stageMap = {
    EN_ROUTE: 'en-route',
    ARRIVED: 'arrived',
    IN_PROGRESS: 'start',
    COMPLETED: 'complete',
  };
  const endpoint = stageMap[stage] || stage;
  return requestApi(`/api/worker/bookings/${bookingId}/${endpoint}`, {
    method: 'POST',
    token,
    body,
  });
};

export const updateWorkerWorkflowState = async (token, bookingId, workflowState) =>
  requestApi(`/api/worker/bookings/${bookingId}/workflow`, {
    method: 'PATCH',
    token,
    body: { workflowState },
  });

export const verifyWorkerOtp = async (token, bookingId, otp, autoStart = false) =>
  requestApi(`/api/worker/bookings/${bookingId}/verify-otp`, {
    method: 'POST',
    token,
    body: { otp, autoStart },
  });

export const fetchWorkerActivity = async () => ({ sessions: [], summary: {} });

export const fetchWorkerAvailability = async (token) => {
  const data = await requestApi('/api/worker/schedule', { token });
  return { slots: data.availabilities || [], leaves: data.leaves || [] };
};

export const saveWorkerAvailability = async (token, slots) =>
  requestApi('/api/worker/availability', { method: 'PUT', token, body: { slots } });

export const requestWorkerLeave = async (token, leave) =>
  requestApi('/api/worker/leave', { method: 'POST', token, body: leave });

export const deleteWorkerLeave = async (token, id) =>
  requestApi(`/api/worker/leave/${id}`, { method: 'DELETE', token });

export const fetchBookingMessages = async () => [];
export const sendBookingMessage = async () => ({ ok: true });
export const initiateBookingCall = async () => ({ ok: true });

export const uploadBookingProof = async (token, bookingId, payload) =>
  requestApi(`/api/worker/bookings/${bookingId}/proofs`, {
    method: 'POST',
    token,
    body: payload,
  });

export const deleteBookingProof = async (token, bookingId, proofId) =>
  requestApi(`/api/worker/bookings/${encodeURIComponent(bookingId)}/proofs/${encodeURIComponent(proofId)}`, {
    method: 'DELETE',
    token,
  });

export const fetchBookingProofs = async () => [];

export const submitQuoteRevision = async (token, bookingId, payload) =>
  requestApi(`/api/worker/bookings/${bookingId}/quotations`, {
    method: 'POST',
    token,
    body: payload,
  });

export const fetchQuoteRevisions = async () => [];
export const decideQuoteRevision = async () => ({ ok: true });

export const collectCodPayment = async (token, bookingId) =>
  requestApi(`/api/worker/bookings/${bookingId}/collect-cash`, {
    method: 'POST',
    token,
  });

export const fetchPayoutAccount = async (token) => {
  const data = await requestApi('/api/worker/earnings', { token });
  return data.payoutAccount || null;
};

export const savePayoutAccount = async (token, accountData) =>
  requestApi('/api/worker/payout-account', {
    method: 'PUT',
    token,
    body: accountData,
  });

export const requestWithdrawal = async () => ({ ok: true });
export const fetchWorkerLedger = async (token) => requestApi('/api/worker/earnings', { token });
export const triggerWorkerSos = async () => ({ ok: true });
export const rateCustomer = async (token, bookingId, rating, note = '') =>
  requestApi(`/api/worker/bookings/${bookingId}/rate-customer`, {
    method: 'POST',
    token,
    body: { rating, ...(note ? { note } : {}) },
  });

export function compressImageToDataUrl(file, maxDim = 420) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.onerror = () => reject(new Error('Could not read selected image file.'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export const uploadWorkerProfilePhoto = async (token, avatarUrl) =>
  requestApi('/api/worker/profile/photo', {
    method: 'POST',
    token,
    body: { avatarUrl },
  });

export const fetchWorkerIdCard = async (token) => {
  const data = await requestApi('/api/worker/id-card', { token });
  return data.idCard;
};

export const verifyWorkerQrPayload = async (token, qrPayload) =>
  requestApi('/api/auth/verify-worker-qr', {
    method: 'POST',
    token,
    body: { qrPayload },
  });

export const fetchAvailableJuniorsForBooking = async (token, bookingId) =>
  requestApi(`/api/worker/bookings/${encodeURIComponent(bookingId)}/available-juniors`, { token });

export const assignJuniorToBooking = async (token, bookingId, juniorWorkerProfileId, mentorNote = '') =>
  requestApi(`/api/worker/bookings/${encodeURIComponent(bookingId)}/pair-junior`, {
    method: 'POST',
    token,
    body: { juniorWorkerProfileId, ...(mentorNote ? { mentorNote } : {}) },
  });

export const removeJuniorFromBooking = async (token, bookingId) =>
  requestApi(`/api/worker/bookings/${encodeURIComponent(bookingId)}/pair-junior`, {
    method: 'DELETE',
    token,
  });

export const acknowledgeSupervisedJob = async (token, bookingId, ackStatus = 'ACKNOWLEDGED') =>
  requestApi(`/api/worker/supervised-jobs/${encodeURIComponent(bookingId)}/acknowledge`, {
    method: 'POST',
    token,
    body: { ackStatus },
  });

export const fetchSeniorMyJuniors = async (token) =>
  requestApi('/api/worker/my-juniors', { token });

export const fetchJuniorHistoryDetail = async (token, juniorProfileId) =>
  requestApi(`/api/worker/juniors/${encodeURIComponent(juniorProfileId)}/history`, { token });

export const submitJuniorMentorshipReview = async (token, bookingId, review) =>
  requestApi(`/api/worker/bookings/${encodeURIComponent(bookingId)}/junior-review`, {
    method: 'POST',
    token,
    body: review,
  });
