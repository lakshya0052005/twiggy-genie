import axios from 'axios';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || '';

const TOKEN_STORAGE_KEY = 'twiggy_genie_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json'
  }
});

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function extractApiError(err: unknown): {
  message: string;
  code?: string;
  details?: Record<string, unknown>;
  suggestions?: unknown[];
} {
  if (axios.isAxiosError(err) && err.response?.data) {
    const data = err.response.data as {
      message?: string;
      code?: string;
      details?: Record<string, unknown>;
      suggestions?: unknown[];
    };
    return {
      message: data.message || err.message || 'Request failed',
      code: data.code,
      details: data.details,
      suggestions: data.suggestions
    };
  }
  return {
    message: err instanceof Error ? err.message : 'Unexpected error'
  };
}
