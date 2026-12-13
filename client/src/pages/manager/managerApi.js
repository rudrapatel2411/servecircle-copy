import { requestApi } from '../../utils/authSession.js';

export async function fetchManagerOverview(city) {
  const qs = city ? `?city=${encodeURIComponent(city)}` : '';
  return requestApi(`/api/manager/overview${qs}`);
}

export async function fetchManagerBookings({ status, search, city } = {}) {
  const qs = new URLSearchParams();
  if (status && status !== 'ALL') qs.set('status', status);
  if (search) qs.set('search', search);
  if (city) qs.set('city', city);
  const q = qs.toString();
  return requestApi(`/api/manager/bookings${q ? `?${q}` : ''}`);
}

export async function fetchManagerWorkers(city) {
  const qs = city ? `?city=${encodeURIComponent(city)}` : '';
  return requestApi(`/api/manager/workers${qs}`);
}

export async function fetchManagerCentre(city) {
  const qs = city ? `?city=${encodeURIComponent(city)}` : '';
  return requestApi(`/api/manager/centre${qs}`);
}

export async function fetchManagerComplaints(city) {
  const qs = city ? `?city=${encodeURIComponent(city)}` : '';
  return requestApi(`/api/manager/complaints${qs}`);
}
