'use client';

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertOctagon, Building2, CheckSquare, PlusCircle } from 'lucide-react';
import {
  DONATION_CATEGORIES,
  Delivery,
  Shelter,
  ShelterRequirement,
  URGENCY_LEVELS,
} from '@warmreach/shared';
import { DashboardShell } from '@/components/dashboard/DashboardShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LocationPickerMap } from '@/components/maps/LocationPickerMap';
import { apiFetch } from '@/lib/api';
import { useAuth, useToast } from '@/providers/AppProviders';

const NAV = [
  { label: 'Requirements & Receiving', href: '/shelter/dashboard', icon: <Building2 size={18} /> },
];

export default function ShelterDashboardPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const shelterId = user?.shelterId || 'SHL-001';
  const [category, setCategory] = useState<string>('Blankets');
  const [requestedQuantity, setRequestedQuantity] = useState(40);
  const [urgency, setUrgency] = useState<string>('HIGH');
  const [emergencyReason, setEmergencyReason] = useState('');

  // Verify delivery inputs
  const [verifyCode, setVerifyCode] = useState('');
  const [receivedQty, setReceivedQty] = useState(20);

  const { data: reqsData } = useQuery({
    queryKey: ['shelter-reqs', shelterId],
    queryFn: () =>
      apiFetch<{ items: ShelterRequirement[] }>(
        `/api/v1/requirements?shelterId=${shelterId}`
      ),
  });

  const { data: deliveriesData } = useQuery({
    queryKey: ['shelter-deliveries'],
    queryFn: () => apiFetch<{ items: Delivery[] }>('/api/v1/deliveries'),
  });

  const { data: shelterData } = useQuery({
    queryKey: ['shelter-info', shelterId],
    queryFn: () => apiFetch<Shelter>(`/api/v1/shelters/${shelterId}`),
  });

  const createReqMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/requirements', {
        method: 'POST',
        body: JSON.stringify({
          shelterId,
          category,
          requestedQuantity: Number(requestedQuantity),
          urgency,
        }),
      }),
    onSuccess: () => {
      toast({ title: 'Requirement Created', variant: 'success' });
      queryClient.invalidateQueries({ queryKey: ['shelter-reqs'] });
    },
    onError: (err: any) =>
      toast({ title: 'Error', message: err.message, variant: 'error' }),
  });

  const reduceReqMutation = useMutation({
    mutationFn: (req: ShelterRequirement) =>
      apiFetch<{ requirement: ShelterRequirement; rerouteProposals: any[] }>(
        `/api/v1/requirements/${req.requirementId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            requestedQuantity: Math.max(1, Math.floor(req.requestedQuantity / 2)),
            expectedVersion: req.version,
          }),
        }
      ),
    onSuccess: (res) => {
      toast({
        title: 'Requirement Updated',
        message:
          res.rerouteProposals.length > 0
            ? `Surplus detected! ${res.rerouteProposals.length} reroute proposal(s) generated.`
            : 'Quantity updated.',
        variant: 'info',
      });
      queryClient.invalidateQueries({ queryKey: ['shelter-reqs'] });
      queryClient.invalidateQueries({ queryKey: ['shelter-deliveries'] });
    },
    onError: (err: any) =>
      toast({ title: 'Update Error', message: err.message, variant: 'error' }),
  });

  const emergencyMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/emergencies', {
        method: 'POST',
        body: JSON.stringify({
          shelterId,
          category,
          quantity: Number(requestedQuantity),
          reason: emergencyReason || 'Severe cold wave shelter shortage',
          deadline: new Date(Date.now() + 12 * 3600 * 1000).toISOString(),
        }),
      }),
    onSuccess: () => {
      toast({
        title: 'WarmAlert Emergency Broadcasted',
        message: 'Prioritized in WarmMatch and volunteers notified.',
        variant: 'warning',
      });
      setEmergencyReason('');
      queryClient.invalidateQueries({ queryKey: ['shelter-reqs'] });
    },
    onError: (err: any) =>
      toast({ title: 'Error', message: err.message, variant: 'error' }),
  });

  const verifyMutation = useMutation({
    mutationFn: ({ deliveryId, stopId }: { deliveryId: string; stopId: string }) =>
      apiFetch(`/api/v1/deliveries/${deliveryId}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          stopId,
          verificationCode: verifyCode,
          receivedQuantity: Number(receivedQty),
          damagedQuantity: 0,
        }),
      }),
    onSuccess: () => {
      toast({ title: 'Delivery Confirmed & Inventory Updated', variant: 'success' });
      setVerifyCode('');
      queryClient.invalidateQueries({ queryKey: ['shelter-deliveries'] });
      queryClient.invalidateQueries({ queryKey: ['shelter-reqs'] });
    },
    onError: (err: any) =>
      toast({ title: 'Verification Failed', message: err.message, variant: 'error' }),
  });

  const reqs = reqsData?.items || [];
  const deliveries = deliveriesData?.items || [];
  const totalReq = reqs.reduce((s, r) => s + r.requestedQuantity, 0);
  const totalFulfilled = reqs.reduce((s, r) => s + r.fulfilledQuantity, 0);
  const fulfillmentPct =
    totalReq > 0 ? Math.round((totalFulfilled / totalReq) * 100) : 0;

  return (
    <DashboardShell
      navItems={NAV}
      title={`Shelter Dashboard — ${shelterData?.name || shelterId}`}
      allowedRoles={['SHELTER_MANAGER', 'ADMIN']}
    >
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500">Active Requirements</div>
          <div className="text-2xl font-bold text-[#142D4E] dark:text-white mt-1">
            {reqs.filter((r) => r.status !== 'FULFILLED').length}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500">Fulfillment Rate</div>
          <div className="text-2xl font-bold text-[#16A34A] mt-1">
            {fulfillmentPct}%
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500">Incoming Deliveries</div>
          <div className="text-2xl font-bold text-[#2563EB] mt-1">
            {deliveries.filter((d) => d.status !== 'COMPLETED').length}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500">Local Temperature</div>
          <div className="text-2xl font-bold text-[#F97316] mt-1">
            {shelterData?.temperatureCelsius ?? '--'}°C
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Create Requirement / WarmAlert */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 space-y-5">
          <div>
            <h2 className="font-bold text-lg text-[#142D4E] dark:text-white flex items-center gap-2">
              <PlusCircle size={18} className="text-[#2563EB]" /> Post Requirement
            </h2>
            <div className="mt-3 space-y-3">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {DONATION_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={1}
                  value={requestedQuantity}
                  onChange={(e) => setRequestedQuantity(Number(e.target.value))}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
                <select
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  {URGENCY_LEVELS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <button
                onClick={() => createReqMutation.mutate()}
                className="w-full py-2.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white font-semibold text-sm"
              >
                Submit Requirement
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <h3 className="font-bold text-sm text-red-600 flex items-center gap-1.5">
              <AlertOctagon size={16} /> WarmAlert Emergency Request
            </h3>
            <input
              type="text"
              placeholder="Emergency reason (e.g., cold wave)"
              value={emergencyReason}
              onChange={(e) => setEmergencyReason(e.target.value)}
              className="mt-2 w-full px-3 py-2 rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-slate-800 text-sm"
            />
            <button
              onClick={() => emergencyMutation.mutate()}
              className="mt-2 w-full py-2 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white font-semibold text-xs"
            >
              Broadcast Critical WarmAlert
            </button>
          </div>

          {shelterData?.location && (
            <div className="pt-4 border-t border-slate-200">
              <h3 className="font-bold text-xs text-slate-600 uppercase tracking-wider mb-2">
                Your Shelter Location on Map
              </h3>
              <LocationPickerMap
                lat={shelterData.location.lat}
                lng={shelterData.location.lng}
                readOnly
                height="150px"
                label={shelterData.name}
              />
            </div>
          )}
        </div>

        {/* Requirements & Incoming Deliveries */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800">
            <h2 className="font-bold text-lg text-[#142D4E] dark:text-white mb-4">
              Current Shelter Requirements
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="pb-2">Category</th>
                    <th className="pb-2">Req / Fulfilled</th>
                    <th className="pb-2">Urgency</th>
                    <th className="pb-2">Status</th>
                    <th className="pb-2 text-right">Dynamic Update</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {reqs.map((r) => (
                    <tr key={r.requirementId}>
                      <td className="py-3 font-medium">{r.category}</td>
                      <td className="py-3">
                        {r.requestedQuantity} / {r.fulfilledQuantity}
                      </td>
                      <td className="py-3">
                        <StatusBadge status={r.urgency} />
                      </td>
                      <td className="py-3">
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="py-3 text-right">
                        {r.status !== 'FULFILLED' && (
                          <button
                            onClick={() => reduceReqMutation.mutate(r)}
                            className="text-xs text-[#2563EB] hover:underline"
                          >
                            Reduce Qty (50%)
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800">
            <h2 className="font-bold text-lg text-[#142D4E] dark:text-white mb-4 flex items-center gap-2">
              <CheckSquare size={18} className="text-[#16A34A]" /> Incoming
              Deliveries & Verification
            </h2>
            {deliveries.length === 0 ? (
              <p className="text-sm text-slate-500">No incoming deliveries.</p>
            ) : (
              <div className="space-y-3">
                {deliveries.map((d) => {
                  const stop = d.stops.find((s) => s.shelterId === shelterId);
                  return (
                    <div
                      key={d.deliveryId}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800"
                    >
                      <div className="flex items-center justify-between">
                        <div className="font-semibold text-sm">
                          {d.totalQuantity} {d.category} ({d.deliveryId})
                        </div>
                        <StatusBadge status={d.status} />
                      </div>
                      {stop && stop.status === 'PENDING' && d.status !== 'ASSIGNED' && (
                        <div className="mt-3 flex flex-wrap gap-2 items-center">
                          <input
                            type="text"
                            placeholder="Delivery Code"
                            value={verifyCode}
                            onChange={(e) => setVerifyCode(e.target.value)}
                            className="px-3 py-1.5 rounded-lg border text-xs"
                          />
                          <input
                            type="number"
                            value={receivedQty}
                            onChange={(e) => setReceivedQty(Number(e.target.value))}
                            className="w-20 px-3 py-1.5 rounded-lg border text-xs"
                          />
                          <button
                            onClick={() =>
                              verifyMutation.mutate({
                                deliveryId: d.deliveryId,
                                stopId: stop.stopId,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-[#16A34A] text-white text-xs font-semibold"
                          >
                            Confirm Receipt
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
