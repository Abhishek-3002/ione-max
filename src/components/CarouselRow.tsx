import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
import type { TitleItem } from '../types';
import { PosterArt } from './PosterArt';

interface CarouselRowProps {
  title: string;
  subtitle?: string;
  items: TitleItem[];
  onSelect: (item: TitleItem) => void;
  progressMap?: Map<number, number>;
}

export const CarouselRow: React.FC<CarouselRowProps> = ({
  title,
  subtitle,
  items,
  onSelect,
  progressMap,
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  if (items.length === 0) return null;

  const scrollByAmount = (dir: 'left' | 'right') => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({
      left: dir === 'left' ? -el.clientWidth * 0.78 : el.clientWidth * 0.78,
      behavior: 'smooth',
    });
  };

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-4 px-5 sm:px-8 lg:px-12">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-tight text-zinc-950 dark:text-white sm:text-xl">
            {title}
          </h2>
          {subtitle && (
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{subtitle}</p>
          )}
        </div>
        <div className="hidden items-center gap-1.5 sm:flex">
          <button
            type="button"
            onClick={() => scrollByAmount('left')}
            aria-label={`Scroll ${title} left`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 shadow-xs transition-colors hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300 dark:hover:border-white/25 dark:hover:bg-white/[0.08] dark:hover:text-white"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollByAmount('right')}
            aria-label={`Scroll ${title} right`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 shadow-xs transition-colors hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300 dark:hover:border-white/25 dark:hover:bg-white/[0.08] dark:hover:text-white"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="hide-scrollbar flex gap-4 overflow-x-auto scroll-smooth px-5 pb-3 pt-1 sm:px-8 lg:px-12"
      >
        {items.map((item) => {
          const progress = progressMap?.get(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item)}
              className="group w-[156px] shrink-0 text-left transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ione-accent)] sm:w-[184px] lg:w-[206px]"
            >
              <div className="relative overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-sm transition-all duration-200 group-hover:border-[var(--ione-accent)]/60 group-hover:shadow-md dark:border-white/10 dark:bg-[#11131b] dark:shadow-none dark:group-hover:border-[#818cf8]/60">
                <PosterArt
                  title={item.title}
                  src={item.posterUrl}
                  paletteKey={item.paletteKey}
                  genre={item.genre}
                  year={item.releaseYear}
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 transition-colors duration-200 group-hover:bg-black/35">
                  <span className="inline-flex h-11 w-11 scale-90 items-center justify-center rounded-full bg-white/95 text-zinc-950 opacity-0 shadow-lg transition-all duration-200 group-hover:scale-100 group-hover:opacity-100">
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  </span>
                </div>
                {typeof progress === 'number' && progress > 0 && (
                  <div className="absolute inset-x-0 bottom-0 h-1 bg-black/30">
                    <div
                      className="h-full bg-[var(--ione-accent)]"
                      style={{ width: `${Math.min(100, Math.max(4, progress))}%` }}
                    />
                  </div>
                )}
              </div>
              <div className="mt-2.5 space-y-0.5 px-0.5">
                <p className="truncate text-sm font-semibold text-zinc-900 transition-colors group-hover:text-[var(--ione-accent)] dark:text-white dark:group-hover:text-[#93c5fd]">
                  {item.title}
                </p>
                <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                  <span
                    className={
                      item.accessTier === 'premium'
                        ? 'font-medium text-violet-700 dark:text-[#c084fc]'
                        : 'font-medium text-blue-700 dark:text-[#38bdf8]'
                    }
                  >
                    {item.accessTier === 'premium' ? 'Premium' : 'Free'}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span className="tabular-nums">{item.releaseYear}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{item.hasDistributionRights ? item.quality : 'Preview'}</span>
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
