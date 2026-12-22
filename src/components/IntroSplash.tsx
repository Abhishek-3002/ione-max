import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

export const INTRO_VIDEO_SRC = '/assets/aistudio/IONE_logo_animation_concept_91ae0b29_76158b95.mp4';

interface IntroSplashProps {
  onFinish: () => void;
  forceReplay?: boolean;
  videoSrc?: string;
}

export const IntroSplash: React.FC<IntroSplashProps> = ({
  onFinish,
  forceReplay = false,
  videoSrc,
}) => {
  const effectiveSrc = videoSrc && videoSrc.trim() ? videoSrc.trim() : INTRO_VIDEO_SRC;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [fadingOut, setFadingOut] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [hasError, setHasError] = useState(false);
  const finishedRef = useRef(false);

  const completeIntro = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setFadingOut(true);
    try {
      sessionStorage.setItem('ione_max_intro_seen', '1');
    } catch {
      // ignore storage restrictions
    }
    window.setTimeout(() => {
      onFinish();
    }, 360);
  }, [onFinish]);

  useEffect(() => {
    if (!forceReplay && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      completeIntro();
      return;
    }

    const video = videoRef.current;
    if (!video) return;

    // Never block the website indefinitely if network stalls or video fails to end
    const safetyTimer = window.setTimeout(() => {
      completeIntro();
    }, 14000);

    const tryAutoplay = async () => {
      try {
        video.muted = true;
        setIsMuted(true);
        await video.play();
      } catch {
        setNeedsTap(true);
      }
    };

    void tryAutoplay();

    return () => {
      window.clearTimeout(safetyTimer);
    };
  }, [completeIntro, forceReplay]);

  const handleTapToEnter = async () => {
    const video = videoRef.current;
    if (!video) {
      completeIntro();
      return;
    }
    setNeedsTap(false);
    try {
      video.muted = false;
      setIsMuted(false);
      await video.play();
    } catch {
      try {
        video.muted = true;
        setIsMuted(true);
        await video.play();
      } catch {
        completeIntro();
      }
    }
  };

  const toggleSound = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
  };

  if (hasError) {
    return null;
  }

  return (
    <div
      className={`fixed inset-0 z-[100] flex items-center justify-center bg-black transition-opacity duration-300 ${
        fadingOut ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      role="dialog"
      aria-label="IONE MAX Opening Intro"
    >
      <video
        ref={videoRef}
        src={effectiveSrc}
        className="h-full w-full bg-black object-contain"
        playsInline
        preload="auto"
        muted={isMuted}
        onEnded={completeIntro}
        onError={() => {
          setHasError(true);
          completeIntro();
        }}
      />

      {needsTap && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-black/85 px-6 text-center">
          <p className="font-display text-2xl font-semibold tracking-tight text-white">IONE MAX</p>
          <p className="max-w-sm text-sm text-zinc-400">
            Tap below to play the opening animation and enter the streaming experience.
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleTapToEnter}
              className="rounded-lg bg-gradient-to-r from-[#2563eb] to-[#7c3aed] px-6 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38bdf8] whitespace-nowrap shrink-0"
            >
              Tap to Enter
            </button>
            <button
              type="button"
              onClick={completeIntro}
              className="rounded-lg border border-white/15 px-5 py-3 text-sm font-medium text-zinc-300 transition-colors hover:border-white/30 hover:text-white whitespace-nowrap shrink-0"
            >
              Skip
            </button>
          </div>
        </div>
      )}

      {!needsTap && (
        <div className="pointer-events-none absolute inset-x-0 bottom-6 flex items-center justify-between px-6 sm:bottom-8 sm:px-8">
          <button
            type="button"
            onClick={toggleSound}
            aria-label={isMuted ? 'Unmute intro audio' : 'Mute intro audio'}
            className="pointer-events-auto inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/15 bg-black/55 px-3.5 py-2 text-xs font-medium text-zinc-200 backdrop-blur-md transition-colors hover:border-white/30 hover:text-white focus-visible:outline-2 focus-visible:outline-[#38bdf8] whitespace-nowrap shrink-0"
          >
            {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            <span>{isMuted ? 'Sound Off' : 'Sound On'}</span>
          </button>

          <button
            type="button"
            onClick={completeIntro}
            className="pointer-events-auto min-h-[40px] rounded-lg border border-white/20 bg-black/65 px-4 py-2 text-xs font-semibold tracking-wide text-white backdrop-blur-md transition-colors hover:border-white/40 hover:bg-black/85 focus-visible:outline-2 focus-visible:outline-[#38bdf8] whitespace-nowrap shrink-0"
          >
            Skip Intro
          </button>
        </div>
      )}
    </div>
  );
};
