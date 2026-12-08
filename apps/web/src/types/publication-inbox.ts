export interface PublicationInboxItem {
  contentId: string;
  title: string;
  type: string;
  status: string;
  campaignId: string | null;
  campaignName: string | null;
  productId: string | null;
  productName: string | null;
  versionId: string | null;
  versionNumber: number | null;
  signatureHash: string | null;
  scheduledDate: string;
  preview: string;
  body: string;
  platform: string | null;
  visualFormat: string;
  visualTemplateId?: string | null;
  visualScene?: string | null;
  visualHeadline?: string | null;
  visualSubline?: string | null;
  visualCta?: string | null;
  imageDestination?: string;
  targetPainPoint?: string | null;
  strategicAngle?: string | null;
  persuasionFramework?: 'PAS' | 'BAB' | 'SocialProof' | 'Contrarian' | 'FOMO' | 'DirectOffer' | string | null;
  assets: unknown[];
  publishedAt?: string | null;
  canPublishWithN8n?: boolean;
  canPublishToInstagram?: boolean;
  instagramAccount?: {
    username: string | null;
    name: string | null;
    profilePictureUrl: string | null;
  } | null;
  createdAt?: string;
  updatedAt?: string;
}

export type InboxPivotAngle =
  | 'social_proof'
  | 'pain_agitation'
  | 'offer_urgency'
  | 'contrarian'
  | 'educational_step';

export interface AgencyNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  productId: string | null;
  metadata: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

export interface PublicationInboxData {
  pendingApproval: PublicationInboxItem[];
  readyToPublish: PublicationInboxItem[];
  upcoming: PublicationInboxItem[];
  rejected: PublicationInboxItem[];
  notifications: AgencyNotification[];
  stats: {
    pendingCount: number;
    readyCount: number;
    upcomingCount: number;
    rejectedCount: number;
    unreadNotifications: number;
  };
}

export interface BulkApproveResult {
  approved: number;
  failed: Array<{ contentId: string; reason: string }>;
}

export type InboxPurgeScope = 'all' | 'pending' | 'ready' | 'rejected' | 'upcoming';

export interface BulkDeleteInboxResult {
  deleted: number;
  failed: Array<{ contentId: string; reason: string }>;
}

export interface CopilotStatus {
  productId: string;
  productName: string;
  onboardingCompleted: boolean;
  competitorsCount: number;
  analysisStatus: string;
  analysisUpdatedAt: string | null;
  inbox: PublicationInboxData['stats'];
  nextStep: string;
  canPrepareWeek: boolean;
  cmCharacterReady: boolean;
  cmCharacterStatus: string;
  cmCharactersReadyCount: number;
  cmCharactersTotalCount: number;
  prepareBlockedReason: string | null;
  mediaKitImageCount: number;
  mediaKitRecommendedMin: number;
  mediaKitLowWarning: string | null;
  intelSummary?: {
    marketGaps: string[];
    recommendation: string | null;
  } | null;
  campaignTemplateSuggestions: CampaignTemplateSuggestion[];
}

export interface CampaignTemplateSuggestion {
  templateId: string;
  name: string;
  description: string | null;
  objective: string | null;
  platforms: string[];
  industry: string;
  copilotHint: string;
  matchScore: number;
}

export type CopilotPrepareHorizon = 'day' | 'week';

export interface PrepareWeekResult {
  status: 'completed' | 'empty' | 'blocked';
  message: string;
  horizon: CopilotPrepareHorizon;
  productId: string;
  productName: string;
  postsGenerated: number;
  imagesAttached: number;
  strategyId?: string | null;
  topicsUsed?: string[];
  warnings: string[];
}

export interface PrepareWeekJobStatus {
  jobId: string;
  status: 'processing' | 'completed' | 'failed';
  result?: PrepareWeekResult;
  error?: string;
}

export interface SohoSummary {
  leadsToday: number;
  leadsThisWeek: number;
  attributedLeadsThisWeek: number;
  strategyFocus: string | null;
  todayScheduledCount: number;
}
