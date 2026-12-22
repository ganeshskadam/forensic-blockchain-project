import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env?.VITE_API_URL || 'http://localhost:5000/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

export default api;

// Only expire the session that sent this request. A late response may
// belong to an earlier login, and ordinary access denials are not logouts.
api.interceptors.response.use(undefined, error => {
  const { status, data } = error.response || {};
  const invalidSession = status === 401 || (status === 403 && [
    'Invalid or expired token',
    'Account changed. Sign in again.',
  ].includes(data?.error));

  if (invalidSession) {
    const token = localStorage.getItem('token');
    if (token && error.config?.headers?.Authorization === `Bearer ${token}`
        && error.config.url !== '/auth/login') {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.replace('/login');
    }
  }
  return Promise.reject(error);
});
