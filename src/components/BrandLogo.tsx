import React, { useState } from 'react';

interface BrandLogoProps {
  compact?: boolean;
  logoUrl?: string;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false, logoUrl = '', className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (logoUrl && !imgFailed) {
    return (
      <span className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 select-none ${className}`}>
        <img
          src={logoUrl}
          alt="IONE MAX"
          onError={() => setImgFailed(true)}
          className={compact ? 'h-7 w-7 rounded-md object-contain' : 'h-8 max-w-[140px] object-contain'}
        />
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 select-none ${className}`}>
      <svg
        width="28"
        height="28"
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="ioneNavGrad" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2563eb" />
            <stop offset="52%" stopColor="#4f46e5" />
            <stop offset="100%" stopColor="#7c3aed" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="14" className="fill-zinc-950 dark:fill-[#11131d]" />
        <rect x="1.5" y="1.5" width="61" height="61" rx="12.5" stroke="url(#ioneNavGrad)" strokeOpacity="0.65" strokeWidth="2" />
        <path d="M18 19H24.5V45H18V19Z" fill="url(#ioneNavGrad)" />
        <path
          d="M30 27C30 22.5817 33.5817 19 38 19C42.4183 19 46 22.5817 46 27V45H39.5V27.5C39.5 26.1193 38.8284 25 38 25C37.1716 25 36.5 26.1193 36.5 27.5V45H30V27Z"
          fill="#ffffff"
          fillOpacity="0.96"
        />
        <circle cx="21.25" cy="13.5" r="2.75" fill="#38bdf8" />
      </svg>
      {!compact && (
        <span className="font-display text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
          IONE{' '}
          <span
            className="bg-gradient-to-r from-[#2563eb] via-[#4f46e5] to-[#7c3aed] bg-clip-text text-transparent dark:from-[#38bdf8] dark:via-[#818cf8] dark:to-[#a855f7]"
          >
            MAX
          </span>
        </span>
      )}
    </span>
  );
};
