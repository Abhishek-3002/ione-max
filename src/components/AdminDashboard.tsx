import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Cloud,
  CreditCard,
  Download,
  Film,
  LifeBuoy,
  Radio,
  RefreshCw,
  Settings,
  Shield,
  Tags,
  Trash2,
  Users,
} from 'lucide-react';
import type { LiveChannel, PaymentRecord, Plan, SupportTicket, TitleItem } from '../types';
import { authFetch } from '../lib/firebase';

type AdminTab =
  | 'overview'
  | 'catalog'
  | 'live'
  | 'plans'
  | 'payments'
  | 'customers'
  | 'tickets'
  | 'downloads'
  | 'cloud'
  | 'notifications'
  | 'settings';

interface AdminDashboardProps {
  onCatalogChanged: () => Promise<void>;
}

interface OverviewPayload {
  metrics: {
    totalCustomers: number;
    activeCustomers: number;
    freeUsers: number;
    premiumUsers: number;
    totalSubscriptions: number;
    revenueInr: number;
    revenueTodayInr: number;
    revenueMonthlyInr: number;
    successfulPayments: number;
    pendingPayments: number;
    failedPayments: number;
    refundedPayments: number;
    totalTitles: number;
    totalViews: number;
    totalDownloads: number;
    liveViewers: number;
    openTickets: number;
    cloudConnections: number;
    razorpayConfigured: boolean;
    razorpayMode: string;
  };
  topWatched: Array<{ id: number; title: string; type: string; viewCount: number; downloadCount: number }>;
  auditLogs: Array<{
    id: number;
    adminEmail: string;
    action: string;
    targetType: string;
    transactionId: string;
    previousStatus: string;
    newStatus: string;
    actionReason: string;
    details: string;
    createdAt: string;
  }>;
  emailLogs: Array<{
    id: number;
    recipientEmail: string;
    templateType: string;
    subject: string;
    status: string;
    createdAt: string;
  }>;
}

const NAV_ITEMS: Array<{ key: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'overview', label: 'Overview', icon: BarChart3 },
  { key: 'payments', label: 'Payments & QR', icon: CreditCard },
  { key: 'plans', label: 'Plans & Pricing', icon: Tags },
  { key: 'catalog', label: 'Movies & Series', icon: Film },
  { key: 'live', label: 'Live Streaming', icon: Radio },
  { key: 'customers', label: 'Customers', icon: Users },
  { key: 'tickets', label: 'Support Tickets', icon: LifeBuoy },
  { key: 'downloads', label: 'Downloads', icon: Download },
  { key: 'cloud', label: 'Cloud Storage', icon: Cloud },
  { key: 'notifications', label: 'Notifications', icon: Bell },
  { key: 'settings', label: 'Settings & Design', icon: Settings },
];

const CARD =
  'rounded-2xl border border-zinc-200 bg-white shadow-xs dark:border-white/10 dark:bg-[#10121a]';
const INPUT =
  'rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950 placeholder-zinc-400 focus:border-[var(--ione-accent)] focus:outline-none dark:border-white/15 dark:bg-[#161923] dark:text-white dark:placeholder-zinc-500';
const TH_ROW =
  'border-b border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-400';
