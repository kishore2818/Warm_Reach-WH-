'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { NotificationRecord, UserRole } from '@warmreach/shared';
import { useAuth } from '@/providers/AppProviders';
import { apiFetch } from '@/lib/api';
import { WarmReachLogo } from '@/components/ui/WarmReachLogo';

export interface NavItem {
  label: string;
  href: string;
  icon: React.ReactNode;
}

export function DashboardShell({
  navItems,
  title,
  allowedRoles,
  children,
}: {
  navItems: NavItem[];
  title: string;
  allowedRoles: UserRole[];
  children: React.ReactNode;
}) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      apiFetch<{ items: NotificationRecord[] }>('/api/v1/users/me/notifications'),
    enabled: !!user,
  });

  const markAllMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/notifications/read-all', { method: 'POST' }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-slate-950">
        <div className="animate-pulse flex flex-col items-center gap-3">
          <WarmReachLogo />
          <p className="text-sm text-slate-500">Loading WarmReach workspace...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-[#F8FAFC]">
        <WarmReachLogo />
        <h2 className="mt-4 text-xl font-bold text-[#142D4E]">
          Authentication Required
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Please sign in to access your WarmReach dashboard.
        </p>
        <Link
          href="/login"
          className="mt-4 px-5 py-2.5 rounded-lg bg-[#2563EB] text-white font-medium text-sm hover:bg-blue-700"
        >
          Go to Sign In
        </Link>
      </div>
    );
  }

  if (!allowedRoles.includes(user.role)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-[#F8FAFC]">
        <WarmReachLogo />
        <h2 className="mt-4 text-xl font-bold text-red-600">
          Unauthorized Access (403)
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Your role ({user.role}) does not have access to this dashboard.
        </p>
        <button
          onClick={() => router.push('/')}
          className="mt-4 px-5 py-2.5 rounded-lg bg-[#142D4E] text-white font-medium text-sm"
        >
          Return Home
        </button>
      </div>
    );
  }

  const notifications = notifData?.items || [];
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all duration-200 ${
          collapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800">
          <Link href="/">
            <WarmReachLogo showText={!collapsed} />
          </Link>
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Toggle sidebar"
          >
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#F0FDFA] text-[#0D9488] border border-teal-200'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {item.icon}
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800">
          {!collapsed && (
            <div className="px-3 py-2 mb-2 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {user.name}
              </div>
              <div className="text-[11px] text-slate-500 uppercase tracking-wider">
                {user.role.replace('_', ' ')}
              </div>
            </div>
          )}
          <button
            onClick={() => {
              logout();
              router.push('/login');
            }}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
          >
            <LogOut size={18} />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-64 bg-white dark:bg-slate-900 h-full flex flex-col p-4 z-10">
            <div className="flex items-center justify-between mb-6">
              <WarmReachLogo />
              <button onClick={() => setMobileOpen(false)}>
                <X size={20} />
              </button>
            </div>
            <nav className="flex-1 space-y-1">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium ${
                    pathname === item.href
                      ? 'bg-[#E8F3FF] text-[#2563EB]'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </Link>
              ))}
            </nav>
            <button
              onClick={() => {
                logout();
                router.push('/login');
              }}
              className="flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium text-red-600"
            >
              <LogOut size={18} />
              <span>Sign Out</span>
            </button>
          </aside>
        </div>
      )}

      {/* Main Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 md:px-6 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu size={20} />
            </button>
            <div>
              <div className="text-xs text-slate-400">
                WarmReach / {user.role.replace('_', ' ')}
              </div>
              <h1 className="text-base md:text-lg font-bold text-[#0F172A]">
                {title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 relative">
            <button
              onClick={() => setNotifOpen(!notifOpen)}
              className="relative p-2 rounded-xl text-slate-600 hover:bg-slate-100"
              aria-label="Notifications"
            >
              <Bell size={18} />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#F97316] text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-3 z-50">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="font-semibold text-sm">Notifications</span>
                  <button
                    onClick={() => markAllMutation.mutate()}
                    className="text-xs text-[#2563EB] hover:underline"
                  >
                    Mark all read
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">
                      No notifications yet
                    </p>
                  ) : (
                    notifications.slice(0, 8).map((n) => (
                      <div
                        key={n.notificationId}
                        className={`py-2.5 text-xs ${
                          n.read ? 'opacity-65' : 'font-medium'
                        }`}
                      >
                        <div className="text-slate-900 dark:text-white">
                          {n.title}
                        </div>
                        <div className="text-slate-500 mt-0.5">{n.message}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
