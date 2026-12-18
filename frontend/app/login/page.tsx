'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, useToast } from '@/providers/AppProviders';
import { WarmReachLogo } from '@/components/ui/WarmReachLogo';

const ROLE_REDIRECT: Record<string, string> = {
  DONOR: '/donor/dashboard',
  VOLUNTEER: '/volunteer/dashboard',
  SHELTER_MANAGER: '/shelter/dashboard',
  CENTER_MANAGER: '/center/dashboard',
  ADMIN: '/admin/dashboard',
};

const DEMO_ACCOUNTS = [
  { label: 'Donor', email: 'donor@warmreach.org' },
  { label: 'Volunteer', email: 'volunteer@warmreach.org' },
  { label: 'Shelter', email: 'shelter@warmreach.org' },
  { label: 'Admin', email: 'admin@warmreach.org' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const { toast } = useToast();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const user = await login(email, password);
      toast({
        title: 'Welcome back',
        message: `Signed in as ${user.name}`,
        variant: 'success',
      });
      router.push(ROLE_REDIRECT[user.role] || '/');
    } catch (err: any) {
      toast({
        title: 'Sign in failed',
        message: err.message || 'Invalid credentials',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-slate-950 p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-lg p-8">
        <div className="flex justify-center mb-6">
          <Link href="/">
            <WarmReachLogo />
          </Link>
        </div>

        <h1 className="text-2xl font-bold text-center text-[#142D4E] dark:text-white">
          Sign In to WarmReach
        </h1>
        <p className="text-sm text-center text-slate-500 mt-1">
          Access your role-based winter relief dashboard
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@warmreach.org"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white font-semibold text-sm disabled:opacity-50"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        {/* Demo Quick Fill */}
        <div className="mt-6 pt-5 border-t border-slate-200">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
            Demo Environment Quick-Fill (Password: WarmReach@2026)
          </div>
          <div className="flex flex-wrap gap-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword('WarmReach@2026');
                }}
                className="px-2.5 py-1 rounded-lg bg-[#F0FDFA] text-[#0F766E] border border-teal-200 text-xs font-medium hover:bg-teal-100"
              >
                {acc.label}
              </button>
            ))}
          </div>
        </div>

        <p className="mt-6 text-center text-sm text-slate-500">
          New to WarmReach?{' '}
          <Link href="/register" className="text-[#0D9488] font-medium hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
