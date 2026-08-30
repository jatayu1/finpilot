import axios from 'axios';

// One axios instance the whole frontend uses to talk to the API.
// baseURL comes from client/.env (VITE_API_BASE_URL, e.g. http://localhost:4000/api),
// so api.get('/health') calls http://localhost:4000/api/health.
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL,
});

// The single localStorage key for the JWT — exported so AuthContext uses the SAME key.
export const TOKEN_KEY = 'finpilot_token';

// Request interceptor: attach the saved JWT to every outgoing request (if we have one),
// so individual API calls never have to set the auth header themselves.
api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Response interceptor: handle an expired/invalid session in ONE place. A 401 while we HAD a
// token means the session is dead → clear it and send the user to /login. We require a token
// first so a failed LOGIN attempt (no token yet) falls through to the form's own error handling
// instead of redirecting.
api.interceptors.response.use(
  (response) => response, // success: pass the response straight through
  (error) => {
    if (error.response?.status === 401 && localStorage.getItem(TOKEN_KEY)) {
      localStorage.removeItem(TOKEN_KEY);
      if (window.location.pathname !== '/login') {
        window.location.href = '/login'; // hard redirect (api.ts is outside the React router)
      }
    }
    return Promise.reject(error);
  },
);

export default api;
