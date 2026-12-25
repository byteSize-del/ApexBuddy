export function supabaseCspOrigins(rawUrl: string | undefined): { https: string; wss: string } {
  const raw = rawUrl?.trim();
  if (raw) {
    try {
      const url = new URL(raw);
      const wsProtocol = url.protocol === "http:" ? "ws:" : "wss:";
      return { https: url.origin, wss: `${wsProtocol}//${url.host}` };
    } catch {
      /* fall through to wildcard */
    }
  }
  return { https: "https://*.supabase.co", wss: "wss://*.supabase.co" };
}

export function buildContentSecurityPolicy(options?: {
  dev?: boolean;
  supabaseUrl?: string;
}): string {
  const dev = options?.dev ?? process.env.NODE_ENV === "development";
  const supabase = supabaseCspOrigins(options?.supabaseUrl ?? process.env.NEXT_PUBLIC_SUPABASE_URL);
  const devScript = dev ? " 'unsafe-eval'" : "";
  const devConnect = dev ? " ws://localhost:* ws://127.0.0.1:* http://localhost:* http://127.0.0.1:*" : "";

  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${devScript}`,
    "style-src 'self' 'unsafe-inline'",
    // yt3.googleusercontent.com and yt3.ggpht.com are both used for channel avatars.
    "img-src 'self' data: blob: https://*.googleusercontent.com https://*.ggpht.com https://i.ytimg.com https://*.supabase.co",
    "font-src 'self' data:",
    "media-src 'self' blob: data: https: http:",
    `connect-src 'self' ${supabase.https} ${supabase.wss} https://www.googleapis.com${devConnect}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  return directives.join("; ");
}

export function buildSecurityHeaders(options?: { dev?: boolean; supabaseUrl?: string }): Array<{ key: string; value: string }> {
  return [
    { key: "Content-Security-Policy", value: buildContentSecurityPolicy(options) },
    // HSTS is ignored over plain HTTP (localhost dev), so it is safe to send everywhere.
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    // The overlay key travels in the URL query string; never leak it in Referer headers.
    { key: "Referrer-Policy", value: "no-referrer" },
    {
      key: "Permissions-Policy",
      value:
        "camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=()",
    },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ];
}
