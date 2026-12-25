import { describe, expect, it } from "vitest";
import { sanitizeSearch } from "@/lib/search";

describe("sanitizeSearch", () => {
  it("strips PostgREST filter syntax and SQL wildcards", () => {
    expect(sanitizeSearch('!boom, viewer"x" (test) %_*\\')).toBe("!boom viewer x test");
  });

  it("collapses whitespace, trims and caps length", () => {
    expect(sanitizeSearch("  night   owl  ")).toBe("night owl");
    expect(sanitizeSearch("a".repeat(200), 60)).toHaveLength(60);
  });

  it("returns an empty string for filter-only input", () => {
    expect(sanitizeSearch("%,()*\\")).toBe("");
  });
});
