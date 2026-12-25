import { describe, expect, it } from "vitest";
import { googleAvatarFromMetadata, initialsOf, normalizeAvatarUrl, resolveAvatarSrc } from "@/lib/avatar";

describe("channel avatar helpers", () => {
  it("keeps https avatar URLs on Google hosts intact", () => {
    expect(
      normalizeAvatarUrl("https://yt3.googleusercontent.com/ytc/AIdro_avatar=s240-c-k-c0x00ffffff-no-rj"),
    ).toBe("https://yt3.googleusercontent.com/ytc/AIdro_avatar=s240-c-k-c0x00ffffff-no-rj");
    expect(normalizeAvatarUrl("https://yt3.ggpht.com/ytc/legacy-avatar=s240")).toBe(
      "https://yt3.ggpht.com/ytc/legacy-avatar=s240",
    );
  });

  it("upgrades protocol-relative and plain http URLs to https and trims whitespace", () => {
    expect(normalizeAvatarUrl("//yt3.ggpht.com/ytc/legacy-avatar")).toBe(
      "https://yt3.ggpht.com/ytc/legacy-avatar",
    );
    expect(normalizeAvatarUrl("http://yt3.googleusercontent.com/ytc/avatar")).toBe(
      "https://yt3.googleusercontent.com/ytc/avatar",
    );
    expect(normalizeAvatarUrl("  https://yt3.googleusercontent.com/ytc/avatar  ")).toBe(
      "https://yt3.googleusercontent.com/ytc/avatar",
    );
  });

  it("rejects empty, malformed and non-web URLs", () => {
    for (const value of [
      null,
      undefined,
      "",
      "   ",
      "not a url",
      "javascript:alert(1)",
      "data:image/svg+xml,<svg/>",
      "ftp://yt3.ggpht.com/avatar",
    ]) {
      expect(normalizeAvatarUrl(value), String(value)).toBeNull();
    }
  });

  it("falls back to the Google account avatar from user metadata only when needed", () => {
    const metadata = { avatar_url: "https://lh3.googleusercontent.com/a/account-avatar=s96-c" };
    expect(resolveAvatarSrc("https://yt3.ggpht.com/ytc/channel-avatar", metadata)).toBe(
      "https://yt3.ggpht.com/ytc/channel-avatar",
    );
    expect(resolveAvatarSrc("", metadata)).toBe("https://lh3.googleusercontent.com/a/account-avatar=s96-c");
    expect(resolveAvatarSrc(null, { picture: "http://lh3.googleusercontent.com/a/picture" })).toBe(
      "https://lh3.googleusercontent.com/a/picture",
    );
    expect(googleAvatarFromMetadata(null)).toBeNull();
    expect(googleAvatarFromMetadata({ avatar_url: 42 })).toBeNull();
    expect(resolveAvatarSrc(undefined, {})).toBeNull();
  });

  it("derives up to two uppercase initials with an AB fallback", () => {
    expect(initialsOf("ApexBuddy Test Channel")).toBe("AT");
    expect(initialsOf("Test Streamer")).toBe("TS");
    expect(initialsOf("apex")).toBe("AP");
    expect(initialsOf("  !!!  ")).toBe("AB");
    expect(initialsOf("")).toBe("AB");
    expect(initialsOf(null)).toBe("AB");
  });
});
