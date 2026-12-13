import { requestApi } from './authSession';

// ── Catalog & Subscriptions ───────────────────────────────────────────────

export async function fetchCatalogServices(params = {}) {
  const qs = new URLSearchParams();
  if (params.category) qs.set('category', params.category);
  if (params.search) qs.set('search', params.search);
  const query = qs.toString();
  const data = await requestApi(`/api/catalog/services${query ? `?${query}` : ''}`);
  return data.services || [];
}

export async function fetchCatalogServiceDetail(slugOrId) {
  return requestApi(`/api/catalog/services/${encodeURIComponent(slugOrId)}`);
}

export async function fetchSubscriptionPlans() {
  const data = await requestApi('/api/catalog/plans');
  return data.plans || [];
}

export async function fetchMySubscription() {
  return requestApi('/api/subscriptions/me');
}

export async function switchMySubscription(planCode, durationDays = 30) {
  return requestApi('/api/subscriptions/switch', {
    method: 'POST',
    body: { planCode, durationDays },
  });
}

export async function expireDemoSubscription() {
  return requestApi('/api/subscriptions/expire-demo', {
    method: 'POST',
  });
}

export async function evaluateBookingEligibility(payload) {
  return requestApi('/api/subscriptions/evaluate', {
    method: 'POST',
    body: payload,
  });
}

// ── Customer Bookings & Execution ─────────────────────────────────────────

export async function createCustomerBooking(payload) {
  return requestApi('/api/bookings', {
    method: 'POST',
    body: payload,
  });
}

export async function fetchCustomerBookings(params = {}) {
  const qs = new URLSearchParams();
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.summary) qs.set('summary', '1');
  const q = qs.toString();
  const data = await requestApi(`/api/bookings${q ? `?${q}` : ''}`);
  return data.bookings || [];
}

export async function fetchCustomerBookingById(bookingId) {
  const data = await requestApi(`/api/bookings/${encodeURIComponent(bookingId)}`);
  return data.booking;
}

export async function cancelCustomerBooking(bookingId, reason = 'Cancelled by customer') {
  return requestApi(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, {
    method: 'POST',
    body: { reason },
  });
}

export async function convertBookingToAdvance(bookingId, scheduledStartAt, preferredWorkerId) {
  return requestApi(`/api/bookings/${encodeURIComponent(bookingId)}/convert-to-advance`, {
    method: 'POST',
    body: { scheduledStartAt, ...(preferredWorkerId ? { preferredWorkerId } : {}) },
  });
}

export async function reassignAdvanceBooking(bookingId, payload = {}) {
  return requestApi(`/api/bookings/${encodeURIComponent(bookingId)}/reassign`, {
    method: 'POST',
    body: payload,
  });
}

export async function regenerateBookingOtp(bookingId) {
  return requestApi(`/api/bookings/${encodeURIComponent(bookingId)}/otp/regenerate`, {
    method: 'POST',
  });
}

export async function decideBookingQuotation(bookingId, quotationId, decision, note = '') {
  return requestApi(
    `/api/bookings/${encodeURIComponent(bookingId)}/quotations/${encodeURIComponent(quotationId)}/decide`,
    {
      method: 'POST',
      body: { decision, ...(note ? { note } : {}) },
    }
  );
}

export async function validateBookingCoupon(bookingId, code) {
  return requestApi(`/api/bookings/${encodeURIComponent(bookingId)}/validate-coupon`, {
    method: 'POST',
    body: { code },
  });
}

export async function processBookingDemoPayment(bookingId, payload) {
  return requestApi(`/api/bookings/${encodeURIComponent(bookingId)}/demo-payment`, {
    method: 'POST',
    body: payload,
  });
}

export async function submitBookingReview(bookingId, rating, comment = '', tipAmount = 0) {
  return requestApi(`/api/bookings/${encodeURIComponent(bookingId)}/review`, {
    method: 'POST',
    body: { rating, comment, tipAmount },
  });
}

export async function fetchBookingInvoice(bookingId) {
  const data = await requestApi(`/api/bookings/${encodeURIComponent(bookingId)}/invoice`);
  return data.invoice;
}

// ── Customer Wallet ───────────────────────────────────────────────────────

export async function fetchMyWallet() {
  return requestApi('/api/wallet');
}

export async function topupMyWallet(amount, method = 'UPI') {
  return requestApi('/api/wallet/topup', {
    method: 'POST',
    body: { amount, method },
  });
}

export async function redeemWalletPoints(points) {
  return requestApi('/api/wallet/redeem', {
    method: 'POST',
    body: { points },
  });
}

export async function settleWalletDue(method = 'UPI_DEMO', bookingId = undefined) {
  return requestApi('/api/wallet/settle-due', {
    method: 'POST',
    body: { method, ...(bookingId ? { bookingId } : {}) },
  });
}

export async function fetchMyComplaints() {
  const data = await requestApi('/api/bookings/complaints/mine');
  return data.complaints || [];
}

// ── Location & Geocoding ──────────────────────────────────────────────────

export async function reverseGeocodeLocation(latitude, longitude) {
  const data = await requestApi('/api/location/reverse-geocode', {
    method: 'POST',
    body: { latitude, longitude },
  });
  return data.address;
}

