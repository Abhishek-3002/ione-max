import React, { useState } from 'react';
import { Mail, Send } from 'lucide-react';
import type { SupportTicket } from '../types';
import { authFetch } from '../lib/firebase';

interface SupportViewProps {
  supportEmail: string;
  isLoggedIn: boolean;
  tickets: SupportTicket[];
  onRequireLogin: () => void;
  onTicketCreated: (ticket: SupportTicket) => void;
}

const CATEGORIES = [
  'General',
  'Playback',
  'Subscription',
  'Payment',
  'Downloads',
  'Cloud Storage',
  'Copyright',
] as const;

export const SupportView: React.FC<SupportViewProps> = ({
  supportEmail,
  isLoggedIn,
  tickets,
  onRequireLogin,
  onTicketCreated,
}) => {
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('General');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoggedIn) {
      onRequireLogin();
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/support/tickets', {
        method: 'POST',
        body: JSON.stringify({ subject, category, message }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Unable to submit ticket.' });
        return;
      }
      onTicketCreated(data.ticket);
      setSubject('');
      setMessage('');
      setFeedback({ type: 'success', text: 'Your support ticket has been submitted. Our team will respond soon.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to send ticket.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-10 px-5 pb-20 pt-24 sm:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-zinc-200 pb-8 dark:border-white/10 md:flex-row md:items-end">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-4xl">
            Customer Support
          </h1>
          <p className="mt-2 max-w-xl text-sm text-zinc-600 dark:text-zinc-400">
            Open a support ticket for playback, billing verification, downloads, cloud storage permissions, or copyright inquiries.
          </p>
        </div>
        <a
          href={`mailto:${supportEmail}`}
          className="inline-flex items-center gap-2 text-sm font-medium text-[var(--ione-accent)] hover:underline whitespace-nowrap shrink-0 dark:text-[#38bdf8]"
        >
          <Mail className="h-4 w-4" />
          {supportEmail}
        </a>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.15fr_0.85fr]">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#10121a]"
        >
          <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-white">Create Support Ticket</h2>
          {feedback && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                feedback.type === 'success'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200'
                  : 'border-red-300 bg-red-50 text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200'
              }`}
            >
              {feedback.text}
            </div>
          )}
          <div>
            <label htmlFor="tkt-subject" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Subject
            </label>
            <input
              id="tkt-subject"
              type="text"
              required
              minLength={3}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Briefly describe the issue"
              className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder-zinc-400 focus:border-[var(--ione-accent)] focus:outline-none dark:border-white/15 dark:bg-[#161923] dark:text-white dark:placeholder-zinc-500"
            />
          </div>
          <div>
            <label htmlFor="tkt-category" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Category
            </label>
            <select
              id="tkt-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as (typeof CATEGORIES)[number])}
              className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[var(--ione-accent)] focus:outline-none dark:border-white/15 dark:bg-[#161923] dark:text-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tkt-message" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Message
            </label>
            <textarea
              id="tkt-message"
              required
              minLength={10}
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Share details so we can help resolve this quickly..."
              className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder-zinc-400 focus:border-[var(--ione-accent)] focus:outline-none dark:border-white/15 dark:bg-[#161923] dark:text-white dark:placeholder-zinc-500"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[var(--ione-accent)] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {isLoggedIn ? (submitting ? 'Sending...' : 'Submit Ticket') : 'Sign in to Submit'}
          </button>
        </form>

        <div className="space-y-4">
          <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-white">Your Tickets</h2>
          {!isLoggedIn ? (
            <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-6 text-sm text-zinc-600 dark:border-white/10 dark:bg-[#10121a] dark:text-zinc-400">
              Sign in to track your support tickets and read replies from the IONE MAX support team.
            </div>
          ) : tickets.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-6 text-sm text-zinc-600 dark:border-white/10 dark:bg-[#10121a] dark:text-zinc-400">
              You have no support tickets yet.
            </div>
          ) : (
            <div className="space-y-3">
              {tickets.map((t) => (
                <div
                  key={t.id}
                  className="space-y-2 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs dark:border-white/10 dark:bg-[#10121a]"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-zinc-500 tabular-nums">#{t.id}</span>
                    <span className="font-semibold capitalize text-[var(--ione-accent)] dark:text-[#38bdf8]">
                      {t.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-zinc-950 dark:text-white">{t.subject}</p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">{t.category} · {t.message}</p>
                  {t.adminReply && (
                    <div className="mt-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-800 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-200">
                      <span className="font-semibold text-zinc-950 dark:text-white">Support Reply: </span>
                      {t.adminReply}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
