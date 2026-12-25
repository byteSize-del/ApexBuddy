import { describe, expect, it } from "vitest";
import {
  isMissingRpcError,
  parseViewerPointsStats,
  viewerKeyFor,
  viewerKeyForName,
  viewerSearchOrFilter,
} from "@/lib/points";

describe("viewer points helpers", () => {
  it("parses viewer_points_stats jsonb defensively", () => {
    expect(
      parseViewerPointsStats({
        viewer_count: 42,
        with_points_count: "7",
        total_points: 1234,
        total_earned: "2000",
        total_spent: -5,
      }),
    ).toEqual({
      viewer_count: 42,
      with_points_count: 7,
      total_points: 1234,
      total_earned: 2000,
      total_spent: 0,
    });
    expect(parseViewerPointsStats(null)).toBeNull();
    expect(parseViewerPointsStats([])).toBeNull();
    expect(parseViewerPointsStats({ unrelated: true })).toBeNull();
  });

  it("detects missing RPCs from migration 0004", () => {
    expect(isMissingRpcError({ code: "PGRST202", message: "Could not find the function" })).toBe(true);
    expect(isMissingRpcError({ code: "42883", message: "function public.viewer_points_stats() does not exist" })).toBe(true);
    expect(isMissingRpcError({ code: "PGRST301", message: "JWT expired" })).toBe(false);
    expect(isMissingRpcError(new Error("network down"))).toBe(false);
    expect(isMissingRpcError(null)).toBe(false);
  });

  it("builds a PostgREST or-filter only for non-empty terms", () => {
    expect(viewerSearchOrFilter("night owl")).toBe(
      "display_name.ilike.%night owl%,viewer_key.ilike.%night owl%",
    );
    expect(viewerSearchOrFilter("   ")).toBeNull();
    expect(viewerSearchOrFilter("")).toBeNull();
  });

  it("keeps viewer keys deterministic", () => {
    expect(viewerKeyForName("  Night   Owl ")).toBe("name:night owl");
    expect(viewerKeyFor("UC123", "NightOwl")).toBe("yt:UC123");
    expect(viewerKeyFor(null, "NightOwl")).toBe("name:nightowl");
  });
});
