import axios from 'axios';

// One axios instance the whole frontend uses to talk to the API.
// baseURL comes from client/.env (VITE_API_BASE_URL, e.g. http://localhost:4000/api),
// so api.get('/health') calls http://localhost:4000/api/health.
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL,
});

// Request interceptor — PLACEHOLDER, to be filled in M1.
// In M1 this reads the saved JWT and adds `Authorization: Bearer <token>` to every request.
// For now it passes the request through unchanged.
api.interceptors.request.use((config) => {
  // TODO (M1): const token = getToken(); if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Response interceptor — PLACEHOLDER, to be filled in M1.
// In M1 this handles a 401 globally (expired/invalid token) — e.g. clear the token and send the
// user to /login — so every screen doesn't have to handle that itself.
api.interceptors.response.use(
  (response) => response, // success: pass the response straight through
  (error) => {
    // TODO (M1): if (error.response?.status === 401) { clear token; redirect to /login }
    return Promise.reject(error);
  },
);

export default api;
