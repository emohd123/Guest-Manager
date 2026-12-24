

export type PairingSession = {
  token: string;
  eventId: string;
  companyId: string;
  deviceId: string;
  deviceName: string;
  /** The signed-in account that opened the scanner. Other accounts never see it. */
  ownerUserId?: string;
};

/** Session for an authenticated visitor/attendee */
export type VisitorSession = {
  refreshToken?: string;
  expiresAt?: number;
  /** Supabase access token */
  token: string;
  /** Supabase user ID */
  userId: string;
  email: string;
  name: string;
};

/** A private-conference session is deliberately scoped to one attendee and
 * one conference. It is not a Supabase user credential. */
export type PrivateConferenceSession = {
  role?: "attendee" | "speaker";
  token: string;
  eventId: string;
  guestId: string;
  username: string;
  expiresAt: string;
};

export type PrivateConferenceData = {
  attendee: { id: string; name: string; savedSessionIds: string[]; ticketBarcode?: string | null };
  conference: {
    id: string;
    title: string;
    description: string;
    coverImageUrl: string;
    startsAt: string;
    endsAt: string | null;
    venueName: string;
    location: string;
  };
  announcements: Array<{ id: string; title: string; body: string; createdAt: string }>;
  sessions: VisitorSessionItem[];
  speakers: Array<{ id: string; name: string; role?: string | null; bio?: string | null; imageUrl?: string | null }>;
  resources: Array<{ id: string; title: string; url: string; fileType?: "PDF" | "PPTX" | "DOCX" | "LINK" }>;
  venueMapUrl: string;
};

export type DiscoverEvent = {
  /** Plays in place of the cover picture. */
  coverVideo?: { url: string; width: number; height: number } | null;
  description?: string;
  descriptionAr?: string;
  galleryImages?: string[];
  lineup?: Array<{ id: string; name: string; role?: string; bio?: string; imageUrl?: string; nameAr?: string | null; roleAr?: string | null; bioAr?: string | null }>;
  highlights?: string[];
  highlightsAr?: string[];
  terms?: string[];
  termsAr?: string[];
  faq?: Array<{ question: string; answer: string }>;
  faqAr?: Array<{ question: string; answer: string }>;
  schedule?: Array<{ id: string; title: string; titleAr?: string | null; description?: string | null; descriptionAr?: string | null; startsAt: string | null; endsAt?: string | null; location?: string | null }>;
  sponsors?: Array<{ id: string; name: string; kind?: string; headline?: string | null; imageUrl?: string | null; url?: string | null }>;
  id: string;
  title: string;
  titleAr?: string | null;
  shortDescription: string | null;
  shortDescriptionAr?: string | null;
  coverImageUrl: string | null;
  startsAt: string;
  endsAt: string | null;
  timezone: string | null;
  companyName: string;
  organizerName?: string;
  organizerNameAr?: string | null;
  category?: string | null;
  categoryAr?: string | null;
  categorySlug?: string | null;
  venueName?: string | null;
  venueNameAr?: string | null;
  locationText?: string | null;
  locationTextAr?: string | null;
  aiTagline?: string | null;
  publicUrl: string;
  buyUrl: string;
  registrationEnabled: boolean;
  hasTickets: boolean;
  availableTicketCount: number;
  minPrice: number | null;
  /** Highest price on sale. Above minPrice when the event has different prices. */
  maxPrice?: number | null;
  currency: string;
  ticketTypes: Array<{
    id: string;
    name: string;
    description: string | null;
    price: number;
    currency: string;
    quantityTotal: number | null;
    quantitySold: number | null;
    minPerOrder: number;
    maxPerOrder: number;
    available: boolean;
  }>;
};

export type SummaryMetrics = {
  totalGuests: number;
  checkedIn: number;
  checkedOut: number;
  noShow: number;
  successfulScans: number;
  unsuccessfulScans: number;
  totalScans: number;
};

export type VisitorSessionItem = {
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
  status: "upcoming" | "live" | "completed";
  liveStreamUrl?: string;
  liveStreamLabel?: string;
  liveNow?: boolean;
  sortOrder: number;
  viewCount?: number;
  saveCount?: number;
  planCount?: number;
  liveOpenCount?: number;
  isSaved?: boolean;
  isPlanned?: boolean;
};
