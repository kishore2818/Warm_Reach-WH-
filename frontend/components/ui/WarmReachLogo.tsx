import React from 'react';

export function WarmReachLogo({
  className = 'w-8 h-8',
  showText = true,
}: {
  className?: string;
  showText?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-2.5">
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-label="WarmReach Logo"
      >
        <rect width="40" height="40" rx="10" fill="#134E4A" />
        {/* Heart + Blanket fold */}
        <path
          d="M20 31C20 31 10 24.5 10 16.8C10 13.6 12.5 11 15.6 11C17.5 11 19.2 12 20 13.4C20.8 12 22.5 11 24.4 11C27.5 11 30 13.6 30 16.8C30 24.5 20 31 20 31Z"
          fill="#D97706"
          fillOpacity="0.95"
        />
        {/* Snowflake crystal inside */}
        <path
          d="M20 15V25M15.7 17.5L24.3 22.5M24.3 17.5L15.7 22.5"
          stroke="#F0FDFA"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
      {showText && (
        <span className="font-bold tracking-tight text-lg text-[#0F172A]">
          Warm<span className="text-[#0D9488]">Reach</span>
        </span>
      )}
    </div>
  );
}