const TBODY =
  'divide-y divide-zinc-200 text-zinc-800 dark:divide-white/5 dark:text-zinc-200';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onCatalogChanged }) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [titles, setTitles] = useState<TitleItem[]>([]);
  const [liveChannels, setLiveChannels] = useState<LiveChannel[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [customers, setCustomers] = useState<Array<Record<string, unknown>>>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [downloads, setDownloads] = useState<Array<Record<string, unknown>>>([]);
  const [connections, setConnections] = useState<Array<Record<string, unknown>>>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [paymentSearch, setPaymentSearch] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [newTitle, setNewTitle] = useState({
    title: '',
    type: 'movie' as 'movie' | 'series',
    description: '',
    genre: 'Drama',
    releaseYear: 2026,
    language: 'English · Hindi',
    duration: '2h 00m',
    quality: '4K UHD',
    accessTier: 'premium' as 'free' | 'premium',
    streamUrl: '',
    posterUrl: '',
    hasDistributionRights: false,
    isFeatured: false,
  });

  const [newLive, setNewLive] = useState({
    name: '',
    category: 'Movie Premiere',
    scheduleTime: '',
    status: 'UPCOMING' as 'LIVE' | 'UPCOMING' | 'ENDED',
    streamUrl: '',
  });

  const [broadcastSubject, setBroadcastSubject] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, ti, lv, pl, py, cu, tk, dl, cl, st] = await Promise.all([
        authFetch('/api/admin/overview'),
        authFetch('/api/admin/titles'),
        authFetch('/api/admin/live'),
        authFetch('/api/admin/plans'),
        authFetch('/api/admin/payments'),
        authFetch('/api/admin/customers'),
        authFetch('/api/admin/tickets'),
        authFetch('/api/admin/downloads'),
        authFetch('/api/admin/cloud-connections'),
        authFetch('/api/admin/settings'),
      ]);
      if (!ov.ok) {
        setError('Access denied or session expired.');
        setLoading(false);
        return;
      }
      setOverview(await ov.json());
      setTitles(((await ti.json()).titles as TitleItem[]) || []);
      setLiveChannels(((await lv.json()).liveChannels as LiveChannel[]) || []);
      setPlans(((await pl.json()).plans as Plan[]) || []);
      setPayments(((await py.json()).payments as PaymentRecord[]) || []);
      setCustomers(((await cu.json()).customers as Array<Record<string, unknown>>) || []);
      setTickets(((await tk.json()).tickets as SupportTicket[]) || []);
      setDownloads(((await dl.json()).downloads as Array<Record<string, unknown>>) || []);
      setConnections(((await cl.json()).connections as Array<Record<string, unknown>>) || []);
      setSettings(((await st.json()).settings as Record<string, string>) || {});
    } catch {
      setError('Unable to load admin console data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const flash = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => setStatusMessage(null), 4500);
  };

  const handleSavePlan = async (plan: Plan) => {
    const res = await authFetch(`/api/admin/plans/${plan.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name: plan.name,
        tagline: plan.tagline,
        monthlyPrice: Number(plan.monthlyPrice),
        quarterlyPrice: Number(plan.quarterlyPrice),
        halfYearlyPrice: Number(plan.halfYearlyPrice),
        yearlyPrice: Number(plan.yearlyPrice),
        discountPercent: Number(plan.discountPercent),
        devices: Number(plan.devices),
        profiles: Number(plan.profiles),
        maxSimultaneousStreams: Number(plan.maxSimultaneousStreams),
        videoQuality: plan.videoQuality,
        downloadLimit: Number(plan.downloadLimit),
        storageQuotaGb: Number(plan.storageQuotaGb),
        premiumAccess: plan.premiumAccess,
        isActive: plan.isActive,
      }),
    });
    if (res.ok) {
      flash(`Saved ${plan.name} plan configuration.`);
      await loadAll();
      await onCatalogChanged();
    }
  };

  const handlePaymentAction = async (id: number, action: 'approve' | 'reject' | 'refund') => {
    const reason = window.prompt(`Reason for ${action} (recorded in audit log):`, `${action} by Super Admin`) ?? '';
    if (!reason.trim()) return;
    const res = await authFetch(`/api/admin/payments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ action, adminNotes: reason }),
    });
    if (res.ok) {
      flash(`Payment #${id} marked ${action}.`);
      await loadAll();
    }
  };

  const handleCheckRazorpay = async (id: number) => {
    const res = await authFetch(`/api/admin/payments/${id}/check-razorpay`, { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      flash(`Gateway status: ${data.gatewayStatus} · ₹${data.amountInr} ${data.currency} (${data.method})`);
    } else {
      flash(data.error || 'Unable to query Razorpay.');
    }
  };

  const handleRazorpayRefund = async (id: number) => {
    const reason = window.prompt('Enter refund reason (sent to Razorpay API):', 'Customer eligible refund') ?? '';
    if (!reason.trim()) return;
    const res = await authFetch(`/api/admin/payments/${id}/refund`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    const data = await res.json();
    if (res.ok) {
      flash(`Refund initiated: ${data.refundId} (${data.refundStatus}).`);
      await loadAll();
    } else {
      flash(data.error || 'Refund failed.');
    }
  };

  const handleCreateTitle = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/titles', {
      method: 'POST',
      body: JSON.stringify({ ...newTitle, sectionTags: ['latest'] }),
    });
    if (res.ok) {
      setNewTitle({
        title: '',
        type: 'movie',
        description: '',
        genre: 'Drama',
        releaseYear: 2026,
        language: 'English · Hindi',
        duration: '2h 00m',
        quality: '4K UHD',
        accessTier: 'premium',
        streamUrl: '',
        posterUrl: '',
        hasDistributionRights: false,
        isFeatured: false,
      });
      flash('Added new title to catalog.');
      await loadAll();
      await onCatalogChanged();
    }
  };

  const handleToggleTitleFlag = async (id: number, patch: Record<string, unknown>) => {
    const res = await authFetch(`/api/admin/titles/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      await loadAll();
      await onCatalogChanged();
    }
  };

  const handleDeleteTitle = async (id: number) => {
    const res = await authFetch(`/api/admin/titles/${id}`, { method: 'DELETE' });
    if (res.ok) {
      flash('Title deleted.');
      await loadAll();
      await onCatalogChanged();
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify({ settings }),
    });
    const data = await res.json();
    if (res.ok) {
      flash('Design and platform settings saved.');
      await onCatalogChanged();
      await loadAll();
    } else {
      flash(data.error || 'Unable to save settings.');
    }
  };

  const filteredPayments = payments.filter((p) => {
    if (!paymentSearch.trim()) return true;
    const q = paymentSearch.trim().toLowerCase();
    return (
      p.userEmail.toLowerCase().includes(q) ||
      (p.razorpayPaymentId || '').toLowerCase().includes(q) ||
      (p.razorpayOrderId || '').toLowerCase().includes(q) ||
      (p.utrNumber || '').toLowerCase().includes(q)
    );
  });

  if (error) {
    return (
      <div className="mx-auto max-w-2xl px-5 pt-32 text-center">
        <Shield className="mx-auto h-10 w-10 text-red-500 dark:text-red-400" />
        <h1 className="mt-4 font-display text-2xl font-bold text-zinc-950 dark:text-white">Restricted Area</h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{error}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-20 pt-22 sm:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-white/10">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
            Super Admin Console
          </h1>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Authorized backend-enforced management for catalog, plans, payments, design settings, and security.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={async () => {
              const res = await authFetch('/api/admin/payments/reconcile', { method: 'POST' });
              if (res.ok) {
                const d = await res.json();
                flash(`Reconciled ${d.checked} pending Razorpay orders · Activated ${d.activated}.`);
                await loadAll();
              }
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-white/15 dark:bg-transparent dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white"
          >
            <Activity className="h-3.5 w-3.5" />
            Reconcile Payments
          </button>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-white/15 dark:bg-transparent dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="mb-5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900 dark:border-[#38bdf8]/35 dark:bg-[#38bdf8]/10 dark:text-sky-100">
          {statusMessage}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[230px_1fr]">
        <nav className="flex gap-1 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible">
          {NAV_ITEMS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-left text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === key
                  ? 'border-[var(--ione-accent)]/30 bg-indigo-50 text-[var(--ione-accent)] dark:border-[#6366f1]/40 dark:bg-[#6366f1]/20 dark:text-white'
                  : 'border-transparent text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/[0.04] dark:hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </button>
          ))}
        </nav>

        <div className="min-w-0">
          {loading && !overview ? (
            <p className={`${CARD} p-8 text-sm text-zinc-600 dark:text-zinc-400`}>
              Loading administration records...
            </p>
          ) : null}

          {/* OVERVIEW */}
          {tab === 'overview' && overview && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                {[
                  { label: 'Total Revenue', value: `₹${overview.metrics.revenueInr}` },
                  { label: "Today's Revenue", value: `₹${overview.metrics.revenueTodayInr}` },
                  { label: 'Monthly Revenue', value: `₹${overview.metrics.revenueMonthlyInr}` },
                  { label: 'Pending Payments', value: overview.metrics.pendingPayments },
                  { label: 'Registered Customers', value: overview.metrics.totalCustomers },
                  { label: 'Premium Subscribers', value: overview.metrics.premiumUsers },
                  { label: 'Total Views', value: overview.metrics.totalViews },
                  { label: 'Open Tickets', value: overview.metrics.openTickets },
                ].map((stat) => (
                  <div key={stat.label} className={`${CARD} p-4`}>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">{stat.label}</p>
                    <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-zinc-950 dark:text-white">
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                <div className={`${CARD} p-5`}>
                  <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-white">Top Watched Titles</h2>
                  <div className="mt-3 divide-y divide-zinc-200 text-xs dark:divide-white/5">
                    {overview.topWatched.map((t) => (
                      <div key={t.id} className="flex items-center justify-between py-2.5">
                        <span className="font-medium text-zinc-950 dark:text-white">{t.title}</span>
                        <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                          {t.viewCount} views · {t.downloadCount} downloads
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className={`${CARD} p-5`}>
                  <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-white">Gateway &amp; Infrastructure</h2>
                  <dl className="mt-3 space-y-2.5 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-zinc-500 dark:text-zinc-400">Razorpay Gateway</dt>
                      <dd className="font-semibold uppercase text-zinc-950 dark:text-white">
                        {overview.metrics.razorpayConfigured ? overview.metrics.razorpayMode : 'Unconfigured'}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-zinc-500 dark:text-zinc-400">Successful Payments</dt>
                      <dd className="font-mono tabular-nums text-zinc-950 dark:text-white">{overview.metrics.successfulPayments}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-zinc-500 dark:text-zinc-400">Failed / Rejected</dt>
                      <dd className="font-mono tabular-nums text-zinc-950 dark:text-white">{overview.metrics.failedPayments}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-zinc-500 dark:text-zinc-400">Refunds</dt>
                      <dd className="font-mono tabular-nums text-zinc-950 dark:text-white">{overview.metrics.refundedPayments}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-zinc-500 dark:text-zinc-400">Total Downloads</dt>
                      <dd className="font-mono tabular-nums text-zinc-950 dark:text-white">{overview.metrics.totalDownloads}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-zinc-500 dark:text-zinc-400">Cloud Connections</dt>
                      <dd className="font-mono tabular-nums text-zinc-950 dark:text-white">{overview.metrics.cloudConnections}</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </div>
          )}

          {/* PAYMENTS & VERIFICATION */}
          {tab === 'payments' && overview && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="search"
                  value={paymentSearch}
                  onChange={(e) => setPaymentSearch(e.target.value)}
                  placeholder="Search email, Razorpay payment ID, order ID, or UTR..."
                  className={`${INPUT} w-full max-w-md`}
                />
                <p className="text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
                  {filteredPayments.length} transaction(s)
                </p>
              </div>

              <div className={`${CARD} overflow-x-auto`}>
                <table className="w-full min-w-[960px] text-left text-xs">
                  <thead>
                    <tr className={TH_ROW}>
                      <th className="px-4 py-3 font-medium">Customer</th>
                      <th className="px-4 py-3 font-medium">Plan / Method</th>
                      <th className="px-4 py-3 text-right font-medium">Amount</th>
                      <th className="px-4 py-3 font-medium">Order / Payment / UTR</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className={TBODY}>
                    {filteredPayments.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                          No payment records match your search.
                        </td>
                      </tr>
                    ) : (
                      filteredPayments.map((p) => (
                        <tr key={p.id}>
                          <td className="px-4 py-3">
                            <p className="font-medium text-zinc-950 dark:text-white">{p.userEmail}</p>
                            <p className="text-[11px] text-zinc-500">
                              {new Date(p.createdAt).toLocaleString()}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-zinc-900 dark:text-white">{p.planName} · {p.billingCycle.replace('_', ' ')}</p>
                            <p className="text-[11px] capitalize text-zinc-500 dark:text-zinc-400">{p.provider.replace('_', ' ')}</p>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">₹{p.amountInr}</td>
                          <td className="px-4 py-3 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                            {p.razorpayOrderId && <div>ORD: {p.razorpayOrderId}</div>}
                            {p.razorpayPaymentId && <div>PAY: {p.razorpayPaymentId}</div>}
                            {p.utrNumber && <div>UTR: {p.utrNumber}</div>}
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-semibold capitalize text-[var(--ione-accent)] dark:text-[#38bdf8]">{p.status}</span>
                            {p.refundStatus && <div className="text-[11px] text-amber-700 dark:text-amber-300">Refund: {p.refundStatus}</div>}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex flex-wrap justify-end gap-1.5">
                              {p.provider === 'upi_manual' && p.status === 'pending' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handlePaymentAction(p.id, 'approve')}
                                    className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-500"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handlePaymentAction(p.id, 'reject')}
                                    className="rounded-md border border-red-300 px-2.5 py-1 text-[11px] text-red-700 hover:bg-red-50 dark:border-red-500/40 dark:text-red-300 dark:hover:bg-red-500/10"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                              {p.provider === 'razorpay' && p.razorpayPaymentId && (
                                <button
                                  type="button"
                                  onClick={() => void handleCheckRazorpay(p.id)}
                                  className="rounded-md border border-zinc-300 px-2.5 py-1 text-[11px] text-zinc-700 hover:bg-zinc-50 dark:border-white/15 dark:text-zinc-200 dark:hover:border-white/35"
                                >
                                  Check Status
                                </button>
                              )}
                              {p.provider === 'razorpay' && p.status === 'approved' && !p.refundStatus && (
                                <button
                                  type="button"
                                  onClick={() => void handleRazorpayRefund(p.id)}
                                  className="rounded-md border border-amber-300 px-2.5 py-1 text-[11px] text-amber-800 hover:bg-amber-50 dark:border-amber-500/40 dark:text-amber-300 dark:hover:bg-amber-500/10"
                                >
                                  Refund
                                </button>
                              )}
                              {p.provider === 'upi_manual' && p.status === 'approved' && (
                                <button
                                  type="button"
                                  onClick={() => void handlePaymentAction(p.id, 'refund')}
                                  className="rounded-md border border-amber-300 px-2.5 py-1 text-[11px] text-amber-800 hover:bg-amber-50 dark:border-amber-500/40 dark:text-amber-300 dark:hover:bg-amber-500/10"
                                >
                                  Mark Refunded
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PLANS & PRICING */}
          {tab === 'plans' && (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
              {plans.map((plan) => (
                <div key={plan.id} className={`${CARD} space-y-4 p-5`}>
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">{plan.name}</h2>
                    <button
                      type="button"
                      onClick={() => void handleSavePlan(plan)}
                      className="rounded-lg bg-[var(--ione-accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                    >
                      Save Plan
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    {(
                      [
                        ['monthlyPrice', 'Monthly ₹'],
                        ['quarterlyPrice', 'Quarterly ₹'],
                        ['halfYearlyPrice', 'Half-Year ₹'],
                        ['yearlyPrice', 'Yearly ₹'],
                        ['discountPercent', 'Discount %'],
                        ['devices', 'Devices'],
                        ['profiles', 'Profiles'],
                        ['downloadLimit', 'Downloads'],
                        ['storageQuotaGb', 'Storage GB'],
                      ] as const
                    ).map(([field, label]) => (
                      <label key={field} className="space-y-1">
                        <span className="text-zinc-500 dark:text-zinc-400">{label}</span>
                        <input
                          type="number"
                          value={plan[field]}
                          onChange={(e) =>
                            setPlans((prev) =>
                              prev.map((item) =>
                                item.id === plan.id ? { ...item, [field]: Number(e.target.value) } : item,
                              ),
                            )
                          }
                          className={`${INPUT} w-full font-mono`}
                        />
                      </label>
                    ))}
                    <label className="space-y-1">
                      <span className="text-zinc-500 dark:text-zinc-400">Quality</span>
                      <select
                        value={plan.videoQuality}
                        onChange={(e) =>
                          setPlans((prev) =>
                            prev.map((item) =>
                              item.id === plan.id ? { ...item, videoQuality: e.target.value } : item,
                            ),
                          )
                        }
                        className={`${INPUT} w-full`}
                      >
                        <option value="480p">480p</option>
                        <option value="720p">720p</option>
                        <option value="1080p">1080p</option>
                        <option value="4K">4K</option>
                      </select>
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* MOVIES & SERIES */}
          {tab === 'catalog' && (
            <div className="space-y-6">
              <form onSubmit={handleCreateTitle} className={`${CARD} grid grid-cols-1 gap-3 p-5 md:grid-cols-3`}>
                <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-white md:col-span-3">
                  Add Movie or Web Series
                </h2>
                <input
                  required
                  placeholder="Title"
                  value={newTitle.title}
                  onChange={(e) => setNewTitle({ ...newTitle, title: e.target.value })}
                  className={INPUT}
                />
                <select
                  value={newTitle.type}
                  onChange={(e) => setNewTitle({ ...newTitle, type: e.target.value as 'movie' | 'series' })}
                  className={INPUT}
                >
                  <option value="movie">Movie</option>
                  <option value="series">Web Series</option>
                </select>
                <input
                  required
                  placeholder="Genre"
                  value={newTitle.genre}
                  onChange={(e) => setNewTitle({ ...newTitle, genre: e.target.value })}
                  className={INPUT}
                />
                <input
                  placeholder="HLS (.m3u8) or MP4 Stream URL"
                  value={newTitle.streamUrl}
                  onChange={(e) => setNewTitle({ ...newTitle, streamUrl: e.target.value })}
                  className={`${INPUT} md:col-span-2`}
                />
                <select
                  value={newTitle.accessTier}
                  onChange={(e) => setNewTitle({ ...newTitle, accessTier: e.target.value as 'free' | 'premium' })}
                  className={INPUT}
                >
                  <option value="free">Free</option>
                  <option value="premium">Premium</option>
                </select>
                <textarea
                  required
                  placeholder="Description"
                  rows={2}
                  value={newTitle.description}
                  onChange={(e) => setNewTitle({ ...newTitle, description: e.target.value })}
                  className={`${INPUT} md:col-span-3`}
                />
                <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-700 dark:text-zinc-300 md:col-span-2">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={newTitle.hasDistributionRights}
                      onChange={(e) => setNewTitle({ ...newTitle, hasDistributionRights: e.target.checked })}
                      className="accent-[var(--ione-accent)]"
                    />
                    Distribution Rights Active
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={newTitle.isFeatured}
                      onChange={(e) => setNewTitle({ ...newTitle, isFeatured: e.target.checked })}
                      className="accent-[var(--ione-accent)]"
                    />
                    Feature in Hero
                  </label>
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-[var(--ione-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
                >
                  Add Title
                </button>
              </form>

              <div className={`${CARD} overflow-x-auto`}>
                <table className="w-full min-w-[720px] text-left text-xs">
                  <thead>
                    <tr className={TH_ROW}>
                      <th className="px-4 py-3 font-medium">Title</th>
                      <th className="px-4 py-3 font-medium">Type / Tier</th>
                      <th className="px-4 py-3 font-medium">Rights</th>
                      <th className="px-4 py-3 font-medium">Featured</th>
                      <th className="px-4 py-3 font-medium">Visible</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className={TBODY}>
                    {titles.map((t) => (
                      <tr key={t.id}>
                        <td className="px-4 py-3 font-medium text-zinc-950 dark:text-white">{t.title}</td>
                        <td className="px-4 py-3 capitalize">{t.type} · {t.accessTier}</td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => void handleToggleTitleFlag(t.id, { hasDistributionRights: !t.hasDistributionRights })}
                            className="font-medium text-[var(--ione-accent)] hover:underline dark:text-[#38bdf8]"
                          >
                            {t.hasDistributionRights ? 'Authorized' : 'Metadata Only'}
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => void handleToggleTitleFlag(t.id, { isFeatured: true })}
                            className="text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white"
                          >
                            {t.isFeatured ? 'Hero' : 'Set Hero'}
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => void handleToggleTitleFlag(t.id, { isVisible: !t.isVisible })}
                            className="text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white"
                          >
                            {t.isVisible ? 'Shown' : 'Hidden'}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => void handleDeleteTitle(t.id)}
                            aria-label={`Delete ${t.title}`}
                            className="text-zinc-500 hover:text-red-600 dark:text-zinc-400 dark:hover:text-red-400"
                          >
                            <Trash2 className="ml-auto h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* LIVE STREAMING */}
          {tab === 'live' && (
            <div className="space-y-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await authFetch('/api/admin/live', {
                    method: 'POST',
                    body: JSON.stringify(newLive),
                  });
                  if (res.ok) {
                    setNewLive({ name: '', category: 'Movie Premiere', scheduleTime: '', status: 'UPCOMING', streamUrl: '' });
                    flash('Live channel created.');
                    await loadAll();
                    await onCatalogChanged();
                  }
                }}
                className={`${CARD} grid grid-cols-1 gap-3 p-5 md:grid-cols-4`}
              >
                <input
                  required
                  placeholder="Channel / Event Name"
                  value={newLive.name}
                  onChange={(e) => setNewLive({ ...newLive, name: e.target.value })}
                  className={INPUT}
                />
                <input
                  placeholder="Schedule (e.g. Tonight 8 PM IST)"
                  value={newLive.scheduleTime}
                  onChange={(e) => setNewLive({ ...newLive, scheduleTime: e.target.value })}
                  className={INPUT}
                />
                <input
                  placeholder="HLS Stream URL"
                  value={newLive.streamUrl}
                  onChange={(e) => setNewLive({ ...newLive, streamUrl: e.target.value })}
                  className={INPUT}
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[var(--ione-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
                >
                  Add Live Channel
                </button>
              </form>

              <div className="space-y-3">
                {liveChannels.map((ch) => (
                  <div key={ch.id} className={`${CARD} flex flex-wrap items-center justify-between gap-4 p-4 text-xs`}>
                    <div>
                      <p className="font-semibold text-zinc-950 dark:text-white">{ch.name}</p>
                      <p className="text-zinc-500 dark:text-zinc-400">{ch.category} · {ch.scheduleTime}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {(['LIVE', 'UPCOMING', 'ENDED'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={async () => {
                            await authFetch(`/api/admin/live/${ch.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ status: st }),
                            });
                            await loadAll();
                            await onCatalogChanged();
                          }}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                            ch.status === st
                              ? 'bg-[var(--ione-accent)] text-white'
                              : 'border border-zinc-200 text-zinc-600 dark:border-white/10 dark:text-zinc-400'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* CUSTOMERS */}
          {tab === 'customers' && (
            <div className={`${CARD} overflow-x-auto`}>
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead>
                  <tr className={TH_ROW}>
                    <th className="px-4 py-3 font-medium">Email</th>
                    <th className="px-4 py-3 font-medium">Role</th>
                    <th className="px-4 py-3 font-medium">Subscription</th>
                    <th className="px-4 py-3 font-medium">Expiry</th>
                    <th className="px-4 py-3 text-right font-medium">Controls</th>
                  </tr>
                </thead>
                <tbody className={TBODY}>
                  {customers.map((c) => {
                    const id = Number(c.id);
                    const sub = String(c.subscriptionStatus || 'free');
                    return (
                      <tr key={id}>
                        <td className="px-4 py-3 font-medium text-zinc-950 dark:text-white">{String(c.email)}</td>
                        <td className="px-4 py-3 capitalize">{String(c.role).replace('_', ' ')}</td>
                        <td className="px-4 py-3 font-semibold uppercase text-[var(--ione-accent)] dark:text-[#38bdf8]">
                          {sub.replace('_', ' ')}
                        </td>
                        <td className="px-4 py-3 font-mono text-zinc-500 dark:text-zinc-400">
                          {c.subscriptionExpiresAt ? new Date(String(c.subscriptionExpiresAt)).toLocaleDateString() : '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                const reason = window.prompt('Reason to suspend subscription:') ?? '';
                                if (!reason.trim()) return;
                                await authFetch(`/api/admin/customers/${id}/subscription`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ status: 'suspended', reason }),
                                });
                                await loadAll();
                              }}
                              className="rounded-md border border-red-300 px-2 py-1 text-[11px] text-red-700 dark:border-red-500/30 dark:text-red-300"
                            >
                              Suspend
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const reason = window.prompt('Reason to restore subscription:') ?? '';
                                if (!reason.trim()) return;
                                await authFetch(`/api/admin/customers/${id}/subscription`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ status: 'active', reason }),
                                });
                                await loadAll();
                              }}
                              className="rounded-md border border-zinc-300 px-2 py-1 text-[11px] text-zinc-700 dark:border-white/15 dark:text-zinc-200"
                            >
                              Restore
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* SUPPORT TICKETS */}
          {tab === 'tickets' && (
            <div className="space-y-3">
              {tickets.length === 0 ? (
                <p className={`${CARD} p-6 text-xs text-zinc-500 dark:text-zinc-400`}>
                  No support tickets submitted yet.
                </p>
              ) : (
                tickets.map((t) => (
                  <div key={t.id} className={`${CARD} space-y-2 p-5 text-xs`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-zinc-950 dark:text-white">#{t.id} · {t.subject}</p>
                      <span className="font-semibold capitalize text-[var(--ione-accent)] dark:text-[#38bdf8]">
                        {t.status.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-zinc-500 dark:text-zinc-400">{t.userEmail} · {t.category}</p>
                    <p className="text-zinc-700 dark:text-zinc-200">{t.message}</p>
                    <button
                      type="button"
                      onClick={async () => {
                        const reply = window.prompt('Reply to customer:', t.adminReply || '') ?? '';
                        if (!reply.trim()) return;
                        await authFetch(`/api/admin/tickets/${t.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: 'resolved', adminReply: reply }),
                        });
                        flash(`Replied to ticket #${t.id}.`);
                        await loadAll();
                      }}
                      className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-800 hover:bg-zinc-50 dark:border-white/15 dark:text-zinc-200 dark:hover:text-white"
                    >
                      Reply &amp; Resolve
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {/* DOWNLOADS */}
          {tab === 'downloads' && (
            <div className={`${CARD} overflow-x-auto`}>
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead>
                  <tr className={TH_ROW}>
                    <th className="px-4 py-3 font-medium">Title</th>
                    <th className="px-4 py-3 font-medium">Quality</th>
                    <th className="px-4 py-3 font-medium">Device</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className={TBODY}>
                  {downloads.map((d) => (
                    <tr key={String(d.id)}>
                      <td className="px-4 py-3 font-medium text-zinc-950 dark:text-white">{String(d.titleName || '—')}</td>
                      <td className="px-4 py-3">{String(d.quality)}</td>
                      <td className="px-4 py-3">{String(d.deviceName)}</td>
                      <td className="px-4 py-3 capitalize">{String(d.status)}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await authFetch(`/api/admin/downloads/${String(d.id)}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ status: 'revoked' }),
                            });
                            await loadAll();
                          }}
                          className="text-red-600 hover:underline dark:text-red-300"
                        >
                          Revoke
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* CLOUD STORAGE */}
          {tab === 'cloud' && (
            <div className="space-y-4">
              <div className={`${CARD} p-5 text-xs text-zinc-700 dark:text-zinc-300`}>
                <p className="font-display text-base font-semibold text-zinc-950 dark:text-white">IONE MAX Cloud Provider</p>
                <p className="mt-1 text-zinc-500 dark:text-zinc-400">
                  Active provider setting: {settings.storage_provider || 'Cloudflare R2 (S3-Compatible)'}. Keep R2/S3 keys exclusively in server environment variables.
                </p>
              </div>
              <div className={`${CARD} p-5 text-xs`}>
                <p className="font-display text-base font-semibold text-zinc-950 dark:text-white">
                  Customer Personal Drive Connections ({connections.length})
                </p>
                {connections.map((c) => (
                  <div
                    key={String(c.id)}
                    className="mt-2.5 flex justify-between border-t border-zinc-200 pt-2.5 text-zinc-700 dark:border-white/5 dark:text-zinc-300"
                  >
                    <span>{String(c.accountEmail)} · {String(c.provider)}</span>
                    <span className="text-zinc-500 dark:text-zinc-400">{String(c.status)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* NOTIFICATIONS */}
          {tab === 'notifications' && overview && (
            <div className="space-y-5">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await authFetch('/api/admin/notifications/broadcast', {
                    method: 'POST',
                    body: JSON.stringify({ subject: broadcastSubject, templateType: 'announcement' }),
                  });
                  if (res.ok) {
                    const data = await res.json();
                    setBroadcastSubject('');
                    flash(`Queued announcement for ${data.recipientsQueued} opted-in customer(s).`);
                    await loadAll();
                  }
                }}
                className={`${CARD} flex flex-wrap gap-3 p-5`}
              >
                <input
                  required
                  placeholder="Email notification subject (sent to opted-in subscribers)"
                  value={broadcastSubject}
                  onChange={(e) => setBroadcastSubject(e.target.value)}
                  className={`${INPUT} flex-1`}
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[var(--ione-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
                >
                  Queue Broadcast
                </button>
              </form>

              <div className={`${CARD} p-5 text-xs`}>
                <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-white">Recent Email Logs</h2>
                <div className="mt-3 divide-y divide-zinc-200 dark:divide-white/5">
                  {overview.emailLogs.map((l) => (
                    <div key={l.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                      <span className="text-zinc-900 dark:text-white">{l.subject}</span>
                      <span className="text-zinc-500 dark:text-zinc-400">{l.recipientEmail} · {l.status}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* SETTINGS, DESIGN & AUDIT LOG */}
          {tab === 'settings' && overview && (
            <div className="space-y-6">
              <form onSubmit={handleSaveSettings} className={`${CARD} space-y-6 p-6 text-xs`}>
                <div>
                  <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-white">
                    Design, Branding &amp; Theme Settings
                  </h2>
                  <p className="mt-1 text-zinc-500 dark:text-zinc-400">
                    Manage the default visitor theme, accent color, logo, hero banner, and opening intro video.
                  </p>
                </div>

                <label className="flex cursor-pointer items-center gap-3 text-zinc-800 dark:text-zinc-200">
                  <input
                    type="checkbox"
                    checked={settings.intro_animation_enabled !== 'false'}
                    onChange={(e) =>
                      setSettings({ ...settings, intro_animation_enabled: e.target.checked ? 'true' : 'false' })
                    }
                    className="h-4 w-4 accent-[var(--ione-accent)]"
                  />
                  <span>Enable IONE MAX Opening Splash Intro Animation</span>
                </label>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <label className="space-y-1">
                    <span className="text-zinc-600 dark:text-zinc-400">Default Theme for New Visitors</span>
                    <select
                      value={settings.default_theme === 'dark' ? 'dark' : 'light'}
                      onChange={(e) => setSettings({ ...settings, default_theme: e.target.value })}
                      className={`${INPUT} w-full`}
                    >
                      <option value="light">White / Light (Default)</option>
                      <option value="dark">Cinema Dark</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-zinc-600 dark:text-zinc-400">Primary Accent Color (Hex)</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        aria-label="Pick accent color"
                        value={/^#[0-9a-fA-F]{6}$/.test(settings.accent_color || '') ? settings.accent_color : '#4f46e5'}
                        onChange={(e) => setSettings({ ...settings, accent_color: e.target.value })}
                        className="h-9 w-12 cursor-pointer rounded-md border border-zinc-300 bg-transparent p-0.5 dark:border-white/15"
                      />
                      <input
                        type="text"
                        value={settings.accent_color || '#4f46e5'}
                        onChange={(e) => setSettings({ ...settings, accent_color: e.target.value })}
                        placeholder="#4f46e5"
                        className={`${INPUT} flex-1 font-mono`}
                      />
                    </div>
                  </label>

                  <label className="space-y-1 md:col-span-2">
                    <span className="text-zinc-600 dark:text-zinc-400">
                      Intro Video URL (leave blank to use the uploaded default IONE MAX video; supply an authorized clean MP4 export URL to replace it)
                    </span>
                    <input
                      type="text"
                      value={settings.intro_video_url || ''}
                      onChange={(e) => setSettings({ ...settings, intro_video_url: e.target.value })}
                      placeholder="/assets/aistudio/IONE_logo_animation_concept_91ae0b29_76158b95.mp4"
                      className={`${INPUT} w-full font-mono`}
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-zinc-600 dark:text-zinc-400">Custom Logo URL (optional)</span>
                    <input
                      type="text"
                      value={settings.logo_url || ''}
                      onChange={(e) => setSettings({ ...settings, logo_url: e.target.value })}
                      placeholder="https://.../logo.svg"
                      className={`${INPUT} w-full`}
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-zinc-600 dark:text-zinc-400">Custom Hero Banner URL (optional)</span>
                    <input
                      type="text"
                      value={settings.hero_banner_url || ''}
                      onChange={(e) => setSettings({ ...settings, hero_banner_url: e.target.value })}
                      placeholder="https://.../hero.jpg"
                      className={`${INPUT} w-full`}
                    />
                  </label>
                </div>

                <div className="border-t border-zinc-200 pt-5 dark:border-white/10">
                  <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-white">
                    Platform Configuration
                  </h3>
                  <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                    {(
                      [
                        ['site_tagline', 'Site Tagline'],
                        ['support_email', 'Support Email'],
                        ['upi_id', 'UPI ID (QR Checkout Only)'],
                        ['upi_payee_name', 'UPI Payee Name'],
                        ['storage_provider', 'Storage Provider'],
                        ['tmdb_attribution', 'TMDB Attribution Note'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="space-y-1">
                        <span className="text-zinc-600 dark:text-zinc-400">{label}</span>
                        <input
                          type="text"
                          value={settings[key] || ''}
                          onChange={(e) => setSettings({ ...settings, [key]: e.target.value })}
                          className={`${INPUT} w-full`}
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  className="rounded-lg bg-[var(--ione-accent)] px-5 py-2.5 text-xs font-semibold text-white hover:opacity-90"
                >
                  Save Settings
                </button>
              </form>

              <div className={`${CARD} overflow-x-auto p-5`}>
                <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-white">
                  Security &amp; Verification Audit Log
                </h2>
                <table className="mt-3 w-full min-w-[720px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 text-zinc-500 dark:border-white/10 dark:text-zinc-400">
                      <th className="py-2 pr-3 font-medium">Action</th>
                      <th className="py-2 pr-3 font-medium">Admin / Actor</th>
                      <th className="py-2 pr-3 font-medium">Transition</th>
                      <th className="py-2 pr-3 font-medium">Reason / Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 text-zinc-700 dark:divide-white/5 dark:text-zinc-300">
                    {overview.auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 pr-3 font-mono text-[11px] font-medium text-zinc-950 dark:text-white">
                          {log.action}
                        </td>
                        <td className="py-2.5 pr-3 text-zinc-500 dark:text-zinc-400">{log.adminEmail}</td>
                        <td className="py-2.5 pr-3 font-mono text-[11px]">
                          {log.previousStatus || log.newStatus ? `${log.previousStatus || '—'} → ${log.newStatus || '—'}` : '—'}
                        </td>
                        <td className="py-2.5 pr-3 text-zinc-500 dark:text-zinc-400">
                          {log.actionReason || log.details || log.transactionId}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
