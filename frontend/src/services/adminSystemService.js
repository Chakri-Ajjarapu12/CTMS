import apiClient from './api';

export async function getSystemUsers(params = {}) {
  const res = await apiClient.get('/admin/system/users', { params });
  return res.data.data;
}

export async function getSystemUser(id) {
  const res = await apiClient.get(`/admin/system/users/${id}`);
  return res.data.data.user;
}

export async function updateSystemUserStatus(id, payload) {
  const res = await apiClient.patch(`/admin/system/users/${id}/status`, payload);
  return res.data.data.user;
}

export async function resetSystemUserPassword(id) {
  const res = await apiClient.post(`/admin/system/users/${id}/reset-password`);
  return res.data;
}

export async function getSystemRoles() {
  const res = await apiClient.get('/admin/system/roles');
  return res.data.data.roles;
}

export async function getSystemSettings() {
  const res = await apiClient.get('/admin/system/settings');
  return res.data.data.settings;
}

export async function updateSystemSettings(payload) {
  const res = await apiClient.put('/admin/system/settings', payload);
  return res.data.data.settings;
}

export async function getSystemNotificationsStatus() {
  const res = await apiClient.get('/admin/system/notifications');
  return res.data.data;
}

export async function getAuditLogs(params = {}) {
  const res = await apiClient.get('/admin/system/audit-logs', { params });
  return res.data.data;
}

export async function getSystemHealth() {
  const res = await apiClient.get('/admin/system/health');
  return res.data.data;
}

export async function getReadinessCheck() {
  const res = await apiClient.get('/health/ready');
  return res.data;
}

export async function getSystemBackups() {
  const res = await apiClient.get('/admin/system/backups');
  return res.data.data.items;
}

export async function recordSystemBackup(payload) {
  const res = await apiClient.post('/admin/system/backups', payload);
  return res.data.data.backup;
}

export async function verifySystemBackup(id, payload) {
  const res = await apiClient.patch(`/admin/system/backups/${id}/verify`, payload);
  return res.data.data.backup;
}

export async function getAnalyticsDashboard(params = {}) {
  const res = await apiClient.get('/admin/analytics', { params });
  return res.data.data;
}

export async function getCentralReport(params = {}) {
  const res = await apiClient.get('/admin/reports', { params });
  return res.data.data;
}

export async function downloadCentralReport(params = {}) {
  const res = await apiClient.get('/admin/reports/export', {
    params,
    responseType: 'blob',
  });
  return res.data;
}
