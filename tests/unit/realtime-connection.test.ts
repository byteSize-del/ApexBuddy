import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  connectRelayChannel,
  defaultRelayRetryDelayMs,
  type RelayChannel,
  type RelayStatus,
} from "@/lib/realtime-connection";

class FakeChannel implements RelayChannel {
  disposed = false;
  private callback: ((status: string, err?: unknown) => void) | null = null;

  constructor(readonly id: number) {}

  subscribe(callback: (status: string, err?: unknown) => void) {
    this.callback = callback;
    return this;
  }

  emit(status: string, err?: unknown) {
    this.callback?.(status, err);
  }
}

interface HarnessOptions {
  /** Simulates supabase removeChannel(): leave() emits CLOSED synchronously. */
  emitClosedOnDispose?: boolean;
  retryDelayMs?: (failures: number) => number;
}

function createHarness(options: HarnessOptions = {}) {
  const channels: FakeChannel[] = [];
  const statuses: RelayStatus[] = [];
  const active: (FakeChannel | null)[] = [];
  let disposeCalls = 0;

  const relay = connectRelayChannel<FakeChannel>({
    create: () => {
      const channel = new FakeChannel(channels.length + 1);
      channels.push(channel);
      return channel;
    },
    dispose: (channel) => {
      channel.disposed = true;
      disposeCalls += 1;
      if (options.emitClosedOnDispose ?? true) channel.emit("CLOSED");
    },
    onStatus: (status) => statuses.push(status),
    onChannel: (channel) => active.push(channel),
    retryDelayMs: options.retryDelayMs,
  });

  return { relay, channels, statuses, active, disposeCalls: () => disposeCalls };
}

