import axios from 'axios';

// Without VITE_BACKEND_URL, requests go to /api on the same origin (the Vite dev proxy in development).
export const API_BASE_URL = import.meta.env.VITE_BACKEND_URL || '/api';

const api = axios.create({ baseURL: API_BASE_URL });
api.interceptors.request.use(config => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  res => res,
  err => {
    if (err.response?.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/';
    }
    return Promise.reject(err);
  }
);

export default api;
