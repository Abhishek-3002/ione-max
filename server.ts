import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import QRCode from 'qrcode';
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  adminAuditLogs,
  appSettings,
  cloudConnections,
  downloads,
  emailLogs,
  episodes,
  liveChannels,
  payments,
  plans,
  supportTickets,
  titles,
  users,
  watchHistory,
  watchlist,
  webhookEvents,
} from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seed.ts';
import { isAuthorizedSuperAdmin } from './src/lib/admin-allowlist.ts';
import { requireAuth, requireSuperAdmin, type AuthRequest } from './src/middleware/auth.ts';

dotenv.config();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

// Preserve raw request body ONLY for webhook signature verification
interface RawBodyRequest extends express.Request {
  rawBody?: string;
}

app.use(
  express.json({
    limit: '2mb',
    verify: (req: RawBodyRequest, _res, buf) => {
      if (req.originalUrl && req.originalUrl.startsWith('/api/webhooks/razorpay')) {
        req.rawBody = buf.toString('utf8');
      }
    },
  }),
);

// Basic security headers suitable for iframe embedding
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Lightweight in-memory rate limiter for write routes
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    next();
  };
}

function getRazorpayConfig() {
  const keyId = (process.env['RAZORPAY_KEY_ID'] || '').trim();
  const keySecret = (process.env['RAZORPAY_KEY_SECRET'] || '').trim();
  const webhookSecret = (process.env['RAZORPAY_WEBHOOK_SECRET'] || '').trim();
  const envMode = (process.env['RAZORPAY_MODE'] || '').trim().toLowerCase();
  const configured = Boolean(keyId && keySecret);
  let mode: 'test' | 'live' | 'unconfigured' = 'unconfigured';
  if (configured) {
    if (envMode === 'live' || keyId.startsWith('rzp_live_')) mode = 'live';
    else mode = 'test';
  }
  return { keyId, keySecret, webhookSecret, configured, mode };
}

function razorpayAuthHeader(keyId: string, keySecret: string): string {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
}

function safeTimingEqualHex(expectedHex: string, receivedHex: string): boolean {
  try {
    const a = Buffer.from(expectedHex, 'hex');
    const b = Buffer.from(receivedHex, 'hex');
    if (a.length === 0 || a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function safeParseJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function safeUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:' || u.protocol === 'http:') return trimmed;
    return '';
  } catch {
    return '';
  }
}

function serializeTitle(t: typeof titles.$inferSelect, includePrivate = false) {
  const base = {
    id: t.id,
    slug: t.slug,
    title: t.title,
    type: t.type,
    description: t.description,
    posterUrl: t.posterUrl,
    backdropUrl: t.backdropUrl,
    trailerUrl: t.hasDistributionRights ? t.trailerUrl : '',
    genre: t.genre,
    releaseYear: t.releaseYear,
    language: t.language,
    duration: t.duration,
    quality: t.quality,
    accessTier: t.accessTier,
    sectionTags: safeParseJsonArray(t.sectionTags),
    castCrew: t.castCrew,
    rating: t.rating,
    hasDistributionRights: t.hasDistributionRights,
    isFeatured: t.isFeatured,
    isVisible: t.isVisible,
    paletteKey: t.paletteKey,
    viewCount: t.viewCount,
    downloadCount: t.downloadCount,
  };
  if (includePrivate) {
    return {
      ...base,
      streamUrl: t.streamUrl,
      trailerUrl: t.trailerUrl,
      licenseNotes: t.licenseNotes,
    };
  }
  return base;
}

async function getSettingsMap(): Promise<Map<string, string>> {
  const rows = await db.select().from(appSettings);
  const map = new Map<string, string>();
  for (const r of rows) {
    map.set(r.key, r.value);
  }
  return map;
}

async function upsertUserFromToken(decoded: NonNullable<AuthRequest['user']>) {
  const email = (decoded.email || '').trim().toLowerCase();
  const isAdmin = isAuthorizedSuperAdmin(email, decoded.email_verified);
  const role = isAdmin ? 'super_admin' : 'customer';

  const result = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email,
      displayName: decoded.name || email.split('@')[0] || 'Viewer',
      photoUrl: decoded.picture || '',
      role,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email,
        role,
        photoUrl: decoded.picture || sql`${users.photoUrl}`,
        updatedAt: new Date(),
      },
    })
    .returning();

  return result[0];
}

async function logAdminAction(params: {
  adminEmail: string;
  action: string;
  targetType: string;
  targetId?: string;
  transactionId?: string;
  previousStatus?: string;
  newStatus?: string;
  actionReason?: string;
  details?: string;
}) {
  await db.insert(adminAuditLogs).values({
    adminEmail: params.adminEmail,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId || '',
    transactionId: params.transactionId || '',
    previousStatus: params.previousStatus || '',
    newStatus: params.newStatus || '',
    actionReason: params.actionReason || '',
    details: params.details || '',
  });
}

async function queueEmailLog(recipientEmail: string, templateType: string, subject: string) {
  const status = process.env['RESEND_API_KEY'] ? 'provider_configured' : 'logged_only';
  await db.insert(emailLogs).values({
    recipientEmail,
    templateType,
    subject,
    status,
  });
}

function getPlanPriceForCycle(plan: typeof plans.$inferSelect, cycle: string): number {
  let base = 0;
  if (cycle === 'monthly') base = plan.monthlyPrice;
  else if (cycle === 'quarterly') base = plan.quarterlyPrice;
  else if (cycle === 'half_yearly') base = plan.halfYearlyPrice;
  else if (cycle === 'yearly') base = plan.yearlyPrice;
  if (base <= 0) return 0;
  if (plan.discountPercent > 0 && plan.discountPercent < 100) {
    return Math.max(1, Math.round(base * (1 - plan.discountPercent / 100)));
  }
  return base;
}

function addCalendarMonths(startDate: Date, cycle: string): Date {
  const months =
    cycle === 'quarterly' ? 3 : cycle === 'half_yearly' ? 6 : cycle === 'yearly' ? 12 : 1;
  const target = new Date(startDate.getTime());
  const originalDay = target.getDate();
  target.setDate(1);
  target.setMonth(target.getMonth() + months);
  const lastDayOfTargetMonth = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(originalDay, lastDayOfTargetMonth));
  return target;
}

// Atomically activate subscription once payment is server-verified (prevents duplicate activation)
async function activateVerifiedPayment(params: {
  paymentRow: typeof payments.$inferSelect;
  razorpayPaymentId?: string;
  verifiedBy: string;
  reason: string;
}) {
  const { paymentRow, razorpayPaymentId, verifiedBy, reason } = params;
  if (paymentRow.status === 'approved') {
    return { alreadyApproved: true, startedAt: null as Date | null, expiresAt: null as Date | null };
  }

  const startedAt = new Date();
  const expiresAt = addCalendarMonths(startedAt, paymentRow.billingCycle);
  const [userBefore] = await db.select().from(users).where(eq(users.uid, paymentRow.userUid));

  await db.transaction(async (tx) => {
    const updated = await tx
      .update(payments)
      .set({
        status: 'approved',
        razorpayPaymentId: razorpayPaymentId || paymentRow.razorpayPaymentId,
        verifiedBy,
        verifiedAt: startedAt,
        adminNotes: reason,
        failureReason: '',
      })
      .where(and(eq(payments.id, paymentRow.id), sql`${payments.status} != 'approved'`))
      .returning();

    if (updated.length > 0) {
      await tx
        .update(users)
        .set({
          activePlanId: paymentRow.planId,
          subscriptionStatus: 'active',
          subscriptionStartAt: startedAt,
          subscriptionExpiresAt: expiresAt,
          updatedAt: startedAt,
        })
        .where(eq(users.uid, paymentRow.userUid));
    }
  });

  await logAdminAction({
    adminEmail: verifiedBy,
    action: 'PAYMENT_VERIFIED_ACTIVE',
    targetType: 'payment',
    targetId: String(paymentRow.id),
    transactionId: razorpayPaymentId || paymentRow.utrNumber || paymentRow.razorpayOrderId || '',
    previousStatus: paymentRow.status,
    newStatus: 'approved',
    actionReason: reason,
    details: `User ${paymentRow.userEmail} (${userBefore?.subscriptionStatus || 'free'} -> active) · ₹${paymentRow.amountInr}`,
  });

  await queueEmailLog(
    paymentRow.userEmail,
    'payment_successful',
    `Payment verified! Your IONE MAX subscription is active until ${expiresAt.toISOString().slice(0, 10)} (₹${paymentRow.amountInr})`,
  );

  return { alreadyApproved: false, startedAt, expiresAt };
}

// ==========================================
// PUBLIC ROUTES (NO LOGIN REQUIRED)
// ==========================================

app.get('/api/public/bootstrap', async (_req, res) => {
  try {
    await ensureSeeded();
    const rzp = getRazorpayConfig();
    const [settingsMap, planRows, titleRows, liveRows] = await Promise.all([
      getSettingsMap(),
      db.select().from(plans).where(eq(plans.isActive, true)).orderBy(asc(plans.sortOrder)),
      db.select().from(titles).where(eq(titles.isVisible, true)).orderBy(desc(titles.isFeatured), desc(titles.createdAt)),
      db.select().from(liveChannels).where(eq(liveChannels.isActive, true)).orderBy(asc(liveChannels.id)),
    ]);

    res.json({
      settings: {
        introAnimationEnabled: settingsMap.get('intro_animation_enabled') !== 'false',
        introVideoUrl: safeUrl(settingsMap.get('intro_video_url') || ''),
        defaultTheme: settingsMap.get('default_theme') === 'dark' ? 'dark' : 'light',
        accentColor: /^#[0-9a-fA-F]{6}$/.test(settingsMap.get('accent_color') || '')
          ? (settingsMap.get('accent_color') as string)
          : '#4f46e5',
        logoUrl: safeUrl(settingsMap.get('logo_url') || ''),
        heroBannerUrl: safeUrl(settingsMap.get('hero_banner_url') || ''),
        siteTagline: settingsMap.get('site_tagline') || 'Entertainment Without Limits.',
        supportEmail: settingsMap.get('support_email') || 'ionesupport.team@gmail.com',
        maintenanceMode: settingsMap.get('maintenance_mode') === 'true',
        storageProvider: settingsMap.get('storage_provider') || 'Cloudflare R2 (S3-Compatible)',
        legalUpdatedAt: settingsMap.get('legal_updated_at') || 'December 2026',
        razorpayConfigured: rzp.configured,
        razorpayMode: rzp.mode,
      },
      plans: planRows,
      titles: titleRows.map((t) => serializeTitle(t, false)),
      liveChannels: liveRows.map((c) => ({
        ...c,
        streamUrl: c.hasRights && c.status === 'LIVE' ? c.streamUrl : '',
      })),
    });
  } catch (err) {
    console.error('Bootstrap error:', err);
    res.status(500).json({ error: 'Unable to load catalog right now. Please try again.' });
  }
});

