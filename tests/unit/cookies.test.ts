import { describe, expect, it } from "vitest";
import { isHttpsRequestLike, supabaseCookieOptions } from "@/lib/supabase/cookie-options";
import { YT_COOKIE_MAX_AGE_SEC } from "@/lib/constants";
import { youtubeCookieOptions } from "@/lib/server/youtube-session";

describe("cookie options", () => {
  it("gives Supabase auth cookies Lax, root-path and HTTPS-only secure flag", () => {
    expect(supabaseCookieOptions(true)).toEqual({ path: "/", sameSite: "lax", secure: true });
    expect(supabaseCookieOptions(false)).toEqual({ path: "/", sameSite: "lax", secure: false });
  });

  it("makes the YouTube token cookie HttpOnly, Lax, scoped to / and short-lived", () => {
    const options = youtubeCookieOptions(true, YT_COOKIE_MAX_AGE_SEC);
    expect(options).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 3300,
    });
  });

  it("detects HTTPS from the direct protocol or proxy header", () => {
    expect(isHttpsRequestLike({ protocol: "https:", forwardedProto: null })).toBe(true);
    expect(isHttpsRequestLike({ protocol: "http:", forwardedProto: "https,http" })).toBe(true);
    expect(isHttpsRequestLike({ protocol: "http:", forwardedProto: null })).toBe(false);
    expect(isHttpsRequestLike({ protocol: "http:", forwardedProto: "http" })).toBe(false);
  });
});
