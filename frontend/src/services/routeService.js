import apiClient from './api';

export async function getRoutes(params={}){const response=await apiClient.get('/routes',{params});return response.data.data;}
export async function getRoute(id){const response=await apiClient.get(`/routes/${id}`);return response.data.data.route;}
export async function createRoute(payload){const response=await apiClient.post('/routes',payload);return response.data.data.route;}
export async function updateRoute(id,payload){const response=await apiClient.put(`/routes/${id}`,payload);return response.data.data.route;}
export async function changeRouteStatus(id,status){const response=await apiClient.patch(`/routes/${id}/status`,{status});return response.data.data.route;}
export async function archiveRoute(id){const response=await apiClient.delete(`/routes/${id}`);return response.data.data.route;}
export async function getRouteStats(){const response=await apiClient.get('/routes/stats');return response.data.data.stats;}
export async function getRouteStops(id){const response=await apiClient.get(`/routes/${id}/stops`);return response.data.data.stops;}
export async function addRouteStop(id,payload){const response=await apiClient.post(`/routes/${id}/stops`,payload);return response.data.data.stop;}
export async function updateRouteStop(id,stopId,payload){const response=await apiClient.put(`/routes/${id}/stops/${stopId}`,payload);return response.data.data.route;}
export async function removeRouteStop(id,stopId){const response=await apiClient.delete(`/routes/${id}/stops/${stopId}`);return response.data.data.route;}
export async function reorderRouteStops(id,stopIds){const response=await apiClient.patch(`/routes/${id}/stops/reorder`,{stop_ids:stopIds});return response.data.data.route;}
export async function calculateRoute(payload){const response=await apiClient.post('/routes/calculate',payload);return response.data.data;}
export async function getRouteMap(id){const response=await apiClient.get(`/routes/${id}/map`);return response.data.data;}