app.get('/api/public/titles/:id', async (req, res) => {
  try {
    await ensureSeeded();
    const idParam = Number(req.params.id);
    if (!Number.isInteger(idParam) || idParam <= 0) {
      res.status(400).json({ error: 'Invalid title identifier.' });
      return;
    }
    const [row] = await db
      .select()
      .from(titles)
      .where(and(eq(titles.id, idParam), eq(titles.isVisible, true)));
    if (!row) {
      res.status(404).json({ error: 'Title not found.' });
      return;
    }
    const epRows =
      row.type === 'series'
        ? await db
            .select()
            .from(episodes)
            .where(eq(episodes.titleId, row.id))
            .orderBy(asc(episodes.seasonNumber), asc(episodes.episodeNumber))
        : [];
    res.json({
      title: serializeTitle(row, false),
      episodes: epRows.map((e) => ({
        id: e.id,
        titleId: e.titleId,
        seasonNumber: e.seasonNumber,
        episodeNumber: e.episodeNumber,
        name: e.name,
        description: e.description,
        duration: e.duration,
        accessTier: e.accessTier,
      })),
    });
  } catch (err) {
    console.error('Title detail error:', err);
    res.status(500).json({ error: 'Unable to load title details.' });
  }
});

app.get('/api/public/search', async (req, res) => {
  try {
    await ensureSeeded();
    const q = String(req.query.q || '').trim();
    const typeFilter = String(req.query.type || '').trim();
    const pattern = `%${q}%`;

    const rows = await db
      .select()
      .from(titles)
      .where(
        and(
          eq(titles.isVisible, true),
          typeFilter === 'movie' || typeFilter === 'series' ? eq(titles.type, typeFilter) : undefined,
          q
            ? or(
                ilike(titles.title, pattern),
                ilike(titles.genre, pattern),
                ilike(titles.language, pattern),
                ilike(titles.castCrew, pattern),
              )
            : undefined,
        ),
      )
      .orderBy(desc(titles.viewCount), desc(titles.releaseYear))
      .limit(40);

    res.json({ titles: rows.map((t) => serializeTitle(t, false)) });
  } catch (err) {
    console.error('Search error:', err);
    res.status(500).json({ error: 'Search failed. Please try again.' });
  }
});

// ==========================================
// RAZORPAY WEBHOOK (RAW BODY HMAC VERIFIED)
// ==========================================

app.post('/api/webhooks/razorpay', async (req: RawBodyRequest, res) => {
  const { webhookSecret } = getRazorpayConfig();
  if (!webhookSecret) {
    res.status(503).json({ error: 'Webhook secret not configured.' });
    return;
  }

  const signature = String(req.headers['x-razorpay-signature'] || '');
  const rawBody = req.rawBody || '';
  if (!signature || !rawBody) {
    res.status(400).json({ error: 'Missing webhook signature or payload.' });
    return;
  }

  const expectedSignature = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');

  if (!safeTimingEqualHex(expectedSignature, signature)) {
    await logAdminAction({
      adminEmail: 'system:webhook',
      action: 'WEBHOOK_SIGNATURE_FAILED',
      targetType: 'webhook',
      actionReason: 'HMAC signature mismatch on incoming Razorpay webhook',
    });
    res.status(400).json({ error: 'Invalid webhook signature.' });
    return;
  }

  try {
    const event = JSON.parse(rawBody);
    const eventType = String(event?.event || '');
    const eventId = String(req.headers['x-razorpay-event-id'] || '') ||
      crypto.createHash('sha256').update(rawBody).digest('hex');
    const paymentEntity = event?.payload?.payment?.entity;
    const orderEntity = event?.payload?.order?.entity;
    const refundEntity = event?.payload?.refund?.entity;
    const orderId = String(paymentEntity?.order_id || orderEntity?.id || '');
    const paymentId = String(paymentEntity?.id || refundEntity?.payment_id || '');
    const payloadHash = crypto.createHash('sha256').update(rawBody).digest('hex');

    // Idempotency / duplicate webhook guard
    const inserted = await db
      .insert(webhookEvents)
      .values({
        eventId,
        eventType,
        orderId,
        paymentId,
        payloadHash,
        status: 'received',
      })
      .onConflictDoNothing({ target: webhookEvents.eventId })
      .returning();

    if (inserted.length === 0) {
      res.json({ ok: true, duplicate: true });
      return;
    }

    if ((eventType === 'payment.captured' || eventType === 'order.paid') && orderId) {
      const [row] = await db.select().from(payments).where(eq(payments.razorpayOrderId, orderId));
      if (row) {
        const expectedPaise = row.amountInr * 100;
        const paidPaise = Number(paymentEntity?.amount ?? orderEntity?.amount_paid ?? 0);
        const currency = String(paymentEntity?.currency || orderEntity?.currency || '');

        if (paidPaise === expectedPaise && currency === 'INR') {
          await activateVerifiedPayment({
            paymentRow: row,
            razorpayPaymentId: paymentId || undefined,
            verifiedBy: 'system:razorpay_webhook',
            reason: `Webhook ${eventType} verified`,
          });
        } else {
          await logAdminAction({
            adminEmail: 'system:razorpay_webhook',
            action: 'WEBHOOK_AMOUNT_MISMATCH',
            targetType: 'payment',
            targetId: String(row.id),
            transactionId: paymentId || orderId,
            actionReason: `Expected ${expectedPaise} INR paise, got ${paidPaise} ${currency}`,
          });
        }
      }
    } else if (eventType === 'payment.failed' && orderId) {
      const [row] = await db.select().from(payments).where(eq(payments.razorpayOrderId, orderId));
      if (row && row.status !== 'approved') {
        const reason = String(paymentEntity?.error_description || 'Payment failed at gateway.');
        await db
          .update(payments)
          .set({ status: 'failed', failureReason: reason, razorpayPaymentId: paymentId || row.razorpayPaymentId })
          .where(eq(payments.id, row.id));
        await logAdminAction({
          adminEmail: 'system:razorpay_webhook',
          action: 'PAYMENT_FAILED_WEBHOOK',
          targetType: 'payment',
          targetId: String(row.id),
          transactionId: paymentId || orderId,
          previousStatus: row.status,
          newStatus: 'failed',
          actionReason: reason,
        });
      }
    } else if (eventType === 'refund.processed' && paymentId) {
      const [row] = await db.select().from(payments).where(eq(payments.razorpayPaymentId, paymentId));
      if (row) {
        const refundAmt = Math.round(Number(refundEntity?.amount || 0) / 100);
        await db.transaction(async (tx) => {
          await tx
            .update(payments)
            .set({
              status: 'refunded',
              refundStatus: 'processed',
              razorpayRefundId: String(refundEntity?.id || row.razorpayRefundId),
              refundAmountInr: refundAmt || row.amountInr,
            })
            .where(eq(payments.id, row.id));
          await tx
            .update(users)
            .set({ subscriptionStatus: 'refunded', updatedAt: new Date() })
            .where(eq(users.uid, row.userUid));
          await tx
            .update(downloads)
            .set({ status: 'revoked' })
            .where(eq(downloads.userUid, row.userUid));
        });
        await logAdminAction({
          adminEmail: 'system:razorpay_webhook',
          action: 'REFUND_PROCESSED_WEBHOOK',
          targetType: 'payment',
          targetId: String(row.id),
          transactionId: String(refundEntity?.id || paymentId),
          previousStatus: row.status,
          newStatus: 'refunded',
          actionReason: 'Confirmed by Razorpay refund.processed webhook',
        });
      }
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('Webhook processing error:', err);
    res.status(500).json({ error: 'Webhook processing failed.' });
  }
});

// ==========================================
// AUTHENTICATED CUSTOMER ROUTES
// ==========================================

app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const userRow = await upsertUserFromToken(req.user!);
    const uid = req.user!.uid;
    const isAdmin = isAuthorizedSuperAdmin(req.user!.email, req.user!.email_verified);

    // Check expiration dynamically
    let effectiveSubStatus = userRow.subscriptionStatus;
    if (
      effectiveSubStatus === 'active' &&
      userRow.subscriptionExpiresAt &&
      userRow.subscriptionExpiresAt.getTime() < Date.now()
    ) {
      effectiveSubStatus = 'expired';
      await db
        .update(users)
        .set({ subscriptionStatus: 'expired', updatedAt: new Date() })
        .where(eq(users.uid, uid));
      await db
        .update(downloads)
        .set({ status: 'expired' })
        .where(and(eq(downloads.userUid, uid), eq(downloads.status, 'completed')));
      await queueEmailLog(
        userRow.email,
        'subscription_expired',
        'Your IONE MAX subscription has expired. Renew your plan to restore premium access.',
      );
    }

    const [activePlanRows, wlRows, whRows, dlRows, payRows, tktRows, cloudRows] = await Promise.all([
      userRow.activePlanId
        ? db.select().from(plans).where(eq(plans.id, userRow.activePlanId))
        : Promise.resolve([]),
      db.select({ titleId: watchlist.titleId }).from(watchlist).where(eq(watchlist.userUid, uid)),
      db.select().from(watchHistory).where(eq(watchHistory.userUid, uid)).orderBy(desc(watchHistory.updatedAt)).limit(20),
      db
        .select({
          id: downloads.id,
          userUid: downloads.userUid,
          titleId: downloads.titleId,
          titleName: titles.title,
          quality: downloads.quality,
          status: downloads.status,
          progress: downloads.progress,
          deviceName: downloads.deviceName,
          expiresAt: downloads.expiresAt,
          createdAt: downloads.createdAt,
        })
        .from(downloads)
        .leftJoin(titles, eq(downloads.titleId, titles.id))
        .where(eq(downloads.userUid, uid))
        .orderBy(desc(downloads.createdAt))
        .limit(50),
      db
        .select({
          id: payments.id,
          userUid: payments.userUid,
          userEmail: payments.userEmail,
          planId: payments.planId,
          planName: plans.name,
          billingCycle: payments.billingCycle,
          provider: payments.provider,
          currency: payments.currency,
          amountInr: payments.amountInr,
          utrNumber: payments.utrNumber,
          razorpayOrderId: payments.razorpayOrderId,
          razorpayPaymentId: payments.razorpayPaymentId,
          razorpayRefundId: payments.razorpayRefundId,
          refundStatus: payments.refundStatus,
          refundAmountInr: payments.refundAmountInr,
          refundReason: payments.refundReason,
          failureReason: payments.failureReason,
          receiptId: payments.receiptId,
          status: payments.status,
          adminNotes: payments.adminNotes,
          verifiedBy: payments.verifiedBy,
          verifiedAt: payments.verifiedAt,
          createdAt: payments.createdAt,
        })
        .from(payments)
        .leftJoin(plans, eq(payments.planId, plans.id))
        .where(eq(payments.userUid, uid))
        .orderBy(desc(payments.createdAt))
        .limit(30),
      db.select().from(supportTickets).where(eq(supportTickets.userUid, uid)).orderBy(desc(supportTickets.createdAt)).limit(30),
      db.select().from(cloudConnections).where(eq(cloudConnections.userUid, uid)).orderBy(desc(cloudConnections.connectedAt)),
    ]);

    res.json({
      user: {
        id: userRow.id,
        uid: userRow.uid,
        email: userRow.email,
        displayName: userRow.displayName,
        photoUrl: userRow.photoUrl,
        role: isAdmin ? 'super_admin' : 'customer',
        isAdmin,
        activePlanId: userRow.activePlanId,
        subscriptionStatus: effectiveSubStatus,
        subscriptionStartAt: userRow.subscriptionStartAt?.toISOString() ?? null,
        subscriptionExpiresAt: userRow.subscriptionExpiresAt?.toISOString() ?? null,
        promoEmailsEnabled: userRow.promoEmailsEnabled,
        preferredTheme:
          userRow.preferredTheme === 'dark' || userRow.preferredTheme === 'light'
            ? userRow.preferredTheme
            : '',
      },
      activePlan: activePlanRows[0] ?? null,
      watchlistIds: wlRows.map((w) => w.titleId),
      watchHistory: whRows.map((w) => ({
        ...w,
        updatedAt: w.updatedAt?.toISOString() ?? '',
      })),
      downloads: dlRows.map((d) => ({
        ...d,
        titleName: d.titleName ?? 'Title',
        expiresAt: d.expiresAt?.toISOString() ?? null,
        createdAt: d.createdAt?.toISOString() ?? '',
      })),
      payments: payRows.map((p) => ({
        ...p,
        planName: p.planName ?? 'Plan',
        verifiedAt: p.verifiedAt?.toISOString() ?? null,
        createdAt: p.createdAt?.toISOString() ?? '',
      })),
      tickets: tktRows.map((t) => ({
        ...t,
        createdAt: t.createdAt?.toISOString() ?? '',
        updatedAt: t.updatedAt?.toISOString() ?? '',
      })),
      cloudConnections: cloudRows.map((c) => ({
        ...c,
        connectedAt: c.connectedAt?.toISOString() ?? '',
      })),
    });
  } catch (err) {
    console.error('Failed to load profile:', err);
    res.status(500).json({ error: 'Unable to load your account right now.' });
  }
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      displayName: z.string().min(1).max(80).optional(),
      promoEmailsEnabled: z.boolean().optional(),
      preferredTheme: z.enum(['light', 'dark', '']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide valid profile details.' });
      return;
    }
    const updates: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
    if (parsed.data.displayName !== undefined) updates.displayName = parsed.data.displayName.trim();
    if (parsed.data.promoEmailsEnabled !== undefined) updates.promoEmailsEnabled = parsed.data.promoEmailsEnabled;
    if (parsed.data.preferredTheme !== undefined) updates.preferredTheme = parsed.data.preferredTheme;

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.uid, req.user!.uid))
      .returning();
    res.json({
      ok: true,
      displayName: updated?.displayName,
      promoEmailsEnabled: updated?.promoEmailsEnabled,
      preferredTheme: updated?.preferredTheme ?? '',
    });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Unable to update profile.' });
  }
});

