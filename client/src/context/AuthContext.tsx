import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getStoredToken, setStoredToken } from '../services/api';
import type { DietType, UserProfile } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    city: string;
    address: string;
    phone?: string;
    diet: DietType;
    allergens: string[];
    defaultBudget: number;
  }) => Promise<void>;
  updateProfile: (updates: Partial<UserProfile>) => Promise<UserProfile>;
  refreshUser: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [loading, setLoading] = useState<boolean>(true);

  const refreshUser = useCallback(async () => {
    const currentToken = getStoredToken();
    if (!currentToken) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await api.get<{ user: UserProfile }>('/api/auth/me');
      setUser(res.data.user);
      setToken(currentToken);
    } catch {
      setStoredToken(null);
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    const res = await api.post<{ token: string; user: UserProfile }>('/api/auth/login', {
      email,
      password
    });
    setStoredToken(res.data.token);
    setToken(res.data.token);
    setUser(res.data.user);
  };

  const register = async (payload: {
    name: string;
    email: string;
    password: string;
    city: string;
    address: string;
    phone?: string;
    diet: DietType;
    allergens: string[];
    defaultBudget: number;
  }) => {
    const res = await api.post<{ token: string; user: UserProfile }>('/api/auth/register', payload);
    setStoredToken(res.data.token);
    setToken(res.data.token);
    setUser(res.data.user);
  };

  const updateProfile = async (updates: Partial<UserProfile>) => {
    const res = await api.put<{ user: UserProfile }>('/api/auth/profile', updates);
    setUser(res.data.user);
    return res.data.user;
  };

  const logout = () => {
    void api.post('/api/auth/logout').catch(() => undefined);
    setStoredToken(null);
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, token, loading, login, register, updateProfile, refreshUser, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
