/**
 * Resilient supervisor for a single Realtime Broadcast channel.
 *
 * A naive "remove the old channel, then create a new one" retry loop tears itself
 * down: removeChannel() emits CLOSED synchronously to the old subscription callback,
 * which looks like a fresh failure and schedules another retry. The dashboard then
 * flips between "Relay linking…" and "Relay live" forever.
 *
 * This helper detaches and disposes the old channel before closing it, ignores every
 * status event from anything but the current channel, and cancels a pending retry as
 * soon as the channel is SUBSCRIBED.
 */

export type RelayStatus = "connecting" | "live" | "offline";

export interface RelayChannel {
  subscribe(callback: (status: string, err?: unknown) => void): unknown;
}

export interface RelayConnectionOptions<C extends RelayChannel> {
  /** Creates a fresh channel (not yet subscribed). */
  create: () => C;
  /**
   * Tears a channel down; may emit CLOSED synchronously and may return a Promise
   * (like `supabase.removeChannel()`). When a Promise is returned, the next
   * `create()` waits for it (up to `disposeTimeoutMs`) so `supabase.channel(topic)`
   * never hands back the retiring channel instance.
   */
  dispose: (channel: C) => unknown;
  onStatus?: (status: RelayStatus) => void;
  /** Optional diagnostic callback invoked on CHANNEL_ERROR / TIMED_OUT. */
  onError?: (status: string, error?: unknown) => void;
  /** Mirrors the active channel (null while waiting for a retry or after dispose). */
  onChannel?: (channel: C | null) => void;
  /** Backoff for the next attempt after `failures` consecutive failures (1-based). */
  retryDelayMs?: (failures: number) => number;
  /** Upper bound for waiting on an async `dispose()` before creating the next channel. */
  disposeTimeoutMs?: number;
}

export interface RelayConnection {
  /** Drops the current channel, cancels a pending retry and connects again (e.g. on "online"). */
  reconnect: () => void;
  /** Stops supervising and releases the current channel. Idempotent. */
  dispose: () => void;
}

const FAILURE_STATUSES = new Set(["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"]);
const DEFAULT_DISPOSE_TIMEOUT_MS = 1500;

export function defaultRelayRetryDelayMs(failures: number): number {
  const step = Math.max(0, failures - 1);
  return Math.min(1500 * Math.pow(2, step), 30_000);
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

function withTimeout(promise: PromiseLike<unknown>, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    Promise.resolve(promise).then(finish, finish);
  });
}

export function connectRelayChannel<C extends RelayChannel>({
  create,
  dispose: disposeChannel,
  onStatus,
  onError,
  onChannel,
  retryDelayMs = defaultRelayRetryDelayMs,
  disposeTimeoutMs = DEFAULT_DISPOSE_TIMEOUT_MS,
}: RelayConnectionOptions<C>): RelayConnection {
  let disposed = false;
  let epoch = 0;
  let current: C | null = null;
  let pendingDispose: Promise<void> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let failures = 0;

  const clearRetry = () => {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const release = () => {
    const stale = current;
    if (!stale) return;
    // Detach before closing: dispose() can emit CLOSED synchronously, and that event
    // must not be handled as a new failure of the channel we are retiring.
    current = null;
    onChannel?.(null);
    const result = disposeChannel(stale);
    if (isThenable(result)) {
      const tracked = withTimeout(result, disposeTimeoutMs).finally(() => {
        if (pendingDispose === tracked) pendingDispose = null;
      });
      pendingDispose = tracked;
    }
  };

  const scheduleRetry = () => {
    clearRetry();
    retryTimer = setTimeout(() => {
      retryTimer = null;
      connect();
    }, retryDelayMs(failures));
  };

  const handleStatus = (channel: C, status: string, err?: unknown) => {
    if (disposed || current !== channel) return;
    if (status === "SUBSCRIBED") {
      failures = 0;
      clearRetry();
      onStatus?.("live");
      return;
    }
    if (!FAILURE_STATUSES.has(status)) return;

    if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
      onError?.(status, err);
    }

    release();
    onStatus?.("offline");
    failures += 1;
    scheduleRetry();
  };

  const openChannel = (attemptEpoch: number) => {
    if (disposed || attemptEpoch !== epoch) return;
    const next = create();
    current = next;
    onChannel?.(next);
    next.subscribe((status, err) => handleStatus(next, status, err));
  };

  function connect() {
    if (disposed) return;
    epoch += 1;
    const attemptEpoch = epoch;
    clearRetry();
    release();
    onStatus?.("connecting");
    if (pendingDispose) {
      void pendingDispose.then(() => openChannel(attemptEpoch));
      return;
    }
    openChannel(attemptEpoch);
  }

  connect();

  return {
    reconnect: () => {
      if (!disposed) connect();
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      epoch += 1;
      clearRetry();
      release();
    },
  };
}