app.delete('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    await db.transaction(async (tx) => {
      await tx.delete(watchlist).where(eq(watchlist.userUid, uid));
      await tx.delete(watchHistory).where(eq(watchHistory.userUid, uid));
      await tx.delete(downloads).where(eq(downloads.userUid, uid));
      await tx.delete(cloudConnections).where(eq(cloudConnections.userUid, uid));
      await tx.delete(users).where(eq(users.uid, uid));
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Account deletion error:', err);
    res.status(500).json({ error: 'Unable to delete account data right now.' });
  }
});

app.post('/api/watchlist/toggle', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = z.object({ titleId: z.number().int().positive() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid title.' });
      return;
    }
    const uid = req.user!.uid;
    const { titleId } = parsed.data;
    const existing = await db
      .select()
      .from(watchlist)
      .where(and(eq(watchlist.userUid, uid), eq(watchlist.titleId, titleId)));
    if (existing.length > 0) {
      await db.delete(watchlist).where(and(eq(watchlist.userUid, uid), eq(watchlist.titleId, titleId)));
      res.json({ saved: false });
      return;
    }
    await db.insert(watchlist).values({ userUid: uid, titleId }).onConflictDoNothing();
    res.json({ saved: true });
  } catch (err) {
    console.error('Watchlist toggle error:', err);
    res.status(500).json({ error: 'Unable to update My List.' });
  }
});

app.post('/api/watch-history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        titleId: z.number().int().positive(),
        progressSeconds: z.number().int().min(0),
        durationSeconds: z.number().int().positive(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid playback progress.' });
      return;
    }
    await db
      .insert(watchHistory)
      .values({
        userUid: req.user!.uid,
        titleId: parsed.data.titleId,
        progressSeconds: parsed.data.progressSeconds,
        durationSeconds: parsed.data.durationSeconds,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [watchHistory.userUid, watchHistory.titleId],
        set: {
          progressSeconds: parsed.data.progressSeconds,
          durationSeconds: parsed.data.durationSeconds,
          updatedAt: new Date(),
        },
      });
    res.json({ ok: true });
  } catch (err) {
    console.error('Watch history error:', err);
    res.status(500).json({ error: 'Unable to save playback position.' });
  }
});

app.get('/api/stream/:titleId', async (req: AuthRequest, res) => {
  try {
    const titleId = Number(req.params.titleId);
    if (!Number.isInteger(titleId) || titleId <= 0) {
      res.status(400).json({ error: 'Invalid title.' });
      return;
    }
    const [item] = await db
      .select()
      .from(titles)
      .where(and(eq(titles.id, titleId), eq(titles.isVisible, true)));
    if (!item) {
      res.status(404).json({ error: 'Title not found.' });
      return;
    }
    if (!item.hasDistributionRights || !item.streamUrl) {
      res.status(403).json({
        error: 'Streaming is unavailable for this title until distribution rights are activated.',
      });
      return;
    }

    if (item.accessTier === 'premium') {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Sign in required to stream premium content.' });
        return;
      }
      const { adminAuth } = await import('./src/lib/firebase-admin.ts');
      let decoded;
      try {
        decoded = await adminAuth.verifyIdToken(authHeader.slice('Bearer '.length).trim());
      } catch {
        res.status(401).json({ error: 'Please sign in again to stream premium content.' });
        return;
      }
      const isAdmin = isAuthorizedSuperAdmin(decoded.email, decoded.email_verified);
      const [u] = await db.select().from(users).where(eq(users.uid, decoded.uid));
      const hasActiveSub =
        u &&
        u.subscriptionStatus === 'active' &&
        (!u.subscriptionExpiresAt || u.subscriptionExpiresAt.getTime() > Date.now());
      if (!hasActiveSub && !isAdmin) {
        res.status(403).json({
          error: 'An active subscription plan is required to stream this premium title.',
          code: u?.subscriptionStatus === 'expired' ? 'SUBSCRIPTION_EXPIRED' : 'SUBSCRIPTION_REQUIRED',
        });
        return;
      }
    }

    await db
      .update(titles)
      .set({ viewCount: sql`${titles.viewCount} + 1` })
      .where(eq(titles.id, item.id));

    const expiresAt = Date.now() + 2 * 60 * 60 * 1000;
    const playbackToken = crypto.randomBytes(16).toString('hex');
    res.json({
      titleId: item.id,
      title: item.title,
      streamUrl: item.streamUrl,
      quality: item.quality,
      token: playbackToken,
      expiresAt,
      isHls: item.streamUrl.toLowerCase().includes('.m3u8'),
    });
  } catch (err) {
    console.error('Stream auth error:', err);
    res.status(500).json({ error: 'Playback authorization failed.' });
  }
});