describe("connectRelayChannel", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("stays live without reconnecting when the first join succeeds", () => {
    const h = createHarness();
    expect(h.channels).toHaveLength(1);
    expect(h.active).toEqual([h.channels[0]]);

    h.channels[0].emit("SUBSCRIBED");
    expect(h.statuses).toEqual(["connecting", "live"]);

    vi.advanceTimersByTime(10 * 60_000);
    expect(h.channels).toHaveLength(1);
    expect(h.disposeCalls()).toBe(0);
    expect(h.statuses).toEqual(["connecting", "live"]);
  });

  it("recovers after a channel error without entering a reconnect loop", () => {
    const h = createHarness();

    h.channels[0].emit("SUBSCRIBED");
    h.channels[0].emit("CHANNEL_ERROR");
    expect(h.statuses).toEqual(["connecting", "live", "offline"]);
    expect(h.channels[0].disposed).toBe(true);
    expect(h.active).toEqual([h.channels[0], null]);

    // No retry before the backoff elapses.
    vi.advanceTimersByTime(defaultRelayRetryDelayMs(1) - 1);
    expect(h.channels).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(h.channels).toHaveLength(2);
    expect(h.active).toEqual([h.channels[0], null, h.channels[1]]);

    h.channels[1].emit("SUBSCRIBED");
    expect(h.statuses).toEqual(["connecting", "live", "offline", "connecting", "live"]);

    // Regression: the synchronous CLOSED emitted while retiring channel 0 (and any
    // orphaned retry timer) must not tear down the healthy channel 1 afterwards.
    vi.advanceTimersByTime(10 * 60_000);
    expect(h.channels).toHaveLength(2);
    expect(h.channels[1].disposed).toBe(false);
    expect(h.disposeCalls()).toBe(1);
    expect(h.statuses).toEqual(["connecting", "live", "offline", "connecting", "live"]);
  });

  it("backs off across consecutive failures and resets after a successful join", () => {
    const h = createHarness();

    h.channels[0].emit("TIMED_OUT");
    vi.advanceTimersByTime(defaultRelayRetryDelayMs(1) - 1);
    expect(h.channels).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(h.channels).toHaveLength(2);

    h.channels[1].emit("CHANNEL_ERROR");
    vi.advanceTimersByTime(defaultRelayRetryDelayMs(2) - 1);
    expect(h.channels).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(h.channels).toHaveLength(3);

    // A successful join resets the failure count and cancels anything pending.
    h.channels[2].emit("SUBSCRIBED");
    vi.advanceTimersByTime(60_000);
    expect(h.channels).toHaveLength(3);

    h.channels[2].emit("CLOSED");
    vi.advanceTimersByTime(defaultRelayRetryDelayMs(1));
    expect(h.channels).toHaveLength(4);
    expect(h.channels[3].disposed).toBe(false);
  });

  it("caps exponential backoff at 30 seconds", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 50].map(defaultRelayRetryDelayMs)).toEqual([
      1500, 3000, 6000, 12000, 24000, 30000, 30000, 30000,
    ]);
  });

  it("replaces the channel once on reconnect() without scheduling a retry", () => {
    const h = createHarness();

    h.channels[0].emit("SUBSCRIBED");
    h.relay.reconnect();
    expect(h.channels[0].disposed).toBe(true);
    expect(h.channels).toHaveLength(2);
    expect(h.active).toEqual([h.channels[0], null, h.channels[1]]);

    h.channels[1].emit("SUBSCRIBED");
    vi.advanceTimersByTime(60_000);
    expect(h.channels).toHaveLength(2);
    expect(h.channels[1].disposed).toBe(false);
    expect(h.statuses).toEqual(["connecting", "live", "connecting", "live"]);
  });

  it("reconnect() cancels a pending retry before creating the new channel", () => {
    const h = createHarness();

    h.channels[0].emit("CHANNEL_ERROR");
    h.relay.reconnect();
    expect(h.channels).toHaveLength(2);

    // The earlier retry timer must not fire and replace the fresh channel.
    vi.advanceTimersByTime(60_000);
    expect(h.channels).toHaveLength(2);
    expect(h.channels[1].disposed).toBe(false);
    expect(h.statuses).toEqual(["connecting", "offline", "connecting"]);
  });

  it("dispose() cancels retries, releases the channel and ignores late events", () => {
    const h = createHarness();

    h.channels[0].emit("CHANNEL_ERROR");
    h.relay.dispose();
    expect(h.channels[0].disposed).toBe(true);
    expect(h.active).toEqual([h.channels[0], null]);
    expect(h.disposeCalls()).toBe(1);

    vi.advanceTimersByTime(60_000);
    h.channels[0].emit("SUBSCRIBED");
    h.relay.reconnect();
    h.relay.dispose();

    expect(h.channels).toHaveLength(1);
    expect(h.disposeCalls()).toBe(1);
    expect(h.statuses).toEqual(["connecting", "offline"]);
  });

  it("ignores intermediate statuses and events from non-current channels", () => {
    const h = createHarness();

    h.channels[0].emit("JOINING");
    expect(h.statuses).toEqual(["connecting"]);

    h.relay.reconnect();
    h.channels[1].emit("SUBSCRIBED");

    // A stale channel's failure must never take down the active connection.
    h.channels[0].emit("CHANNEL_ERROR");
    h.channels[0].emit("CLOSED");
    vi.advanceTimersByTime(60_000);

    expect(h.channels).toHaveLength(2);
    expect(h.statuses).toEqual(["connecting", "connecting", "live"]);
    expect(h.channels[1].disposed).toBe(false);
  });

  it("waits for async dispose() before creating the replacement channel", async () => {
    const channels: FakeChannel[] = [];
    const errors: Array<{ status: string; error?: unknown }> = [];
    let resolveDispose!: () => void;

    const relay = connectRelayChannel<FakeChannel>({
      create: () => {
        const channel = new FakeChannel(channels.length + 1);
        channels.push(channel);
        return channel;
      },
      dispose: (channel) => {
        channel.disposed = true;
        return new Promise<void>((resolve) => {
          resolveDispose = resolve;
        });
      },
      onError: (status, error) => errors.push({ status, error }),
    });

    const failure = new Error("Unauthorized");
    channels[0].emit("CHANNEL_ERROR", failure);
    expect(errors).toEqual([{ status: "CHANNEL_ERROR", error: failure }]);
    expect(channels).toHaveLength(1);

    relay.reconnect();
    // channel 0 is already detached, and channel 1 must NOT be created while dispose is pending.
    expect(channels).toHaveLength(1);

    resolveDispose();
    await vi.advanceTimersByTimeAsync(0);
    expect(channels).toHaveLength(2);

    channels[1].emit("SUBSCRIBED");
    relay.dispose();
  });

  it("proceeds after disposeTimeoutMs if async dispose() hangs and cancels cleanly on unmount", async () => {
    const channels: FakeChannel[] = [];
    const onError = vi.fn();

    const relay = connectRelayChannel<FakeChannel>({
      create: () => {
        const channel = new FakeChannel(channels.length + 1);
        channels.push(channel);
        return channel;
      },
      dispose: (channel) => {
        channel.disposed = true;
        return new Promise(() => {
          /* intentionally never settles */
        });
      },
      onError,
      disposeTimeoutMs: 500,
    });

    relay.reconnect();
    expect(channels).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(500);
    expect(channels).toHaveLength(2);

    // If disposed while waiting for teardown, no replacement channel is created.
    relay.reconnect();
    relay.dispose();
    await vi.advanceTimersByTimeAsync(1000);
    expect(channels).toHaveLength(2);
  });
});
