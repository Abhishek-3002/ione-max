import React, { useEffect, useState } from 'react';
import { Bookmark, BookmarkCheck, Download, Lock, Play, X } from 'lucide-react';
import type { Episode, TitleItem } from '../types';
import { PosterArt } from './PosterArt';

interface TitleDetailModalProps {
  title: TitleItem;
  isSaved: boolean;
  isLoggedIn: boolean;
  onClose: () => void;
  onWatch: (title: TitleItem) => void;
  onWatchTrailer: (title: TitleItem) => void;
  onDownload: (title: TitleItem, quality: '480p' | '720p' | '1080p' | '4K') => void;
  onToggleWatchlist: (titleId: number) => void;
  onGoToPlans: () => void;
}

export const TitleDetailModal: React.FC<TitleDetailModalProps> = ({
  title,
  isSaved,
  onClose,
  onWatch,
  onWatchTrailer,
  onDownload,
  onToggleWatchlist,
  onGoToPlans,
}) => {
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [quality, setQuality] = useState<'480p' | '720p' | '1080p' | '4K'>('1080p');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (title.type !== 'series') {
      setEpisodes([]);
      return;
    }
    let active = true;
    fetch(`/api/public/titles/${title.id}`)
      .then((r) => r.json())
      .then((data) => {
        if (active && Array.isArray(data.episodes)) setEpisodes(data.episodes);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [title.id, title.type]);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-sm dark:bg-black/80"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#0d0e14]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="absolute right-4 top-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-200 bg-white/90 text-zinc-700 backdrop-blur-md transition-colors hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-950 dark:border-white/15 dark:bg-black/60 dark:text-zinc-200 dark:hover:border-white/35 dark:hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="grid grid-cols-1 gap-6 p-6 md:grid-cols-[240px_1fr] md:p-8">
          <PosterArt
            title={title.title}
            src={title.posterUrl}
            paletteKey={title.paletteKey}
            genre={title.genre}
            year={title.releaseYear}
            className="rounded-xl border border-zinc-200 shadow-sm dark:border-white/10"
          />

          <div className="flex flex-col justify-between gap-6">
            <div className="space-y-4 pr-8">
              <div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  <span
                    className={
                      title.accessTier === 'premium'
                        ? 'text-violet-700 dark:text-[#c084fc]'
                        : 'text-blue-700 dark:text-[#38bdf8]'
                    }
                  >
                    {title.accessTier === 'premium' ? 'Premium' : 'Free'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{title.type === 'series' ? 'Web Series' : 'Movie'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{title.releaseYear}</span>
                  <span aria-hidden="true">·</span>
                  <span>{title.duration}</span>
                  <span aria-hidden="true">·</span>
                  <span>{title.quality}</span>
                </div>
                <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">
                  {title.title}
                </h2>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  {title.genre} · {title.language} · Rating {title.rating}
                </p>
              </div>

              <p className="max-w-2xl text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">
                {title.description}
              </p>

              {title.castCrew && (
                <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  <span className="font-semibold text-zinc-800 dark:text-zinc-300">Cast &amp; Crew: </span>
                  {title.castCrew}
                </p>
              )}

              {!title.hasDistributionRights && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
                  Metadata preview only. Streaming and downloads remain disabled until IONE MAX confirms active distribution rights for this title.
                </div>
              )}
            </div>

            <div className="space-y-3 border-t border-zinc-200 pt-5 dark:border-white/10">
              <div className="flex flex-wrap items-center gap-3">
                {title.hasDistributionRights ? (
                  <button
                    type="button"
                    onClick={() => onWatch(title)}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[var(--ione-accent)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Watch Now
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-100 px-5 py-2.5 text-sm font-medium text-zinc-500 cursor-not-allowed whitespace-nowrap shrink-0 dark:border-white/10 dark:bg-white/5 dark:text-zinc-400"
                  >
                    <Lock className="h-4 w-4" />
                    Rights Pending
                  </button>
                )}

                {title.hasDistributionRights && title.trailerUrl && (
                  <button
                    type="button"
                    onClick={() => onWatchTrailer(title)}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-50 whitespace-nowrap shrink-0 dark:border-white/15 dark:bg-white/5 dark:text-white dark:hover:border-white/30 dark:hover:bg-white/10"
                  >
                    Play Trailer
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onToggleWatchlist(title.id)}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-50 whitespace-nowrap shrink-0 dark:border-white/15 dark:bg-transparent dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white"
                >
                  {isSaved ? (
                    <BookmarkCheck className="h-4 w-4 text-[var(--ione-accent)] dark:text-[#38bdf8]" />
                  ) : (
                    <Bookmark className="h-4 w-4" />
                  )}
                  {isSaved ? 'In My List' : 'Add to My List'}
                </button>
              </div>

              {title.hasDistributionRights && (
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <select
                    aria-label="Download quality"
                    value={quality}
                    onChange={(e) => setQuality(e.target.value as '480p' | '720p' | '1080p' | '4K')}
                    className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-[var(--ione-accent)] focus:outline-none dark:border-white/15 dark:bg-[#11131b] dark:text-zinc-200"
                  >
                    <option value="480p">480p SD</option>
                    <option value="720p">720p HD</option>
                    <option value="1080p">1080p Full HD</option>
                    <option value="4K">4K UHD</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => onDownload(title, quality)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 whitespace-nowrap shrink-0 dark:border-white/15 dark:bg-transparent dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </button>
                  {title.accessTier === 'premium' && (
                    <button
                      type="button"
                      onClick={onGoToPlans}
                      className="text-xs font-semibold text-[var(--ione-accent)] hover:underline whitespace-nowrap dark:text-[#c084fc]"
                    >
                      View Plans
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {episodes.length > 0 && (
          <div className="border-t border-zinc-200 px-6 py-6 dark:border-white/10 md:px-8">
            <h3 className="font-display text-lg font-semibold text-zinc-950 dark:text-white">Episodes</h3>
            <div className="mt-4 divide-y divide-zinc-200 dark:divide-white/10">
              {episodes.map((ep) => (
                <div key={ep.id} className="flex items-center justify-between gap-4 py-3.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-900 dark:text-white">
                      <span className="mr-2 font-mono text-xs text-zinc-500 tabular-nums">
                        S{ep.seasonNumber}E{ep.episodeNumber}
                      </span>
                      {ep.name}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      {ep.description} · {ep.duration} · {ep.accessTier === 'premium' ? 'Premium' : 'Free'}
                    </p>
                  </div>
                  {title.hasDistributionRights && (
                    <button
                      type="button"
                      onClick={() => onWatch(title)}
                      className="rounded-lg border border-zinc-300 bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 shrink-0 whitespace-nowrap dark:border-white/15 dark:bg-transparent dark:text-zinc-200 dark:hover:border-white/35 dark:hover:text-white"
                    >
                      Play
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
