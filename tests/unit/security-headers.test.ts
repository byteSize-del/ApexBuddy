import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy, buildSecurityHeaders, supabaseCspOrigins } from "@/lib/security-headers";

describe("security headers", () => {
  it("derives Supabase https + websocket origins from the project URL", () => {
    expect(supabaseCspOrigins("https://abcd.supabase.co/")).toEqual({
      https: "https://abcd.supabase.co",
      wss: "wss://abcd.supabase.co",
    });
    expect(supabaseCspOrigins("not a url")).toEqual({
      https: "https://*.supabase.co",
      wss: "wss://*.supabase.co",
    });
  });

  it("locks down framing, referrers, MIME sniffing and browser features", () => {
    const headers = new Map(buildSecurityHeaders({ dev: false }).map((h) => [h.key, h.value]));
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Strict-Transport-Security")).toContain("max-age=63072000");
    expect(headers.get("Permissions-Policy")).toContain("camera=()");
    expect(headers.get("Permissions-Policy")).toContain("microphone=()");
    expect(headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
  });

  it("allows only self, Supabase and Google avatar/API origins in production CSP", () => {
    const csp = buildContentSecurityPolicy({ dev: false, supabaseUrl: "https://demo.supabase.co" });
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("connect-src 'self' https://demo.supabase.co wss://demo.supabase.co https://www.googleapis.com");
    expect(csp).toContain(
      "img-src 'self' data: blob: https://*.googleusercontent.com https://*.ggpht.com https://i.ytimg.com https://*.supabase.co",
    );
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).not.toContain("ws://localhost");
  });

  it("adds eval and local websocket origins only in development", () => {
    const csp = buildContentSecurityPolicy({ dev: true, supabaseUrl: "http://127.0.0.1:54321" });
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain("http://127.0.0.1:54321");
    expect(csp).toContain("ws://127.0.0.1:54321");
    expect(csp).toContain("ws://localhost:*");
  });
});