app.post('/api/downloads', requireAuth, rateLimit(15, 60_000), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        titleId: z.number().int().positive(),
        quality: z.enum(['480p', '720p', '1080p', '4K']).default('720p'),
        deviceName: z.string().min(1).max(60).default('Web Browser'),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid download request.' });
      return;
    }

    const userRow = await upsertUserFromToken(req.user!);
    const isAdmin = isAuthorizedSuperAdmin(req.user!.email, req.user!.email_verified);
    const [item] = await db.select().from(titles).where(eq(titles.id, parsed.data.titleId));
    if (!item || !item.hasDistributionRights || !item.streamUrl) {
      res.status(403).json({ error: 'Downloads are not authorized for this title.' });
      return;
    }

    let maxDownloads = 1;
    if (userRow.activePlanId && userRow.subscriptionStatus === 'active') {
      const [plan] = await db.select().from(plans).where(eq(plans.id, userRow.activePlanId));
      if (plan) maxDownloads = plan.downloadLimit;
    } else if (isAdmin) {
      maxDownloads = 30;
    } else if (item.accessTier === 'premium') {
      res.status(403).json({ error: 'An active subscription plan is required to download premium titles.' });
      return;
    }

    const currentDownloads = await db
      .select()
      .from(downloads)
      .where(and(eq(downloads.userUid, req.user!.uid), eq(downloads.status, 'completed')));
    if (currentDownloads.length >= maxDownloads) {
      res.status(403).json({
        error: `Download limit reached (${maxDownloads} active download${maxDownloads === 1 ? '' : 's'}). Remove an existing download or upgrade your plan.`,
      });
      return;
    }

    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    const [created] = await db
      .insert(downloads)
      .values({
        userUid: req.user!.uid,
        titleId: item.id,
        quality: parsed.data.quality,
        status: 'completed',
        progress: 100,
        deviceName: parsed.data.deviceName,
        expiresAt,
      })
      .returning();

    await db
      .update(titles)
      .set({ downloadCount: sql`${titles.downloadCount} + 1` })
      .where(eq(titles.id, item.id));

    await queueEmailLog(userRow.email, 'download_completed', `Download ready: ${item.title}`);

    res.json({
      download: {
        ...created,
        titleName: item.title,
        expiresAt: created.expiresAt?.toISOString() ?? null,
        createdAt: created.createdAt?.toISOString() ?? '',
      },
      temporaryUrl: item.streamUrl,
    });
  } catch (err) {
    console.error('Download request error:', err);
    res.status(500).json({ error: 'Unable to authorize download right now.' });
  }
});

app.delete('/api/downloads/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid download ID.' });
      return;
    }
    await db
      .delete(downloads)
      .where(and(eq(downloads.id, id), eq(downloads.userUid, req.user!.uid)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete download error:', err);
    res.status(500).json({ error: 'Unable to remove download.' });
  }
});

// ==========================================
// RAZORPAY CHECKOUT & SERVER VERIFICATION
// ==========================================

app.post('/api/payments/razorpay/create-order', requireAuth, rateLimit(15, 60_000), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        planId: z.number().int().positive(),
        billingCycle: z.enum(['monthly', 'quarterly', 'half_yearly', 'yearly']),
        termsAccepted: z.literal(true, {
          message: 'Please acknowledge the payment and verification policies before purchasing.',
        }),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid checkout request.' });
      return;
    }

    const rzp = getRazorpayConfig();
    if (!rzp.configured) {
      res.status(503).json({
        error:
          'Razorpay keys are not configured yet. Set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET in your server environment to enable live or test checkout.',
        code: 'RAZORPAY_NOT_CONFIGURED',
      });
      return;
    }

    const userRow = await upsertUserFromToken(req.user!);
    const [plan] = await db
      .select()
      .from(plans)
      .where(and(eq(plans.id, parsed.data.planId), eq(plans.isActive, true)));
    if (!plan) {
      res.status(404).json({ error: 'Selected plan is unavailable.' });
      return;
    }

    const amountInr = getPlanPriceForCycle(plan, parsed.data.billingCycle);
    if (amountInr <= 0) {
      res.status(400).json({
        error: 'Pricing for this plan and duration has not been configured by Super Admin yet.',
      });
      return;
    }

    const amountPaise = amountInr * 100;
    const receiptId = `ionemax_${plan.slug}_${Date.now().toString(36)}`;

    const orderResp = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: razorpayAuthHeader(rzp.keyId, rzp.keySecret),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: receiptId,
        notes: {
          user_uid: userRow.uid,
          plan_id: String(plan.id),
          billing_cycle: parsed.data.billingCycle,
        },
      }),
    });

    const orderData = await orderResp.json();
    if (!orderResp.ok || !orderData?.id) {
      console.error('Razorpay order creation failed:', orderData);
      res.status(502).json({ error: 'Unable to create Razorpay order. Verify gateway credentials and try again.' });
      return;
    }

    await db.insert(payments).values({
      userUid: userRow.uid,
      userEmail: userRow.email,
      planId: plan.id,
      billingCycle: parsed.data.billingCycle,
      provider: 'razorpay',
      currency: 'INR',
      amountInr,
      razorpayOrderId: String(orderData.id),
      receiptId,
      termsAcceptedAt: new Date(),
      status: 'pending',
    });

    res.status(201).json({
      orderId: String(orderData.id),
      amountPaise,
      amountInr,
      currency: 'INR',
      keyId: rzp.keyId,
      mode: rzp.mode,
      planId: plan.id,
      planName: plan.name,
      billingCycle: parsed.data.billingCycle,
      customerEmail: userRow.email,
      customerName: userRow.displayName,
    });
  } catch (err) {
    console.error('Create Razorpay order error:', err);
    res.status(500).json({ error: 'Unable to start Razorpay checkout right now.' });
  }
});

app.post('/api/payments/razorpay/verify', requireAuth, rateLimit(20, 60_000), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        razorpay_order_id: z.string().min(4).max(100),
        razorpay_payment_id: z.string().min(4).max(100),
        razorpay_signature: z.string().min(10).max(200),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment verification payload.' });
      return;
    }

    const rzp = getRazorpayConfig();
    if (!rzp.configured) {
      res.status(503).json({ error: 'Razorpay verification credentials not configured.' });
      return;
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = parsed.data;
    const [paymentRow] = await db
      .select()
      .from(payments)
      .where(and(eq(payments.razorpayOrderId, razorpay_order_id), eq(payments.userUid, req.user!.uid)));

    if (!paymentRow) {
      await logAdminAction({
        adminEmail: req.user!.email || 'unknown',
        action: 'PAYMENT_VERIFY_ORDER_MISSING',
        targetType: 'payment',
        transactionId: razorpay_payment_id,
        actionReason: `Order ${razorpay_order_id} not owned by user or not found`,
      });
      res.status(404).json({ error: 'Payment order not found for this account.' });
      return;
    }

    if (paymentRow.status === 'approved') {
      res.json({ status: 'success', message: 'Subscription is already active for this payment.' });
      return;
    }

    // 1. Verify HMAC-SHA256 signature on backend using constant-time comparison
    const expectedSig = crypto
      .createHmac('sha256', rzp.keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (!safeTimingEqualHex(expectedSig, razorpay_signature)) {
      await db
        .update(payments)
        .set({ status: 'failed', failureReason: 'Signature verification failed.' })
        .where(eq(payments.id, paymentRow.id));
      await logAdminAction({
        adminEmail: req.user!.email || 'unknown',
        action: 'PAYMENT_SIGNATURE_FAILED',
        targetType: 'payment',
        targetId: String(paymentRow.id),
        transactionId: razorpay_payment_id,
        previousStatus: paymentRow.status,
        newStatus: 'failed',
        actionReason: 'Invalid Razorpay signature',
      });
      res.status(400).json({ error: 'Payment signature verification failed. Subscription was not activated.' });
      return;
    }

    // 2. Fetch authoritative payment record directly from Razorpay REST API
    const verifyResp = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpay_payment_id)}`,
      { headers: { Authorization: razorpayAuthHeader(rzp.keyId, rzp.keySecret) } },
    );
    const livePayment = await verifyResp.json();
    if (!verifyResp.ok) {
      res.status(502).json({ error: 'Unable to verify payment status with Razorpay right now.' });
      return;
    }

    const expectedPaise = paymentRow.amountInr * 100;
    if (
      String(livePayment.order_id) !== razorpay_order_id ||
      Number(livePayment.amount) !== expectedPaise ||
      String(livePayment.currency) !== 'INR'
    ) {
      await db
        .update(payments)
        .set({ status: 'failed', failureReason: 'Order ID, amount, or currency mismatch.' })
        .where(eq(payments.id, paymentRow.id));
      await logAdminAction({
        adminEmail: 'system:razorpay_verify',
        action: 'PAYMENT_MISMATCH_BLOCKED',
        targetType: 'payment',
        targetId: String(paymentRow.id),
        transactionId: razorpay_payment_id,
        previousStatus: paymentRow.status,
        newStatus: 'failed',
        actionReason: `Mismatch: expected ${expectedPaise} INR, got ${livePayment.amount} ${livePayment.currency}`,
      });
      res.status(400).json({ error: 'Payment verification mismatch detected.' });
      return;
    }

    if (livePayment.status !== 'captured') {
      await db
        .update(payments)
        .set({ razorpayPaymentId: razorpay_payment_id, status: 'pending' })
        .where(eq(payments.id, paymentRow.id));
      res.json({
        status: 'pending',
        message: 'Your payment is being verified. Please wait for capture confirmation.',
      });
      return;
    }

    // 3. Ensure payment ID hasn't already been used by another record
    const dupCheck = await db
      .select()
      .from(payments)
      .where(and(eq(payments.razorpayPaymentId, razorpay_payment_id), sql`${payments.id} != ${paymentRow.id}`));
    if (dupCheck.length > 0) {
      res.status(409).json({ error: 'This Razorpay payment ID has already been processed.' });
      return;
    }

    const activation = await activateVerifiedPayment({
      paymentRow,
      razorpayPaymentId: razorpay_payment_id,
      verifiedBy: 'system:razorpay_verify',
      reason: 'Signature and captured status verified via Razorpay API',
    });

    res.json({
      status: 'success',
      message: 'Payment successful! Your IONE MAX subscription is now active.',
      startedAt: activation.startedAt?.toISOString() ?? null,
      expiresAt: activation.expiresAt?.toISOString() ?? null,
    });
  } catch (err) {
    console.error('Razorpay verify error:', err);
    res.status(500).json({ error: 'Payment verification encountered an error. Please check your account status.' });
  }
});

// Backend reconciliation for delayed webhooks: checks Razorpay Orders API for user's pending orders
async function reconcilePendingRazorpayOrders(targetUid?: string) {
  const rzp = getRazorpayConfig();
  if (!rzp.configured) return { checked: 0, activated: 0 };

  const pendingRows = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.provider, 'razorpay'),
        eq(payments.status, 'pending'),
        targetUid ? eq(payments.userUid, targetUid) : undefined,
      ),
    )
    .limit(20);

  let activated = 0;
  for (const row of pendingRows) {
    if (!row.razorpayOrderId) continue;
    try {
      const resp = await fetch(
        `https://api.razorpay.com/v1/orders/${encodeURIComponent(row.razorpayOrderId)}/payments`,
        { headers: { Authorization: razorpayAuthHeader(rzp.keyId, rzp.keySecret) } },
      );
      if (!resp.ok) continue;
      const data = await resp.json();
      const items = Array.isArray(data?.items) ? data.items : [];
      const captured = items.find(
        (it: Record<string, unknown>) =>
          it.status === 'captured' &&
          Number(it.amount) === row.amountInr * 100 &&
          String(it.currency) === 'INR',
      );
      if (captured) {
        await activateVerifiedPayment({
          paymentRow: row,
          razorpayPaymentId: String(captured.id),
          verifiedBy: 'system:reconciliation',
          reason: 'Captured payment recovered via backend order reconciliation',
        });
        activated += 1;
      }
    } catch {
      // leave pending for next reconciliation pass
    }
  }
  return { checked: pendingRows.length, activated };
}

