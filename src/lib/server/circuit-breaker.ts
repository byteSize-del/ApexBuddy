export type CircuitState = "closed" | "open" | "half_open";

export interface CircuitPermit {
  allowed: boolean;
  /** Seconds until a retry is allowed when `allowed` is false. */
  retryAfterSec: number;
}

export interface CircuitBreakerOptions {
  /** Consecutive upstream failures needed to open the circuit. */
  failureThreshold?: number;
  /** How long the circuit stays open before a single half-open probe is allowed. */
  cooldownMs?: number;
  now?: () => number;
}

/**
 * Small in-process circuit breaker for the YouTube relay.
 * Keeps a failing upstream from being hammered on every chat poll; after the
 * cooldown a single half-open probe decides whether to close the circuit again.
 */
export class CircuitBreaker {
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;

  private state: CircuitState = "closed";
  private consecutiveFailures = 0;
  private openedUntil = 0;
  private probeInFlight = false;

  constructor(options: CircuitBreakerOptions = {}) {
    this.failureThreshold = Math.max(1, options.failureThreshold ?? 5);
    this.cooldownMs = Math.max(1000, options.cooldownMs ?? 30_000);
    this.now = options.now ?? Date.now;
  }

  canRequest(): CircuitPermit {
    const now = this.now();
    if (this.state === "closed") return { allowed: true, retryAfterSec: 0 };

    if (this.state === "open") {
      if (now < this.openedUntil) {
        return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((this.openedUntil - now) / 1000)) };
      }
      this.state = "half_open";
      this.probeInFlight = true;
      return { allowed: true, retryAfterSec: 0 };
    }

    // half_open: only one probe at a time.
    if (this.probeInFlight) {
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((this.openedUntil - now) / 1000)) };
    }
    this.probeInFlight = true;
    return { allowed: true, retryAfterSec: 0 };
  }

  recordSuccess(): void {
    this.state = "closed";
    this.consecutiveFailures = 0;
    this.openedUntil = 0;
    this.probeInFlight = false;
  }

  recordFailure(): void {
    const now = this.now();
    this.probeInFlight = false;

    if (this.state === "half_open") {
      this.open(now);
      return;
    }

    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= this.failureThreshold) {
      this.open(now);
    }
  }

  snapshot(): {
    state: CircuitState;
    consecutiveFailures: number;
    retryAfterSec: number;
  } {
    const now = this.now();
    return {
      state: this.state,
      consecutiveFailures: this.consecutiveFailures,
      retryAfterSec:
        this.state === "open" && this.openedUntil > now
          ? Math.max(1, Math.ceil((this.openedUntil - now) / 1000))
          : 0,
    };
  }

  private open(now: number): void {
    this.state = "open";
    this.openedUntil = now + this.cooldownMs;
    this.probeInFlight = false;
  }
}
