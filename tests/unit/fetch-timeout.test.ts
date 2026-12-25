import { describe, expect, it, vi } from "vitest";
import {
  createTimeoutFetch,
  SUPABASE_FETCH_TIMEOUT_MS,
  withTimeoutSignal,
} from "@/lib/supabase/fetch-timeout";

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function waitForAbort(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    signal.addEventListener("abort", () => resolve(), { once: true });
  });
}

describe("Supabase fetch timeout", () => {
  it("keeps the 10 second default timeout", () => {
    expect(SUPABASE_FETCH_TIMEOUT_MS).toBe(10_000);
  });

  it("aborts with a timeout when no caller signal is given", async () => {
    const signal = withTimeoutSignal(undefined, 20);
    await waitForAbort(signal);
    expect(signal.aborted).toBe(true);
  });

  it("aborts when the caller signal aborts first (e.g. PostgREST abortSignal)", () => {
    const caller = new AbortController();
    const combined = withTimeoutSignal(caller.signal, 60_000);
    expect(combined.aborted).toBe(false);
    caller.abort();
    expect(combined.aborted).toBe(true);
  });

  it("wraps fetch, forwards init, and aborts the underlying request on timeout", async () => {
    let seenSignal: AbortSignal | undefined;
    let seenMethod: string | undefined;
    const fetchImpl = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      seenMethod = init?.method;
      seenSignal = init?.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      });
    });

    const timedFetch = createTimeoutFetch(25, fetchImpl);
    await expect(timedFetch("https://example.test/rest/v1", { method: "POST" })).rejects.toThrow("aborted");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(seenMethod).toBe("POST");
    expect(seenSignal?.aborted).toBe(true);
  });

  it("forwards a successful response untouched", async () => {
    const response = new Response("{}", { status: 200 });
    const fetchImpl = vi.fn(async () => response);
    const timedFetch = createTimeoutFetch(1_000, fetchImpl);
    const caller = new AbortController();
    await expect(timedFetch("/x", { signal: caller.signal })).resolves.toBe(response);
    await delay(0);
    expect(caller.signal.aborted).toBe(false);
  });
});
