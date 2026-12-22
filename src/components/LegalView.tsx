import React, { useEffect, useState } from 'react';
import { LEGAL_PAGE_KEYS, type LegalPageKey } from '../types';

interface LegalViewProps {
  supportEmail: string;
  updatedAt: string;
  initialKey?: LegalPageKey;
}

const LEGAL_CONTENT: Record<LegalPageKey, { title: string; body: string[] }> = {
  privacy: {
    title: 'Privacy Policy',
    body: [
      'IONE MAX collects only the minimum account information required to authenticate you, maintain your watchlist, track playback progress, verify subscriptions, and answer support requests.',
      'Customer cloud storage connections operate strictly on explicit user permission and are never mixed across accounts or inspected without authorization.',
      'Card numbers and CVV codes are never stored on IONE MAX servers. You may request account removal or personal data deletion inside Account Settings or via our support email.',
    ],
  },
  terms: {
    title: 'Terms and Conditions',
    body: [
      'By browsing or streaming on IONE MAX, you agree to use the service solely for lawful personal viewing and never bypass playback authorization or download limits.',
      'Account credentials and active sessions are personal and must respect the configured device and simultaneous stream limits of your plan.',
      'All policy drafts require legal review prior to public commercial launch.',
    ],
  },
  subscription: {
    title: 'Subscription Policy',
    body: [
      'IONE MAX offers four configurable subscription tiers: Starter, Basic, Pro, and Max across Monthly, Quarterly, Half-Yearly, and Yearly durations.',
      'No subscription price is charged without explicit Super Admin configuration and clear checkout confirmation. Auto-renewal applies only when explicitly enabled with user consent.',
    ],
  },
  'payment-verification': {
    title: 'Payment Verification Policy',
    body: [
      'Every online Razorpay transaction is verified strictly on the trusted backend using HMAC-SHA256 signature verification, exact server-created Order ID matching, exact INR amount and currency verification, and captured status confirmation via Razorpay APIs and signed webhooks.',
      'Frontend success callbacks, browser-submitted prices, or payment screenshots are never treated as proof of payment.',
      'Duplicate payment IDs and replayed webhooks are automatically ignored using unique database constraints and idempotency keys.',
    ],
  },
  'subscription-activation': {
    title: 'Subscription Activation Policy',
    body: [
      'A subscription can move to ACTIVE only when: (1) payment is verified server-side, (2) amount matches the trusted plan configuration, (3) customer account is valid, (4) transaction reference has not been reused, and (5) the purchased plan is recorded.',
      'Tracked subscription states: ACTIVE, PENDING, PAYMENT_FAILED, EXPIRED, CANCELLED, SUSPENDED, and REFUNDED.',
    ],
  },
  'upi-policy': {
    title: 'UPI Payment Policy',
    body: [
      'Customers choosing manual UPI QR payment must submit the exact UTR / transaction reference after completing payment.',
      'Submitted entries enter PENDING VERIFICATION and are manually verified against actual bank settlement records by authorized administration. Duplicate, invalid, or mismatched UTR references are rejected.',
      'Never rely on uploading a screenshot alone for activation.',
    ],
  },
  refund: {
    title: 'Refund and Cancellation Policy',
    body: [
      'All refund requests record the original transaction ID, eligibility check, refund reason, and exact refund amount.',
      'Eligible Razorpay refunds are initiated through the official Razorpay Refunds API and remain in processing until confirmed by the gateway webhook. Refunds are never marked complete before confirmation.',
      'Approved refunds immediately revoke associated subscription access and active offline download licenses.',
    ],
  },
  'payment-dispute': {
    title: 'Payment Dispute Policy',
    body: [
      'If a payment was debited but remains pending or failed, customers may submit a support ticket with the Order ID, UTR, or Payment ID (never share card numbers or CVVs).',
      'Our team reconciles gateway logs and bank settlements within a documented audit trail before making any status update.',
    ],
  },
  'account-suspension': {
    title: 'Account Suspension Policy',
    body: [
      'Accounts may be suspended for repeated payment fraud attempts, chargeback abuse, piracy, or unauthorized probing of private administrative routes.',
      'Every suspension records the admin identity, timestamp, previous status, new status, and reason. Customers may appeal suspensions via official support.',
    ],
  },
  'fraud-prevention': {
    title: 'Fraud Prevention Policy',
    body: [
      'IONE MAX uses duplicate UTR detection, duplicate Razorpay payment ID detection, server-side amount/currency checks, rate limiting, and audit logging to prevent payment abuse.',
      'No customer is automatically accused or permanently banned solely from a single suspicious signal; flagged cases receive manual review and a fair appeal option.',
    ],
  },
  download: {
    title: 'Download Policy',
    body: [
      'Offline downloads require a signed-in account, active licensing for the title, and an eligible plan quota.',
      'Download licenses expire automatically after their configured validity window or when a subscription expires, is suspended, or is refunded.',
    ],
  },
  copyright: {
    title: 'Copyright Policy',
    body: [
      'IONE MAX respects intellectual property rights and streams content only when valid distribution permission is confirmed.',
      'Rights holders may submit a copyright takedown or licensing inquiry with ownership proof and title reference to our support email.',
    ],
  },
  licensing: {
    title: 'Content Licensing Policy',
    body: [
      'External movie metadata (such as discovery listings or upcoming titles) never grants streaming or download rights.',
      'Watch and Download buttons remain disabled on any catalog entry without confirmed distribution rights marked active by administration.',
    ],
  },
  'acceptable-use': {
    title: 'Acceptable Use Policy',
    body: [
      'Users may not screen-record, redistribute, reverse-engineer, scrape, or attempt unauthorized access to private APIs or administrative routes.',
    ],
  },
  cookies: {
    title: 'Cookie Policy',
    body: [
      'IONE MAX uses essential session and local storage to remember your theme preference, whether the opening intro animation has played during your current session, and to preserve sign-in state.',
    ],
  },
  storage: {
    title: 'Storage and Data Retention Policy',
    body: [
      'Platform media is designed for private S3-compatible storage such as Cloudflare R2 with short-lived signed delivery URLs.',
      'Personal cloud storage (such as Google Drive) remains isolated under each customer’s own authorized account and may be disconnected at any time.',
    ],
  },
};

