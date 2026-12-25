/**
 * Shared configuration for ApexBuddy's legal & consent pages
 * (/terms, /privacy, /cookies, /acceptable-use).
 */

/** Human-readable "Last updated" date shown on every policy page. Bump when you edit the policies. */
export const LEGAL_UPDATED = "December 25, 2026";

/**
 * Public contact email for privacy requests, abuse reports and legal notices.
 * Set NEXT_PUBLIC_CONTACT_EMAIL in .env.local / Vercel to your real support address.
 */
export const LEGAL_CONTACT_EMAIL =
  process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || "support@apexbuddy.app";

/** localStorage key remembering that the visitor dismissed the storage notice. */
export const STORAGE_NOTICE_KEY = "apexbuddy:storage-notice:v1";

export const EXTERNAL_LINKS = {
  googlePermissions: "https://myaccount.google.com/permissions",
  googlePrivacy: "https://policies.google.com/privacy",
  googleApiPolicy: "https://developers.google.com/terms/api-services-user-data-policy",
  youtubeTerms: "https://www.youtube.com/t/terms",
  supabasePrivacy: "https://supabase.com/privacy",
  vercelPrivacy: "https://vercel.com/legal/privacy-policy",
} as const;

export type LegalHref = "/terms" | "/privacy" | "/cookies" | "/acceptable-use";

export interface LegalDoc {
  href: LegalHref;
  /** Full document name used in headings/links. */
  label: string;
  /** Compact label for nav/footer links. */
  shortLabel: string;
  /** One-line summary shown in the dashboard Settings card. */
  blurb: string;
}

export const LEGAL_DOCS: LegalDoc[] = [
  {
    href: "/terms",
    label: "Terms of Service",
    shortLabel: "Terms",
    blurb: "The agreement for using ApexBuddy, your content, and the limits of a free service.",
  },
  {
    href: "/privacy",
    label: "Privacy Policy",
    shortLabel: "Privacy",
    blurb: "What ApexBuddy reads from Google and YouTube, how it is stored, and how to delete it.",
  },
  {
    href: "/cookies",
    label: "Cookie Policy",
    shortLabel: "Cookies",
    blurb: "The handful of essential cookies and browser-storage keys ApexBuddy uses — nothing else.",
  },
  {
    href: "/acceptable-use",
    label: "Acceptable Use Policy",
    shortLabel: "Acceptable Use",
    blurb: "Ground rules for sounds, chat commands, YouTube content and keeping the service secure.",
  },
];