app.post('/api/payments/reconcile', requireAuth, rateLimit(10, 60_000), async (req: AuthRequest, res) => {
  try {
    const result = await reconcilePendingRazorpayOrders(req.user!.uid);
    res.json(result);
  } catch (err) {
    console.error('Customer reconcile error:', err);
    res.status(500).json({ error: 'Unable to reconcile pending payments right now.' });
  }
});

// ==========================================
// MANUAL UPI QR & UTR VERIFICATION
// ==========================================

app.post('/api/payments/create-qr', requireAuth, rateLimit(20, 60_000), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        planId: z.number().int().positive(),
        billingCycle: z.enum(['monthly', 'quarterly', 'half_yearly', 'yearly']),
        termsAccepted: z.literal(true, {
          message: 'Please acknowledge the payment and verification policies before continuing.',
        }),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please select a valid plan and duration.' });
      return;
    }

    const [plan] = await db
      .select()
      .from(plans)
      .where(and(eq(plans.id, parsed.data.planId), eq(plans.isActive, true)));
    if (!plan) {
      res.status(404).json({ error: 'Selected plan is unavailable.' });
      return;
    }

    const amountInr = getPlanPriceForCycle(plan, parsed.data.billingCycle);
    if (amountInr <= 0) {
      res.status(400).json({
        error: 'Pricing for this plan and duration has not been configured by the administrator yet.',
      });
      return;
    }

    const settingsMap = await getSettingsMap();
    const upiId = (settingsMap.get('upi_id') || '').trim();
    const payeeName = (settingsMap.get('upi_payee_name') || 'IONE MAX').trim();
    if (!upiId) {
      res.status(503).json({ error: 'Payment receiver is not configured yet.' });
      return;
    }

    const note = `IONE MAX ${plan.name} ${parsed.data.billingCycle}`;
    const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payeeName)}&am=${amountInr.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;
    const qrDataUrl = await QRCode.toDataURL(upiUri, {
      width: 300,
      margin: 2,
      color: { dark: '#050507', light: '#ffffff' },
    });

    res.json({
      planId: plan.id,
      planName: plan.name,
      billingCycle: parsed.data.billingCycle,
      amountInr,
      upiId,
      payeeName,
      qrDataUrl,
      upiUri,
    });
  } catch (err) {
    console.error('QR generation error:', err);
    res.status(500).json({ error: 'Unable to generate payment QR right now.' });
  }
});

app.post('/api/payments/submit-utr', requireAuth, rateLimit(10, 60_000), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        planId: z.number().int().positive(),
        billingCycle: z.enum(['monthly', 'quarterly', 'half_yearly', 'yearly']),
        utrNumber: z
          .string()
          .trim()
          .min(6, 'Enter a valid UTR / reference number (at least 6 characters).')
          .max(40)
          .regex(/^[A-Za-z0-9-]+$/, 'UTR can contain only letters, numbers, and hyphens.'),
        termsAccepted: z.literal(true, {
          message: 'Please acknowledge the payment and verification policies before submitting.',
        }),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid payment reference.' });
      return;
    }

    const userRow = await upsertUserFromToken(req.user!);
    const [plan] = await db
      .select()
      .from(plans)
      .where(and(eq(plans.id, parsed.data.planId), eq(plans.isActive, true)));
    if (!plan) {
      res.status(404).json({ error: 'Selected plan not found.' });
      return;
    }
    const amountInr = getPlanPriceForCycle(plan, parsed.data.billingCycle);
    if (amountInr <= 0) {
      res.status(400).json({ error: 'This plan price has not been configured yet.' });
      return;
    }

    const utrUpper = parsed.data.utrNumber.toUpperCase();
    const existing = await db.select().from(payments).where(eq(payments.utrNumber, utrUpper));
    if (existing.length > 0) {
      res.status(409).json({ error: 'This UTR reference has already been submitted and cannot be reused.' });
      return;
    }

    const receiptId = `upi_${plan.slug}_${Date.now().toString(36)}`;
    const [created] = await db
      .insert(payments)
      .values({
        userUid: req.user!.uid,
        userEmail: userRow.email,
        planId: plan.id,
        billingCycle: parsed.data.billingCycle,
        provider: 'upi_manual',
        currency: 'INR',
        amountInr,
        utrNumber: utrUpper,
        receiptId,
        termsAcceptedAt: new Date(),
        status: 'pending',
      })
      .returning();

    await queueEmailLog(
      userRow.email,
      'payment_pending',
      `Payment verification received (${plan.name} · ₹${amountInr} · UTR ${utrUpper})`,
    );

    res.status(201).json({
      payment: {
        ...created,
        planName: plan.name,
        verifiedAt: null,
        createdAt: created.createdAt?.toISOString() ?? '',
      },
    });
  } catch (err) {
    console.error('UTR submission error:', err);
    res.status(500).json({ error: 'Unable to submit payment reference right now.' });
  }
});

// ==========================================
// SUPPORT & PERSONAL CLOUD
// ==========================================

app.post('/api/support/tickets', requireAuth, rateLimit(10, 60_000), async (req: AuthRequest, res) => {
  try {
    const parsed = z.object({
      subject: z.string().trim().min(3).max(120),
      category: z.enum(['General', 'Playback', 'Subscription', 'Payment', 'Downloads', 'Cloud Storage', 'Copyright']),
      message: z.string().trim().min(10).max(2000),
    });
    const result = parsed.safeParse(req.body);
    if (!result.success) {
      res.status(400).json({ error: 'Please include a clear subject and message (at least 10 characters).' });
      return;
    }
    const userRow = await upsertUserFromToken(req.user!);
    const [ticket] = await db
      .insert(supportTickets)
      .values({
        userUid: req.user!.uid,
        userEmail: userRow.email,
        subject: result.data.subject,
        category: result.data.category,
        message: result.data.message,
        status: 'open',
      })
      .returning();

    await queueEmailLog(
      'ionesupport.team@gmail.com',
      'support_ticket_new',
      `[Ticket #${ticket.id}] ${ticket.subject}`,
    );

    res.status(201).json({
      ticket: {
        ...ticket,
        createdAt: ticket.createdAt?.toISOString() ?? '',
        updatedAt: ticket.updatedAt?.toISOString() ?? '',
      },
    });
  } catch (err) {
    console.error('Support ticket error:', err);
    res.status(500).json({ error: 'Unable to submit support ticket.' });
  }
});

app.post('/api/cloud/connect', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userRow = await upsertUserFromToken(req.user!);
    const existing = await db
      .select()
      .from(cloudConnections)
      .where(and(eq(cloudConnections.userUid, req.user!.uid), eq(cloudConnections.provider, 'google_drive')));
    if (existing.length > 0) {
      res.json({
        connection: {
          ...existing[0],
          connectedAt: existing[0].connectedAt?.toISOString() ?? '',
        },
      });
      return;
    }
    const [conn] = await db
      .insert(cloudConnections)
      .values({
        userUid: req.user!.uid,
        provider: 'google_drive',
        accountEmail: userRow.email,
        status: 'pending_drive_scope',
        quotaInfo: 'Drive permission scope not yet authorized in this deployment',
      })
      .returning();
    res.status(201).json({
      connection: {
        ...conn,
        connectedAt: conn.connectedAt?.toISOString() ?? '',
      },
    });
  } catch (err) {
    console.error('Cloud connect error:', err);
    res.status(500).json({ error: 'Unable to save cloud connection.' });
  }
});

app.delete('/api/cloud/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid connection ID.' });
      return;
    }
    await db
      .delete(cloudConnections)
      .where(and(eq(cloudConnections.id, id), eq(cloudConnections.userUid, req.user!.uid)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Cloud disconnect error:', err);
    res.status(500).json({ error: 'Unable to disconnect storage.' });
  }
});

