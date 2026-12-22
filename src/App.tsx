import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Info,
  Menu,
  Moon,
  Play,
  Radio,
  Search,
  Sun,
  User as UserIcon,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase';
import type {
  AppPage,
  BootstrapData,
  LegalPageKey,
  LiveChannel,
  MePayload,
  TitleItem,
} from './types';
import { BrandLogo } from './components/BrandLogo';
import { IntroSplash } from './components/IntroSplash';
import { CarouselRow } from './components/CarouselRow';
import { PosterArt } from './components/PosterArt';
import { TitleDetailModal } from './components/TitleDetailModal';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { PlansView } from './components/PlansView';
import { LiveView } from './components/LiveView';
import { SupportView } from './components/SupportView';
import { LegalView } from './components/LegalView';
import { AccountView } from './components/AccountView';
import { AdminDashboard } from './components/AdminDashboard';

const THEME_STORAGE_KEY = 'ione_max_theme';

function readStoredTheme(): 'light' | 'dark' | null {
  try {
    const val = localStorage.getItem(THEME_STORAGE_KEY);
    if (val === 'light' || val === 'dark') return val;
  } catch {
    // ignore storage restrictions
  }
  return null;
}

function applyThemeToDocument(next: 'light' | 'dark') {
  const root = document.documentElement;
  if (next === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', next === 'dark' ? '#09090d' : '#ffffff');
  }
}