export async function searchLocationAddress(q) {
  const data = await requestApi(`/api/location/search?q=${encodeURIComponent(q)}`);
  return data.results || [];
}

export async function fetchSavedAddresses() {
  const data = await requestApi('/api/location/addresses');
  return data.addresses || [];
}

export async function saveCustomerAddress(payload) {
  const data = await requestApi('/api/location/addresses', {
    method: 'POST',
    body: payload,
  });
  return data.address;
}

export async function deleteSavedAddress(id) {
  return requestApi(`/api/location/addresses/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function submitBookingComplaint(payload) {
  return requestApi('/api/bookings/complaints', {
    method: 'POST',
    body: payload,
  });
}

// ── Admin Operations ──────────────────────────────────────────────────────

export async function fetchAdminBookings(params = {}) {
  const qs = new URLSearchParams();
  if (params.status && params.status !== 'ALL') qs.set('status', params.status);
  if (params.bookingMode && params.bookingMode !== 'ALL') qs.set('bookingMode', params.bookingMode);
  if (params.isEmergency) qs.set('isEmergency', 'true');
  if (params.categoryId) qs.set('categoryId', params.categoryId);
  if (params.search) qs.set('search', params.search);
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.summary) qs.set('summary', '1');
  const q = qs.toString();
  const data = await requestApi(`/api/admin/bookings${q ? `?${q}` : ''}`);
  return data.bookings || [];
}

export async function fetchAdminBookingDetail(bookingId) {
  return requestApi(`/api/admin/bookings/${encodeURIComponent(bookingId)}`);
}

export async function dispatchWorkerToBooking(bookingId, payload) {
  return requestApi(`/api/admin/bookings/${encodeURIComponent(bookingId)}/dispatch-worker`, {
    method: 'POST',
    body: payload,
  });
}

export async function pairJuniorToBooking(bookingId, juniorWorkerProfileId) {
  return requestApi(`/api/admin/bookings/${encodeURIComponent(bookingId)}/pair-junior`, {
    method: 'POST',
    body: { juniorWorkerProfileId },
  });
}

export async function fetchAdminCatalogConfig() {
  return requestApi('/api/admin/catalog-config');
}

export async function updateAdminServiceConfig(serviceId, payload) {
  return requestApi(`/api/admin/catalog-config/services/${encodeURIComponent(serviceId)}`, {
    method: 'PATCH',
    body: payload,
  });
}

export async function upsertAdminPlanEntitlement(payload) {
  return requestApi('/api/admin/catalog-config/entitlements', {
    method: 'PUT',
    body: payload,
  });
}

export async function fetchAdminConfigs() {
  const data = await requestApi('/api/admin/configs');
  return data.configs || [];
}

export async function updateAdminConfig(key, value) {
  return requestApi(`/api/admin/configs/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: { value },
  });
}

export async function fetchAdminPayments() {
  const data = await requestApi('/api/admin/payments');
  return data.payments || [];
}

export async function refundDemoPayment(paymentId, note = '') {
  return requestApi(`/api/admin/payments/${encodeURIComponent(paymentId)}/refund`, {
    method: 'POST',
    body: { note },
  });
}

export async function fetchAdminComplaints() {
  const data = await requestApi('/api/admin/complaints');
  return data.complaints || [];
}

export async function updateAdminComplaint(complaintId, payload) {
  return requestApi(`/api/admin/complaints/${encodeURIComponent(complaintId)}`, {
    method: 'PATCH',
    body: payload,
  });
}

export async function fetchAdminReviews() {
  const data = await requestApi('/api/admin/reviews');
  return data.reviews || [];
}

export async function moderateAdminReview(reviewId, isModerated, moderationNote = '') {
  return requestApi(`/api/admin/reviews/${encodeURIComponent(reviewId)}`, {
    method: 'PATCH',
    body: { isModerated, moderationNote },
  });
}

export async function fetchAdminAnalytics() {
  return requestApi('/api/admin/analytics');
}

export async function broadcastAdminNotification(payload) {
  return requestApi('/api/admin/notifications/broadcast', {
    method: 'POST',
    body: payload,
  });
}

export async function getBookingWarranty(bookingId) {
  return requestApi(`/api/bookings/${encodeURIComponent(bookingId)}/warranty`);
}

export async function submitWarrantyClaim(bookingId, payload) {
  return requestApi(`/api/bookings/${encodeURIComponent(bookingId)}/warranty-claim`, {
    method: 'POST',
    body: payload,
  });
}

export async function adminListWarrantyClaims(status = '') {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  const data = await requestApi(`/api/admin/warranty-claims${qs}`);
  return data.claims || [];
}

export async function adminResolveWarrantyClaim(claimId, payload) {
  return requestApi(`/api/admin/warranty-claims/${encodeURIComponent(claimId)}/resolve`, {
    method: 'POST',
    body: payload,
  });
}

export async function adminWaiveWorkerStrikes(workerProfileId, note = 'Cleared by Admin') {
  return requestApi(`/api/admin/workers/${encodeURIComponent(workerProfileId)}/waive-strikes`, {
    method: 'POST',
    body: { note },
  });
}
