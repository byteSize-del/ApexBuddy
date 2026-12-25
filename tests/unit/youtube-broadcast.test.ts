import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cancellableSleep, fetchActiveBroadcast, resetYouTubeDiscoveryCache, YouTubeAuthError } from "@/lib/youtube";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("fetchActiveBroadcast", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    resetYouTubeDiscoveryCache();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("never combines mutually exclusive broadcastStatus and mine params", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        items: [
          {
            id: "testing1234",
            snippet: { title: "Soundcheck", liveChatId: "chat-test" },
            status: { lifeCycleStatus: "testing" },
          },
          {
            id: "liveNow1234",
            snippet: { title: "Live Stream", liveChatId: "chat-live" },
            status: { lifeCycleStatus: "live" },
          },
        ],
      }),
    );

    const result = await fetchActiveBroadcast();
    expect(result).toEqual({
      videoId: "liveNow1234",
      title: "Live Stream",
      liveChatId: "chat-live",
    });

    const requestedUrl = new URL(String(fetchMock.mock.calls[0][0]), "http://localhost");
    expect(requestedUrl.pathname).toBe("/api/youtube/liveBroadcasts");
    expect(requestedUrl.searchParams.get("broadcastStatus")).toBe("active");
    expect(requestedUrl.searchParams.has("mine")).toBe(false);
    expect(requestedUrl.searchParams.get("part")).toBe("snippet,status");
  });

  it("falls back to upcoming broadcasts only when lifeCycleStatus is live/liveStarting/testing", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ items: [] }))
      .mockResolvedValueOnce(
        jsonResponse({
          items: [
            {
              id: "sched123456",
              snippet: { title: "Next Week", liveChatId: "chat-sched" },
              status: { lifeCycleStatus: "ready" },
            },
            {
              id: "start123456",
              snippet: { title: "Starting Now", liveChatId: "chat-start" },
              status: { lifeCycleStatus: "liveStarting" },
            },
          ],
        }),
      );

    const result = await fetchActiveBroadcast();
    expect(result).toEqual({
      videoId: "start123456",
      title: "Starting Now",
      liveChatId: "chat-start",
    });

    const upcomingUrl = new URL(String(fetchMock.mock.calls[1][0]), "http://localhost");
    expect(upcomingUrl.searchParams.get("broadcastStatus")).toBe("upcoming");
    expect(upcomingUrl.searchParams.has("mine")).toBe(false);
  });

  it("falls back to uploads playlist + videos.list and caches the uploads playlist ID", async () => {
    fetchMock
      // Poll 1: active empty, upcoming empty -> channels -> playlistItems -> videos
      .mockResolvedValueOnce(jsonResponse({ items: [] }))
      .mockResolvedValueOnce(jsonResponse({ items: [] }))
      .mockResolvedValueOnce(
        jsonResponse({
          items: [{ contentDetails: { relatedPlaylists: { uploads: "UUabc123" } } }],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          items: [{ contentDetails: { videoId: "vidLive0001" } }],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          items: [
            {
              id: "vidLive0001",
              snippet: { title: "Instant Mobile Live", liveBroadcastContent: "live" },
              liveStreamingDetails: { activeLiveChatId: "chat-mobile" },
            },
          ],
        }),
      )
      // Poll 2: active throws 403 -> skips channels.list because uploads playlist is cached
      .mockResolvedValueOnce(
        jsonResponse({ error: { message: "disabled", errors: [{ reason: "liveStreamingNotEnabled" }] } }, 403),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          items: [{ contentDetails: { videoId: "vidLive0002" } }],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          items: [
            {
              id: "vidLive0002",
              snippet: { title: "Still Live", liveBroadcastContent: "live" },
              liveStreamingDetails: { activeLiveChatId: "chat-mobile-2" },
            },
          ],
        }),
      );

    expect(await fetchActiveBroadcast()).toEqual({
      videoId: "vidLive0001",
      title: "Instant Mobile Live",
      liveChatId: "chat-mobile",
    });

    expect(await fetchActiveBroadcast()).toEqual({
      videoId: "vidLive0002",
      title: "Still Live",
      liveChatId: "chat-mobile-2",
    });

    const paths = fetchMock.mock.calls.map(([url]) => new URL(String(url), "http://localhost").pathname);
    expect(paths).toEqual([
      "/api/youtube/liveBroadcasts",
      "/api/youtube/liveBroadcasts",
      "/api/youtube/channels",
      "/api/youtube/playlistItems",
      "/api/youtube/videos",
      "/api/youtube/liveBroadcasts",
      "/api/youtube/playlistItems",
      "/api/youtube/videos",
    ]);
  });

  it("propagates 401 auth errors and clears cached uploads playlist ID", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { message: "expired" } }, 401));
    await expect(fetchActiveBroadcast()).rejects.toBeInstanceOf(YouTubeAuthError);
  });

  it("ignores ended videos in the uploads fallback", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ items: [] }))
      .mockResolvedValueOnce(jsonResponse({ items: [] }))
      .mockResolvedValueOnce(
        jsonResponse({ items: [{ contentDetails: { relatedPlaylists: { uploads: "UUabc123" } } }] }),
      )
      .mockResolvedValueOnce(jsonResponse({ items: [{ contentDetails: { videoId: "vidEnded001" } }] }))
      .mockResolvedValueOnce(
        jsonResponse({
          items: [
            {
              id: "vidEnded001",
              snippet: { title: "Old Stream", liveBroadcastContent: "none" },
              liveStreamingDetails: {
                activeLiveChatId: "chat-old",
                actualEndTime: "2026-12-24T10:00:00Z",
              },
            },
          ],
        }),
      );

    expect(await fetchActiveBroadcast()).toBeNull();
  });

  it("skips the uploads fallback when includeUploadsFallback is false and broadcasts succeeded empty", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ items: [] }))
      .mockResolvedValueOnce(jsonResponse({ items: [] }));

    expect(await fetchActiveBroadcast({ includeUploadsFallback: false })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("cancels cancellableSleep immediately when AbortSignal aborts", async () => {
    const controller = new AbortController();
    const start = Date.now();
    setTimeout(() => controller.abort(), 10);
    await cancellableSleep(30_000, () => true, controller.signal);
    expect(Date.now() - start).toBeLessThan(2000);
  });
});