// ==========================================
// SUPER ADMIN ROUTES (STRICTLY ALLOWLISTED)
// ==========================================

app.get('/api/admin/overview', requireAuth, requireSuperAdmin, async (_req, res) => {
  try {
    const [
      allUsers,
      allTitles,
      allPayments,
      allDownloads,
      allLive,
      allTickets,
      allCloud,
      auditRows,
      emailRows,
    ] = await Promise.all([
      db.select().from(users),
      db.select().from(titles),
      db.select().from(payments).orderBy(desc(payments.createdAt)),
      db.select().from(downloads),
      db.select().from(liveChannels),
      db.select().from(supportTickets),
      db.select().from(cloudConnections),
      db.select().from(adminAuditLogs).orderBy(desc(adminAuditLogs.createdAt)).limit(50),
      db.select().from(emailLogs).orderBy(desc(emailLogs.createdAt)).limit(40),
    ]);

    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    const approvedPayments = allPayments.filter((p) => p.status === 'approved');
    const revenueTotal = approvedPayments.reduce((acc, p) => acc + p.amountInr, 0);
    const revenueToday = approvedPayments
      .filter((p) => (p.verifiedAt || p.createdAt) && new Date(p.verifiedAt || p.createdAt!).getTime() >= startOfDay)
      .reduce((acc, p) => acc + p.amountInr, 0);
    const revenueMonthly = approvedPayments
      .filter((p) => (p.verifiedAt || p.createdAt) && new Date(p.verifiedAt || p.createdAt!).getTime() >= startOfMonth)
      .reduce((acc, p) => acc + p.amountInr, 0);

    const premiumUsers = allUsers.filter((u) => u.subscriptionStatus === 'active').length;
    const freeUsers = allUsers.length - premiumUsers;
    const pendingPayments = allPayments.filter((p) => p.status === 'pending').length;
    const failedPayments = allPayments.filter((p) => p.status === 'failed' || p.status === 'rejected').length;
    const refundedPayments = allPayments.filter((p) => p.status === 'refunded').length;
    const totalViews = allTitles.reduce((acc, t) => acc + t.viewCount, 0);
    const liveViewers = allLive.filter((l) => l.status === 'LIVE').reduce((acc, l) => acc + l.viewerCount, 0);
    const openTickets = allTickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length;

    const topWatched = [...allTitles]
      .sort((a, b) => b.viewCount - a.viewCount)
      .slice(0, 6)
      .map((t) => ({ id: t.id, title: t.title, type: t.type, viewCount: t.viewCount, downloadCount: t.downloadCount }));

    const rzp = getRazorpayConfig();

    res.json({
      metrics: {
        totalCustomers: allUsers.length,
        activeCustomers: allUsers.length,
        freeUsers,
        premiumUsers,
        totalSubscriptions: premiumUsers,
        revenueInr: revenueTotal,
        revenueTodayInr: revenueToday,
        revenueMonthlyInr: revenueMonthly,
        successfulPayments: approvedPayments.length,
        pendingPayments,
        failedPayments,
        refundedPayments,
        totalTitles: allTitles.length,
        totalViews,
        totalDownloads: allDownloads.length,
        liveViewers,
        openTickets,
        cloudConnections: allCloud.length,
        razorpayConfigured: rzp.configured,
        razorpayMode: rzp.mode,
      },
      topWatched,
      auditLogs: auditRows,
      emailLogs: emailRows,
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Unable to load admin overview.' });
  }
});

app.get('/api/admin/titles', requireAuth, requireSuperAdmin, async (_req, res) => {
  const rows = await db.select().from(titles).orderBy(desc(titles.isFeatured), desc(titles.createdAt));
  const epRows = await db.select().from(episodes).orderBy(asc(episodes.titleId), asc(episodes.seasonNumber), asc(episodes.episodeNumber));
  res.json({
    titles: rows.map((t) => serializeTitle(t, true)),
    episodes: epRows,
  });
});

app.post('/api/admin/titles', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      title: z.string().min(1).max(160),
      type: z.enum(['movie', 'series']),
      description: z.string().min(1).max(2000),
      posterUrl: z.string().max(500).default(''),
      backdropUrl: z.string().max(500).default(''),
      trailerUrl: z.string().max(500).default(''),
      streamUrl: z.string().max(500).default(''),
      genre: z.string().min(1).max(60),
      releaseYear: z.number().int().min(1900).max(2100),
      language: z.string().min(1).max(80),
      duration: z.string().min(1).max(40),
      quality: z.string().min(1).max(30),
      accessTier: z.enum(['free', 'premium']),
      sectionTags: z.array(z.string()).default([]),
      castCrew: z.string().max(500).default(''),
      rating: z.string().max(20).default('New'),
      hasDistributionRights: z.boolean().default(false),
      licenseNotes: z.string().max(500).default(''),
      isFeatured: z.boolean().default(false),
      isVisible: z.boolean().default(true),
      paletteKey: z.string().max(20).default('indigo'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid title payload.' });
      return;
    }

    const slugBase = parsed.data.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const slug = `${slugBase}-${Date.now().toString(36)}`;

    if (parsed.data.isFeatured) {
      await db.update(titles).set({ isFeatured: false });
    }

    const [created] = await db
      .insert(titles)
      .values({
        ...parsed.data,
        slug,
        posterUrl: safeUrl(parsed.data.posterUrl),
        backdropUrl: safeUrl(parsed.data.backdropUrl),
        trailerUrl: safeUrl(parsed.data.trailerUrl),
        streamUrl: safeUrl(parsed.data.streamUrl),
        sectionTags: JSON.stringify(parsed.data.sectionTags),
      })
      .returning();

    await logAdminAction({
      adminEmail: req.user!.email || '',
      action: 'CREATE_TITLE',
      targetType: 'title',
      targetId: String(created.id),
      details: `${created.title} (${created.type})`,
    });
    res.status(201).json({ title: serializeTitle(created, true) });
  } catch (err) {
    console.error('Admin create title error:', err);
    res.status(500).json({ error: 'Unable to create title.' });
  }
});

app.patch('/api/admin/titles/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid title ID.' });
      return;
    }
    const schema = z.object({
      title: z.string().min(1).max(160).optional(),
      description: z.string().min(1).max(2000).optional(),
      posterUrl: z.string().max(500).optional(),
      backdropUrl: z.string().max(500).optional(),
      trailerUrl: z.string().max(500).optional(),
      streamUrl: z.string().max(500).optional(),
      genre: z.string().max(60).optional(),
      accessTier: z.enum(['free', 'premium']).optional(),
      hasDistributionRights: z.boolean().optional(),
      licenseNotes: z.string().max(500).optional(),
      isFeatured: z.boolean().optional(),
      isVisible: z.boolean().optional(),
      sectionTags: z.array(z.string()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update fields.' });
      return;
    }

    if (parsed.data.isFeatured) {
      await db.update(titles).set({ isFeatured: false });
    }

    const updates: Partial<typeof titles.$inferInsert> = { updatedAt: new Date() };
    if (parsed.data.title !== undefined) updates.title = parsed.data.title;
    if (parsed.data.description !== undefined) updates.description = parsed.data.description;
    if (parsed.data.posterUrl !== undefined) updates.posterUrl = safeUrl(parsed.data.posterUrl);
    if (parsed.data.backdropUrl !== undefined) updates.backdropUrl = safeUrl(parsed.data.backdropUrl);
    if (parsed.data.trailerUrl !== undefined) updates.trailerUrl = safeUrl(parsed.data.trailerUrl);
    if (parsed.data.streamUrl !== undefined) updates.streamUrl = safeUrl(parsed.data.streamUrl);
    if (parsed.data.genre !== undefined) updates.genre = parsed.data.genre;
    if (parsed.data.accessTier !== undefined) updates.accessTier = parsed.data.accessTier;
    if (parsed.data.hasDistributionRights !== undefined) updates.hasDistributionRights = parsed.data.hasDistributionRights;
    if (parsed.data.licenseNotes !== undefined) updates.licenseNotes = parsed.data.licenseNotes;
    if (parsed.data.isFeatured !== undefined) updates.isFeatured = parsed.data.isFeatured;
    if (parsed.data.isVisible !== undefined) updates.isVisible = parsed.data.isVisible;
    if (parsed.data.sectionTags !== undefined) updates.sectionTags = JSON.stringify(parsed.data.sectionTags);

    const [updated] = await db.update(titles).set(updates).where(eq(titles.id, id)).returning();
    if (!updated) {
      res.status(404).json({ error: 'Title not found.' });
      return;
    }
    await logAdminAction({
      adminEmail: req.user!.email || '',
      action: 'UPDATE_TITLE',
      targetType: 'title',
      targetId: String(id),
      details: updated.title,
    });
    res.json({ title: serializeTitle(updated, true) });
  } catch (err) {
    console.error('Admin update title error:', err);
    res.status(500).json({ error: 'Unable to update title.' });
  }
});

app.delete('/api/admin/titles/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid title ID.' });
    return;
  }
  await db.delete(titles).where(eq(titles.id, id));
  await logAdminAction({
    adminEmail: req.user!.email || '',
    action: 'DELETE_TITLE',
    targetType: 'title',
    targetId: String(id),
    details: 'Removed from catalog',
  });
  res.json({ ok: true });
});

