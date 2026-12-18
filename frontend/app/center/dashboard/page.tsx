'use client';

import React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle, Package, QrCode, Warehouse } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Delivery, Donation, InventoryItem } from '@warmreach/shared';
import { DashboardShell } from '@/components/dashboard/DashboardShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/providers/AppProviders';

const NAV = [
  { label: 'Inventory & Inspections', href: '/center/dashboard', icon: <Warehouse size={18} /> },
];

export default function CenterDashboardPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: inventoryData } = useQuery({
    queryKey: ['center-inventory'],
    queryFn: () => apiFetch<{ items: InventoryItem[] }>('/api/v1/inventory'),
  });

  const { data: donationsData } = useQuery({
    queryKey: ['center-donations'],
    queryFn: () => apiFetch<{ items: Donation[] }>('/api/v1/donations'),
  });

  const { data: deliveriesData } = useQuery({
    queryKey: ['center-deliveries'],
    queryFn: () => apiFetch<{ items: Delivery[] }>('/api/v1/deliveries'),
  });

  const receiveMutation = useMutation({
    mutationFn: (donationId: string) =>
      apiFetch(`/api/v1/donations/${donationId}/receive`, { method: 'POST' }),
    onSuccess: () => {
      toast({ title: 'Donation Marked Received', variant: 'success' });
      queryClient.invalidateQueries({ queryKey: ['center-donations'] });
    },
  });

  const verifyMutation = useMutation({
    mutationFn: (don: Donation) =>
      apiFetch(`/api/v1/donations/${don.donationId}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          acceptedQuantity: don.quantity,
          rejectedQuantity: 0,
        }),
      }),
    onSuccess: () => {
      toast({
        title: 'Quality Verified & Added to Inventory',
        variant: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['center-donations'] });
      queryClient.invalidateQueries({ queryKey: ['center-inventory'] });
    },
  });

  const inventory = inventoryData?.items || [];
  const donations = donationsData?.items || [];
  const pendingDonations = donations.filter((d) =>
    ['DONATION_CREATED', 'AWAITING_COLLECTION', 'RECEIVED_AT_CENTER'].includes(
      d.status
    )
  );
  const assignedDeliveries = (deliveriesData?.items || []).filter(
    (d) => d.status === 'ASSIGNED'
  );

  return (
    <DashboardShell
      navItems={NAV}
      title="Collection Center Dashboard"
      allowedRoles={['CENTER_MANAGER', 'ADMIN']}
    >
      {/* Inventory Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 mb-6">
        <h2 className="font-bold text-lg text-[#142D4E] dark:text-white mb-4 flex items-center gap-2">
          <Package size={18} className="text-[#2563EB]" /> Real-Time Inventory
          Ledger
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="pb-2">Batch</th>
                <th className="pb-2">Center</th>
                <th className="pb-2">Category</th>
                <th className="pb-2">Total</th>
                <th className="pb-2 text-emerald-600">Available</th>
                <th className="pb-2 text-blue-600">Reserved</th>
                <th className="pb-2 text-amber-600">In Transit</th>
                <th className="pb-2 text-slate-600">Delivered</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {inventory.map((inv) => (
                <tr key={inv.inventoryId}>
                  <td className="py-3 font-mono text-xs">{inv.inventoryId}</td>
                  <td className="py-3 text-xs">{inv.collectionCenterId}</td>
                  <td className="py-3 font-medium">{inv.category}</td>
                  <td className="py-3 font-semibold">{inv.totalReceived}</td>
                  <td className="py-3 font-bold text-emerald-600">
                    {inv.availableQuantity}
                  </td>
                  <td className="py-3 font-semibold text-blue-600">
                    {inv.reservedQuantity}
                  </td>
                  <td className="py-3 font-semibold text-amber-600">
                    {inv.inTransitQuantity}
                  </td>
                  <td className="py-3">{inv.deliveredQuantity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Pending Inspections */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800">
          <h2 className="font-bold text-lg text-[#142D4E] dark:text-white mb-4 flex items-center gap-2">
            <CheckCircle size={18} className="text-[#16A34A]" /> Pending
            Donations & Inspections
          </h2>
          {pendingDonations.length === 0 ? (
            <p className="text-sm text-slate-500">All donations inspected.</p>
          ) : (
            <div className="space-y-3">
              {pendingDonations.map((don) => (
                <div
                  key={don.donationId}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-semibold text-sm">
                      {don.quantity} {don.category}
                    </div>
                    <div className="text-xs text-slate-500">
                      {don.donorName} • <StatusBadge status={don.status} />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {don.status !== 'RECEIVED_AT_CENTER' && (
                      <button
                        onClick={() => receiveMutation.mutate(don.donationId)}
                        className="px-3 py-1.5 rounded-lg bg-[#2563EB] text-white text-xs font-semibold"
                      >
                        Receive
                      </button>
                    )}
                    <button
                      onClick={() => verifyMutation.mutate(don)}
                      className="px-3 py-1.5 rounded-lg bg-[#16A34A] text-white text-xs font-semibold"
                    >
                      Accept All
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Upcoming Pickups + QR Handover */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800">
          <h2 className="font-bold text-lg text-[#142D4E] dark:text-white mb-4 flex items-center gap-2">
            <QrCode size={18} className="text-[#F97316]" /> Volunteer Handover
            QR
          </h2>
          {assignedDeliveries.length === 0 ? (
            <p className="text-sm text-slate-500">
              No pending volunteer pickups right now.
            </p>
          ) : (
            <div className="space-y-4">
              {assignedDeliveries.map((del) => (
                <div
                  key={del.deliveryId}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="font-semibold text-sm">
                      {del.totalQuantity} {del.category}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      Volunteer: {del.volunteerName || del.volunteerId}
                    </div>
                    <div className="text-xs font-mono text-slate-400 mt-0.5">
                      {del.deliveryId}
                    </div>
                  </div>
                  <div className="p-2 bg-white rounded-xl border">
                    <QRCodeSVG value={del.deliveryId} size={64} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </DashboardShell>
  );
}
