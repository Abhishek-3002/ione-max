import React from 'react';
import { Bell, Play, Radio } from 'lucide-react';
import type { LiveChannel } from '../types';
import { PosterArt } from './PosterArt';

interface LiveViewProps {
  channels: LiveChannel[];
  onPlayChannel: (channel: LiveChannel) => void;
  onNotify: (channel: LiveChannel) => void;
}

export const LiveView: React.FC<LiveViewProps> = ({ channels, onPlayChannel, onNotify }) => {
  const liveNow = channels.filter((c) => c.status === 'LIVE');
  const upcoming = channels.filter((c) => c.status === 'UPCOMING');
  const ended = channels.filter((c) => c.status === 'ENDED');

  const renderSection = (heading: string, list: LiveChannel[]) => {
    if (list.length === 0) return null;
    return (
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-zinc-950 dark:text-white">{heading}</h2>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {list.map((ch) => (
            <div
              key={ch.id}
              className="group overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xs transition-all hover:border-[var(--ione-accent)]/50 hover:shadow-md dark:border-white/10 dark:bg-[#10121a] dark:hover:border-[#6366f1]/60"
            >
              <PosterArt
                title={ch.name}
                src={ch.thumbnailUrl}
                aspect="wide"
                paletteKey={ch.status === 'LIVE' ? 'blue' : 'slate'}
              />
              <div className="space-y-3 p-5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${
                      ch.status === 'LIVE'
                        ? 'text-red-600 dark:text-red-400'
                        : ch.status === 'UPCOMING'
                          ? 'text-[var(--ione-accent)] dark:text-[#38bdf8]'
                          : 'text-zinc-500'
                    }`}
                  >
                    {ch.status === 'LIVE' && <Radio className="h-3.5 w-3.5" aria-hidden="true" />}
                    {ch.status}
                  </span>
                  <span className="text-zinc-500 dark:text-zinc-400">{ch.category}</span>
                </div>
                <div>
                  <h3 className="font-display text-lg font-semibold text-zinc-950 dark:text-white">{ch.name}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{ch.description}</p>
                </div>
                <div className="flex items-center justify-between border-t border-zinc-200 pt-3 text-xs text-zinc-500 dark:border-white/10 dark:text-zinc-400">
                  <span>{ch.scheduleTime || 'Scheduled'}</span>
                  <span className="font-mono tabular-nums">{ch.viewerCount} viewers</span>
                </div>
                {ch.status === 'LIVE' && ch.hasRights && ch.streamUrl ? (
                  <button
                    type="button"
                    onClick={() => onPlayChannel(ch)}
                    className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg bg-[var(--ione-accent)] px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Watch Live
                  </button>
                ) : ch.status === 'UPCOMING' ? (
                  <button
                    type="button"
                    onClick={() => onNotify(ch)}
                    className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-50 dark:border-white/15 dark:bg-transparent dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white"
                  >
                    <Bell className="h-4 w-4" />
                    Remind Me
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="inline-flex min-h-[40px] w-full items-center justify-center rounded-lg border border-zinc-200 bg-zinc-100 px-4 py-2 text-xs font-medium text-zinc-500 cursor-not-allowed dark:border-white/10 dark:bg-transparent"
                  >
                    Broadcast Ended
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-5 pb-20 pt-24 sm:px-8">
      <div className="max-w-2xl">
        <h1 className="font-display text-3xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-4xl">
          Live Channels &amp; Premieres
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
          Licensed HLS live streams, scheduled film premieres, and special broadcast events controlled directly by IONE MAX. Only streams with valid distribution rights are activated.
        </p>
      </div>
      {renderSection('Live Now', liveNow)}
      {renderSection('Upcoming Schedule', upcoming)}
      {renderSection('Recent Broadcasts', ended)}
    </div>
  );
};