app.post('/api/admin/episodes', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  const schema = z.object({
    titleId: z.number().int().positive(),
    seasonNumber: z.number().int().positive().default(1),
    episodeNumber: z.number().int().positive(),
    name: z.string().min(1).max(160),
    description: z.string().max(1000).default(''),
    duration: z.string().max(30).default('45m'),
    streamUrl: z.string().max(500).default(''),
    accessTier: z.enum(['free', 'premium']).default('premium'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid episode data.' });
    return;
  }
  const [created] = await db
    .insert(episodes)
    .values({ ...parsed.data, streamUrl: safeUrl(parsed.data.streamUrl) })
    .returning();
  await logAdminAction({
    adminEmail: req.user!.email || '',
    action: 'CREATE_EPISODE',
    targetType: 'episode',
    targetId: String(created.id),
    details: created.name,
  });
  res.status(201).json({ episode: created });
});

app.delete('/api/admin/episodes/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid episode ID.' });
    return;
  }
  await db.delete(episodes).where(eq(episodes.id, id));
  await logAdminAction({
    adminEmail: req.user!.email || '',
    action: 'DELETE_EPISODE',
    targetType: 'episode',
    targetId: String(id),
  });
  res.json({ ok: true });
});

app.get('/api/admin/live', requireAuth, requireSuperAdmin, async (_req, res) => {
  const rows = await db.select().from(liveChannels).orderBy(asc(liveChannels.id));
  res.json({ liveChannels: rows });
});

app.post('/api/admin/live', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().min(1).max(120),
    description: z.string().max(500).default(''),
    category: z.string().max(60).default('Premiere'),
    scheduleTime: z.string().max(80).default(''),
    status: z.enum(['LIVE', 'UPCOMING', 'ENDED']).default('UPCOMING'),
    streamUrl: z.string().max(500).default(''),
    thumbnailUrl: z.string().max(500).default(''),
    hasRights: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid live channel payload.' });
    return;
  }
  const [created] = await db
    .insert(liveChannels)
    .values({
      ...parsed.data,
      streamUrl: safeUrl(parsed.data.streamUrl),
      thumbnailUrl: safeUrl(parsed.data.thumbnailUrl),
    })
    .returning();
  await logAdminAction({
    adminEmail: req.user!.email || '',
    action: 'CREATE_LIVE',
    targetType: 'live_channel',
    targetId: String(created.id),
    details: created.name,
  });
  res.status(201).json({ channel: created });
});

app.patch('/api/admin/live/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid channel ID.' });
    return;
  }
  const schema = z.object({
    status: z.enum(['LIVE', 'UPCOMING', 'ENDED']).optional(),
    streamUrl: z.string().max(500).optional(),
    scheduleTime: z.string().max(80).optional(),
    hasRights: z.boolean().optional(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid live channel update.' });
    return;
  }
  const updates: Partial<typeof liveChannels.$inferInsert> = {};
  if (parsed.data.status !== undefined) updates.status = parsed.data.status;
  if (parsed.data.streamUrl !== undefined) updates.streamUrl = safeUrl(parsed.data.streamUrl);
  if (parsed.data.scheduleTime !== undefined) updates.scheduleTime = parsed.data.scheduleTime;
  if (parsed.data.hasRights !== undefined) updates.hasRights = parsed.data.hasRights;
  if (parsed.data.isActive !== undefined) updates.isActive = parsed.data.isActive;

  const [updated] = await db.update(liveChannels).set(updates).where(eq(liveChannels.id, id)).returning();
  await logAdminAction({
    adminEmail: req.user!.email || '',
    action: 'UPDATE_LIVE',
    targetType: 'live_channel',
    targetId: String(id),
    details: updated?.name || '',
  });
  res.json({ channel: updated });
});

app.delete('/api/admin/live/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  await db.delete(liveChannels).where(eq(liveChannels.id, id));
  await logAdminAction({
    adminEmail: req.user!.email || '',
    action: 'DELETE_LIVE',
    targetType: 'live_channel',
    targetId: String(id),
  });
  res.json({ ok: true });
});

app.get('/api/admin/plans', requireAuth, requireSuperAdmin, async (_req, res) => {
  const rows = await db.select().from(plans).orderBy(asc(plans.sortOrder));
  res.json({ plans: rows });
});

app.patch('/api/admin/plans/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid plan ID.' });
    return;
  }
  const schema = z.object({
    name: z.string().min(1).max(40).optional(),
    tagline: z.string().max(120).optional(),
    monthlyPrice: z.number().int().min(0).max(100000).optional(),
    quarterlyPrice: z.number().int().min(0).max(300000).optional(),
    halfYearlyPrice: z.number().int().min(0).max(500000).optional(),
    yearlyPrice: z.number().int().min(0).max(1000000).optional(),
    discountPercent: z.number().int().min(0).max(90).optional(),
    devices: z.number().int().min(1).max(20).optional(),
    profiles: z.number().int().min(1).max(20).optional(),
    maxSimultaneousStreams: z.number().int().min(1).max(20).optional(),
    videoQuality: z.enum(['480p', '720p', '1080p', '4K']).optional(),
    downloadLimit: z.number().int().min(0).max(100).optional(),
    storageQuotaGb: z.number().int().min(0).max(2000).optional(),
    premiumAccess: z.enum(['limited', 'full']).optional(),
    offlineViewing: z.boolean().optional(),
    autoRenewalDefault: z.boolean().optional(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid plan settings.' });
    return;
  }
  const [updated] = await db
    .update(plans)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(plans.id, id))
    .returning();
  await logAdminAction({
    adminEmail: req.user!.email || '',
    action: 'UPDATE_PLAN',
    targetType: 'plan',
    targetId: String(id),
    details: updated?.name || '',
  });
  res.json({ plan: updated });
});

app.get('/api/admin/payments', requireAuth, requireSuperAdmin, async (_req, res) => {
  const rows = await db
    .select({
      id: payments.id,
      userUid: payments.userUid,
      userEmail: payments.userEmail,
      planId: payments.planId,
      planName: plans.name,
      billingCycle: payments.billingCycle,
      provider: payments.provider,
      currency: payments.currency,
      amountInr: payments.amountInr,
      utrNumber: payments.utrNumber,
      razorpayOrderId: payments.razorpayOrderId,
      razorpayPaymentId: payments.razorpayPaymentId,
      razorpayRefundId: payments.razorpayRefundId,
      refundStatus: payments.refundStatus,
      refundAmountInr: payments.refundAmountInr,
      refundReason: payments.refundReason,
      failureReason: payments.failureReason,
      receiptId: payments.receiptId,
      status: payments.status,
      adminNotes: payments.adminNotes,
      verifiedBy: payments.verifiedBy,
      verifiedAt: payments.verifiedAt,
      createdAt: payments.createdAt,
      subscriptionExpiresAt: users.subscriptionExpiresAt,
    })
    .from(payments)
    .leftJoin(plans, eq(payments.planId, plans.id))
    .leftJoin(users, eq(payments.userUid, users.uid))
    .orderBy(desc(payments.createdAt))
    .limit(200);

  res.json({ payments: rows });
});

app.patch('/api/admin/payments/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const parsed = z
    .object({
      action: z.enum(['approve', 'reject', 'refund']),
      adminNotes: z.string().max(400).default(''),
    })
    .safeParse(req.body);
  if (!parsed.success || !Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid payment verification request.' });
    return;
  }

  const [payment] = await db.select().from(payments).where(eq(payments.id, id));
  if (!payment) {
    res.status(404).json({ error: 'Payment record not found.' });
    return;
  }

  if (parsed.data.action === 'approve') {
    await activateVerifiedPayment({
      paymentRow: payment,
      verifiedBy: req.user!.email || '',
      reason: parsed.data.adminNotes || 'Verified manually against bank settlement',
    });
    res.json({ ok: true, status: 'approved' });
    return;
  }

  const newStatus = parsed.data.action === 'reject' ? 'rejected' : 'refunded';
  await db.transaction(async (tx) => {
    await tx
      .update(payments)
      .set({
        status: newStatus,
        refundStatus: newStatus === 'refunded' ? 'processed' : payment.refundStatus,
        refundReason: newStatus === 'refunded' ? parsed.data.adminNotes : payment.refundReason,
        adminNotes: parsed.data.adminNotes,
        verifiedBy: req.user!.email || '',
        verifiedAt: new Date(),
      })
      .where(eq(payments.id, id));

    if (newStatus === 'refunded') {
      await tx
        .update(users)
        .set({ subscriptionStatus: 'refunded', updatedAt: new Date() })
        .where(eq(users.uid, payment.userUid));
      await tx
        .update(downloads)
        .set({ status: 'revoked' })
        .where(eq(downloads.userUid, payment.userUid));
    }
  });

  await logAdminAction({
    adminEmail: req.user!.email || '',
    action: `PAYMENT_${newStatus.toUpperCase()}`,
    targetType: 'payment',
    targetId: String(id),
    transactionId: payment.utrNumber || payment.razorpayPaymentId || payment.razorpayOrderId || '',
    previousStatus: payment.status,
    newStatus,
    actionReason: parsed.data.adminNotes || 'Manual review action',
  });
  await queueEmailLog(
    payment.userEmail,
    `payment_${newStatus}`,
    `IONE MAX payment ${newStatus} (Ref ${payment.utrNumber || payment.razorpayPaymentId || payment.id})`,
  );

  res.json({ ok: true, status: newStatus });
});

