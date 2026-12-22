import React, { useState } from 'react';
import { Film } from 'lucide-react';

interface PosterArtProps {
  title: string;
  src?: string;
  paletteKey?: string;
  genre?: string;
  year?: number;
  className?: string;
  aspect?: 'poster' | 'wide';
}

const PALETTES: Record<string, string> = {
  indigo: 'from-[#1e1b4b] via-[#312e81] to-[#0f172a]',
  violet: 'from-[#2e1065] via-[#4c1d95] to-[#1e1b4b]',
  blue: 'from-[#0c2340] via-[#1e3a8a] to-[#0f172a]',
  cyan: 'from-[#083344] via-[#155e75] to-[#0f172a]',
  slate: 'from-[#1e293b] via-[#334155] to-[#0f172a]',
  purple: 'from-[#3b0764] via-[#581c87] to-[#1e1b4b]',
};

export const PosterArt: React.FC<PosterArtProps> = ({
  title,
  src,
  paletteKey = 'indigo',
  genre,
  year,
  className = '',
  aspect = 'poster',
}) => {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(src) && !failed;
  const grad = PALETTES[paletteKey] || PALETTES.indigo;

  return (
    <div
      className={`relative overflow-hidden bg-zinc-200 dark:bg-[#11131b] ${
        aspect === 'poster' ? 'aspect-[2/3]' : 'aspect-video'
      } ${className}`}
    >
      {showImage ? (
        <img
          src={src}
          alt={title}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      ) : (
        <div className={`relative flex h-full w-full flex-col justify-between bg-gradient-to-br ${grad} p-4`}>
          <div className="pointer-events-none absolute inset-0 opacity-30">
            <svg viewBox="0 0 240 360" className="h-full w-full" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <radialGradient id={`g-${paletteKey}`} cx="70%" cy="28%" r="65%">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.45" />
                  <stop offset="55%" stopColor="#7c3aed" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#050507" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="240" height="360" fill={`url(#g-${paletteKey})`} />
              <line x1="0" y1="260" x2="240" y2="170" stroke="white" strokeOpacity="0.08" strokeWidth="1" />
              <circle cx="176" cy="94" r="56" stroke="white" strokeOpacity="0.1" strokeWidth="1" fill="none" />
            </svg>
          </div>
          <div className="relative flex items-center justify-between text-[11px] font-medium text-zinc-200/85">
            <Film className="h-3.5 w-3.5 text-[#38bdf8]" aria-hidden="true" />
            {year ? <span className="tabular-nums">{year}</span> : null}
          </div>
          <div className="relative">
            <p className="font-display text-lg font-semibold leading-tight tracking-tight text-white line-clamp-3">
              {title}
            </p>
            {genre ? <p className="mt-1.5 text-xs text-zinc-200/80">{genre}</p> : null}
          </div>
        </div>
      )}
    </div>
  );
};
