'use client';

import React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import {
  Activity,
  CheckCircle2,
  Download,
  GitMerge,
  ShieldAlert,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  AuditLog,
  Delivery,
  User,
  WarmMatchRecommendation,
} from '@warmreach/shared';
import { DashboardShell } from '@/components/dashboard/DashboardShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LocationPickerMap } from '@/components/maps/LocationPickerMap';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/providers/AppProviders';

const NAV = [
  { label: 'Command Center & WarmImpact', href: '/admin/dashboard', icon: <Activity size={18} /> },
];

export default function AdminDashboardPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: overview } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => apiFetch<any>('/api/v1/analytics/overview'),
  });

  const { data: invAnalytics } = useQuery({
    queryKey: ['admin-inv-analytics'],
    queryFn: () => apiFetch<{ byCategory: any[] }>('/api/v1/analytics/inventory'),
  });

  const { data: recsData } = useQuery({
    queryKey: ['warmmatch-recs'],
    queryFn: () =>
      apiFetch<{ items: WarmMatchRecommendation[] }>(
        '/api/v1/matching/recommendations'
      ),
  });

  const { data: deliveriesData } = useQuery({
    queryKey: ['admin-deliveries'],
    queryFn: () => apiFetch<{ items: Delivery[] }>('/api/v1/deliveries'),
  });

  const { data: auditData } = useQuery({
    queryKey: ['admin-audit'],
    queryFn: () => apiFetch<{ items: AuditLog[] }>('/api/v1/admin/audit-logs'),
  });

  const { data: usersData } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => apiFetch<{ items: User[] }>('/api/v1/admin/users'),
  });

  const updateUserStatusMutation = useMutation({
    mutationFn: ({ userId, status }: { userId: string; status: string }) =>
      apiFetch(`/api/v1/admin/users/${userId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: (_data, vars) => {
      toast({
        title: `User ${vars.status === 'ACTIVE' ? 'Approved' : vars.status}`,
        variant: vars.status === 'ACTIVE' ? 'success' : 'info',
      });
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['admin-audit'] });
    },
    onError: (err: any) =>
      toast({ title: 'Update Failed', message: err.message, variant: 'error' }),
  });

  const allocateMutation = useMutation({
    mutationFn: (rec: WarmMatchRecommendation) =>
      apiFetch('/api/v1/matching/allocate', {
        method: 'POST',
        body: JSON.stringify({
          requirementId: rec.requirementId,
          inventoryId: rec.inventoryId,
          quantity: rec.suggestedQuantity,
        }),
      }),
    onSuccess: () => {
      toast({
        title: 'Delivery Task Created',
        message: 'Volunteers can now claim this WarmMatch task.',
        variant: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['warmmatch-recs'] });
    },
  });

  const approveRerouteMutation = useMutation({
    mutationFn: (deliveryId: string) =>
      apiFetch(`/api/v1/deliveries/${deliveryId}/approve-reroute`, {
        method: 'POST',
      }),
    onSuccess: () => {
      toast({ title: 'Reroute Manifest Approved', variant: 'success' });
      queryClient.invalidateQueries({ queryKey: ['admin-deliveries'] });
    },
  });

  const exportCsv = async () => {
    const csv = await apiFetch<string>('/api/v1/analytics/export');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'warmreach-impact-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const pendingReroutes = (deliveriesData?.items || []).filter(
    (d) => d.rerouteRecommendation?.status === 'PENDING_APPROVAL'
  );
  const allUsers = usersData?.items || [];
  const pendingApprovals = allUsers.filter(
    (u) => u.status === 'PENDING_APPROVAL'
  );

  return (
    <DashboardShell
      navItems={NAV}
      title="Admin Command Center & WarmImpact"
      allowedRoles={['ADMIN']}
    >
      {/* Top KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4 mb-6">
        {[
          { label: 'Donors', val: overview?.totalDonors ?? '--' },
          { label: 'Active Volunteers', val: overview?.activeVolunteers ?? '--' },
          { label: 'Available Stock', val: overview?.availableInventory ?? '--' },
          { label: 'Verified Delivered', val: overview?.verifiedItemsDelivered ?? '--' },
          { label: 'Fulfillment Rate', val: `${overview?.fulfillmentRate ?? 0}%` },
          { label: 'Active Emergencies', val: overview?.activeEmergencies ?? 0 },
        ].map((k) => (
          <div
            key={k.label}
            className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800"
          >
            <div className="text-xs text-slate-500">{k.label}</div>
            <div className="text-2xl font-bold text-[#142D4E] dark:text-white mt-1">
              {k.val}
            </div>
          </div>
        ))}
      </div>

      {/* Pending Volunteer & Shelter Approvals */}
      <div className="mb-6 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-bold text-lg text-[#0F172A] flex items-center gap-2">
            <UserCheck size={18} className="text-[#0D9488]" /> Pending Donor,
            Volunteer &amp; Shelter Approvals ({pendingApprovals.length})
          </h2>
        </div>

        {pendingApprovals.length === 0 ? (
          <p className="text-sm text-slate-500">
            No pending volunteer or shelter registration requests.
          </p>
        ) : (
          <div className="space-y-4">
            {pendingApprovals.map((applicant) => (
              <div
                key={applicant.userId}
                className="p-4 rounded-2xl border border-teal-200 bg-[#F0FDFA]/80 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-[#0F2942]">
                      {applicant.name}
                    </span>
                    <StatusBadge status={applicant.role} />
                    <StatusBadge status={applicant.status} />
                  </div>
                  <div className="text-xs text-slate-600">
                    Email: {applicant.email}
                    {applicant.operatingArea && ` • Area: ${applicant.operatingArea}`}
                    {applicant.shelterName && ` • Shelter: ${applicant.shelterName}`}
                  </div>
                  <div className="text-xs font-mono text-slate-700">
                    Aadhaar: {applicant.aadhaarNumber || 'Not provided'}
                  </div>
                  {applicant.location && (
                    <div className="pt-2 max-w-xs">
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">
                        Submitted Location Pointer ({applicant.location.address || applicant.location.city}):
                      </div>
                      <LocationPickerMap
                        lat={applicant.location.lat}
                        lng={applicant.location.lng}
                        readOnly
                        height="130px"
                        label={applicant.shelterName || applicant.name}
                      />
                    </div>
                  )}
                  {applicant.previousWorkImages &&
                    applicant.previousWorkImages.length > 0 && (
                      <div className="pt-1">
                        <div className="text-[11px] font-semibold text-slate-500 mb-1">
                          Previous Work Images:
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {applicant.previousWorkImages.map((img, i) => (
                            <a
                              key={i}
                              href={img}
                              target="_blank"
                              rel="noreferrer"
                              className="block w-14 h-14 rounded-lg overflow-hidden border border-slate-300 bg-white"
                            >
                              <img
                                src={img}
                                alt={`Previous work ${i + 1}`}
                                className="w-full h-full object-cover"
                              />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() =>
                      updateUserStatusMutation.mutate({
                        userId: applicant.userId,
                        status: 'ACTIVE',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#15803D] hover:bg-emerald-800 text-white text-xs font-semibold"
                  >
                    <CheckCircle2 size={14} /> Accept
                  </button>
                  <button
                    onClick={() =>
                      updateUserStatusMutation.mutate({
                        userId: applicant.userId,
                        status: 'REJECTED',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#B91C1C] hover:bg-red-800 text-white text-xs font-semibold"
                  >
                    <XCircle size={14} /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pending Reroutes */}
      {pendingReroutes.length > 0 && (
        <div className="mb-6 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-2xl p-5">
          <h2 className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-2 mb-3">
            <GitMerge size={18} /> Pending Dynamic Reroute Approvals
          </h2>
          <div className="space-y-3">
            {pendingReroutes.map((d) => (
              <div
                key={d.deliveryId}
                className="bg-white dark:bg-slate-900 p-4 rounded-xl flex flex-wrap items-center justify-between gap-4 border"
              >
                <div className="text-sm">
                  <div className="font-bold">
                    {d.deliveryId} — Surplus:{' '}
                    {d.rerouteRecommendation?.surplusQuantity} {d.category}
                  </div>
                  <div className="text-xs text-slate-500">
                    Alternative Stops:{' '}
                    {d.rerouteRecommendation?.alternativeStops
                      .map((s) => `${s.shelterName} (${s.allocatedQuantity})`)
                      .join(', ') || 'Return to Center'}
                  </div>
                </div>
                <button
                  onClick={() => approveRerouteMutation.mutate(d.deliveryId)}
                  className="px-4 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-semibold"
                >
                  Approve Revised Plan
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6 mb-6">
        {/* WarmImpact Chart */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold text-lg text-[#142D4E] dark:text-white">
              WarmImpact — Inventory by Category
            </h2>
            <button
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F0FDFA] text-[#0F766E] border border-teal-200 text-xs font-semibold"
            >
              <Download size={14} /> Export CSV
            </button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={invAnalytics?.byCategory || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="available" fill="#059669" name="Available" />
                <Bar dataKey="reserved" fill="#0D9488" name="Reserved" />
                <Bar dataKey="delivered" fill="#D97706" name="Delivered" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* WarmMatch Recommendations */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800">
          <h2 className="font-bold text-lg text-[#142D4E] dark:text-white mb-4 flex items-center gap-2">
            <Sparkles size={18} className="text-[#F97316]" /> WarmMatch
            Recommendations
          </h2>
          <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
            {(recsData?.items || []).slice(0, 6).map((rec) => (
              <div
                key={rec.recommendationId}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm">
                      {rec.collectionCenterName} → {rec.shelterName}
                    </span>
                    <StatusBadge status={rec.classification.toUpperCase()} />
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {rec.suggestedQuantity} {rec.category} • Score:{' '}
                    <strong>{rec.priorityScore}/100</strong> •{' '}
                    {rec.estimatedDistanceKm} km (est.)
                  </div>
                </div>
                <button
                  onClick={() => allocateMutation.mutate(rec)}
                  className="px-3 py-1.5 rounded-lg bg-[#2563EB] text-white text-xs font-semibold shrink-0"
                >
                  Create Task
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Audit Logs */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800">
        <h2 className="font-bold text-lg text-[#142D4E] dark:text-white mb-4 flex items-center gap-2">
          <ShieldAlert size={18} className="text-[#2563EB]" /> Recent Audit Logs
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="pb-2">Timestamp</th>
                <th className="pb-2">Action</th>
                <th className="pb-2">Resource</th>
                <th className="pb-2">Actor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(auditData?.items || []).slice(0, 12).map((log) => (
                <tr key={log.auditId}>
                  <td className="py-2.5 text-slate-500">
                    {new Date(log.timestamp).toLocaleString()}
                  </td>
                  <td className="py-2.5 font-semibold">{log.action}</td>
                  <td className="py-2.5 font-mono">{log.resourceId}</td>
                  <td className="py-2.5">
                    {log.actorRole} ({log.actorId})
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </DashboardShell>
  );
}