// Live check of Razorpay payment status directly from official Razorpay API
app.post('/api/admin/payments/:id/check-razorpay', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const [payment] = await db.select().from(payments).where(eq(payments.id, id));
  if (!payment || !payment.razorpayPaymentId) {
    res.status(404).json({ error: 'No Razorpay payment ID recorded for this transaction.' });
    return;
  }
  const rzp = getRazorpayConfig();
  if (!rzp.configured) {
    res.status(503).json({ error: 'Razorpay credentials are not configured.' });
    return;
  }
  try {
    const resp = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(payment.razorpayPaymentId)}`,
      { headers: { Authorization: razorpayAuthHeader(rzp.keyId, rzp.keySecret) } },
    );
    const data = await resp.json();
    if (!resp.ok) {
      res.status(502).json({ error: 'Unable to fetch payment status from Razorpay.' });
      return;
    }
    res.json({
      gatewayStatus: data.status,
      amountInr: Math.round(Number(data.amount || 0) / 100),
      currency: data.currency,
      method: data.method,
      orderId: data.order_id,
    });
  } catch {
    res.status(502).json({ error: 'Error connecting to Razorpay API.' });
  }
});

// Initiate official Razorpay refund via REST API
app.post('/api/admin/payments/:id/refund', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const parsed = z.object({ reason: z.string().trim().min(3).max(300) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a clear refund reason.' });
    return;
  }
  const [payment] = await db.select().from(payments).where(eq(payments.id, id));
  if (!payment || payment.provider !== 'razorpay' || !payment.razorpayPaymentId) {
    res.status(400).json({ error: 'Only verified Razorpay transactions can be refunded via the gateway API.' });
    return;
  }
  const rzp = getRazorpayConfig();
  if (!rzp.configured) {
    res.status(503).json({ error: 'Razorpay credentials are not configured.' });
    return;
  }
  try {
    const resp = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(payment.razorpayPaymentId)}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: razorpayAuthHeader(rzp.keyId, rzp.keySecret),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: payment.amountInr * 100,
          notes: { reason: parsed.data.reason, admin: req.user!.email || '' },
        }),
      },
    );
    const data = await resp.json();
    if (!resp.ok || !data?.id) {
      res.status(502).json({ error: data?.error?.description || 'Razorpay refund request failed.' });
      return;
    }

    const processed = data.status === 'processed';
    await db
      .update(payments)
      .set({
        razorpayRefundId: String(data.id),
        refundStatus: processed ? 'processed' : 'requested',
        refundAmountInr: payment.amountInr,
        refundReason: parsed.data.reason,
        status: processed ? 'refunded' : payment.status,
      })
      .where(eq(payments.id, payment.id));

    await logAdminAction({
      adminEmail: req.user!.email || '',
      action: 'RAZORPAY_REFUND_INITIATED',
      targetType: 'payment',
      targetId: String(payment.id),
      transactionId: String(data.id),
      previousStatus: payment.status,
      newStatus: processed ? 'refunded' : 'refund_requested',
      actionReason: parsed.data.reason,
    });

    res.json({ ok: true, refundId: data.id, refundStatus: data.status });
  } catch {
    res.status(502).json({ error: 'Unable to process refund right now.' });
  }
});

app.get('/api/admin/customers', requireAuth, requireSuperAdmin, async (_req, res) => {
  const rows = await db
    .select({
      id: users.id,
      uid: users.uid,
      email: users.email,
      displayName: users.displayName,
      role: users.role,
      activePlanId: users.activePlanId,
      subscriptionStatus: users.subscriptionStatus,
      subscriptionExpiresAt: users.subscriptionExpiresAt,
      promoEmailsEnabled: users.promoEmailsEnabled,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(desc(users.createdAt))
    .limit(200);
  res.json({ customers: rows });
});

app.patch('/api/admin/customers/:id/subscription', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const parsed = z
    .object({
      status: z.enum(['active', 'suspended', 'cancelled', 'expired', 'free']),
      reason: z.string().trim().min(3).max(300),
    })
    .safeParse(req.body);
  if (!parsed.success || !Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Provide a valid status and reason.' });
    return;
  }
  const [customer] = await db.select().from(users).where(eq(users.id, id));
  if (!customer) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }
  const prevStatus = customer.subscriptionStatus;
  await db
    .update(users)
    .set({ subscriptionStatus: parsed.data.status, updatedAt: new Date() })
    .where(eq(users.id, id));

  if (parsed.data.status === 'suspended' || parsed.data.status === 'expired' || parsed.data.status === 'cancelled') {
    await db
      .update(downloads)
      .set({ status: 'revoked' })
      .where(and(eq(downloads.userUid, customer.uid), eq(downloads.status, 'completed')));
  }

  await logAdminAction({
    adminEmail: req.user!.email || '',
    action: 'SUBSCRIPTION_STATUS_CHANGED',
    targetType: 'user',
    targetId: String(id),
    previousStatus: prevStatus,
    newStatus: parsed.data.status,
    actionReason: parsed.data.reason,
    details: customer.email,
  });

  res.json({ ok: true });
});

app.get('/api/admin/tickets', requireAuth, requireSuperAdmin, async (_req, res) => {
  const rows = await db.select().from(supportTickets).orderBy(desc(supportTickets.createdAt)).limit(100);
  res.json({ tickets: rows });
});

app.patch('/api/admin/tickets/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const parsed = z
    .object({
      status: z.enum(['open', 'in_progress', 'resolved', 'closed']),
      adminReply: z.string().max(2000),
    })
    .safeParse(req.body);
  if (!parsed.success || !Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid ticket update.' });
    return;
  }
  const [updated] = await db
    .update(supportTickets)
    .set({
      status: parsed.data.status,
      adminReply: parsed.data.adminReply,
      updatedAt: new Date(),
    })
    .where(eq(supportTickets.id, id))
    .returning();
  if (updated) {
    await logAdminAction({
      adminEmail: req.user!.email || '',
      action: 'REPLY_TICKET',
      targetType: 'ticket',
      targetId: String(id),
      newStatus: updated.status,
      actionReason: parsed.data.adminReply.slice(0, 140),
    });
    await queueEmailLog(updated.userEmail, 'support_reply', `Update on ticket #${id}: ${updated.subject}`);
  }
  res.json({ ticket: updated });
});

app.get('/api/admin/downloads', requireAuth, requireSuperAdmin, async (_req, res) => {
  const rows = await db
    .select({
      id: downloads.id,
      userUid: downloads.userUid,
      titleName: titles.title,
      quality: downloads.quality,
      status: downloads.status,
      deviceName: downloads.deviceName,
      expiresAt: downloads.expiresAt,
      createdAt: downloads.createdAt,
    })
    .from(downloads)
    .leftJoin(titles, eq(downloads.titleId, titles.id))
    .orderBy(desc(downloads.createdAt))
    .limit(100);
  res.json({ downloads: rows });
});

app.patch('/api/admin/downloads/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const parsed = z.object({ status: z.enum(['completed', 'revoked', 'expired']) }).safeParse(req.body);
  if (!parsed.success || !Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid download update.' });
    return;
  }
  const [updated] = await db
    .update(downloads)
    .set({ status: parsed.data.status })
    .where(eq(downloads.id, id))
    .returning();
  await logAdminAction({
    adminEmail: req.user!.email || '',
    action: 'UPDATE_DOWNLOAD',
    targetType: 'download',
    targetId: String(id),
    newStatus: parsed.data.status,
  });
  res.json({ download: updated });
});

app.get('/api/admin/cloud-connections', requireAuth, requireSuperAdmin, async (_req, res) => {
  const rows = await db.select().from(cloudConnections).orderBy(desc(cloudConnections.connectedAt));
  res.json({ connections: rows });
});

app.get('/api/admin/settings', requireAuth, requireSuperAdmin, async (_req, res) => {
  const rows = await db.select().from(appSettings).orderBy(asc(appSettings.key));
  const settings: Record<string, string> = {};
  for (const r of rows) {
    settings[r.key] = r.value;
  }
  res.json({ settings });
});

app.patch('/api/admin/settings', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  const parsed = z.record(z.string().max(80), z.string().max(1000)).safeParse(req.body?.settings);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }
  const allowedKeys = new Set([
    'intro_animation_enabled',
    'intro_video_url',
    'default_theme',
    'accent_color',
    'logo_url',
    'hero_banner_url',
    'site_tagline',
    'support_email',
    'upi_id',
    'upi_payee_name',
    'maintenance_mode',
    'storage_provider',
    'legal_updated_at',
    'tmdb_attribution',
  ]);
  const savedKeys: string[] = [];
  for (const [key, rawValue] of Object.entries(parsed.data)) {
    if (!allowedKeys.has(key)) continue;
    let value = rawValue.trim();
    if (key === 'intro_video_url' || key === 'logo_url' || key === 'hero_banner_url') {
      value = safeUrl(value);
    } else if (key === 'default_theme') {
      value = value === 'dark' ? 'dark' : 'light';
    } else if (key === 'accent_color') {
      if (!/^#[0-9a-fA-F]{6}$/.test(value)) {
        res.status(400).json({ error: 'Accent color must be a valid 6-digit hex code (for example #4f46e5).' });
        return;
      }
    }
    await db
      .insert(appSettings)
      .values({ key, value, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value, updatedAt: new Date() },
      });
    savedKeys.push(key);
  }
  await logAdminAction({
    adminEmail: req.user!.email || '',
    action: 'UPDATE_SETTINGS',
    targetType: 'settings',
    details: savedKeys.join(', '),
  });
  res.json({ ok: true });
});

app.post('/api/admin/notifications/broadcast', requireAuth, requireSuperAdmin, async (req: AuthRequest, res) => {
  const parsed = z
    .object({
      subject: z.string().min(3).max(160),
      templateType: z.string().min(2).max(50).default('announcement'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid notification subject.' });
    return;
  }
  const subscribers = await db.select().from(users).where(eq(users.promoEmailsEnabled, true));
  for (const sub of subscribers.slice(0, 100)) {
    await queueEmailLog(sub.email, parsed.data.templateType, parsed.data.subject);
  }
  await logAdminAction({
    adminEmail: req.user!.email || '',
    action: 'BROADCAST_NOTIFICATION',
    targetType: 'email',
    details: `${subscribers.length} recipients · ${parsed.data.subject}`,
  });
  res.json({ ok: true, recipientsQueued: subscribers.length });
});

app.post('/api/admin/payments/reconcile', requireAuth, requireSuperAdmin, async (_req, res) => {
  try {
    const result = await reconcilePendingRazorpayOrders();
    res.json(result);
  } catch (err) {
    console.error('Admin reconcile error:', err);
    res.status(500).json({ error: 'Reconciliation failed.' });
  }
});

// ==========================================
// VITE MIDDLEWARE (DEV) OR STATIC DIST (PROD)
// ==========================================

async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || 3000;

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`IONE MAX server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
