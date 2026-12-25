import { describe, expect, it } from "vitest";
import { buildPublicCommandsUrl, resolveChannelSlug, slugifyChannelName } from "@/lib/public-commands";

describe("public commands helpers", () => {
  it("slugifies handles, spaces, punctuation, and caps length", () => {
    expect(slugifyChannelName("  @Pixel Pilot!!  ")).toBe("pixel-pilot");
    expect(slugifyChannelName("Volt_X Esports")).toBe("volt-x-esports");
    expect(slugifyChannelName("a".repeat(80)).length).toBe(42);
    expect(slugifyChannelName("   ")).toBe("");
  });

  it("picks explicit public_slug, then channel title, then channel id", () => {
    expect(
      resolveChannelSlug({
        public_slug: "custom-slug",
        yt_channel_title: "Ignored Title",
        yt_channel_id: "UC1234",
      }),
    ).toBe("custom-slug");
    expect(
      resolveChannelSlug({
        public_slug: null,
        yt_channel_title: "Apex Blitz",
        yt_channel_id: "UC1234",
      }),
    ).toBe("apex-blitz");
    expect(
      resolveChannelSlug({
        public_slug: null,
        yt_channel_title: "!",
        yt_channel_id: "UC987654",
      }),
    ).toBe("uc987654");
    expect(resolveChannelSlug({})).toBeNull();
  });

  it("builds clean public commands URLs with normalized origin and slug", () => {
    expect(buildPublicCommandsUrl("Apex Blitz")).toBe("https://apexbuddy.vercel.app/commands/apex-blitz");
    expect(buildPublicCommandsUrl("@volt-x", "https://apexbuddy.amplify.app/")).toBe(
      "https://apexbuddy.amplify.app/commands/volt-x",
    );
  });
});
