import React from 'react';

const COLOR_MAP: Record<string, string> = {
  CRITICAL: 'bg-red-100 text-red-800 border-red-200 dark:bg-red-950 dark:text-red-300 dark:border-red-800',
  HIGH: 'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-950 dark:text-orange-300 dark:border-orange-800',
  MEDIUM: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950 dark:text-blue-300 dark:border-blue-800',
  LOW: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  OPEN: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300',
  ACTIVE: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  AVAILABLE_INVENTORY: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  COMPLETED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  DELIVERED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  FULFILLED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  CLAIMED: 'bg-blue-100 text-blue-800 border-blue-200',
  ASSIGNED: 'bg-blue-100 text-blue-800 border-blue-200',
  PICKED_UP: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  IN_TRANSIT: 'bg-amber-100 text-amber-800 border-amber-200',
  REROUTE_PENDING: 'bg-red-100 text-red-800 border-red-200 animate-pulse',
  REJECTED: 'bg-red-100 text-red-800 border-red-200',
  EXPIRED: 'bg-slate-200 text-slate-700 border-slate-300',
  CANCELLED: 'bg-slate-200 text-slate-700 border-slate-300',
};

export function StatusBadge({ status }: { status: string }) {
  const cls =
    COLOR_MAP[status] ||
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
}
