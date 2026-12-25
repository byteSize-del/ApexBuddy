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
  subscribe(callback: (status: string) => void): unknown;
}

export interface RelayConnectionOptions<C extends RelayChannel> {
  /** Creates a fresh channel (not yet subscribed). */
  create: () => C;
  /** Tears a channel down; may trigger its subscribe callback with CLOSED synchronously. */
  dispose: (channel: C) => void;
  onStatus?: (status: RelayStatus) => void;
  /** Mirrors the active channel (null while waiting for a retry or after dispose). */
  onChannel?: (channel: C | null) => void;
  /** Backoff for the next attempt after `failures` consecutive failures (1-based). */
  retryDelayMs?: (failures: number) => number;
}

export interface RelayConnection {
  /** Drops the current channel, cancels a pending retry and connects again (e.g. on "online"). */
  reconnect: () => void;
  /** Stops supervising and releases the current channel. Idempotent. */
  dispose: () => void;
}

const FAILURE_STATUSES = new Set(["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"]);

export function defaultRelayRetryDelayMs(failures: number): number {
  return Math.min(1000 * failures + 400, 8000);
}

export function connectRelayChannel<C extends RelayChannel>({
  create,
  dispose: disposeChannel,
  onStatus,
  onChannel,
  retryDelayMs = defaultRelayRetryDelayMs,
}: RelayConnectionOptions<C>): RelayConnection {
  let disposed = false;
  let current: C | null = null;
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
    disposeChannel(stale);
  };

  const scheduleRetry = () => {
    clearRetry();
    retryTimer = setTimeout(() => {
      retryTimer = null;
      connect();
    }, retryDelayMs(failures));
  };

  const handleStatus = (channel: C, status: string) => {
    if (disposed || current !== channel) return;
    if (status === "SUBSCRIBED") {
      failures = 0;
      clearRetry();
      onStatus?.("live");
      return;
    }
    if (!FAILURE_STATUSES.has(status)) return;

    release();
    onStatus?.("offline");
    failures += 1;
    scheduleRetry();
  };

  function connect() {
    if (disposed) return;
    clearRetry();
    release();
    onStatus?.("connecting");
    const next = create();
    current = next;
    onChannel?.(next);
    next.subscribe((status) => handleStatus(next, status));
  }

  connect();

  return {
    reconnect: () => {
      if (!disposed) connect();
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      clearRetry();
      release();
    },
  };
}
