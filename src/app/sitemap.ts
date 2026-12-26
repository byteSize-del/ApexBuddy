import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";
import { LEGAL_DOCS, LEGAL_UPDATED } from "@/lib/legal";
import { DEFAULT_PUBLIC_ORIGIN, slugifyChannelName } from "@/lib/public-commands";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createTimeoutFetch } from "@/lib/supabase/fetch-timeout";

// Refresh sitemap every 5 minutes so newly linked channels are discovered automatically.
export const revalidate = 300;

interface PublicSlugRow {
  slug?: unknown;
  updated_at?: unknown;
}

function parseLegalDate(): Date {
  const parsed = Date.parse(LEGAL_UPDATED);
  return Number.isFinite(parsed) ? new Date(parsed) : new Date();
}

async function fetchPublicChannelEntries(): Promise<MetadataRoute.Sitemap> {
  const env = getSupabaseEnv();
  if (!env) return [];

  try {
    const supabase = createClient(env.url, env.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: createTimeoutFetch() },
    });
    const { data, error } = await supabase.rpc("get_public_channel_slugs");
    if (error || !Array.isArray(data)) return [];

    const entries: MetadataRoute.Sitemap = [];
    for (const row of data as PublicSlugRow[]) {
      const slug = typeof row?.slug === "string" ? slugifyChannelName(row.slug) : "";
      if (slug.length < 2) continue;
      const rawDate = typeof row?.updated_at === "string" ? Date.parse(row.updated_at) : NaN;
      entries.push({
        url: `${DEFAULT_PUBLIC_ORIGIN}/commands/${encodeURIComponent(slug)}`,
        lastModified: Number.isFinite(rawDate) ? new Date(rawDate) : undefined,
        changeFrequency: "daily",
        priority: 0.7,
      });
    }
    return entries;
  } catch {
    // Still emit all static public pages if Supabase is briefly unavailable.
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const legalUpdated = parseLegalDate();

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${DEFAULT_PUBLIC_ORIGIN}/`,
      lastModified: legalUpdated,
      changeFrequency: "weekly",
      priority: 1,
    },
    ...LEGAL_DOCS.map((doc) => ({
      url: `${DEFAULT_PUBLIC_ORIGIN}${doc.href}`,
      lastModified: legalUpdated,
      changeFrequency: "monthly" as const,
      priority: 0.5,
    })),
  ];

  const channelRoutes = await fetchPublicChannelEntries();
  return [...staticRoutes, ...channelRoutes];
}
