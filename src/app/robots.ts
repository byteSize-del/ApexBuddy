import type { MetadataRoute } from "next";
import { DEFAULT_PUBLIC_ORIGIN } from "@/lib/public-commands";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/commands/", "/privacy", "/terms", "/cookies", "/acceptable-use"],
        disallow: ["/dashboard", "/overlay", "/api/", "/auth/"],
      },
    ],
    sitemap: `${DEFAULT_PUBLIC_ORIGIN}/sitemap.xml`,
    host: DEFAULT_PUBLIC_ORIGIN,
  };
}
