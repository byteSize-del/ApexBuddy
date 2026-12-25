/** Default timeout for Supabase browser/server requests (the YouTube relay keeps its own 20s timeout). */
export const SUPABASE_FETCH_TIMEOUT_MS = 10_000;

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/**
 * Returns a signal that aborts when either the caller signal aborts or the
 * timeout elapses. Uses AbortSignal.any when available (Node 20+, modern
 * browsers) and falls back to a linked AbortController on older runtimes.
 */
export function withTimeoutSignal(
  signal: AbortSignal | null | undefined,
  timeoutMs = SUPABASE_FETCH_TIMEOUT_MS,
): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeout;
  if (typeof AbortSignal.any === "function") return AbortSignal.any([signal, timeout]);

  const controller = new AbortController();
  const abort = () => {
    if (!controller.signal.aborted) controller.abort();
  };
  if (signal.aborted || timeout.aborted) {
    abort();
    return controller.signal;
  }
  signal.addEventListener("abort", abort, { once: true });
  timeout.addEventListener("abort", abort, { once: true });
  return controller.signal;
}

/**
 * Wraps fetch for the Supabase clients so a hung request can never stall the UI
 * or a route handler for more than `timeoutMs`, while preserving any caller
 * abort signal (for example PostgREST's `.abortSignal()`).
 */
export function createTimeoutFetch(timeoutMs = SUPABASE_FETCH_TIMEOUT_MS, fetchImpl?: FetchLike) {
  return (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const doFetch = fetchImpl ?? globalThis.fetch;
    return doFetch(input, {
      ...init,
      signal: withTimeoutSignal(init?.signal ?? undefined, timeoutMs),
    });
  };
}
