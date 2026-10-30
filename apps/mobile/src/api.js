// Central API helper for RedPulse Mobile
import AsyncStorage from '@react-native-async-storage/async-storage';

let currentApiBase = 'http://192.168.29.113:3001/api';
let authToken = null;

export function setApiBaseUrl(url) {
  if (!url) return;
  const formatted = url.endsWith('/') ? url.slice(0, -1) : url;
  currentApiBase = formatted.endsWith('/api') ? formatted : `${formatted}/api`;
}

export function getApiBaseUrl() {
  return currentApiBase;
}

export function setAuthToken(token) {
  authToken = token;
}

export function getAuthToken() {
  return authToken;
}

async function request(endpoint, options = {}) {
  const url = `${currentApiBase}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const headers = {
    'Content-Type': 'application/json',
    'bypass-tunnel-reminder': 'true',
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    ...(options.headers || {}),
  };

  try {
    const res = await fetch(url, {
      ...options,
      headers,
    });

    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }

    if (!res.ok) {
      const msg = typeof data === 'object' && data?.message ? (Array.isArray(data.message) ? data.message.join(', ') : data.message) : `Server returned error ${res.status}`;
      const err = new Error(msg);
      err.status = res.status;
      err.data = data;
      throw err;
    }

    return data;
  } catch (err) {
    if (err.status) throw err;
    throw new Error('Network error: Unable to reach RedPulse server. Check your connection or IP configuration.');
  }
}

export const api = {
  // Auth
  login: (email, password) => request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
  }),

  register: (payload) => request('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),

  // Donors
  getDonorMe: () => request('/donors/me'),
  getDonorHistory: () => request('/donors/me/history'),
  updateDonorAvailability: (status) => request('/donors/availability', {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  }),
  updateDonorLocation: (lat, lng) => request('/donors/me/location', {
    method: 'PATCH',
    body: JSON.stringify({ lat, lng }),
  }),

  // Hospitals & Stock
  getHospitals: () => request('/hospitals'),
  getHospitalById: (id) => request(`/hospitals/${id}`),
  getHospitalStats: () => request('/hospitals/stats'),
  searchBloodStock: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/hospitals/stock-search${q ? `?${q}` : ''}`);
  },
  updateHospitalStock: (hospitalId, stock) => request(`/hospitals/${hospitalId}/stock`, {
    method: 'PATCH',
    body: JSON.stringify({ stock }),
  }),
  recordStockTransaction: (hospitalId, data) => request(`/hospitals/${hospitalId}/stock/transaction`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  // Requests
  getRequests: (status) => request(`/requests${status ? `?status=${status}` : ''}`),
  getRequestById: (id) => request(`/requests/${id}`),
  createRequest: (payload) => request('/requests', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  respondToRequest: (requestId, action) => request(`/requests/${requestId}/respond`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  }),

  // Tracking
  getTracking: (requestId) => request(`/tracking/${requestId}`),
  updateTrackingLocation: (requestId, lat, lng) => request(`/tracking/${requestId}/location`, {
    method: 'POST',
    body: JSON.stringify({ lat, lng }),
  }),
  completeTracking: (requestId) => request(`/tracking/${requestId}/complete`, {
    method: 'POST',
  }),
};
