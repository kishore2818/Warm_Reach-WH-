'use client';

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  FileText,
  HeartHandshake,
  PackagePlus,
} from 'lucide-react';
import {
  CollectionCenter,
  DONATION_CATEGORIES,
  DeliveryEvent,
  Donation,
  ITEM_CONDITIONS,
} from '@warmreach/shared';
import { DashboardShell } from '@/components/dashboard/DashboardShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/providers/AppProviders';

const NAV = [
  { label: 'Overview & Donate', href: '/donor/dashboard', icon: <HeartHandshake size={18} /> },
];

export default function DonorDashboardPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [category, setCategory] = useState<string>('Blankets');
  const [collectionCenterId, setCollectionCenterId] = useState('CENTER-001');
  const [quantity, setQuantity] = useState(20);
  const [condition, setCondition] = useState<string>('Good');
  const [description, setDescription] = useState('');
  const [pickupRequested, setPickupRequested] = useState(false);
  const [selectedDonationId, setSelectedDonationId] = useState<string | null>(null);

  const { data: donationsData, isLoading } = useQuery({
    queryKey: ['donor-donations'],
    queryFn: () => apiFetch<{ items: Donation[] }>('/api/v1/donations'),
  });

  const { data: centersData } = useQuery({
    queryKey: ['centers'],
    queryFn: () =>
      apiFetch<{ items: CollectionCenter[] }>('/api/v1/collection-centers'),
  });

  const { data: timelineData } = useQuery({
    queryKey: ['donation-timeline', selectedDonationId],
    queryFn: () =>
      apiFetch<{ items: DeliveryEvent[] }>(
        `/api/v1/donations/${selectedDonationId}/timeline`
      ),
    enabled: !!selectedDonationId,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch<Donation>('/api/v1/donations', {
        method: 'POST',
        body: JSON.stringify({
          collectionCenterId,
          category,
          description: description || `${quantity} ${category} winter donation`,
          quantity: Number(quantity),
          unit: 'pieces',
          condition,
          pickupRequested,
        }),
      }),
    onSuccess: (don) => {
      toast({
        title: 'Donation Submitted',
        message: `Donation ${don.donationId} registered!`,
        variant: 'success',
      });
      setDescription('');
      queryClient.invalidateQueries({ queryKey: ['donor-donations'] });
    },
    onError: (err: any) => {
      toast({ title: 'Submission Failed', message: err.message, variant: 'error' });
    },
  });

  const downloadReceipt = async (donationId: string) => {
    try {
      const receipt = await apiFetch<any>(
        `/api/v1/donations/${donationId}/receipt`
      );
      const blob = new Blob([JSON.stringify(receipt, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${receipt.receiptNumber}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      toast({ title: 'Error', message: err.message, variant: 'error' });
    }
  };

  const donations = donationsData?.items || [];
  const centers = centersData?.items || [];
  const totalItems = donations.reduce((s, d) => s + d.quantity, 0);
  const verifiedItems = donations.reduce(
    (s, d) => s + (d.verifiedQuantity || 0),
    0
  );
  const pendingCount = donations.filter((d) =>
    ['DONATION_CREATED', 'AWAITING_COLLECTION', 'RECEIVED_AT_CENTER'].includes(
      d.status
    )
  ).length;

  return (
    <DashboardShell
      navItems={NAV}
      title="Donor Dashboard"
      allowedRoles={['DONOR', 'ADMIN']}
    >
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500">Total Donations</div>
          <div className="text-2xl font-bold text-[#142D4E] dark:text-white mt-1">
            {donations.length}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500">Items Pledged</div>
          <div className="text-2xl font-bold text-[#2563EB] mt-1">
            {totalItems}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500">Pending Inspection</div>
          <div className="text-2xl font-bold text-[#F97316] mt-1">
            {pendingCount}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500">Verified Items</div>
          <div className="text-2xl font-bold text-[#16A34A] mt-1">
            {verifiedItems}
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* New Donation Form */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 mb-4">
            <PackagePlus className="text-[#F97316]" size={20} />
            <h2 className="font-bold text-lg text-[#142D4E] dark:text-white">
              Submit New Donation
            </h2>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
            className="space-y-3.5"
          >
            <div>
              <label className="block text-xs font-medium mb-1">
                Collection Center
              </label>
              <select
                value={collectionCenterId}
                onChange={(e) => setCollectionCenterId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {centers.map((c) => (
                  <option key={c.collectionCenterId} value={c.collectionCenterId}>
                    {c.name} ({c.location.city})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Category</label>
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
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Quantity</label>
                <input
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Condition</label>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {ITEM_CONDITIONS.filter((c) => c !== 'Rejected').map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                Description
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g., Warm woollen blankets, packed in 2 bags"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>

            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={pickupRequested}
                onChange={(e) => setPickupRequested(e.target.checked)}
              />
              Request volunteer doorstep pickup
            </label>

            <button
              type="submit"
              disabled={createMutation.isPending}
              className="w-full py-2.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white font-semibold text-sm disabled:opacity-50"
            >
              {createMutation.isPending ? 'Submitting...' : 'Submit Donation'}
            </button>
          </form>
        </div>

        {/* Donation History & Tracking */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800">
          <h2 className="font-bold text-lg text-[#142D4E] dark:text-white mb-4">
            Your Donations & Tracking
          </h2>

          {isLoading ? (
            <div className="animate-pulse space-y-3">
              <div className="h-12 bg-slate-100 dark:bg-slate-800 rounded-xl" />
              <div className="h-12 bg-slate-100 dark:bg-slate-800 rounded-xl" />
            </div>
          ) : donations.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              No donations yet. Submit your first winter donation!
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="pb-2">ID</th>
                    <th className="pb-2">Category</th>
                    <th className="pb-2">Qty</th>
                    <th className="pb-2">Status</th>
                    <th className="pb-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {donations.map((d) => (
                    <tr key={d.donationId}>
                      <td className="py-3 font-mono text-xs">{d.donationId}</td>
                      <td className="py-3 font-medium">{d.category}</td>
                      <td className="py-3">{d.quantity}</td>
                      <td className="py-3">
                        <StatusBadge status={d.status} />
                      </td>
                      <td className="py-3 text-right space-x-2">
                        <button
                          onClick={() => setSelectedDonationId(d.donationId)}
                          className="inline-flex items-center gap-1 text-xs text-[#2563EB] hover:underline"
                        >
                          <Clock size={14} /> Timeline
                        </button>
                        <button
                          onClick={() => downloadReceipt(d.donationId)}
                          className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:underline"
                        >
                          <FileText size={14} /> Receipt
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {selectedDonationId && (
            <div className="mt-6 p-4 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div className="flex items-center justify-between mb-3">
                <div className="font-semibold text-sm">
                  Tracking Timeline: {selectedDonationId}
                </div>
                <button
                  onClick={() => setSelectedDonationId(null)}
                  className="text-xs text-slate-500 hover:underline"
                >
                  Close
                </button>
              </div>
              <div className="space-y-2">
                {(timelineData?.items || []).map((ev) => (
                  <div key={ev.eventId} className="flex items-start gap-2.5 text-xs">
                    <CheckCircle2
                      size={15}
                      className="text-[#16A34A] shrink-0 mt-0.5"
                    />
                    <div>
                      <span className="font-semibold">{ev.newStatus}</span> —{' '}
                      {ev.notes}
                      <div className="text-[11px] text-slate-400">
                        {new Date(ev.timestamp).toLocaleString()}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </DashboardShell>
  );
}
