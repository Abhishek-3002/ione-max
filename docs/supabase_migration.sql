-- IONE MAX PostgreSQL Reference Migration (compatible with Cloud SQL & Supabase PostgreSQL)
-- Matches Drizzle schema defined in src/db/schema.ts

CREATE TABLE IF NOT EXISTS plans (
  id serial PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  tagline text NOT NULL DEFAULT '',
  monthly_price integer NOT NULL DEFAULT 0,
  quarterly_price integer NOT NULL DEFAULT 0,
  half_yearly_price integer NOT NULL DEFAULT 0,
  yearly_price integer NOT NULL DEFAULT 0,
  discount_percent integer NOT NULL DEFAULT 0,
  devices integer NOT NULL DEFAULT 1,
  profiles integer NOT NULL DEFAULT 1,
  max_simultaneous_streams integer NOT NULL DEFAULT 1,
  video_quality text NOT NULL DEFAULT '480p',
  download_limit integer NOT NULL DEFAULT 2,
  storage_quota_gb integer NOT NULL DEFAULT 5,
  premium_access text NOT NULL DEFAULT 'limited',
  offline_viewing boolean NOT NULL DEFAULT true,
  auto_renewal_default boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamp DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY,
  uid text NOT NULL UNIQUE,
  email text NOT NULL,
  display_name text NOT NULL DEFAULT '',
  photo_url text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'customer',
  active_plan_id integer REFERENCES plans(id),
  subscription_status text NOT NULL DEFAULT 'free',
  subscription_start_at timestamp,
  subscription_expires_at timestamp,
  promo_emails_enabled boolean NOT NULL DEFAULT true,
  connected_devices text NOT NULL DEFAULT '[]',
  created_at timestamp DEFAULT now(),
  updated_at timestamp DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payments (
  id serial PRIMARY KEY,
  user_uid text NOT NULL,
  user_email text NOT NULL,
  plan_id integer NOT NULL REFERENCES plans(id),
  billing_cycle text NOT NULL DEFAULT 'monthly',
  provider text NOT NULL DEFAULT 'upi_manual',
  currency text NOT NULL DEFAULT 'INR',
  amount_inr integer NOT NULL,
  utr_number text UNIQUE,
  razorpay_order_id text UNIQUE,
  razorpay_payment_id text UNIQUE,
  razorpay_refund_id text NOT NULL DEFAULT '',
  refund_status text NOT NULL DEFAULT '',
  refund_amount_inr integer NOT NULL DEFAULT 0,
  refund_reason text NOT NULL DEFAULT '',
  failure_reason text NOT NULL DEFAULT '',
  receipt_id text NOT NULL DEFAULT '',
  terms_accepted_at timestamp,
  status text NOT NULL DEFAULT 'pending',
  admin_notes text NOT NULL DEFAULT '',
  verified_by text NOT NULL DEFAULT '',
  verified_at timestamp,
  created_at timestamp DEFAULT now()
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id serial PRIMARY KEY,
  event_id text NOT NULL UNIQUE,
  event_type text NOT NULL,
  order_id text NOT NULL DEFAULT '',
  payment_id text NOT NULL DEFAULT '',
  payload_hash text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'processed',
  created_at timestamp DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id serial PRIMARY KEY,
  admin_email text NOT NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text NOT NULL DEFAULT '',
  transaction_id text NOT NULL DEFAULT '',
  previous_status text NOT NULL DEFAULT '',
  new_status text NOT NULL DEFAULT '',
  action_reason text NOT NULL DEFAULT '',
  details text NOT NULL DEFAULT '',
  created_at timestamp DEFAULT now()
);

-- Seed approved monthly pricing (does not overwrite existing admin-configured values)
INSERT INTO plans (slug, name, tagline, monthly_price, quarterly_price, half_yearly_price, yearly_price, devices, profiles, max_simultaneous_streams, video_quality, download_limit, storage_quota_gb, premium_access, sort_order)
VALUES
  ('starter', 'Starter', 'Essential solo streaming on a single screen', 49, 147, 294, 588, 1, 1, 1, '480p', 2, 5, 'limited', 1),
  ('basic', 'Basic', 'HD access across two personal devices', 99, 297, 594, 1188, 2, 2, 2, '720p', 5, 15, 'full', 2),
  ('pro', 'Pro', 'Full HD cinema for families and shared homes', 149, 447, 894, 1788, 4, 4, 4, '1080p', 15, 50, 'full', 3),
  ('max', 'Max', 'Ultra HD 4K flagship experience with maximum limits', 249, 747, 1494, 2988, 6, 6, 6, '4K', 30, 150, 'full', 4)
ON CONFLICT (slug) DO NOTHING;
