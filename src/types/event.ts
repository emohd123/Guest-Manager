import type { CoverVideo } from "@/lib/cover-video";

export interface DesignSettings {
  localized?: {
    title?: { en: string; ar: string };
    shortDescription?: { en: string; ar: string };
    description?: { en: string; ar: string };
  };
  logoUrl?: string;
  primaryColor?: string;
  backgroundColor?: string;
  customCss?: string;
  publicPage?: {
    enabled?: boolean;
    showInApp?: boolean;
    isPaidEvent?: boolean;
    heroLabel?: string;
    headline?: string;
    subheadline?: string;
    venueName?: string;
    locationText?: string;
    ctaLabel?: string;
    highlights?: string[];
    galleryImages?: string[];
    videoUrl?: string;
    /** Play in place of the cover picture: on phones and in the app, and on computers. */
    coverVideo?: CoverVideo | null;
    coverVideoWide?: CoverVideo | null;
    showAgenda?: boolean;
    showSponsors?: boolean;
    showAppDownload?: boolean;
    /** Artists selected from the organiser's reusable artist library. */
    lineup?: LineupArtist[];
    /** Questions and answers shown in the FAQ section of the public page. */
    faq?: EventFaqItem[];
    /**
     * Arabic versions of the page text, shown when the page is opened in Arabic.
     * Kept separate so the English fields stay plain strings for every other screen.
     */
    ar?: PublicPageArabic;
  };
}

export type EventFaqItem = {
  id: string;
  question: string;
  answer: string;
  questionAr?: string;
  answerAr?: string;
};

export type PublicPageArabic = {
  heroLabel?: string;
  ctaLabel?: string;
  headline?: string;
  subheadline?: string;
  venueName?: string;
  locationText?: string;
  highlights?: string[];
  terms?: string[];
  /** Arabic role and bio for each lineup artist, by artist id. */
  lineup?: Record<string, { role?: string; bio?: string }>;
};

export type LineupArtist = {
  id: string;
  name: string;
  role?: string | null;
  imageUrl?: string | null;
  bio?: string | null;
};

export type EventFeatureFlags = {
  networkingEnabled: boolean;
  matchmakingEnabled: boolean;
  liveStreamEnabled: boolean;
  pushNotificationsEnabled: boolean;
  sessionTrackingEnabled: boolean;
  attendeeChatEnabled: boolean;
  directoryEnabled: boolean;
  sponsorHighlightsEnabled: boolean;
};

export type EventLiveStreamSettings = {
  url?: string;
  label?: string;
  provider?: string;
  isLive?: boolean;
};

export type EventAnnouncement = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
};

export type EventResource = {
  id: string;
  title: string;
  url: string;
  fileType?: "PDF" | "PPTX" | "DOCX" | "XLSX" | "IMAGE" | "LINK";
  uploadedBy?: string;
  sessionId?: string;
};

export type EventSessionStatus = "upcoming" | "live" | "completed";

export type EventSessionRecord = {
  id: string;
  eventId: string;
  title: string;
  description?: string;
  speaker?: string;
  speakerTitle?: string;
  speakerCompany?: string;
  speakerAvatarUrl?: string;
  startsAt?: string | null;
  endsAt?: string | null;
  location?: string | null;
  capacity?: number | null;
  tags: string[];
  status: EventSessionStatus;
  liveStreamUrl?: string;
  liveStreamLabel?: string;
  liveNow?: boolean;
  /** A private code shared with the session speaker to review attendee questions. */
  speakerAccessCode?: string;
  sortOrder: number;
  viewCount?: number;
  saveCount?: number;
  planCount?: number;
  liveOpenCount?: number;
};

export type EventSessionQuestion = {
  id: string;
  eventId: string;
  sessionId: string;
  attendeeGuestId: string;
  attendeeName: string;
  body: string;
  createdAt: string;
  status: "open" | "answered";
};

export type EventNetworkingTaxonomy = {
  interests: string[];
  goals: string[];
  industries: string[];
};

export type SponsorProfile = {
  id: string;
  guestId?: string;
  name: string;
  company?: string;
  role?: string;
  headline?: string;
  bio?: string;
  booth?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  kind?: "sponsor" | "exhibitor" | "partner";
  boost?: number;
  tags?: string[];
  profileImageUrl?: string;
};

export type EventDirectorySettings = {
  privacyDescription?: string;
  emptyStateMessage?: string;
};

export type EventAppSettings = {
  welcomeMessage?: string;
  homeHeadline?: string;
  features: EventFeatureFlags;
  liveStream: EventLiveStreamSettings;
  networking: {
    introText?: string;
    taxonomy: EventNetworkingTaxonomy;
    directory?: EventDirectorySettings;
  };
  sponsors?: {
    introText?: string;
    featuredProfiles: SponsorProfile[];
  };
  announcements: EventAnnouncement[];
  venueMapUrl?: string;
  resources: EventResource[];
  sessionDetails?: Record<string, Partial<EventSessionRecord>>;
  push?: {
    reminderLeadMinutes?: number;
  };
};

export type AttendeeNetworkingProfile = {
  optedIn: boolean;
  visible: boolean;
  headline?: string;
  company?: string;
  role?: string;
  bio?: string;
  profileImageUrl?: string;
  interests: string[];
  goals: string[];
  industries: string[];
  availability?: string;
  contactSharing: {
    email: boolean;
    phone: boolean;
  };
  savedSessionIds: string[];
  plannedSessionIds: string[];
};

export type EventChatThread = {
  id: string;
  eventId: string;
  participantGuestIds: string[];
  participantNames?: string[];
  kind: "attendee" | "meeting";
  linkedMeetingId?: string;
  linkedRequestId?: string;
  createdAt: string;
  updatedAt: string;
  lastMessageAt?: string;
};

export type EventChatMessage = {
  id: string;
  threadId: string;
  eventId: string;
  senderGuestId: string;
  senderName?: string;
  body: string;
  createdAt: string;
};
