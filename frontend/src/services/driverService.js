import apiClient from './api';

export async function getDrivers(params = {}) {
  const response = await apiClient.get('/drivers', { params });
  return response.data.data;
}

export async function getDriver(id) {
  const response = await apiClient.get(`/drivers/${id}`);
  return response.data.data.driver;
}

export async function createDriver(payload) {
  const response = await apiClient.post('/drivers', payload);
  return response.data.data.driver;
}

export async function updateDriver(id, payload) {
  const response = await apiClient.put(`/drivers/${id}`, payload);
  return response.data.data.driver;
}

export async function changeDriverStatus(id, employmentStatus) {
  const response = await apiClient.patch(`/drivers/${id}/status`, { employment_status: employmentStatus });
  return response.data.data.driver;
}

export async function deactivateDriver(id) {
  const response = await apiClient.delete(`/drivers/${id}`);
  return response.data.data.driver;
}

export async function getDriverStats(warningDays = 30) {
  const response = await apiClient.get('/drivers/stats', { params: { warning_days: warningDays } });
  return response.data.data.stats;
}

export async function getDriverAlerts(warningDays = 30) {
  const response = await apiClient.get('/drivers/alerts', { params: { warning_days: warningDays } });
  return response.data.data;
}

export async function getDriverTrips(id) {
  const response = await apiClient.get(`/drivers/${id}/trips`);
  return response.data.data.trips;
}

export async function getDriverAvailability(id) {
  const response = await apiClient.get(`/drivers/${id}/availability`);
  return response.data.data;
}

export async function createDriverAvailability(id, payload) {
  const response = await apiClient.post(`/drivers/${id}/availability`, payload);
  return response.data.data.record;
}

export async function updateDriverAvailability(id, recordId, payload) {
  const response = await apiClient.put(`/drivers/${id}/availability/${recordId}`, payload);
  return response.data.data.record;
}

export async function cancelDriverAvailability(id, recordId) {
  await apiClient.delete(`/drivers/${id}/availability/${recordId}`);
}

export async function getMyDriverProfile() {
  const response = await apiClient.get('/driver/me');
  return response.data.data.driver;
}

export async function getMyDriverTrips() {
  const response = await apiClient.get('/driver/me/trips');
  return response.data.data.trips;
}

export async function getMyDriverAvailability() {
  const response = await apiClient.get('/driver/me/availability');
  return response.data.data;
}