export const LegalView: React.FC<LegalViewProps> = ({
  supportEmail,
  updatedAt,
  initialKey = 'privacy',
}) => {
  const [activeKey, setActiveKey] = useState<LegalPageKey>(initialKey);

  useEffect(() => {
    setActiveKey(initialKey);
  }, [initialKey]);

  const current = LEGAL_CONTENT[activeKey];

  return (
    <div className="mx-auto max-w-6xl px-5 pb-20 pt-24 sm:px-8">
      <div className="mb-8 border-b border-zinc-200 pb-6 dark:border-white/10">
        <h1 className="font-display text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">
          Policies &amp; Legal
        </h1>
        <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
          Last updated {updatedAt} · Contact {supportEmail} · Draft policies require qualified legal review prior to public launch.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 md:grid-cols-[260px_1fr]">
        <nav className="flex flex-row gap-1 overflow-x-auto pb-2 md:flex-col md:overflow-visible">
          {LEGAL_PAGE_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveKey(key)}
              className={`rounded-lg px-3.5 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeKey === key
                  ? 'bg-zinc-950 text-white dark:bg-white/10 dark:text-white'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/[0.04] dark:hover:text-zinc-200'
              }`}
            >
              {LEGAL_CONTENT[key].title}
            </button>
          ))}
        </nav>

        <article className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#10121a] sm:p-8">
          <h2 className="font-display text-2xl font-bold text-zinc-950 dark:text-white">{current.title}</h2>
          {current.body.map((paragraph, i) => (
            <p key={i} className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
              {paragraph}
            </p>
          ))}
        </article>
      </div>
    </div>
  );
};
