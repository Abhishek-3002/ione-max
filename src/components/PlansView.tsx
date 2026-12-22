import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  QrCode,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import type { BillingCycle, LegalPageKey, PaymentResultState, Plan } from '../types';
import { authFetch } from '../lib/firebase';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, handler: (resp: Record<string, unknown>) => void) => void;
    };
  }
}

interface PlansViewProps {
  plans: Plan[];
  activePlanId: number | null;
  subscriptionStatus: string;
  razorpayConfigured: boolean;
  razorpayMode: 'test' | 'live' | 'unconfigured';
  isLoggedIn: boolean;
  onRequireLogin: () => void;
  onPaymentSubmitted: () => void;
  onOpenLegal: (key: LegalPageKey) => void;
}

const CYCLES: Array<{ key: BillingCycle; label: string }> = [
  { key: 'monthly', label: 'Monthly' },
  { key: 'quarterly', label: 'Quarterly' },
  { key: 'half_yearly', label: 'Half-Yearly' },
  { key: 'yearly', label: 'Yearly' },
];

interface QrSession {
  planId: number;
  planName: string;
  billingCycle: BillingCycle;
  amountInr: number;
  upiId: string;
  payeeName: string;
  qrDataUrl: string;
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[data-razorpay-checkout="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.razorpayCheckout = 'true';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export const PlansView: React.FC<PlansViewProps> = ({
  plans,
  activePlanId,
  subscriptionStatus,
  razorpayConfigured,
  razorpayMode,
  isLoggedIn,
  onRequireLogin,
  onPaymentSubmitted,
  onOpenLegal,
}) => {
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [payMethod, setPayMethod] = useState<'razorpay' | 'upi_qr'>('razorpay');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [qrSession, setQrSession] = useState<QrSession | null>(null);
  const [loadingPlanId, setLoadingPlanId] = useState<number | null>(null);
  const [utr, setUtr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resultScreen, setResultScreen] = useState<{ state: PaymentResultState; detail?: string } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const getPrice = (p: Plan) => {
    let base = 0;
    if (cycle === 'monthly') base = p.monthlyPrice;
    else if (cycle === 'quarterly') base = p.quarterlyPrice;
    else if (cycle === 'half_yearly') base = p.halfYearlyPrice;
    else base = p.yearlyPrice;
    if (base <= 0) return 0;
    if (p.discountPercent > 0 && p.discountPercent < 100) {
      return Math.max(1, Math.round(base * (1 - p.discountPercent / 100)));
    }
    return base;
  };

  const handleRazorpayCheckout = async (plan: Plan) => {
    setLoadingPlanId(plan.id);
    setFeedback(null);
    try {
      const res = await authFetch('/api/payments/razorpay/create-order', {
        method: 'POST',
        body: JSON.stringify({ planId: plan.id, billingCycle: cycle, termsAccepted: true }),
      });
      const order = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: order.error || 'Unable to start Razorpay checkout.' });
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setFeedback({
          type: 'error',
          text: 'Unable to load the official Razorpay Checkout script. Please check your connection and try again.',
        });
        return;
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amountPaise,
        currency: order.currency,
        name: 'IONE MAX',
        description: `${order.planName} (${order.billingCycle.replace('_', ' ')})`,
        order_id: order.orderId,
        prefill: {
          email: order.customerEmail,
          name: order.customerName,
        },
        theme: { color: '#4f46e5' },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          setResultScreen({ state: 'pending', detail: 'Verifying signature and capture status with Razorpay...' });
          try {
            const verifyRes = await authFetch('/api/payments/razorpay/verify', {
              method: 'POST',
              body: JSON.stringify(response),
            });
            const verifyData = await verifyRes.json();
            if (verifyRes.ok && verifyData.status === 'success') {
              setResultScreen({ state: 'success', detail: verifyData.message });
              onPaymentSubmitted();
            } else if (verifyRes.ok && verifyData.status === 'pending') {
              setResultScreen({ state: 'pending', detail: verifyData.message });
              onPaymentSubmitted();
            } else {
              setResultScreen({
                state: 'failed',
                detail: verifyData.error || 'Server verification could not confirm your payment.',
              });
            }
          } catch {
            setResultScreen({
              state: 'pending',
              detail: 'Your payment is being verified. Please check Account > Payment History in a moment.',
            });
          }
        },
        modal: {
          ondismiss: () => {
            setLoadingPlanId(null);
          },
        },
      });

      rzp.on('payment.failed', (resp) => {
        const errObj = resp.error as { description?: string } | undefined;
        setResultScreen({
          state: 'failed',
          detail: errObj?.description || 'Payment unsuccessful. You can safely try again.',
        });
      });

      rzp.open();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to start payment.',
      });
    } finally {
      setLoadingPlanId(null);
    }
  };

  const handleUpiQrCheckout = async (plan: Plan) => {
    setLoadingPlanId(plan.id);
    setFeedback(null);
    try {
      const res = await authFetch('/api/payments/create-qr', {
        method: 'POST',
        body: JSON.stringify({ planId: plan.id, billingCycle: cycle, termsAccepted: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Unable to create payment QR.' });
        return;
      }
      setQrSession(data);
      setUtr('');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to generate UPI QR.',
      });
    } finally {
      setLoadingPlanId(null);
    }
  };

  const handleSelectPlan = async (plan: Plan) => {
    setFeedback(null);
    if (!isLoggedIn) {
      onRequireLogin();
      return;
    }
    const price = getPrice(plan);
    if (price <= 0) {
      setFeedback({
        type: 'error',
        text: `Pricing for ${plan.name} (${cycle.replace('_', ' ')}) is not configured by Super Admin yet.`,
      });
      return;
    }
    if (!termsAccepted) {
      setFeedback({
        type: 'error',
        text: 'Please check the acknowledgment box confirming you have read the Payment Verification, Subscription Activation, and Refund policies before purchasing.',
      });
      return;
    }

    if (payMethod === 'razorpay') {
      await handleRazorpayCheckout(plan);
    } else {
      await handleUpiQrCheckout(plan);
    }
  };

  const handleSubmitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrSession) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/payments/submit-utr', {
        method: 'POST',
        body: JSON.stringify({
          planId: qrSession.planId,
          billingCycle: qrSession.billingCycle,
          utrNumber: utr.trim(),
          termsAccepted: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Unable to submit payment reference.' });
        return;
      }
      setQrSession(null);
      setResultScreen({
        state: 'pending',
        detail:
          'Your UTR reference has been recorded and marked PENDING VERIFICATION. Your subscription activates only after Super Admin verifies receipt against bank settlement.',
      });
      onPaymentSubmitted();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Submission failed.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (resultScreen) {
    const config = {
      success: {
        icon: CheckCircle2,
        color: 'text-emerald-600 dark:text-emerald-400',
        title: 'Payment successful! Your IONE MAX subscription is now active.',
      },
      pending: {
        icon: Clock,
        color: 'text-blue-600 dark:text-[#38bdf8]',
        title: 'Your payment is being verified. Please wait.',
      },
      failed: {
        icon: XCircle,
        color: 'text-red-600 dark:text-red-400',
        title: 'Payment unsuccessful. You can safely try again.',
      },
      expired: {
        icon: AlertTriangle,
        color: 'text-amber-600 dark:text-amber-400',
        title: 'Your subscription has expired. Renew your plan to continue premium access.',
      },
    }[resultScreen.state];
    const Icon = config.icon;

    return (
      <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-5 pt-24 text-center">
        <Icon className={`h-14 w-14 ${config.color}`} />
        <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
          {config.title}
        </h1>
        {resultScreen.detail && (
          <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            {resultScreen.detail}
          </p>
        )}
        <button
          type="button"
          onClick={() => setResultScreen(null)}
          className="mt-7 min-h-[42px] rounded-lg bg-[var(--ione-accent)] px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90"
        >
          Return to Plans
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-9 px-5 pb-20 pt-24 sm:px-8">
      {subscriptionStatus === 'expired' && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>Your subscription has expired. Renew your plan to continue premium access.</span>
        </div>
      )}

      <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div className="max-w-xl">
          <h1 className="font-display text-3xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-4xl">
            Subscription Plans
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            Simple monthly billing with server-verified Razorpay checkout and manual UPI QR verification. Subscriptions activate only after verified payment confirmation.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-white/10 dark:bg-[#0d0f17]">
          {CYCLES.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setCycle(item.key)}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
                cycle === item.key
                  ? 'bg-white text-zinc-950 shadow-xs dark:bg-[var(--ione-accent)] dark:text-white'
                  : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Payment Method Switcher */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-zinc-200 bg-zinc-50 p-5 shadow-xs dark:border-white/10 dark:bg-[#10121a] md:flex-row md:items-center">
        <div className="space-y-1">
          <p className="text-sm font-semibold text-zinc-950 dark:text-white">Choose Payment Method</p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            {payMethod === 'razorpay'
              ? razorpayConfigured
                ? `Official Razorpay Checkout (${razorpayMode === 'live' ? 'Live Mode' : 'Test Mode'}): UPI, Cards, Net Banking, Wallets.`
                : 'Razorpay credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured yet on the server.'
              : 'Dynamic UPI QR with mandatory UTR submission and manual bank verification by Super Admin.'}
          </p>
        </div>
        <div className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white p-1 shrink-0 dark:border-white/10 dark:bg-[#161923]">
          <button
            type="button"
            onClick={() => setPayMethod('razorpay')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              payMethod === 'razorpay'
                ? 'bg-zinc-950 text-white dark:bg-white/15 dark:text-white'
                : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            <CreditCard className="h-3.5 w-3.5" />
            Razorpay Checkout
          </button>
          <button
            type="button"
            onClick={() => setPayMethod('upi_qr')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              payMethod === 'upi_qr'
                ? 'bg-zinc-950 text-white dark:bg-white/15 dark:text-white'
                : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            <QrCode className="h-3.5 w-3.5" />
            UPI QR + UTR
          </button>
        </div>
      </div>

      {/* Mandatory Policy Acknowledgment Before Checkout */}
      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-zinc-200 bg-white p-4 text-xs leading-relaxed text-zinc-700 shadow-xs dark:border-white/10 dark:bg-white/[0.02] dark:text-zinc-300">
        <input
          type="checkbox"
          checked={termsAccepted}
          onChange={(e) => setTermsAccepted(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[var(--ione-accent)] shrink-0"
        />
        <span>
          I acknowledge and agree to the{' '}
          <button type="button" onClick={() => onOpenLegal('payment-verification')} className="font-medium text-[var(--ione-accent)] hover:underline dark:text-[#38bdf8]">
            Payment Verification Policy
          </button>
          ,{' '}
          <button type="button" onClick={() => onOpenLegal('subscription-activation')} className="font-medium text-[var(--ione-accent)] hover:underline dark:text-[#38bdf8]">
            Subscription Activation Policy
          </button>
          ,{' '}
          <button type="button" onClick={() => onOpenLegal('upi-policy')} className="font-medium text-[var(--ione-accent)] hover:underline dark:text-[#38bdf8]">
            UPI Payment Policy
          </button>
          ,{' '}
          <button type="button" onClick={() => onOpenLegal('refund')} className="font-medium text-[var(--ione-accent)] hover:underline dark:text-[#38bdf8]">
            Refund &amp; Cancellation Policy
          </button>
          ,{' '}
          <button type="button" onClick={() => onOpenLegal('payment-dispute')} className="font-medium text-[var(--ione-accent)] hover:underline dark:text-[#38bdf8]">
            Payment Dispute Policy
          </button>
          , and{' '}
          <button type="button" onClick={() => onOpenLegal('fraud-prevention')} className="font-medium text-[var(--ione-accent)] hover:underline dark:text-[#38bdf8]">
            Fraud Prevention Policy
          </button>
          . Subscriptions activate only after backend verification.
        </span>
      </label>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200'
              : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
        {plans.map((plan) => {
          const price = getPrice(plan);
          const isCurrent = activePlanId === plan.id && subscriptionStatus === 'active';
          const isMax = plan.slug === 'max';
          return (
            <div
              key={plan.id}
              className={`flex flex-col justify-between rounded-2xl border p-6 transition-all ${
                isMax
                  ? 'border-[var(--ione-accent)] bg-white shadow-lg ring-1 ring-[var(--ione-accent)]/15 dark:border-[#6366f1]/70 dark:bg-[#111424]'
                  : 'border-zinc-200 bg-white shadow-xs hover:shadow-md dark:border-white/10 dark:bg-[#10121a]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-white">{plan.name}</h2>
                  {isCurrent && (
                    <span className="text-xs font-semibold text-emerald-700 dark:text-[#38bdf8]">Active</span>
                  )}
                  {!isCurrent && isMax && (
                    <span className="text-xs font-semibold text-[var(--ione-accent)] dark:text-[#a5b4fc]">Best Value</span>
                  )}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{plan.tagline}</p>

                <div className="mt-6 border-b border-zinc-200 pb-5 dark:border-white/10">
                  {price > 0 ? (
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-mono text-3xl font-bold text-zinc-950 tabular-nums dark:text-white">
                        ₹{price}
                      </span>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">/ {cycle.replace('_', ' ')}</span>
                    </div>
                  ) : (
                    <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Price pending Admin setup</p>
                  )}
                  {plan.discountPercent > 0 && price > 0 && (
                    <p className="mt-1 text-xs font-medium text-[var(--ione-accent)] tabular-nums dark:text-[#38bdf8]">
                      {plan.discountPercent}% discount applied
                    </p>
                  )}
                </div>

                <ul className="mt-5 space-y-2.5 text-xs text-zinc-700 dark:text-zinc-300">
                  <li className="flex items-center justify-between">
                    <span className="text-zinc-500 dark:text-zinc-400">Devices</span>
                    <span className="font-mono font-semibold tabular-nums text-zinc-950 dark:text-white">{plan.devices}</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span className="text-zinc-500 dark:text-zinc-400">Profiles</span>
                    <span className="font-mono font-semibold tabular-nums text-zinc-950 dark:text-white">{plan.profiles}</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span className="text-zinc-500 dark:text-zinc-400">Video Quality</span>
                    <span className="font-semibold text-zinc-950 dark:text-white">{plan.videoQuality}</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span className="text-zinc-500 dark:text-zinc-400">Downloads</span>
                    <span className="font-mono font-semibold tabular-nums text-zinc-950 dark:text-white">{plan.downloadLimit}</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span className="text-zinc-500 dark:text-zinc-400">Storage Quota</span>
                    <span className="font-mono font-semibold tabular-nums text-zinc-950 dark:text-white">{plan.storageQuotaGb} GB</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span className="text-zinc-500 dark:text-zinc-400">Premium Content</span>
                    <span className="font-semibold capitalize text-zinc-950 dark:text-white">{plan.premiumAccess}</span>
                  </li>
                </ul>
              </div>

              <button
                type="button"
                disabled={loadingPlanId === plan.id}
                onClick={() => void handleSelectPlan(plan)}
                className={`mt-7 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-all disabled:opacity-60 ${
                  isMax
                    ? 'bg-[var(--ione-accent)] text-white shadow-sm hover:opacity-90'
                    : 'border border-zinc-300 bg-zinc-950 text-white hover:bg-zinc-800 dark:border-white/15 dark:bg-white/10 dark:text-white dark:hover:bg-white/15'
                }`}
              >
                {loadingPlanId === plan.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                <span>{price > 0 ? 'Subscribe Now' : 'Price Pending Admin'}</span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Comparison Matrix */}
      <div className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-zinc-950 dark:text-white">Plan Comparison</h2>
        <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs dark:border-white/10 dark:bg-[#10121a]">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50 text-xs text-zinc-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-400">
                <th className="px-5 py-3.5 font-medium">Feature</th>
                {plans.map((p) => (
                  <th key={p.id} className="px-5 py-3.5 text-right font-semibold text-zinc-950 dark:text-white">
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 text-zinc-800 dark:divide-white/5 dark:text-zinc-300">
              <tr>
                <td className="px-5 py-3 text-zinc-500 dark:text-zinc-400">Devices</td>
                {plans.map((p) => (
                  <td key={p.id} className="px-5 py-3 text-right font-mono tabular-nums">{p.devices}</td>
                ))}
              </tr>
              <tr>
                <td className="px-5 py-3 text-zinc-500 dark:text-zinc-400">Profiles</td>
                {plans.map((p) => (
                  <td key={p.id} className="px-5 py-3 text-right font-mono tabular-nums">{p.profiles}</td>
                ))}
              </tr>
              <tr>
                <td className="px-5 py-3 text-zinc-500 dark:text-zinc-400">Simultaneous Streams</td>
                {plans.map((p) => (
                  <td key={p.id} className="px-5 py-3 text-right font-mono tabular-nums">{p.maxSimultaneousStreams}</td>
                ))}
              </tr>
              <tr>
                <td className="px-5 py-3 text-zinc-500 dark:text-zinc-400">Video Quality</td>
                {plans.map((p) => (
                  <td key={p.id} className="px-5 py-3 text-right font-medium">{p.videoQuality}</td>
                ))}
              </tr>
              <tr>
                <td className="px-5 py-3 text-zinc-500 dark:text-zinc-400">Downloads</td>
                {plans.map((p) => (
                  <td key={p.id} className="px-5 py-3 text-right font-mono tabular-nums">{p.downloadLimit}</td>
                ))}
              </tr>
              <tr>
                <td className="px-5 py-3 text-zinc-500 dark:text-zinc-400">Offline Viewing</td>
                {plans.map((p) => (
                  <td key={p.id} className="px-5 py-3 text-right">
                    {p.offlineViewing ? <Check className="ml-auto h-4 w-4 text-[var(--ione-accent)] dark:text-[#38bdf8]" /> : 'No'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-5 py-3 text-zinc-500 dark:text-zinc-400">Premium Content</td>
                {plans.map((p) => (
                  <td key={p.id} className="px-5 py-3 text-right capitalize">{p.premiumAccess}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Dynamic UPI QR Checkout Modal */}
      {qrSession && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-sm dark:bg-black/80"
          onClick={() => setQrSession(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#0d0e14]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-200 pb-4 dark:border-white/10">
              <div>
                <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                  {qrSession.planName} · ₹{qrSession.amountInr}
                </h3>
                <p className="text-xs text-zinc-500 capitalize dark:text-zinc-400">
                  {qrSession.billingCycle.replace('_', ' ')} plan · Manual UPI Verification
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrSession(null)}
                aria-label="Close payment dialog"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 flex flex-col items-center gap-3 text-center">
              <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white p-2.5 shadow-xs">
                <img
                  src={qrSession.qrDataUrl}
                  alt={`UPI QR for ${qrSession.planName}`}
                  className="h-52 w-52"
                />
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-300">
                Scan with any UPI app to pay <strong className="text-zinc-950 dark:text-white">₹{qrSession.amountInr}</strong> to{' '}
                <strong className="text-zinc-950 dark:text-white">{qrSession.payeeName}</strong>
              </p>
              <p className="font-mono text-xs text-zinc-500 dark:text-zinc-400">{qrSession.upiId}</p>
            </div>

            <form onSubmit={handleSubmitUtr} className="mt-5 space-y-3 border-t border-zinc-200 pt-4 dark:border-white/10">
              <div>
                <label htmlFor="utr-input" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  UPI Transaction Reference / UTR Number
                </label>
                <input
                  id="utr-input"
                  type="text"
                  required
                  value={utr}
                  onChange={(e) => setUtr(e.target.value)}
                  placeholder="Enter exact UTR after paying"
                  className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder-zinc-400 focus:border-[var(--ione-accent)] focus:outline-none dark:border-white/15 dark:bg-[#141722] dark:text-white dark:placeholder-zinc-500"
                />
              </div>
              <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                Duplicate UTRs are rejected automatically. Your payment enters PENDING VERIFICATION until verified against actual bank settlement records. Screenshots are not proof of payment.
              </p>
              <button
                type="submit"
                disabled={submitting || utr.trim().length < 6}
                className="inline-flex min-h-[42px] w-full items-center justify-center rounded-lg bg-[var(--ione-accent)] px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {submitting ? 'Submitting...' : 'Submit UTR for Verification'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