export default function App() {
  const [bootstrap, setBootstrap] = useState<BootstrapData | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [me, setMe] = useState<MePayload | null>(null);
  const [page, setPage] = useState<AppPage>('home');
  const [legalKey, setLegalKey] = useState<LegalPageKey>('privacy');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => readStoredTheme() ?? 'light');
  const [hasExplicitTheme, setHasExplicitTheme] = useState<boolean>(() => readStoredTheme() !== null);

  const [selectedTitle, setSelectedTitle] = useState<TitleItem | null>(null);
  const [playerState, setPlayerState] = useState<{
    titleId?: number;
    title: string;
    subtitle?: string;
    streamUrl: string;
    isLive?: boolean;
  } | null>(null);

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<TitleItem[] | null>(null);

  const [showIntro, setShowIntro] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('ione_max_intro_seen') !== '1';
    } catch {
      return true;
    }
  });
  const [forceReplayIntro, setForceReplayIntro] = useState(false);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 4500);
  }, []);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const handleChangeTheme = useCallback((next: 'light' | 'dark', syncAccount = true) => {
    setTheme(next);
    setHasExplicitTheme(true);
    applyThemeToDocument(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    if (syncAccount && auth.currentUser) {
      void authFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ preferredTheme: next }),
      }).catch(() => {});
    }
  }, []);

  const toggleTheme = useCallback(() => {
    handleChangeTheme(theme === 'dark' ? 'light' : 'dark', true);
  }, [theme, handleChangeTheme]);

  const loadBootstrap = useCallback(async () => {
    try {
      setBootError(null);
      const res = await fetch('/api/public/bootstrap');
      const data: BootstrapData = await res.json();
      if (!res.ok) throw new Error((data as unknown as { error?: string }).error || 'Failed to load catalog');
      setBootstrap(data);

      // Dynamic accent color from Admin Design Settings
      if (data?.settings?.accentColor && /^#[0-9a-fA-F]{6}$/.test(data.settings.accentColor)) {
        document.documentElement.style.setProperty('--ione-accent', data.settings.accentColor);
      }

      // Apply Super Admin default theme only if visitor has not chosen a preference yet
      if (!readStoredTheme() && !hasExplicitTheme && (data?.settings?.defaultTheme === 'dark' || data?.settings?.defaultTheme === 'light')) {
        setTheme(data.settings.defaultTheme);
        applyThemeToDocument(data.settings.defaultTheme);
      }

      if (data?.settings?.introAnimationEnabled === false && !forceReplayIntro) {
        setShowIntro(false);
      }
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to load IONE MAX right now.');
    }
  }, [forceReplayIntro, hasExplicitTheme]);

  const loadMe = useCallback(async () => {
    if (!auth.currentUser) {
      setMe(null);
      return;
    }
    try {
      const res = await authFetch('/api/me');
      if (res.ok) {
        const payload: MePayload = await res.json();
        setMe(payload);
        // Sync saved account theme preference when user signs in
        if (payload.user.preferredTheme === 'dark' || payload.user.preferredTheme === 'light') {
          setTheme(payload.user.preferredTheme);
          setHasExplicitTheme(true);
          applyThemeToDocument(payload.user.preferredTheme);
          try {
            localStorage.setItem(THEME_STORAGE_KEY, payload.user.preferredTheme);
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // keep browsing smoothly
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
      if (u) {
        void loadMe();
      } else {
        setMe(null);
      }
    });
  }, [loadMe]);

  useEffect(() => {
    if (page !== 'search') return;
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/public/search?q=${encodeURIComponent(searchQuery)}`);
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.titles || []);
        }
      } catch {
        setSearchResults([]);
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [page, searchQuery]);

  const navigate = (next: AppPage) => {
    setPage(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openLegal = (key: LegalPageKey) => {
    setLegalKey(key);
    navigate('legal');
  };

  const handleGoogleLogin = async () => {
    setAuthBusy(true);
    try {
      await signInWithGoogle();
      setShowAuthModal(false);
      notify('Signed in to IONE MAX.');
    } catch {
      notify('Sign-in was cancelled or blocked. Please allow pop-ups and try again.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setMe(null);
    if (page === 'account' || page === 'admin') {
      navigate('home');
    }
    notify('You have been signed out.');
  };

  const handleToggleWatchlist = async (titleId: number) => {
    if (!firebaseUser) {
      setShowAuthModal(true);
      return;
    }
    const res = await authFetch('/api/watchlist/toggle', {
      method: 'POST',
      body: JSON.stringify({ titleId }),
    });
    if (res.ok) {
      const data = await res.json();
      await loadMe();
      notify(data.saved ? 'Added to My List.' : 'Removed from My List.');
    }
  };

  const handleWatchTitle = async (item: TitleItem) => {
    if (!item.hasDistributionRights) {
      notify('Streaming is unavailable until distribution rights are confirmed.');
      return;
    }
    try {
      const headers = new Headers();
      if (auth.currentUser) {
        const token = await auth.currentUser.getIdToken();
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await fetch(`/api/stream/${item.id}`, { headers });
      const data = await res.json();
      if (res.status === 401) {
        setSelectedTitle(null);
        setShowAuthModal(true);
        return;
      }
      if (res.status === 403 && (data.code === 'SUBSCRIPTION_REQUIRED' || data.code === 'SUBSCRIPTION_EXPIRED')) {
        setSelectedTitle(null);
        notify(data.error);
        navigate('plans');
        return;
      }
      if (!res.ok) {
        notify(data.error || 'Unable to start stream.');
        return;
      }
      setSelectedTitle(null);
      setPlayerState({
        titleId: item.id,
        title: item.title,
        subtitle: `${item.quality} · ${item.genre}`,
        streamUrl: data.streamUrl,
        isLive: false,
      });
    } catch {
      notify('Playback could not be authorized right now.');
    }
  };

  const handleWatchTrailer = (item: TitleItem) => {
    if (!item.hasDistributionRights || !item.trailerUrl) return;
    setSelectedTitle(null);
    setPlayerState({
      title: `${item.title} — Trailer`,
      subtitle: `${item.releaseYear} · Preview`,
      streamUrl: item.trailerUrl,
      isLive: false,
    });
  };

  const handleDownload = async (item: TitleItem, quality: '480p' | '720p' | '1080p' | '4K') => {
    if (!firebaseUser) {
      setSelectedTitle(null);
      setShowAuthModal(true);
      return;
    }
    const res = await authFetch('/api/downloads', {
      method: 'POST',
      body: JSON.stringify({ titleId: item.id, quality, deviceName: 'Web Browser' }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || 'Unable to download title.');
      return;
    }
    await loadMe();
    notify(`Download authorized (${quality}). View it in Account > Downloads.`);
  };

  const handlePlayLive = (ch: LiveChannel) => {
    if (!ch.hasRights || ch.status !== 'LIVE' || !ch.streamUrl) {
      notify('This live channel is not currently broadcasting.');
      return;
    }
    setPlayerState({
      title: ch.name,
      subtitle: `${ch.category} · ${ch.scheduleTime}`,
      streamUrl: ch.streamUrl,
      isLive: true,
    });
  };

  const allTitles = bootstrap?.titles || [];
  const featured = useMemo(
    () => allTitles.find((t) => t.isFeatured) || allTitles[0] || null,
    [allTitles],
  );
  const byTag = (tag: string) => allTitles.filter((t) => t.sectionTags.includes(tag));
  const moviesOnly = allTitles.filter((t) => t.type === 'movie');
  const seriesOnly = allTitles.filter((t) => t.type === 'series');
  const freeTitles = allTitles.filter((t) => t.accessTier === 'free' && t.hasDistributionRights);
  const premiumTitles = allTitles.filter((t) => t.accessTier === 'premium' && t.hasDistributionRights);
  const myListItems = allTitles.filter((t) => me?.watchlistIds.includes(t.id));

  const progressMap = useMemo(() => {
    const map = new Map<number, number>();
    if (!me) return map;
    for (const h of me.watchHistory) {
      if (h.durationSeconds > 0) {
        map.set(h.titleId, Math.round((h.progressSeconds / h.durationSeconds) * 100));
      }
    }
    return map;
  }, [me]);

  const continueWatchingItems = useMemo(() => {
    if (!me || me.watchHistory.length === 0) return [];
    const ids = new Set(me.watchHistory.map((h) => h.titleId));
    return allTitles.filter((t) => ids.has(t.id));
  }, [me, allTitles]);

  const replayIntro = () => {
    setForceReplayIntro(true);
    setShowIntro(true);
  };

  const heroImageUrl =
    (bootstrap?.settings.heroBannerUrl && bootstrap.settings.heroBannerUrl.trim()) ||
    featured?.backdropUrl ||
    featured?.posterUrl ||
    '';

  const logoUrl = bootstrap?.settings.logoUrl || '';

  return (
    <div className="min-h-screen bg-white text-zinc-900 transition-colors duration-200 dark:bg-[#09090d] dark:text-[#f4f4f8]">
      {/* Opening intro splash (exact uploaded IONE MAX animation unless Admin supplies an authorized clean URL) */}
      {showIntro && (
        <IntroSplash
          forceReplay={forceReplayIntro}
          videoSrc={bootstrap?.settings.introVideoUrl}
          onFinish={() => {
            setShowIntro(false);
            setForceReplayIntro(false);
          }}
        />
      )}

      {/* Modern Dual-Theme Sticky Header */}
      <header className="fixed inset-x-0 top-0 z-50 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md transition-colors duration-200 dark:border-white/10 dark:bg-[#09090d]/85">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-5 sm:gap-6 sm:px-8 lg:px-12">
          <button
            type="button"
            onClick={() => navigate('home')}
            aria-label="IONE MAX Home"
            className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ione-accent)]"
          >
            <BrandLogo logoUrl={logoUrl} />
          </button>

          <nav className="hidden items-center gap-6 text-sm font-medium md:flex lg:gap-7">
            {(
              [
                ['home', 'Home'],
                ['movies', 'Movies'],
                ['series', 'Web Series'],
                ['live', 'Live'],
                ['plans', 'Plans'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => navigate(key)}
                className={`relative py-1 transition-colors whitespace-nowrap shrink-0 ${
                  page === key
                    ? 'font-semibold text-zinc-950 dark:text-white'
                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                {label}
                {page === key && (
                  <span className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-[var(--ione-accent)]" />
                )}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 shrink-0 sm:gap-2.5">
            <button
              type="button"
              onClick={() => navigate('search')}
              aria-label="Search catalog"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <Search className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10 dark:hover:text-white"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {firebaseUser ? (
              <button
                type="button"
                onClick={() => navigate('account')}
                className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-900 shadow-xs transition-colors hover:bg-zinc-50 whitespace-nowrap shrink-0 dark:border-white/15 dark:bg-white/5 dark:text-white dark:hover:border-white/30 dark:hover:bg-white/10"
              >
                <UserIcon className="h-3.5 w-3.5 text-[var(--ione-accent)] dark:text-[#38bdf8]" />
                <span className="hidden sm:inline">Account</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="min-h-[38px] rounded-lg bg-[var(--ione-accent)] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Open menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-700 hover:bg-zinc-100 md:hidden dark:border-white/10 dark:text-zinc-300 dark:hover:text-white"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Menu */}
        {mobileMenuOpen && (
          <div className="border-t border-zinc-200 bg-white px-5 py-4 md:hidden dark:border-white/10 dark:bg-[#0c0e14]">
            <div className="grid grid-cols-2 gap-2 text-sm">
              {(
                [
                  ['home', 'Home'],
                  ['movies', 'Movies'],
                  ['series', 'Web Series'],
                  ['live', 'Live'],
                  ['trending', 'Trending'],
                  ['mylist', 'My List'],
                  ['plans', 'Plans'],
                  ['support', 'Support'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => navigate(key)}
                  className={`rounded-lg px-3 py-2 text-left transition-colors ${
                    page === key
                      ? 'bg-zinc-100 font-semibold text-zinc-950 dark:bg-white/10 dark:text-white'
                      : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/5 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
              {me?.user.isAdmin && (
                <button
                  type="button"
                  onClick={() => navigate('admin')}
                  className="rounded-lg px-3 py-2 text-left font-semibold text-[var(--ione-accent)] hover:bg-zinc-100 dark:text-[#38bdf8] dark:hover:bg-white/5"
                >
                  Admin Console
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Subtle Toast */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 z-[95] -translate-x-1/2 rounded-xl border border-zinc-800 bg-zinc-950/95 px-5 py-3 text-xs font-medium text-white shadow-2xl backdrop-blur-md dark:border-white/15 dark:bg-[#141724]/95">
          {toast}
        </div>
      )}

      <main className="min-h-screen">
        {bootError && (
          <div className="mx-auto max-w-2xl px-5 pt-28 text-center">
            <p className="text-sm text-amber-800 dark:text-amber-200">{bootError}</p>
            <button
              type="button"
              onClick={() => void loadBootstrap()}
              className="mt-4 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-medium text-zinc-900 dark:border-white/20 dark:bg-transparent dark:text-white"
            >
              Retry
            </button>
          </div>
        )}

        {/* HOME PAGE */}
        {page === 'home' && bootstrap && (
          <div className="pb-20">
            {featured && (
              <section className="relative flex min-h-[70vh] w-full items-end overflow-hidden pt-16 sm:min-h-[78vh]">
                <img
                  src={heroImageUrl}
                  alt={featured.title}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full object-cover object-center"
                />
                {/* Scrims maintain crisp readable contrast in both Light and Dark modes */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/20 dark:from-[#09090d] dark:via-[#09090d]/55 dark:to-[#09090d]/25" />
                <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/35 to-transparent dark:from-[#09090d]/90 dark:via-[#09090d]/40" />

                <div className="relative mx-auto w-full max-w-[1440px] px-5 pb-14 sm:px-8 lg:px-12 lg:pb-20">
                  <div className="max-w-xl space-y-4">
                    <p className="text-xs font-medium text-zinc-200">
                      <span className="font-semibold text-sky-300">
                        {featured.accessTier === 'premium' ? 'Premium Premiere' : 'Free Premiere'}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span className="tabular-nums">{featured.releaseYear}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{featured.genre}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{featured.quality}</span>
                    </p>
                    <h1
                      className="font-display text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl"
                      style={{ textWrap: 'balance' }}
                    >
                      {featured.title}
                    </h1>
                    <p className="max-w-lg text-sm leading-relaxed text-zinc-100/90 sm:text-base">
                      {featured.description}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => void handleWatchTitle(featured)}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-white px-6 py-2.5 text-sm font-semibold text-zinc-950 shadow-lg transition-colors hover:bg-zinc-100 whitespace-nowrap shrink-0"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        Watch Now
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedTitle(featured)}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/30 bg-white/15 px-5 py-2.5 text-sm font-medium text-white backdrop-blur-md transition-colors hover:bg-white/25 whitespace-nowrap shrink-0"
                      >
                        <Info className="h-4 w-4" />
                        More Details
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Secondary Sub-Bar */}
            <div className="border-b border-zinc-200 bg-zinc-50/80 dark:border-white/10 dark:bg-white/[0.02]">
              <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-xs sm:px-8 lg:px-12">
                <p className="font-medium text-zinc-600 dark:text-zinc-400">
                  {bootstrap.settings.siteTagline}
                </p>
                <div className="flex flex-wrap items-center gap-5 font-medium text-zinc-700 dark:text-zinc-300">
                  <button type="button" onClick={() => navigate('trending')} className="hover:text-zinc-950 dark:hover:text-white">
                    Trending
                  </button>
                  <button type="button" onClick={() => navigate('mylist')} className="hover:text-zinc-950 dark:hover:text-white">
                    My List
                  </button>
                  <button type="button" onClick={() => navigate('support')} className="hover:text-zinc-950 dark:hover:text-white">
                    Support
                  </button>
                  {me?.user.isAdmin && (
                    <button
                      type="button"
                      onClick={() => navigate('admin')}
                      className="font-semibold text-[var(--ione-accent)] hover:underline dark:text-[#38bdf8]"
                    >
                      Admin Console
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="mx-auto max-w-[1440px] space-y-12 pt-10">
              {continueWatchingItems.length > 0 && (
                <CarouselRow
                  title="Continue Watching"
                  items={continueWatchingItems}
                  progressMap={progressMap}
                  onSelect={setSelectedTitle}
                />
              )}
              <CarouselRow title="Trending Now" items={byTag('trending')} onSelect={setSelectedTitle} />
              <CarouselRow title="Latest Releases" items={byTag('latest')} onSelect={setSelectedTitle} />
              <CarouselRow title="Popular Web Series" items={seriesOnly} onSelect={setSelectedTitle} />
              <CarouselRow title="Recently Added" items={byTag('recently_added')} onSelect={setSelectedTitle} />
              <CarouselRow title="Top Rated" items={byTag('top_rated')} onSelect={setSelectedTitle} />
              <CarouselRow title="Recommended for You" items={byTag('recommended')} onSelect={setSelectedTitle} />
              <CarouselRow title="Free Movies & Series" items={freeTitles} onSelect={setSelectedTitle} />
              <CarouselRow title="Premium Exclusives" items={premiumTitles} onSelect={setSelectedTitle} />
              <CarouselRow title="Upcoming Releases" items={byTag('upcoming')} onSelect={setSelectedTitle} />

              {/* Live Channels Preview */}
              {bootstrap.liveChannels.length > 0 && (
                <section className="space-y-4 px-5 sm:px-8 lg:px-12">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-white sm:text-xl">
                      Live Channels
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigate('live')}
                      className="text-xs font-semibold text-[var(--ione-accent)] hover:underline dark:text-[#38bdf8]"
                    >
                      View Schedule
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                    {bootstrap.liveChannels.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => (ch.status === 'LIVE' ? handlePlayLive(ch) : navigate('live'))}
                        className="group overflow-hidden rounded-2xl border border-zinc-200 bg-white text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-[var(--ione-accent)]/50 hover:shadow-md dark:border-white/10 dark:bg-[#10121a] dark:hover:border-[#6366f1]/60"
                      >
                        <PosterArt title={ch.name} src={ch.thumbnailUrl} aspect="wide" paletteKey="blue" />
                        <div className="p-4">
                          <div className="flex items-center gap-2 text-xs">
                            <span
                              className={
                                ch.status === 'LIVE'
                                  ? 'inline-flex items-center gap-1 font-semibold text-red-600 dark:text-red-400'
                                  : 'font-semibold text-[var(--ione-accent)] dark:text-[#38bdf8]'
                              }
                            >
                              {ch.status === 'LIVE' && <Radio className="h-3 w-3" />}
                              {ch.status}
                            </span>
                            <span className="text-zinc-400">·</span>
                            <span className="text-zinc-500 dark:text-zinc-400">{ch.scheduleTime}</span>
                          </div>
                          <p className="mt-1 font-display text-base font-semibold text-zinc-950 dark:text-white">
                            {ch.name}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
        )}

        {/* GRID VIEWS: MOVIES / SERIES / TRENDING / MY LIST */}
        {(page === 'movies' || page === 'series' || page === 'trending' || page === 'mylist') && (
          <div className="mx-auto max-w-[1440px] space-y-6 px-5 pb-20 pt-24 sm:px-8 lg:px-12">
            <h1 className="font-display text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">
              {page === 'movies'
                ? 'Movies'
                : page === 'series'
                  ? 'Web Series'
                  : page === 'trending'
                    ? 'Trending Now'
                    : 'My List'}
            </h1>
            {page === 'mylist' && !firebaseUser ? (
              <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-10 text-center dark:border-white/10 dark:bg-[#10121a]">
                <p className="text-sm text-zinc-700 dark:text-zinc-300">
                  Sign in to save movies and web series to your personal list.
                </p>
                <button
                  type="button"
                  onClick={() => setShowAuthModal(true)}
                  className="mt-4 rounded-lg bg-[var(--ione-accent)] px-5 py-2.5 text-xs font-semibold text-white hover:opacity-90"
                >
                  Sign In
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {(page === 'movies'
                  ? moviesOnly
                  : page === 'series'
                    ? seriesOnly
                    : page === 'trending'
                      ? byTag('trending')
                      : myListItems
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedTitle(item)}
                    className="group text-left transition-transform duration-200 hover:-translate-y-0.5"
                  >
                    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs transition-all group-hover:border-[var(--ione-accent)]/60 group-hover:shadow-md dark:border-white/10 dark:bg-[#11131b] dark:group-hover:border-[#818cf8]/60">
                      <PosterArt
                        title={item.title}
                        src={item.posterUrl}
                        paletteKey={item.paletteKey}
                        genre={item.genre}
                        year={item.releaseYear}
                      />
                    </div>
                    <p className="mt-2 truncate text-sm font-semibold text-zinc-900 dark:text-white">
                      {item.title}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {item.accessTier === 'premium' ? 'Premium' : 'Free'} · {item.releaseYear}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SEARCH */}
        {page === 'search' && (
          <div className="mx-auto max-w-6xl space-y-6 px-5 pb-20 pt-24 sm:px-8">
            <h1 className="font-display text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">
              Search Catalog
            </h1>
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by title, genre, language, or cast..."
              className="w-full rounded-xl border border-zinc-300 bg-white px-4 py-3.5 text-sm text-zinc-950 placeholder-zinc-400 shadow-xs focus:border-[var(--ione-accent)] focus:outline-none dark:border-white/15 dark:bg-[#10121a] dark:text-white dark:placeholder-zinc-500"
            />
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
              {(searchResults ?? allTitles).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedTitle(item)}
                  className="group text-left transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs group-hover:shadow-md dark:border-white/10 dark:bg-[#11131b]">
                    <PosterArt
                      title={item.title}
                      src={item.posterUrl}
                      paletteKey={item.paletteKey}
                      genre={item.genre}
                      year={item.releaseYear}
                    />
                  </div>
                  <p className="mt-2 truncate text-sm font-semibold text-zinc-900 dark:text-white">
                    {item.title}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {item.genre} · {item.releaseYear}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {page === 'live' && bootstrap && (
          <LiveView
            channels={bootstrap.liveChannels}
            onPlayChannel={handlePlayLive}
            onNotify={(ch) => notify(`Reminder noted for ${ch.name}.`)}
          />
        )}

        {page === 'plans' && bootstrap && (
          <PlansView
            plans={bootstrap.plans}
            activePlanId={me?.user.activePlanId ?? null}
            subscriptionStatus={me?.user.subscriptionStatus ?? 'free'}
            razorpayConfigured={bootstrap.settings.razorpayConfigured}
            razorpayMode={bootstrap.settings.razorpayMode}
            isLoggedIn={Boolean(firebaseUser)}
            onRequireLogin={() => setShowAuthModal(true)}
            onPaymentSubmitted={() => void loadMe()}
            onOpenLegal={openLegal}
          />
        )}

        {page === 'support' && bootstrap && (
          <SupportView
            supportEmail={bootstrap.settings.supportEmail}
            isLoggedIn={Boolean(firebaseUser)}
            tickets={me?.tickets ?? []}
            onRequireLogin={() => setShowAuthModal(true)}
            onTicketCreated={() => void loadMe()}
          />
        )}

        {page === 'account' && me && bootstrap && (
          <AccountView
            me={me}
            storageProvider={bootstrap.settings.storageProvider}
            theme={theme}
            onChangeTheme={(next) => handleChangeTheme(next, true)}
            onRefreshMe={loadMe}
            onReplayIntro={replayIntro}
            onSignOut={handleSignOut}
            onGoToPlans={() => navigate('plans')}
          />
        )}

        {page === 'legal' && bootstrap && (
          <LegalView
            supportEmail={bootstrap.settings.supportEmail}
            updatedAt={bootstrap.settings.legalUpdatedAt}
            initialKey={legalKey}
          />
        )}

        {page === 'admin' && me?.user.isAdmin && (
          <AdminDashboard onCatalogChanged={loadBootstrap} />
        )}
      </main>

      {/* Clean Dual-Theme Footer */}
      <footer className="border-t border-zinc-200 bg-zinc-50 px-5 py-12 transition-colors duration-200 dark:border-white/10 dark:bg-[#09090d] sm:px-8 lg:px-12">
        <div className="mx-auto max-w-[1440px] space-y-8">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-start">
            <div className="space-y-2">
              <BrandLogo logoUrl={logoUrl} />
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Entertainment Without Limits. Support: {bootstrap?.settings.supportEmail || 'ionesupport.team@gmail.com'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-x-10 gap-y-2 text-xs text-zinc-600 dark:text-zinc-400 sm:grid-cols-4">
              <button type="button" onClick={() => openLegal('privacy')} className="text-left hover:text-zinc-950 dark:hover:text-white">Privacy Policy</button>
              <button type="button" onClick={() => openLegal('terms')} className="text-left hover:text-zinc-950 dark:hover:text-white">Terms &amp; Conditions</button>
              <button type="button" onClick={() => openLegal('payment-verification')} className="text-left hover:text-zinc-950 dark:hover:text-white">Payment Verification</button>
              <button type="button" onClick={() => openLegal('subscription-activation')} className="text-left hover:text-zinc-950 dark:hover:text-white">Subscription Activation</button>
              <button type="button" onClick={() => openLegal('upi-policy')} className="text-left hover:text-zinc-950 dark:hover:text-white">UPI Payment Policy</button>
              <button type="button" onClick={() => openLegal('refund')} className="text-left hover:text-zinc-950 dark:hover:text-white">Refund &amp; Cancellation</button>
              <button type="button" onClick={() => openLegal('payment-dispute')} className="text-left hover:text-zinc-950 dark:hover:text-white">Payment Dispute</button>
              <button type="button" onClick={() => openLegal('fraud-prevention')} className="text-left hover:text-zinc-950 dark:hover:text-white">Fraud Prevention</button>
              <button type="button" onClick={() => openLegal('account-suspension')} className="text-left hover:text-zinc-950 dark:hover:text-white">Account Suspension</button>
              <button type="button" onClick={() => openLegal('download')} className="text-left hover:text-zinc-950 dark:hover:text-white">Download Policy</button>
              <button type="button" onClick={() => openLegal('copyright')} className="text-left hover:text-zinc-950 dark:hover:text-white">Copyright Policy</button>
              <button type="button" onClick={() => openLegal('storage')} className="text-left hover:text-zinc-950 dark:hover:text-white">Storage &amp; Retention</button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-200 pt-6 text-xs text-zinc-500 dark:border-white/5">
            <p>© {new Date().getFullYear()} IONE MAX. All rights reserved.</p>
            <div className="flex items-center gap-5">
              <button type="button" onClick={toggleTheme} className="hover:text-zinc-900 dark:hover:text-zinc-300">
                {theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              </button>
              <button type="button" onClick={replayIntro} className="hover:text-zinc-900 dark:hover:text-zinc-300">
                Replay Intro
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Sign-In Modal */}
      {showAuthModal && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-sm dark:bg-black/80"
          onClick={() => setShowAuthModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 text-center shadow-2xl dark:border-white/15 dark:bg-[#0d0e14]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center">
              <BrandLogo logoUrl={logoUrl} />
            </div>
            <h2 className="mt-4 font-display text-xl font-bold text-zinc-950 dark:text-white">
              Sign in to IONE MAX
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Sign in to stream premium titles, save your watchlist, authorize downloads, manage personal storage, or purchase a subscription plan.
            </p>
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void handleGoogleLogin()}
              className="mt-6 flex min-h-[44px] w-full items-center justify-center gap-3 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-900 shadow-xs transition-colors hover:bg-zinc-50 disabled:opacity-60"
            >
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>{authBusy ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAuthModal(false)}
              className="mt-3 text-xs text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
            >
              Continue browsing without signing in
            </button>
          </div>
        </div>
      )}

      {/* Title Detail Modal */}
      {selectedTitle && (
        <TitleDetailModal
          title={selectedTitle}
          isSaved={Boolean(me?.watchlistIds.includes(selectedTitle.id))}
          isLoggedIn={Boolean(firebaseUser)}
          onClose={() => setSelectedTitle(null)}
          onWatch={(t) => void handleWatchTitle(t)}
          onWatchTrailer={handleWatchTrailer}
          onDownload={(t, q) => void handleDownload(t, q)}
          onToggleWatchlist={(id) => void handleToggleWatchlist(id)}
          onGoToPlans={() => {
            setSelectedTitle(null);
            navigate('plans');
          }}
        />
      )}

      {/* HLS / MP4 Video Player Modal (intentionally cinema black) */}
      {playerState && (
        <VideoPlayerModal
          title={playerState.title}
          subtitle={playerState.subtitle}
          streamUrl={playerState.streamUrl}
          isLive={playerState.isLive}
          onClose={() => setPlayerState(null)}
          onProgress={(progressSeconds, durationSeconds) => {
            if (!playerState.titleId || !auth.currentUser) return;
            void authFetch('/api/watch-history', {
              method: 'POST',
              body: JSON.stringify({ titleId: playerState.titleId, progressSeconds, durationSeconds }),
            }).catch(() => {});
          }}
        />
      )}
    </div>
  );
}
