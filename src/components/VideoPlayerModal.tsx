import React, { useEffect, useRef } from 'react';
import Hls from 'hls.js';
import { X, Radio } from 'lucide-react';

interface VideoPlayerModalProps {
  title: string;
  subtitle?: string;
  streamUrl: string;
  isLive?: boolean;
  onClose: () => void;
  onProgress?: (seconds: number, duration: number) => void;
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  title,
  subtitle,
  streamUrl,
  isLive = false,
  onClose,
  onProgress,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastReportRef = useRef(0);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) return;

    let hls: Hls | null = null;
    const isHls = streamUrl.toLowerCase().includes('.m3u8');

    if (isHls && Hls.isSupported()) {
      hls = new Hls({ enableWorker: true });
      hls.loadSource(streamUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        void video.play().catch(() => {});
      });
    } else {
      video.src = streamUrl;
      void video.play().catch(() => {});
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      if (hls) hls.destroy();
    };
  }, [streamUrl, onClose]);

  const handleTimeUpdate = () => {
    if (!onProgress || isLive) return;
    const video = videoRef.current;
    if (!video || !video.duration || Number.isNaN(video.duration)) return;
    const now = Date.now();
    if (now - lastReportRef.current >= 15000) {
      lastReportRef.current = now;
      onProgress(Math.floor(video.currentTime), Math.floor(video.duration));
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-black/95 backdrop-blur-sm">
      <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-3.5 sm:px-8">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            {isLive && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-400 whitespace-nowrap">
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                Live
              </span>
            )}
            <h2 className="truncate font-display text-base font-semibold text-white sm:text-lg">
              {title}
            </h2>
          </div>
          {subtitle ? <p className="truncate text-xs text-zinc-400">{subtitle}</p> : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close player"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 text-zinc-200 transition-colors hover:border-white/35 hover:text-white shrink-0"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex flex-1 items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-6xl overflow-hidden rounded-xl border border-white/10 bg-black shadow-2xl">
          <video
            ref={videoRef}
            controls
            playsInline
            onTimeUpdate={handleTimeUpdate}
            className="aspect-video w-full bg-black"
          />
        </div>
      </div>
    </div>
  );
};
