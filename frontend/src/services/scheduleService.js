import apiClient from './api';

export async function getSchedules(params={}){const r=await apiClient.get('/schedules',{params});return r.data.data;}
export async function getSchedule(id){const r=await apiClient.get(`/schedules/${id}`);return r.data.data.schedule;}
export async function createSchedule(payload){const r=await apiClient.post('/schedules',payload);return r.data.data.schedule;}
export async function updateSchedule(id,payload){const r=await apiClient.put(`/schedules/${id}`,payload);return r.data.data.schedule;}
export async function getScheduleStats(){const r=await apiClient.get('/schedules/stats');return r.data.data.stats;}
export async function getScheduleCalendar(params={}){const r=await apiClient.get('/schedules/calendar',{params});return r.data.data;}
export async function publishSchedule(id){const r=await apiClient.post(`/schedules/${id}/publish`);return r.data.data.schedule;}
export async function cancelSchedule(id,reason){const r=await apiClient.post(`/schedules/${id}/cancel`,{reason});return r.data.data.schedule;}
export async function archiveSchedule(id){const r=await apiClient.delete(`/schedules/${id}`);return r.data.data.schedule;}
export async function changeScheduleStatus(id,status,reason){const r=await apiClient.patch(`/schedules/${id}/status`,{status,reason});return r.data.data.schedule;}
export async function getAvailableVehicles(){const r=await apiClient.get('/schedules/available-vehicles');return r.data.data.vehicles;}
export async function getAvailableDrivers(){const r=await apiClient.get('/schedules/available-drivers');return r.data.data.drivers;}
export async function checkScheduleConflicts(payload){const r=await apiClient.post('/schedules/check-conflicts',payload);return r.data.data;}
export async function getStudentSchedules(){const r=await apiClient.get('/student/schedules');return r.data.data;}
export async function getStaffSchedules(){const r=await apiClient.get('/staff/schedules');return r.data.data;}
export async function getDriverSchedules(){const r=await apiClient.get('/driver/schedules');return r.data.data;}
export async function getDriverSchedule(id){const r=await apiClient.get(`/driver/schedules/${id}`);return r.data.data.schedule;}
