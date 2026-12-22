import apiClient, { API_BASE_URL } from './api';

export async function getTransportOptions() {
  const res = await apiClient.get('/transport/options');
  return res.data.data;
}

export async function getTransportDashboardSummary() {
  const res = await apiClient.get('/transport/dashboard-summary');
  return res.data.data;
}

// Applications (Applicant)
export async function createTransportApplication(payload) {
  const res = await apiClient.post('/transport-applications', payload);
  return res.data.data.application;
}

export async function getMyTransportApplications(params = {}) {
  const res = await apiClient.get('/transport-applications/me', { params });
  return res.data.data;
}

export async function getTransportApplication(id) {
  const res = await apiClient.get(`/transport-applications/${id}`);
  return res.data.data.application;
}

export async function updateTransportApplication(id, payload) {
  const res = await apiClient.put(`/transport-applications/${id}`, payload);
  return res.data.data.application;
}

export async function submitTransportApplication(id, payload = {}) {
  const res = await apiClient.post(`/transport-applications/${id}/submit`, payload);
  return res.data.data.application;
}

export async function cancelTransportApplication(id, reason) {
  const res = await apiClient.post(`/transport-applications/${id}/cancel`, { reason });
  return res.data.data.application;
}

export async function renewTransportApplication(sourceAppId, payload) {
  const res = await apiClient.post(`/transport-applications/${sourceAppId}/renew`, payload);
  return res.data.data.application;
}

export async function getMyTransportRenewals() {
  const res = await apiClient.get('/transport-renewals/me');
  return res.data.data;
}

// Applications (Admin)
export async function getAdminApplications(params = {}) {
  const res = await apiClient.get('/admin/transport-applications', { params });
  return res.data.data;
}

export function getAdminApplicationsExportUrl(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      qs.set(key, String(value));
    }
  });
  const queryStr = qs.toString();
  return `${API_BASE_URL}/admin/transport-applications/export${queryStr ? `?${queryStr}` : ''}`;
}

export async function downloadAdminApplicationsCsv(params = {}) {
  const res = await apiClient.get('/admin/transport-applications/export', {
    params,
    responseType: 'blob',
  });
  return res.data;
}

export async function getAdminApplication(id) {
  const res = await apiClient.get(`/admin/transport-applications/${id}`);
  return res.data.data.application;
}

export async function markApplicationUnderReview(id, adminNotes) {
  const res = await apiClient.post(`/admin/transport-applications/${id}/review`, {
    admin_notes: adminNotes,
  });
  return res.data.data.application;
}

export async function requestApplicationInfo(id, note) {
  const res = await apiClient.post(`/admin/transport-applications/${id}/request-info`, {
    info_request_note: note,
  });
  return res.data.data.application;
}

export async function approveAdminApplication(id, adminNotes) {
  const res = await apiClient.post(`/admin/transport-applications/${id}/approve`, {
    admin_notes: adminNotes,
  });
  return res.data.data.application;
}

export async function rejectAdminApplication(id, payload) {
  const res = await apiClient.post(`/admin/transport-applications/${id}/reject`, payload);
  return res.data.data.application;
}

export async function waitlistAdminApplication(id, payload) {
  const res = await apiClient.post(`/admin/transport-applications/${id}/waitlist`, payload);
  return res.data.data.application;
}

// Passengers
export async function getMyPassengers() {
  const res = await apiClient.get('/passengers/me');
  return res.data.data.allocations;
}

export async function getAdminPassengers(params = {}) {
  const res = await apiClient.get('/admin/passengers', { params });
  return res.data.data;
}

export async function getAdminPassenger(id) {
  const res = await apiClient.get(`/admin/passengers/${id}`);
  return res.data.data.passenger;
}

export async function updateAdminPassengerStatus(id, payload) {
  const res = await apiClient.patch(`/admin/passengers/${id}/status`, payload);
  return res.data.data.passenger;
}

// Transport Passes
export async function getMyTransportPasses() {
  const res = await apiClient.get('/transport-passes/me');
  return res.data.data.passes;
}

export async function getAdminPasses(params = {}) {
  const res = await apiClient.get('/admin/transport-passes', { params });
  return res.data.data;
}

export async function getAdminPass(id) {
  const res = await apiClient.get(`/admin/transport-passes/${id}`);
  return res.data.data.pass;
}

export async function suspendAdminPass(id, reason) {
  const res = await apiClient.post(`/admin/transport-passes/${id}/suspend`, { reason });
  return res.data.data.pass;
}

export async function revokeAdminPass(id, reason) {
  const res = await apiClient.post(`/admin/transport-passes/${id}/revoke`, { reason });
  return res.data.data.pass;
}

export async function verifyAdminPassToken(token) {
  const res = await apiClient.post('/admin/transport-passes/verify', { token });
  return res.data.data;
}

// Change Requests
export async function createChangeRequest(payload) {
  const res = await apiClient.post('/transport-change-requests', payload);
  return res.data.data.change_request;
}

export async function getMyChangeRequests() {
  const res = await apiClient.get('/transport-change-requests/me');
  return res.data.data.items;
}

export async function cancelMyChangeRequest(id) {
  const res = await apiClient.post(`/transport-change-requests/${id}/cancel`);
  return res.data.data.change_request;
}

export async function getAdminChangeRequests(params = {}) {
  const res = await apiClient.get('/admin/transport-change-requests', { params });
  return res.data.data;
}

export async function approveAdminChangeRequest(id, adminNotes) {
  const res = await apiClient.post(`/admin/transport-change-requests/${id}/approve`, {
    admin_notes: adminNotes,
  });
  return res.data.data.change_request;
}

export async function rejectAdminChangeRequest(id, adminNotes) {
  const res = await apiClient.post(`/admin/transport-change-requests/${id}/reject`, {
    admin_notes: adminNotes,
  });
  return res.data.data.change_request;
}

// Notifications
export async function getMyNotifications(params = {}) {
  const res = await apiClient.get('/notifications/me', { params });
  return res.data.data;
}

export async function markNotificationRead(id) {
  const res = await apiClient.patch(`/notifications/${id}/read`);
  return res.data.data.notification;
}

export async function markAllNotificationsRead() {
  const res = await apiClient.post('/notifications/read-all');
  return res.data.data;
}
