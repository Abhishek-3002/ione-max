import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const plans = pgTable('plans', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  tagline: text('tagline').notNull().default(''),
  monthlyPrice: integer('monthly_price').notNull().default(0),
  quarterlyPrice: integer('quarterly_price').notNull().default(0),
  halfYearlyPrice: integer('half_yearly_price').notNull().default(0),
  yearlyPrice: integer('yearly_price').notNull().default(0),
  discountPercent: integer('discount_percent').notNull().default(0),
  devices: integer('devices').notNull().default(1),
  profiles: integer('profiles').notNull().default(1),
  maxSimultaneousStreams: integer('max_simultaneous_streams').notNull().default(1),
  videoQuality: text('video_quality').notNull().default('480p'),
  downloadLimit: integer('download_limit').notNull().default(2),
  storageQuotaGb: integer('storage_quota_gb').notNull().default(5),
  premiumAccess: text('premium_access').notNull().default('limited'), // 'limited' | 'full'
  offlineViewing: boolean('offline_viewing').notNull().default(true),
  autoRenewalDefault: boolean('auto_renewal_default').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  photoUrl: text('photo_url').notNull().default(''),
  role: text('role').notNull().default('customer'), // 'customer' | 'super_admin'
  activePlanId: integer('active_plan_id').references(() => plans.id),
  // free | active | pending | payment_failed | expired | cancelled | suspended | refunded
  subscriptionStatus: text('subscription_status').notNull().default('free'),
  subscriptionStartAt: timestamp('subscription_start_at'),
  subscriptionExpiresAt: timestamp('subscription_expires_at'),
  promoEmailsEnabled: boolean('promo_emails_enabled').notNull().default(true),
  preferredTheme: text('preferred_theme').notNull().default(''),
  connectedDevices: text('connected_devices').notNull().default('[]'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const titles = pgTable('titles', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  type: text('type').notNull().default('movie'), // 'movie' | 'series'
  description: text('description').notNull(),
  posterUrl: text('poster_url').notNull().default(''),
  backdropUrl: text('backdrop_url').notNull().default(''),
  trailerUrl: text('trailer_url').notNull().default(''),
  streamUrl: text('stream_url').notNull().default(''),
  genre: text('genre').notNull().default('Drama'),
  releaseYear: integer('release_year').notNull().default(2026),
  language: text('language').notNull().default('English'),
  duration: text('duration').notNull().default('2h 04m'),
  quality: text('quality').notNull().default('4K UHD'),
  accessTier: text('access_tier').notNull().default('free'), // 'free' | 'premium'
  sectionTags: text('section_tags').notNull().default('[]'),
  castCrew: text('cast_crew').notNull().default(''),
  rating: text('rating').notNull().default('8.4'),
  hasDistributionRights: boolean('has_distribution_rights').notNull().default(false),
  licenseNotes: text('license_notes').notNull().default(''),
  isFeatured: boolean('is_featured').notNull().default(false),
  isVisible: boolean('is_visible').notNull().default(true),
  paletteKey: text('palette_key').notNull().default('indigo'),
  viewCount: integer('view_count').notNull().default(0),
  downloadCount: integer('download_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const episodes = pgTable('episodes', {
  id: serial('id').primaryKey(),
  titleId: integer('title_id')
    .references(() => titles.id, { onDelete: 'cascade' })
    .notNull(),
  seasonNumber: integer('season_number').notNull().default(1),
  episodeNumber: integer('episode_number').notNull().default(1),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  duration: text('duration').notNull().default('48m'),
  streamUrl: text('stream_url').notNull().default(''),
  accessTier: text('access_tier').notNull().default('premium'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const liveChannels = pgTable('live_channels', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('Premiere'),
  scheduleTime: text('schedule_time').notNull().default(''),
  status: text('status').notNull().default('UPCOMING'), // 'LIVE' | 'UPCOMING' | 'ENDED'
  streamUrl: text('stream_url').notNull().default(''),
  thumbnailUrl: text('thumbnail_url').notNull().default(''),
  viewerCount: integer('viewer_count').notNull().default(0),
  hasRights: boolean('has_rights').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
});

export const watchlist = pgTable(
  'watchlist',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid').notNull(),
    titleId: integer('title_id')
      .references(() => titles.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow(),
  },
  (table) => [uniqueIndex('watchlist_user_title_idx').on(table.userUid, table.titleId)],
);

export const watchHistory = pgTable(
  'watch_history',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid').notNull(),
    titleId: integer('title_id')
      .references(() => titles.id, { onDelete: 'cascade' })
      .notNull(),
    progressSeconds: integer('progress_seconds').notNull().default(0),
    durationSeconds: integer('duration_seconds').notNull().default(3600),
    updatedAt: timestamp('updated_at').defaultNow(),
  },
  (table) => [uniqueIndex('watch_history_user_title_idx').on(table.userUid, table.titleId)],
);

export const downloads = pgTable('downloads', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  titleId: integer('title_id')
    .references(() => titles.id, { onDelete: 'cascade' })
    .notNull(),
  quality: text('quality').notNull().default('720p'),
  status: text('status').notNull().default('completed'), // 'queued' | 'downloading' | 'completed' | 'revoked' | 'expired'
  progress: integer('progress').notNull().default(100),
  deviceName: text('device_name').notNull().default('Web Browser'),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  userEmail: text('user_email').notNull(),
  planId: integer('plan_id')
    .references(() => plans.id)
    .notNull(),
  billingCycle: text('billing_cycle').notNull().default('monthly'),
  provider: text('provider').notNull().default('upi_manual'), // 'razorpay' | 'upi_manual'
  currency: text('currency').notNull().default('INR'),
  amountInr: integer('amount_inr').notNull(),
  utrNumber: text('utr_number').unique(), // used for manual UPI; unique when present
  razorpayOrderId: text('razorpay_order_id').unique(),
  razorpayPaymentId: text('razorpay_payment_id').unique(),
  razorpayRefundId: text('razorpay_refund_id').notNull().default(''),
  refundStatus: text('refund_status').notNull().default(''), // '' | 'requested' | 'processed' | 'failed'
  refundAmountInr: integer('refund_amount_inr').notNull().default(0),
  refundReason: text('refund_reason').notNull().default(''),
  failureReason: text('failure_reason').notNull().default(''),
  receiptId: text('receipt_id').notNull().default(''),
  termsAcceptedAt: timestamp('terms_accepted_at'),
  status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected' | 'failed' | 'refunded'
  adminNotes: text('admin_notes').notNull().default(''),
  verifiedBy: text('verified_by').notNull().default(''),
  verifiedAt: timestamp('verified_at'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const webhookEvents = pgTable('webhook_events', {
  id: serial('id').primaryKey(),
  eventId: text('event_id').notNull().unique(),
  eventType: text('event_type').notNull(),
  orderId: text('order_id').notNull().default(''),
  paymentId: text('payment_id').notNull().default(''),
  payloadHash: text('payload_hash').notNull().default(''),
  status: text('status').notNull().default('processed'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const supportTickets = pgTable('support_tickets', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  userEmail: text('user_email').notNull(),
  subject: text('subject').notNull(),
  category: text('category').notNull().default('General'),
  message: text('message').notNull(),
  status: text('status').notNull().default('open'), // 'open' | 'in_progress' | 'resolved' | 'closed'
  adminReply: text('admin_reply').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const cloudConnections = pgTable('cloud_connections', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  provider: text('provider').notNull().default('google_drive'),
  accountEmail: text('account_email').notNull(),
  status: text('status').notNull().default('connected'), // 'connected' | 'pending_drive_scope' | 'disconnected'
  quotaInfo: text('quota_info').notNull().default(''),
  connectedAt: timestamp('connected_at').defaultNow(),
});

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const adminAuditLogs = pgTable('admin_audit_logs', {
  id: serial('id').primaryKey(),
  adminEmail: text('admin_email').notNull(),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull().default(''),
  transactionId: text('transaction_id').notNull().default(''),
  previousStatus: text('previous_status').notNull().default(''),
  newStatus: text('new_status').notNull().default(''),
  actionReason: text('action_reason').notNull().default(''),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow(),
});

export const emailLogs = pgTable('email_logs', {
  id: serial('id').primaryKey(),
  recipientEmail: text('recipient_email').notNull(),
  templateType: text('template_type').notNull(),
  subject: text('subject').notNull(),
  status: text('status').notNull().default('queued'),
  createdAt: timestamp('created_at').defaultNow(),
});
