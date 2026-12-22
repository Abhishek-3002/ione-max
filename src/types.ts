export type TitleType = 'movie' | 'series';
export type AccessTier = 'free' | 'premium';
export type LiveStatus = 'LIVE' | 'UPCOMING' | 'ENDED';
export type BillingCycle = 'monthly' | 'quarterly' | 'half_yearly' | 'yearly';

export type PaymentResultState = 'success' | 'pending' | 'failed' | 'expired';

export interface Plan {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  monthlyPrice: number;
  quarterlyPrice: number;
  halfYearlyPrice: number;
  yearlyPrice: number;
  discountPercent: number;
  devices: number;
  profiles: number;
  maxSimultaneousStreams: number;
  videoQuality: string;
  downloadLimit: number;
  storageQuotaGb: number;
  premiumAccess: 'limited' | 'full' | string;
  offlineViewing: boolean;
  autoRenewalDefault: boolean;
  isActive: boolean;
  sortOrder: number;
}

export interface TitleItem {
  id: number;
  slug: string;
  title: string;
  type: TitleType;
  description: string;
  posterUrl: string;
  backdropUrl: string;
  trailerUrl: string;
  streamUrl?: string;
  genre: string;
  releaseYear: number;
  language: string;
  duration: string;
  quality: string;
  accessTier: AccessTier;
  sectionTags: string[];
  castCrew: string;
  rating: string;
  hasDistributionRights: boolean;
  licenseNotes?: string;
  isFeatured: boolean;
  isVisible: boolean;
  paletteKey: string;
  viewCount: number;
  downloadCount: number;
}

export interface Episode {
  id: number;
  titleId: number;
  seasonNumber: number;
  episodeNumber: number;
  name: string;
  description: string;
  duration: string;
  streamUrl?: string;
  accessTier: string;
}

export interface LiveChannel {
  id: number;
  name: string;
  description: string;
  category: string;
  scheduleTime: string;
  status: LiveStatus;
  streamUrl: string;
  thumbnailUrl: string;
  viewerCount: number;
  hasRights: boolean;
  isActive: boolean;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  role: string;
  isAdmin: boolean;
  activePlanId: number | null;
  subscriptionStatus:
    | 'free'
    | 'active'
    | 'pending'
    | 'payment_failed'
    | 'expired'
    | 'cancelled'
    | 'suspended'
    | 'refunded'
    | string;
  subscriptionStartAt: string | null;
  subscriptionExpiresAt: string | null;
  promoEmailsEnabled: boolean;
  preferredTheme: 'light' | 'dark' | '';
}

export interface WatchHistoryItem {
  id: number;
  titleId: number;
  progressSeconds: number;
  durationSeconds: number;
  updatedAt: string;
}

export interface DownloadItem {
  id: number;
  userUid: string;
  titleId: number;
  titleName?: string;
  quality: string;
  status: string;
  progress: number;
  deviceName: string;
  expiresAt: string | null;
  createdAt: string;
}

export interface PaymentRecord {
  id: number;
  userUid: string;
  userEmail: string;
  planId: number;
  planName?: string;
  billingCycle: BillingCycle;
  provider: 'razorpay' | 'upi_manual' | string;
  currency: string;
  amountInr: number;
  utrNumber: string | null;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  razorpayRefundId: string;
  refundStatus: string;
  refundAmountInr: number;
  refundReason: string;
  failureReason: string;
  receiptId: string;
  status: 'pending' | 'approved' | 'rejected' | 'failed' | 'refunded' | string;
  adminNotes: string;
  verifiedBy: string;
  verifiedAt: string | null;
  createdAt: string;
  subscriptionExpiresAt?: string | null;
}

export interface SupportTicket {
  id: number;
  userUid: string;
  userEmail: string;
  subject: string;
  category: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed' | string;
  adminReply: string;
  createdAt: string;
  updatedAt: string;
}

export interface CloudConnection {
  id: number;
  userUid: string;
  provider: string;
  accountEmail: string;
  status: string;
  quotaInfo: string;
  connectedAt: string;
}

export interface PublicSettings {
  introAnimationEnabled: boolean;
  introVideoUrl: string;
  defaultTheme: 'light' | 'dark';
  accentColor: string;
  logoUrl: string;
  heroBannerUrl: string;
  siteTagline: string;
  supportEmail: string;
  maintenanceMode: boolean;
  storageProvider: string;
  legalUpdatedAt: string;
  razorpayConfigured: boolean;
  razorpayMode: 'test' | 'live' | 'unconfigured';
}

export interface BootstrapData {
  settings: PublicSettings;
  plans: Plan[];
  titles: TitleItem[];
  liveChannels: LiveChannel[];
}

export interface MePayload {
  user: UserProfile;
  activePlan: Plan | null;
  watchlistIds: number[];
  watchHistory: WatchHistoryItem[];
  downloads: DownloadItem[];
  payments: PaymentRecord[];
  tickets: SupportTicket[];
  cloudConnections: CloudConnection[];
}

export type AppPage =
  | 'home'
  | 'movies'
  | 'series'
  | 'live'
  | 'trending'
  | 'mylist'
  | 'plans'
  | 'search'
  | 'support'
  | 'account'
  | 'legal'
  | 'admin';

export const LEGAL_PAGE_KEYS = [
  'privacy',
  'terms',
  'subscription',
  'payment-verification',
  'subscription-activation',
  'upi-policy',
  'refund',
  'payment-dispute',
  'account-suspension',
  'fraud-prevention',
  'download',
  'copyright',
  'licensing',
  'acceptable-use',
  'cookies',
  'storage',
] as const;

export type LegalPageKey = (typeof LEGAL_PAGE_KEYS)[number];
