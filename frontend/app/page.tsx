'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, MapPin, Snowflake } from 'lucide-react';
import {
  DONATION_CATEGORIES,
  Shelter,
  ShelterRequirement,
} from '@warmreach/shared';
import { WarmReachLogo } from '@/components/ui/WarmReachLogo';
import { WarmReachMap } from '@/components/maps/WarmReachMap';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/providers/AppProviders';

const ROLE_HOME: Record<string, string> = {
  DONOR: '/donor/dashboard',
  VOLUNTEER: '/volunteer/dashboard',
  SHELTER_MANAGER: '/shelter/dashboard',
  CENTER_MANAGER: '/center/dashboard',
  ADMIN: '/admin/dashboard',
};

export default function LandingPage() {
  const { user } = useAuth();

  const { data: sheltersData } = useQuery({
    queryKey: ['public-shelters'],
    queryFn: () =>
      apiFetch<{ items: Shelter[] }>('/api/v1/shelters', { token: null }),
  });

  const { data: reqsData } = useQuery({
    queryKey: ['public-requirements'],
    queryFn: () =>
      apiFetch<{ items: ShelterRequirement[] }>('/api/v1/requirements', {
        token: null,
      }),
  });

  const shelters = sheltersData?.items || [];
  const requirements = reqsData?.items || [];

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/">
            <WarmReachLogo />
          </Link>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#how-it-works" className="hover:text-[#0D9488] transition-colors">
              How It Works
            </a>
            <a href="#categories" className="hover:text-[#0D9488] transition-colors">
              Categories
            </a>
            <a href="#faq" className="hover:text-[#0D9488] transition-colors">
              FAQ
            </a>
          </nav>
          <div className="flex items-center gap-3">
            {user ? (
              <Link
                href={ROLE_HOME[user.role] || '/donor/dashboard'}
                className="px-4 py-2 rounded-xl bg-[#0D9488] text-white text-sm font-semibold hover:bg-[#0F766E] transition-colors"
              >
                Open Dashboard
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-[#0F172A] hover:bg-slate-100 transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  className="px-4 py-2 rounded-xl bg-[#134E4A] text-white text-sm font-semibold hover:bg-[#0F766E] shadow-sm transition-colors"
                >
                  Donate Now
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero with Real Live Shelter Needs Map */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#134E4A] to-[#0F766E] text-white py-16 px-4">
        <div className="max-w-7xl mx-auto grid lg:grid-cols-2 gap-10 items-center">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-teal-100 text-xs font-medium mb-6 border border-white/15">
              <Snowflake size={14} /> AWS Winter Hacks 2026 • Blanket Run
            </div>
            <h1 className="text-4xl md:text-5xl font-extrabold leading-tight tracking-tight">
              One Blanket Can Change Someone&apos;s Winter.
            </h1>
            <p className="mt-4 text-lg text-slate-200 max-w-xl">
              WarmReach connects generosity with real needs through intelligent
              donation matching, concurrency-safe inventory management, and
              coordinated volunteer deliveries.
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                href="/register"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white font-semibold shadow-lg transition-colors"
              >
                Donate Now <ArrowRight size={18} />
              </Link>
              <Link
                href="/register?role=VOLUNTEER"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold border border-white/20 transition-colors"
              >
                Partner / Volunteer With Us
              </Link>
            </div>
            <p className="mt-6 text-xs text-teal-100/80">
              Every Donation. Every Delivery. A Warmer Tomorrow.
            </p>
          </div>

          <div className="bg-white rounded-3xl p-4 shadow-2xl border border-white/20 text-[#0F172A]">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3 px-1">
              <div className="flex items-center gap-2 font-bold text-sm text-[#0F172A]">
                <MapPin size={16} className="text-[#DC2626]" />
                Live Shelter Needs Map (Click markers to view items needed)
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-600">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" /> Critical
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#EA580C]" /> High
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#7C3AED]" /> Other
                </span>
              </div>
            </div>
            <WarmReachMap
              shelters={shelters}
              requirements={requirements}
              height="340px"
            />
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="py-16 px-4 max-w-7xl mx-auto w-full">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <h2 className="text-3xl font-bold text-[#0F172A]">
            How WarmReach Works
          </h2>
          <p className="mt-2 text-slate-600">
            Replacing fragmented spreadsheets and WhatsApp groups with a
            transparent, end-to-end winter relief pipeline.
          </p>
        </div>
        <div className="grid md:grid-cols-4 gap-6">
          {[
            {
              step: '01',
              title: 'Donate Essentials',
              desc: 'Donors submit blankets, jackets, or thermal wear and schedule drop-off or pickup.',
            },
            {
              step: '02',
              title: 'Inspect & Stock',
              desc: 'Quality verification ensures only usable items enter available inventory.',
            },
            {
              step: '03',
              title: 'WarmMatch & Claim',
              desc: 'Shelters post needs; WarmMatch ranks matches; volunteers claim tasks without conflicts.',
            },
            {
              step: '04',
              title: 'Verify & Impact',
              desc: 'QR-verified pickup and shelter confirmation update live impact metrics.',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm hover:shadow-md transition-shadow"
            >
              <div className="text-xs font-bold text-[#0D9488] mb-2">
                STEP {item.step}
              </div>
              <h3 className="font-bold text-lg text-[#0F172A]">
                {item.title}
              </h3>
              <p className="mt-2 text-sm text-slate-600">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Categories */}
      <section id="categories" className="py-14 px-4 bg-[#F0FDFA] border-y border-teal-100">
        <div className="max-w-7xl mx-auto">
          <h2 className="text-2xl font-bold text-[#0F172A] mb-6">
            Supported Winter Donation Categories
          </h2>
          <div className="flex flex-wrap gap-3">
            {DONATION_CATEGORIES.map((cat) => (
              <span
                key={cat}
                className="px-4 py-2 rounded-xl bg-white border border-teal-200 text-sm font-medium text-[#134E4A] shadow-sm"
              >
                {cat}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="py-16 px-4 bg-white">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-2xl font-bold text-[#0F172A] mb-6">
            Frequently Asked Questions
          </h2>
          <div className="space-y-4">
            {[
              {
                q: 'How does WarmReach prevent two volunteers from claiming the same task?',
                a: 'Every claim runs inside an atomic DynamoDB TransactWriteItems transaction with optimistic concurrency control, rejecting concurrent claims with HTTP 409 Conflict.',
              },
              {
                q: 'What happens if a shelter reduces its requirement while items are in transit?',
                a: 'WarmReach detects the surplus in transit, searches for nearby compatible shelters, and proposes a multi-stop reroute for coordinator approval.',
              },
              {
                q: 'When is a donation counted as distributed?',
                a: 'Only after the destination shelter confirms receipt via QR/verification code and enters the verified received quantity.',
              },
            ].map((item) => (
              <div
                key={item.q}
                className="p-5 rounded-2xl bg-[#F8FAFC] border border-slate-200"
              >
                <div className="font-semibold text-[#0F172A]">{item.q}</div>
                <p className="text-sm text-slate-600 mt-1">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#0F172A] text-slate-200 py-8 px-4 mt-auto">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-sm">
          <div>
            <span className="font-bold text-white">WarmReach</span> — Every
            Donation. Every Delivery. A Warmer Tomorrow.
          </div>
          <div className="text-xs text-slate-300">
            AWS Winter Hacks 2026 • Blanket Run
          </div>
        </div>
      </footer>
    </div>
  );
}
