'use client';

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  MapPin,
  Navigation,
  PackageCheck,
  Truck,
} from 'lucide-react';
import {
  Delivery,
  DeliveryTask,
  Shelter,
  ShelterRequirement,
} from '@warmreach/shared';
import { DashboardShell } from '@/components/dashboard/DashboardShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { MapDonorMarker, WarmReachMap } from '@/components/maps/WarmReachMap';
import { apiFetch } from '@/lib/api';
import { useAuth, useToast } from '@/providers/AppProviders';

const NAV = [
  { label: 'Tasks & Active Delivery', href: '/volunteer/dashboard', icon: <Truck size={18} /> },
];

export default function VolunteerDashboardPage() {
  const { user, refreshUser } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [pickupCodeInput, setPickupCodeInput] = useState('');
  const [lastClaimedCode, setLastClaimedCode] = useState<string | null>(null);

  const { data: tasksData } = useQuery({
    queryKey: ['open-tasks'],
    queryFn: () =>
      apiFetch<{ items: DeliveryTask[] }>('/api/v1/tasks?status=OPEN'),
  });

  const { data: deliveriesData } = useQuery({
    queryKey: ['my-deliveries'],
    queryFn: () => apiFetch<{ items: Delivery[] }>('/api/v1/deliveries'),
  });

  const { data: donorsData } = useQuery({
    queryKey: ['map-donors'],
    queryFn: () =>
      apiFetch<{ items: MapDonorMarker[] }>('/api/v1/map/donors'),
  });

  const { data: sheltersData } = useQuery({
    queryKey: ['shelters'],
    queryFn: () => apiFetch<{ items: Shelter[] }>('/api/v1/shelters'),
  });

  const { data: reqsData } = useQuery({
    queryKey: ['map-requirements'],
    queryFn: () =>
      apiFetch<{ items: ShelterRequirement[] }>('/api/v1/requirements'),
  });

  const toggleAvailability = useMutation({
    mutationFn: (availability: boolean) =>
      apiFetch('/api/v1/users/me/availability', {
        method: 'PATCH',
        body: JSON.stringify({ availability }),
      }),
    onSuccess: () => {
      refreshUser();
      toast({ title: 'Availability Updated', variant: 'success' });
    },
  });

  const claimMutation = useMutation({
    mutationFn: (taskId: string) =>
      apiFetch<{ delivery: Delivery; pickupCode: string }>(
        `/api/v1/tasks/${taskId}/claim`,
        {
          method: 'POST',
          body: JSON.stringify({
            idempotencyKey: `claim-${taskId}-${user?.userId}-${Date.now()}`,
          }),
        }
      ),
    onSuccess: (res) => {
      setLastClaimedCode(res.pickupCode);
      setPickupCodeInput(res.pickupCode);
      toast({
        title: 'Task Claimed Atomically!',
        message: `Pickup verification code: ${res.pickupCode}`,
        variant: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['open-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['my-deliveries'] });
    },
    onError: (err: any) => {
      toast({
        title: err.status === 409 ? 'Task No Longer Available (409)' : 'Claim Failed',
        message: err.message,
        variant: err.status === 409 ? 'warning' : 'error',
      });
      queryClient.invalidateQueries({ queryKey: ['open-tasks'] });
    },
  });

  const pickupMutation = useMutation({
    mutationFn: ({
      deliveryId,
      code,
    }: {
      deliveryId: string;
      code: string;
    }) =>
      apiFetch(`/api/v1/deliveries/${deliveryId}/pickup`, {
        method: 'POST',
        body: JSON.stringify({ verificationCode: code }),
      }),
    onSuccess: () => {
      toast({ title: 'Pickup Confirmed', variant: 'success' });
      queryClient.invalidateQueries({ queryKey: ['my-deliveries'] });
    },
    onError: (err: any) => {
      toast({ title: 'Pickup Error', message: err.message, variant: 'error' });
    },
  });

  const startMutation = useMutation({
    mutationFn: (deliveryId: string) =>
      apiFetch(`/api/v1/deliveries/${deliveryId}/start`, { method: 'POST' }),
    onSuccess: () => {
      toast({ title: 'Transit Started', variant: 'success' });
      queryClient.invalidateQueries({ queryKey: ['my-deliveries'] });
    },
  });

  const tasks = tasksData?.items || [];
  const deliveries = deliveriesData?.items || [];
  const activeDeliveries = deliveries.filter((d) =>
    ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'REROUTE_PENDING'].includes(d.status)
  );
  const completedCount = deliveries.filter(
    (d) => d.status === 'COMPLETED' || d.status === 'DELIVERED'
  ).length;

  return (
    <DashboardShell
      navItems={NAV}
      title="Volunteer Logistics Dashboard"
      allowedRoles={['VOLUNTEER', 'ADMIN']}
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-6">
          <div>
            <div className="text-xs text-slate-500">Available Tasks</div>
            <div className="text-xl font-bold text-[#2563EB]">{tasks.length}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Active Deliveries</div>
            <div className="text-xl font-bold text-[#F97316]">
              {activeDeliveries.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Completed</div>
            <div className="text-xl font-bold text-[#16A34A]">
              {completedCount}
            </div>
          </div>
        </div>

        <button
          onClick={() => toggleAvailability.mutate(!(user?.availability ?? true))}
          className={`px-4 py-2 rounded-xl text-xs font-semibold ${
            user?.availability !== false
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-slate-200 text-slate-700'
          }`}
        >
          Status: {user?.availability !== false ? 'Available for Pickups' : 'Offline'}
        </button>
      </div>

      {/* Active Deliveries */}
      {activeDeliveries.length > 0 && (
        <div className="mb-6 space-y-4">
          <h2 className="font-bold text-lg text-[#142D4E] dark:text-white">
            Your Active Delivery
          </h2>
          {activeDeliveries.map((del) => (
            <div
              key={del.deliveryId}
              className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <span className="font-mono text-xs text-slate-500">
                    {del.deliveryId}
                  </span>
                  <h3 className="font-bold text-base">
                    {del.totalQuantity} {del.category}
                  </h3>
                </div>
                <StatusBadge status={del.status} />
              </div>

              {del.rerouteRecommendation && (
                <div className="mb-4 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs">
                  <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300">
                    <AlertTriangle size={16} /> Dynamic Reroute ({del.rerouteRecommendation.status})
                  </div>
                  <p className="mt-1 text-amber-900 dark:text-amber-200">
                    Stop 1 revised to {del.rerouteRecommendation.revisedOriginalQuantity}{' '}
                    items. Surplus: {del.rerouteRecommendation.surplusQuantity}.
                  </p>
                </div>
              )}

              {/* Stops */}
              <div className="space-y-2 mb-4">
                {del.stops.map((stop, idx) => (
                  <div
                    key={stop.stopId}
                    className="flex items-center justify-between p-3 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 text-sm"
                  >
                    <div>
                      <span className="font-semibold">
                        Stop {idx + 1}: {stop.shelterName}
                      </span>
                      <div className="text-xs text-slate-500">
                        Planned: {stop.plannedQuantity} • {stop.location.address}
                      </div>
                    </div>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${stop.location.lat},${stop.location.lng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-[#2563EB] hover:underline"
                    >
                      <Navigation size={14} /> Navigate
                    </a>
                  </div>
                ))}
              </div>

              {del.status === 'ASSIGNED' && (
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    placeholder="Enter Pickup Verification Code"
                    value={pickupCodeInput}
                    onChange={(e) => setPickupCodeInput(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm"
                  />
                  <button
                    onClick={() =>
                      pickupMutation.mutate({
                        deliveryId: del.deliveryId,
                        code: pickupCodeInput,
                      })
                    }
                    className="px-4 py-2 rounded-xl bg-[#2563EB] text-white text-sm font-semibold"
                  >
                    Confirm Pickup
                  </button>
                  {lastClaimedCode && (
                    <span className="text-xs text-slate-500">
                      Demo code: <code>{lastClaimedCode}</code>
                    </span>
                  )}
                </div>
              )}

              {del.status === 'PICKED_UP' && (
                <button
                  onClick={() => startMutation.mutate(del.deliveryId)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#F97316] text-white text-sm font-semibold"
                >
                  <PackageCheck size={16} /> Start Transit
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Open Tasks + Map */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800">
          <h2 className="font-bold text-lg text-[#142D4E] dark:text-white mb-4">
            Available Delivery Tasks (Priority Ranked)
          </h2>
          <div className="space-y-3">
            {tasks.length === 0 ? (
              <p className="text-sm text-slate-500">No open tasks right now.</p>
            ) : (
              tasks.map((t) => (
                <div
                  key={t.taskId}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm">
                        {t.quantity} {t.category}
                      </span>
                      <StatusBadge status={t.urgency} />
                    </div>
                    <div className="text-xs text-slate-500 mt-1 flex items-center gap-2">
                      <MapPin size={12} /> {t.operatingArea} • ~
                      {t.estimatedDistanceKm} km (straight-line est.) • Score:{' '}
                      {t.priorityScore}
                    </div>
                  </div>
                  <button
                    onClick={() => claimMutation.mutate(t.taskId)}
                    disabled={claimMutation.isPending}
                    className="px-4 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-semibold shrink-0"
                  >
                    Claim Task
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl p-6 border border-slate-200">
          <h2 className="font-bold text-lg text-[#0F172A] mb-4">
            India Relief Map (Donors &amp; Shelters)
          </h2>
          <WarmReachMap
            donors={donorsData?.items || []}
            shelters={sheltersData?.items || []}
            requirements={reqsData?.items || []}
            height="360px"
          />
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-600">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#0D9488]" /> Donor
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" /> Critical Shelter Need
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#EA580C]" /> High Shelter Need
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#7C3AED]" /> Other Shelter
            </span>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
