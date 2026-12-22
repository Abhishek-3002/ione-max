# IONE MAX — Setup, Security, Payment & Deployment Guide

## 1. Architecture
- **Web App:** React 19 + TypeScript + Vite + Tailwind CSS v4
- **API Server:** Express (`server.ts`) with server-side Firebase Admin ID token verification
- **Database:** Hosted PostgreSQL (Cloud SQL provisioned; compatible SQL reference in `docs/supabase_migration.sql`)
- **Video Playback:** `hls.js` adaptive HLS (`.m3u8`) + MP4 fallback
- **Official Opening Splash:** `/public/assets/aistudio/IONE_logo_animation_concept_91ae0b29_76158b95.mp4`

## 2. Environment Variables (Server Only)
Configure these in your deployment secrets manager (never commit real secrets or expose them with `VITE_`):

- `RAZORPAY_KEY_ID` — Razorpay Test (`rzp_test_...`) or Live (`rzp_live_...`) Key ID
- `RAZORPAY_KEY_SECRET` — Razorpay secret used for order creation, payment lookup, refunds, and HMAC verification
- `RAZORPAY_WEBHOOK_SECRET` — Webhook secret for `POST /api/webhooks/razorpay`
- `RAZORPAY_MODE` — `test` or `live`
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` — Cloudflare R2 storage
- `RESEND_API_KEY`, `EMAIL_FROM` — Transactional email delivery
- `TMDB_API_KEY` — Optional metadata sync (metadata alone does not grant streaming rights)
- `SUPER_ADMIN_EMAIL` — Defaults server-side to the authorized Super Admin allowlist

## 3. Razorpay Webhook Setup
1. Open the Razorpay Dashboard → **Settings → Webhooks**.
2. Set Webhook URL to `https://<your-domain>/api/webhooks/razorpay`.
3. Enable events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`.
4. Copy the Webhook Secret into `RAZORPAY_WEBHOOK_SECRET`.

## 4. Super Admin Security
- Super Admin access is enforced server-side on every `/api/admin/*` route via Firebase ID token verification + exact verified email check (`src/lib/admin-allowlist.ts`).
- Admin actions record actor email, timestamp, previous status, new status, transaction ID, and reason in `admin_audit_logs`.

## 5. Testing Checklist Before Production Launch
- [ ] Intro splash plays once per new session, skips cleanly, respects reduced motion, and toggles via Admin Settings.
- [ ] Public users can browse Home, Movies, Web Series, Live, Trending, Search, Plans, Support, and Legal pages without signing in.
- [ ] Approved prices display accurately: Starter ₹49/mo, Basic ₹99/mo, Pro ₹149/mo, Max ₹249/mo.
- [ ] Razorpay Test Mode: successful capture auto-activates subscription with calendar-month expiry.
- [ ] Razorpay failed/mismatched signature never activates subscription.
- [ ] Duplicate webhook / duplicate UTR / duplicate Razorpay payment ID are rejected safely.
- [ ] Manual UPI QR submits UTR as `pending` until Super Admin approves against bank records.
- [ ] Refunded / expired subscriptions revoke premium playback and downloads while preserving watch history.
