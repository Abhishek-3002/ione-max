import React, { useState } from 'react';
import { Cloud, Download, LogOut, Moon, RotateCcw, Sun, Trash2, Unlink } from 'lucide-react';
import type { MePayload } from '../types';
import { authFetch } from '../lib/firebase';

interface AccountViewProps {
  me: MePayload;
  storageProvider: string;
  theme: 'light' | 'dark';
  onChangeTheme: (theme: 'light' | 'dark') => void;
  onRefreshMe: () => Promise<void>;
  onReplayIntro: () => void;
  onSignOut: () => Promise<void>;
  onGoToPlans: () => void;
}

export const AccountView: React.FC<AccountViewProps> = ({
  me,
  storageProvider,
  theme,
  onChangeTheme,
  onRefreshMe,
  onReplayIntro,
  onSignOut,
  onGoToPlans,
}) => {
  const [displayName, setDisplayName] = useState(me.user.displayName);
  const [promoEnabled, setPromoEnabled] = useState(me.user.promoEmailsEnabled);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await authFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName,
          promoEmailsEnabled: promoEnabled,
          preferredTheme: theme,
        }),
      });
      if (res.ok) {
        await onRefreshMe();
        setNotice('Profile, theme, and notification preferences saved.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveDownload = async (id: number) => {
    const res = await authFetch(`/api/downloads/${id}`, { method: 'DELETE' });
    if (res.ok) await onRefreshMe();
  };

  const handleConnectDrive = async () => {
    setNotice(null);
    const res = await authFetch('/api/cloud/connect', { method: 'POST' });
    if (res.ok) {
      await onRefreshMe();
      setNotice(
        'Personal storage slot registered. Grant Google Drive permission in your platform OAuth settings before accessing personal Drive files.',
      );
    }
  };

  const handleDisconnectCloud = async (id: number) => {
    const res = await authFetch(`/api/cloud/${id}`, { method: 'DELETE' });
    if (res.ok) await onRefreshMe();
  };

  const handleDeleteAccount = async () => {
    const res = await authFetch('/api/me', { method: 'DELETE' });
    if (res.ok) {
      await onSignOut();
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-5 pb-20 pt-24 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-6 dark:border-white/10">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">
            Account &amp; Settings
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{me.user.email}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onReplayIntro}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 whitespace-nowrap shrink-0 dark:border-white/15 dark:bg-transparent dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Replay Intro Animation
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 whitespace-nowrap shrink-0 dark:border-white/15 dark:bg-transparent dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 dark:border-[#38bdf8]/30 dark:bg-[#38bdf8]/10 dark:text-sky-100">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <form
          onSubmit={handleSaveProfile}
          className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#10121a]"
        >
          <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-white">
            Profile, Theme &amp; Notifications
          </h2>
          <div>
            <label htmlFor="acc-name" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Display Name
            </label>
            <input
              id="acc-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[var(--ione-accent)] focus:outline-none dark:border-white/15 dark:bg-[#161923] dark:text-white"
            />
          </div>

          <div>
            <p className="mb-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">Appearance Theme</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeTheme('light')}
                className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  theme === 'light'
                    ? 'border-[var(--ione-accent)] bg-indigo-50 text-[var(--ione-accent)] dark:border-[#818cf8] dark:bg-white/10 dark:text-white'
                    : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-white/10 dark:bg-transparent dark:text-zinc-400'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                Light Mode
              </button>
              <button
                type="button"
                onClick={() => onChangeTheme('dark')}
                className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  theme === 'dark'
                    ? 'border-[var(--ione-accent)] bg-zinc-950 text-white dark:border-[#818cf8] dark:bg-white/10 dark:text-white'
                    : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-white/10 dark:bg-transparent dark:text-zinc-400'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                Cinema Dark
              </button>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-3 text-xs text-zinc-700 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={promoEnabled}
              onChange={(e) => setPromoEnabled(e.target.checked)}
              className="h-4 w-4 accent-[var(--ione-accent)]"
            />
            <span>Receive new releases, trending updates, and live event email notifications</span>
          </label>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[40px] rounded-lg bg-[var(--ione-accent)] px-5 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>

        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#10121a]">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-white">Subscription Status</h2>
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--ione-accent)] dark:text-[#38bdf8]">
                {me.user.subscriptionStatus.replace('_', ' ')}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
              <div>
                <p className="text-zinc-500">Active Plan</p>
                <p className="mt-0.5 font-semibold text-zinc-950 dark:text-white">
                  {me.activePlan?.name || 'Free Explorer'}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Remaining Days</p>
                <p className="mt-0.5 font-mono font-semibold tabular-nums text-zinc-950 dark:text-white">
                  {me.user.subscriptionExpiresAt && me.user.subscriptionStatus === 'active'
                    ? `${Math.max(0, Math.ceil((new Date(me.user.subscriptionExpiresAt).getTime() - Date.now()) / 86_400_000))} days`
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Start Date</p>
                <p className="mt-0.5 font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                  {me.user.subscriptionStartAt
                    ? new Date(me.user.subscriptionStartAt).toLocaleDateString()
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Expiry Date</p>
                <p className="mt-0.5 font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                  {me.user.subscriptionExpiresAt
                    ? new Date(me.user.subscriptionExpiresAt).toLocaleDateString()
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Devices · Quality</p>
                <p className="mt-0.5 tabular-nums text-zinc-800 dark:text-zinc-200">
                  {me.activePlan ? `${me.activePlan.devices} · ${me.activePlan.videoQuality}` : '1 · 480p'}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Download Allowance</p>
                <p className="mt-0.5 font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                  {me.activePlan ? `${me.activePlan.downloadLimit} titles` : '1 free title'}
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onGoToPlans}
              className="min-h-[40px] rounded-lg bg-zinc-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white/10 dark:hover:bg-white/15"
            >
              Manage or Renew Plan
            </button>
            <button
              type="button"
              onClick={async () => {
                setNotice(null);
                const res = await authFetch('/api/payments/reconcile', { method: 'POST' });
                if (res.ok) {
                  const data = await res.json();
                  await onRefreshMe();
                  setNotice(
                    data.activated > 0
                      ? `${data.activated} captured payment(s) verified and activated.`
                      : `Checked ${data.checked} pending Razorpay order(s). No new captures found.`,
                  );
                }
              }}
              className="min-h-[40px] rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-white/15 dark:bg-transparent dark:text-zinc-300 dark:hover:border-white/30 dark:hover:text-white"
            >
              Reconcile Pending Payments
            </button>
          </div>
        </div>
      </div>

      {/* Dual Storage Sections */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#10121a]">
          <div className="flex items-center gap-2 text-blue-700 dark:text-[#38bdf8]">
            <Cloud className="h-4 w-4" />
            <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-white">IONE MAX Cloud</h2>
          </div>
          <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
            Platform-managed media delivery via {storageProvider}. Movies, series, trailers, and posters remain isolated from personal drives and use expiring playback URLs.
          </p>
          <p className="text-xs font-medium text-zinc-800 tabular-nums dark:text-zinc-300">
            Plan storage quota: {me.activePlan?.storageQuotaGb ?? 0} GB
          </p>
        </div>

        <div className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#10121a]">
          <div className="flex items-center gap-2 text-violet-700 dark:text-[#a855f7]">
            <Cloud className="h-4 w-4" />
            <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-white">My Personal Cloud</h2>
          </div>
          <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
            Connect your own Google Drive account strictly with your explicit permission. IONE MAX never mixes customer drives or accesses files without consent.
          </p>
          {me.cloudConnections.length === 0 ? (
            <button
              type="button"
              onClick={() => void handleConnectDrive()}
              className="min-h-[40px] rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-900 transition-colors hover:bg-zinc-50 dark:border-white/15 dark:bg-white/5 dark:text-white dark:hover:bg-white/10"
            >
              Connect Google Drive
            </button>
          ) : (
            <div className="space-y-2">
              {me.cloudConnections.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-zinc-950 dark:text-white">{c.accountEmail}</p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{c.quotaInfo || c.status}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDisconnectCloud(c.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-300 px-2.5 py-1 text-[11px] text-zinc-700 hover:bg-zinc-100 shrink-0 dark:border-white/10 dark:text-zinc-300 dark:hover:text-white"
                  >
                    <Unlink className="h-3 w-3" />
                    Disconnect
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Downloads */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Download className="h-4 w-4 text-[var(--ione-accent)] dark:text-[#38bdf8]" />
          <h2 className="font-display text-xl font-semibold text-zinc-950 dark:text-white">Downloads</h2>
        </div>
        {me.downloads.length === 0 ? (
          <p className="rounded-xl border border-zinc-200 bg-zinc-50 p-5 text-sm text-zinc-600 dark:border-white/10 dark:bg-[#10121a] dark:text-zinc-400">
            No downloads yet. Open any licensed movie or web series to download within your plan quota.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs dark:border-white/10 dark:bg-[#10121a]">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-400">
                  <th className="px-4 py-3 font-medium">Title</th>
                  <th className="px-4 py-3 font-medium">Quality</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Device</th>
                  <th className="px-4 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 text-zinc-800 dark:divide-white/5 dark:text-zinc-200">
                {me.downloads.map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-3 font-medium text-zinc-950 dark:text-white">{d.titleName}</td>
                    <td className="px-4 py-3">{d.quality}</td>
                    <td className="px-4 py-3 capitalize">{d.status}</td>
                    <td className="px-4 py-3 text-zinc-500 dark:text-zinc-400">{d.deviceName}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleRemoveDownload(d.id)}
                        className="text-zinc-500 hover:text-red-600 dark:text-zinc-400 dark:hover:text-red-400"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Transparent Payment Receipts & History */}
      <div className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-zinc-950 dark:text-white">Payment History &amp; Receipts</h2>
        {me.payments.length === 0 ? (
          <p className="rounded-xl border border-zinc-200 bg-zinc-50 p-5 text-sm text-zinc-600 dark:border-white/10 dark:bg-[#10121a] dark:text-zinc-400">
            No subscription payment records yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs dark:border-white/10 dark:bg-[#10121a]">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-400">
                  <th className="px-4 py-3 font-medium">Receipt / Plan</th>
                  <th className="px-4 py-3 font-medium">Method</th>
                  <th className="px-4 py-3 text-right font-medium">Amount</th>
                  <th className="px-4 py-3 font-medium">Reference ID</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Notes / Refund</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 text-zinc-800 dark:divide-white/5 dark:text-zinc-200">
                {me.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-zinc-950 dark:text-white">
                        {p.planName} · {p.billingCycle.replace('_', ' ')}
                      </p>
                      <p className="font-mono text-[11px] text-zinc-500">{p.receiptId || `#${p.id}`}</p>
                    </td>
                    <td className="px-4 py-3 capitalize">{p.provider.replace('_', ' ')}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">₹{p.amountInr}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                      {p.razorpayPaymentId || p.utrNumber || p.razorpayOrderId || '—'}
                    </td>
                    <td className="px-4 py-3 font-semibold capitalize text-[var(--ione-accent)] dark:text-[#38bdf8]">
                      {p.status}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {p.refundStatus
                        ? `Refund: ${p.refundStatus}`
                        : p.failureReason || p.adminNotes || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Delete Account */}
      <div className="rounded-2xl border border-red-200 bg-red-50/70 p-6 dark:border-red-500/20 dark:bg-red-500/[0.04]">
        <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-white">Delete Account &amp; Data</h2>
        <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
          Permanently remove your watchlist, watch history, download records, and personal cloud connection entries.
        </p>
        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="mt-4 inline-flex items-center gap-2 rounded-lg border border-red-300 bg-white px-4 py-2 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-500/30 dark:bg-transparent dark:text-red-300 dark:hover:bg-red-500/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Request Account Deletion
          </button>
        ) : (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleDeleteAccount()}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
            >
              Confirm Permanent Deletion
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs text-zinc-700 hover:bg-zinc-50 dark:border-white/15 dark:bg-transparent dark:text-zinc-300 dark:hover:text-white"
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
