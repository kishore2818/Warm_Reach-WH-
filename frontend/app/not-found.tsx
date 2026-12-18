import Link from 'next/link';
import { WarmReachLogo } from '@/components/ui/WarmReachLogo';

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-[#F8FAFC] dark:bg-slate-950">
      <WarmReachLogo />
      <h1 className="mt-6 text-4xl font-extrabold text-[#142D4E] dark:text-white">
        404 — Page Not Found
      </h1>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
        The WarmReach page you are looking for does not exist.
      </p>
      <Link
        href="/"
        className="mt-6 px-5 py-2.5 rounded-xl bg-[#2563EB] text-white font-semibold text-sm"
      >
        Back to Home
      </Link>
    </div>
  );
}
