import apiClient from './api';

export async function getVehicles(params = {}) {
  const response = await apiClient.get('/vehicles', { params });
  return response.data.data;
}

export async function getVehicle(id) {
  const response = await apiClient.get(`/vehicles/${id}`);
  return response.data.data.vehicle;
}

export async function createVehicle(payload) {
  const response = await apiClient.post('/vehicles', payload);
  return response.data.data.vehicle;
}

export async function updateVehicle(id, payload) {
  const response = await apiClient.put(`/vehicles/${id}`, payload);
  return response.data.data.vehicle;
}

export async function changeVehicleStatus(id, status) {
  const response = await apiClient.patch(`/vehicles/${id}/status`, { status });
  return response.data.data.vehicle;
}

export async function deactivateVehicle(id) {
  const response = await apiClient.delete(`/vehicles/${id}`);
  return response.data.data.vehicle;
}

export async function getVehicleStats() {
  const response = await apiClient.get('/vehicles/stats');
  return response.data.data.stats;
}

export async function getVehicleAlerts(warningDays = 30) {
  const response = await apiClient.get('/vehicles/alerts', { params: { warning_days: warningDays } });
  return response.data.data;
}

export async function getMaintenance(id) {
  const response = await apiClient.get(`/vehicles/${id}/maintenance`);
  return response.data.data.records;
}

export async function createMaintenance(id, payload) {
  const response = await apiClient.post(`/vehicles/${id}/maintenance`, payload);
  return response.data.data.record;
}

export async function updateMaintenance(id, recordId, payload) {
  const response = await apiClient.put(`/vehicles/${id}/maintenance/${recordId}`, payload);
  return response.data.data.record;
}
