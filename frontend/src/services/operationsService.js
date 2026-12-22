import apiClient from './api';

// Notifications & Preferences
export async function getNotifications(params = {}) {
  const res = await apiClient.get('/notifications', { params });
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

export async function archiveNotification(id) {
  await apiClient.delete(`/notifications/${id}`);
}

export async function getNotificationPreferences() {
  const res = await apiClient.get('/notifications/preferences');
  return res.data.data.preferences;
}

export async function updateNotificationPreferences(preferences) {
  const res = await apiClient.put('/notifications/preferences', { preferences });
  return res.data.data.preferences;
}

// Announcements (Admin)
export async function getAdminAnnouncements(params = {}) {
  const res = await apiClient.get('/admin/announcements', { params });
  return res.data.data;
}

export async function createAdminAnnouncement(payload) {
  const res = await apiClient.post('/admin/announcements', payload);
  return res.data.data.announcement;
}

export async function updateAdminAnnouncement(id, payload) {
  const res = await apiClient.put(`/admin/announcements/${id}`, payload);
  return res.data.data.announcement;
}

export async function publishAdminAnnouncement(id) {
  const res = await apiClient.post(`/admin/announcements/${id}/publish`);
  return res.data.data.announcement;
}

// Attendance (Driver & Admin)
export async function getDriverTripAttendance(tripId, params = {}) {
  const res = await apiClient.get(`/driver/trips/${tripId}/attendance`, { params });
  return res.data.data;
}

export async function recordDriverAttendance(tripId, payload) {
  const res = await apiClient.post(`/driver/trips/${tripId}/attendance`, payload);
  return res.data.data.attendance;
}

export async function correctDriverAttendance(tripId, attendanceId, payload) {
  const res = await apiClient.patch(`/driver/trips/${tripId}/attendance/${attendanceId}`, payload);
  return res.data.data.attendance;
}

export async function scanDriverQrPass(tripId, payload) {
  const res = await apiClient.post(`/driver/trips/${tripId}/attendance/scan`, payload);
  return res.data.data;
}

export async function getDriverAttendanceHistory() {
  const res = await apiClient.get('/driver/attendance/history');
  return res.data.data.items;
}

export async function getAdminAttendanceDashboard(params = {}) {
  const res = await apiClient.get('/admin/attendance', { params });
  return res.data.data;
}

export async function getAdminTripAttendance(tripId) {
  const res = await apiClient.get(`/admin/attendance/${tripId}`);
  return res.data.data;
}

export async function correctAdminAttendance(tripId, attendanceId, payload) {
  const res = await apiClient.patch(`/admin/attendance/${tripId}/${attendanceId}`, payload);
  return res.data.data.attendance;
}

export async function detectMissedPickups(tripId = null) {
  const res = await apiClient.post('/admin/attendance/detect-missed', { trip_id: tripId });
  return res.data.data.alerts;
}

export async function getAdminAttendanceReports(params = {}) {
  const res = await apiClient.get('/admin/attendance/reports', { params });
  return res.data.data;
}

export async function downloadAdminAttendanceReportCsv(params = {}) {
  const res = await apiClient.get('/admin/attendance/reports/export', {
    params,
    responseType: 'blob',
  });
  return res.data;
}

// Student & Staff Attendance
export async function getStudentAttendanceMe(params = {}) {
  const res = await apiClient.get('/student/attendance/me', { params });
  return res.data.data;
}

export async function getStaffAttendanceMe(params = {}) {
  const res = await apiClient.get('/staff/attendance/me', { params });
  return res.data.data;
}

// Operational Issues & Delays
export async function reportDriverTripIssue(tripId, payload) {
  const res = await apiClient.post(`/driver/trips/${tripId}/issues`, payload);
  return res.data.data.issue;
}

export async function getDriverTripIssues(tripId) {
  const res = await apiClient.get(`/driver/trips/${tripId}/issues`);
  return res.data.data.items;
}

export async function getAdminOperationalIssues(params = {}) {
  const res = await apiClient.get('/admin/operational-issues', { params });
  return res.data.data;
}

export async function updateAdminIssueStatus(id, payload) {
  const res = await apiClient.patch(`/admin/operational-issues/${id}/status`, payload);
  return res.data.data.issue;
}

export async function getOperationsDashboardSummary() {
  const res = await apiClient.get('/operations/dashboard-summary');
  return res.data.data;
}
