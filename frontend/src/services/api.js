import axios from 'axios';
import { handleLocalRequest } from './localEngine';

const isLocalHost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

// Use real Node.js + SQLite + Python ML backend locally (or when VITE_API_URL is set).
// On standalone Vercel hosting without a remote API URL, run the complete browser-local engine seamlessly.
const USE_LOCAL_ENGINE = !isLocalHost && !import.meta.env.VITE_API_URL;

const axiosClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 45000,
});

axiosClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('tf_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

axiosClient.interceptors.response.use(
  (res) => res,
  (err) => {
    const message = err.response?.data?.error || err.message || 'Request failed';
    return Promise.reject(Object.assign(new Error(message), { status: err.response?.status, data: err.response?.data }));
  }
);

function wrap(method) {
  return async (url, dataOrConfig, maybeConfig) => {
    const isBodyMethod = method === 'POST' || method === 'PUT' || method === 'PATCH';
    const body = isBodyMethod ? dataOrConfig : undefined;
    const config = isBodyMethod ? maybeConfig : dataOrConfig;
    if (USE_LOCAL_ENGINE) {
      return handleLocalRequest(method, url, body, config);
    }
    return axiosClient.request({ method, url, data: body, ...(config || {}) });
  };
}

const api = {
  get: wrap('GET'),
  post: wrap('POST'),
  put: wrap('PUT'),
  patch: wrap('PATCH'),
  delete: wrap('DELETE'),
  isBrowserMode: USE_LOCAL_ENGINE,
};

export default api;
