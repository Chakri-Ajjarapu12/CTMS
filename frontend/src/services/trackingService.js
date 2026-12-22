import apiClient from './api';

export async function getTrackingDashboardSummary() {
  const res = await apiClient.get('/tracking/dashboard-summary');
  return res.data.data;
}

export async function getTrackingSettings() {
  const res = await apiClient.get('/tracking/settings');
  return res.data.data.settings;
}

export async function updateTrackingSettings(payload) {
  const res = await apiClient.put('/tracking/settings', payload);
  return res.data.data.settings;
}

// Driver APIs
export async function getDriverTrackingTrips() {
  const res = await apiClient.get('/tracking/driver/trips');
  return res.data.data.trips;
}

export async function startTripTracking(tripId) {
  const res = await apiClient.post(`/tracking/trips/${tripId}/start`);
  return res.data.data.trip;
}

export async function sendTripLocation(tripId, payload) {
  const res = await apiClient.post(`/tracking/trips/${tripId}/location`, payload);
  return res.data.data;
}

export async function pauseTripTracking(tripId, reason) {
  const res = await apiClient.post(`/tracking/trips/${tripId}/pause`, { reason });
  return res.data.data.trip;
}

export async function resumeTripTracking(tripId) {
  const res = await apiClient.post(`/tracking/trips/${tripId}/resume`);
  return res.data.data.trip;
}

export async function stopTripTracking(tripId, payload = { complete_trip: true }) {
  const res = await apiClient.post(`/tracking/trips/${tripId}/stop`, payload);
  return res.data.data.trip;
}

// Admin Live & History APIs
export async function getAdminLiveTracking(params = {}) {
  const res = await apiClient.get('/tracking/admin/live', { params });
  return res.data.data;
}

export async function getAdminTrackingHistory(params = {}) {
  const res = await apiClient.get('/tracking/admin/history', { params });
  return res.data.data;
}

export async function cleanupLocationHistory() {
  const res = await apiClient.post('/tracking/admin/cleanup');
  return res.data.data;
}

export async function getTripTrackingDetail(tripId) {
  const res = await apiClient.get(`/tracking/trips/${tripId}`);
  return res.data.data;
}

export async function getTripLocationHistory(tripId, limit = 500) {
  const res = await apiClient.get(`/tracking/trips/${tripId}/history`, { params: { limit } });
  return res.data.data;
}

export async function getTripEta(tripId) {
  const res = await apiClient.get(`/tracking/trips/${tripId}/eta`);
  return res.data.data.eta;
}

// Student & Staff APIs
export async function getMyTransportLive() {
  const res = await apiClient.get('/tracking/my-transport');
  return res.data.data;
}

export async function getMyTransportTripLive(tripId) {
  const res = await apiClient.get(`/tracking/my-transport/${tripId}`);
  return res.data.data;
}
