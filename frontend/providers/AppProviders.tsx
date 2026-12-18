'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { User } from '@warmreach/shared';
import { apiFetch } from '@/lib/api';

interface ToastItem {
  id: string;
  title: string;
  message?: string;
  variant: 'success' | 'error' | 'info' | 'warning';
}

interface RegisterResult {
  user: User;
  pendingApproval?: boolean;
  message?: string;
}

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: Record<string, unknown>) => Promise<RegisterResult>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

interface ToastContextValue {
  toast: (t: Omit<ToastItem, 'id'>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const ToastContext = createContext<ToastContextValue | null>(null);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 4000,
      refetchInterval: 8000,
      retry: 1,
    },
  },
});

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const savedToken = localStorage.getItem('warmreach_token');
    if (savedToken) {
      setToken(savedToken);
      apiFetch<User>('/api/v1/users/me', { token: savedToken })
        .then((u) => setUser(u))
        .catch(() => {
          localStorage.removeItem('warmreach_token');
          setToken(null);
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const toast = (t: Omit<ToastItem, 'id'>) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((prev) => [...prev, { ...t, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  };

  const login = async (email: string, password: string) => {
    const res = await apiFetch<{ user: User; token: string }>(
      '/api/v1/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
        token: null,
      }
    );
    localStorage.setItem('warmreach_token', res.token);
    setToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const register = async (payload: Record<string, unknown>): Promise<RegisterResult> => {
    const res = await apiFetch<{
      user: User;
      token?: string;
      pendingApproval?: boolean;
      message?: string;
    }>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
      token: null,
    });
    if (res.token && !res.pendingApproval) {
      localStorage.setItem('warmreach_token', res.token);
      setToken(res.token);
      setUser(res.user);
    }
    return {
      user: res.user,
      pendingApproval: res.pendingApproval,
      message: res.message,
    };
  };

  const logout = () => {
    localStorage.removeItem('warmreach_token');
    setToken(null);
    setUser(null);
    queryClient.clear();
  };

  const refreshUser = async () => {
    if (!token) return;
    const u = await apiFetch<User>('/api/v1/users/me', { token });
    setUser(u);
  };

  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider
        value={{ user, token, loading, login, register, logout, refreshUser }}
      >
        <ToastContext.Provider value={{ toast }}>
          {children}
          {/* Toast Container */}
          <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
            {toasts.map((t) => (
              <div
                key={t.id}
                className={`pointer-events-auto rounded-xl border px-4 py-3 shadow-lg backdrop-blur-md transition-all ${
                  t.variant === 'error'
                    ? 'bg-red-50 border-red-200 text-red-900 dark:bg-red-950/90 dark:border-red-800 dark:text-red-100'
                    : t.variant === 'warning'
                    ? 'bg-orange-50 border-orange-200 text-orange-900 dark:bg-orange-950/90 dark:border-orange-800 dark:text-orange-100'
                    : t.variant === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/90 dark:border-emerald-800 dark:text-emerald-100'
                    : 'bg-white border-slate-200 text-slate-900 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100'
                }`}
              >
                <div className="font-semibold text-sm">{t.title}</div>
                {t.message && (
                  <div className="text-xs opacity-85 mt-0.5">{t.message}</div>
                )}
              </div>
            ))}
          </div>
        </ToastContext.Provider>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AppProviders');
  return ctx;
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within AppProviders');
  return ctx;
}
