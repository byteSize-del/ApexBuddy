#!/usr/bin/env node
/**
 * Dependency-free latency / error load check for ApexBuddy.
 *
 * Checks against production-like P95 budgets:
 *   - GET /api/health  → P95 ≤ 300 ms  (no dependencies)
 *   - GET /api/ready   → P95 ≤ 2000 ms (includes one Supabase round trip)
 *   - GET /api/youtube/videos?... → P95 ≤ 1500 ms (needs real session + YouTube cookies)
 *
 * Usage:
 *   node scripts/load-check.mjs --base-url https://your-app.vercel.app
 *   LOAD_CHECK_COOKIE="<Cookie header value>" node scripts/load-check.mjs --base-url https://your-app.vercel.app
 *
 * The relay check is skipped unless LOAD_CHECK_COOKIE is set (or --require-relay is passed).
 * LOAD_CHECK_COOKIE must contain the browser cookies of a signed-in user whose YouTube
 * token is fresh (sb-…-auth-token and ab_yt_token/ab_yt_at). It is sent only to the target
 * origin and is never printed. Run against production with a tiny sample count — the relay
 * consumes YouTube quota (1 unit per sample) and the per-user relay limit is 240 req/min.
 */
import { performance } from "node:perf_hooks";

const HELP = `ApexBuddy load check

Options:
  --base-url URL          Target origin (default: $LOAD_CHECK_BASE_URL or http://localhost:3000)
  --health-samples N      Health requests to time (default: 40)
  --health-p95-ms N       Health P95 budget in ms (default: 300)
  --ready-samples N       Readiness requests to time (default: 20)
  --ready-p95-ms N        Readiness P95 budget in ms (default: 2000)
  --relay-samples N       Relay requests to time (default: 20)
  --relay-p95-ms N        Relay P95 budget in ms (default: 1500)
  --concurrency N         Parallel requests per batch (default: 4)
  --timeout-ms N          Per-request timeout (default: 10000)
  --skip-ready            Skip /api/ready
  --skip-relay            Skip the relay check
  --require-relay         Fail if LOAD_CHECK_COOKIE is not set instead of skipping
  --json                  Print the summary as JSON instead of a table
  --help                  Show this help

Environment:
  LOAD_CHECK_BASE_URL     Default for --base-url
  LOAD_CHECK_COOKIE       Cookie header used only for the relay check (never printed)
  LOAD_CHECK_RELAY_PATH   Relay path (default: /api/youtube/videos?part=snippet&id=dQw4w9WgXcQ)
`;

function fail(message, code = 2) {
  console.error(`load-check: ${message}`);
  process.exit(code);
}

function positiveInt(raw, name) {
  const value = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(value) || value < 1) fail(`${name} must be a positive integer`);
  return value;
}

function parseArgs(argv) {
  const options = {
    baseUrl: process.env.LOAD_CHECK_BASE_URL?.trim() || "http://localhost:3000",
    healthSamples: 40,
    healthP95: 300,
    readySamples: 20,
    readyP95: 2000,
    relaySamples: 20,
    relayP95: 1500,
    concurrency: 4,
    timeoutMs: 10_000,
    relayPath: process.env.LOAD_CHECK_RELAY_PATH?.trim() || "/api/youtube/videos?part=snippet&id=dQw4w9WgXcQ",
    skipReady: false,
    skipRelay: false,
    requireRelay: false,
    json: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      const value = argv[i + 1];
      if (value === undefined) fail(`missing value for ${arg}`);
      i += 1;
      return value;
    };
    switch (arg) {
      case "--help":
      case "-h":
        console.log(HELP);
        process.exit(0);
        break;
      case "--base-url":
        options.baseUrl = next();
        break;
      case "--health-samples":
        options.healthSamples = positiveInt(next(), "--health-samples");
        break;
      case "--health-p95-ms":
        options.healthP95 = positiveInt(next(), "--health-p95-ms");
        break;
      case "--ready-samples":
        options.readySamples = positiveInt(next(), "--ready-samples");
        break;
      case "--ready-p95-ms":
        options.readyP95 = positiveInt(next(), "--ready-p95-ms");
        break;
      case "--relay-samples":
        options.relaySamples = positiveInt(next(), "--relay-samples");
        break;
      case "--relay-p95-ms":
        options.relayP95 = positiveInt(next(), "--relay-p95-ms");
        break;
      case "--concurrency":
        options.concurrency = positiveInt(next(), "--concurrency");
        break;
      case "--timeout-ms":
        options.timeoutMs = positiveInt(next(), "--timeout-ms");
        break;
      case "--skip-ready":
        options.skipReady = true;
        break;
      case "--skip-relay":
        options.skipRelay = true;
        break;
      case "--require-relay":
        options.requireRelay = true;
        break;
      case "--json":
        options.json = true;
        break;
      default:
        fail(`unknown option ${arg} (try --help)`);
    }
  }
  let parsed;
  try {
    parsed = new URL(options.baseUrl);
  } catch {
    fail(`invalid --base-url: ${options.baseUrl}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") fail("--base-url must be http(s)");
  options.baseUrl = parsed.origin;
  return options;
}

function percentile(sorted, fraction) {
  if (sorted.length === 0) return 0;
  const rank = Math.max(0, Math.min(sorted.length - 1, Math.ceil(fraction * sorted.length) - 1));
  return sorted[rank];
}

function summarize(durations, totalRequests) {
  const sorted = [...durations].sort((a, b) => a - b);
  const round = (value) => Math.round(value);
  return {
    requests: totalRequests,
    ok: durations.length,
    errors: totalRequests - durations.length,
    p50Ms: round(percentile(sorted, 0.5)),
    p95Ms: round(percentile(sorted, 0.95)),
    p99Ms: round(percentile(sorted, 0.99)),
    maxMs: round(sorted.length > 0 ? sorted[sorted.length - 1] : 0),
  };
}

async function timedRequest(url, { cookie, timeoutMs }) {
  const startedAt = performance.now();
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    // Drain the body so undici releases the connection and we measure full response time.
    await response.arrayBuffer().catch(() => undefined);
    const durationMs = performance.now() - startedAt;
    return { durationMs, status: response.status };
  } catch (err) {
    const durationMs = performance.now() - startedAt;
    return {
      durationMs,
      status: 0,
      error: err instanceof Error && err.name === "TimeoutError" ? "timeout" : "network_error",
    };
  }
}

async function runTarget(name, url, { samples, concurrency, cookie, timeoutMs, expectedStatus = 200 }) {
  // One warm-up request (not counted) so cold route/module compilation does not pollute P95.
  await timedRequest(url, { cookie, timeoutMs });

  const durations = [];
  const statuses = new Map();
  let cursor = 0;
  const totalRequests = samples;

  async function worker() {
    while (cursor < totalRequests) {
      cursor += 1;
      const result = await timedRequest(url, { cookie, timeoutMs });
      const key = result.error ? result.error : String(result.status);
      statuses.set(key, (statuses.get(key) ?? 0) + 1);
      if (result.status === expectedStatus && !result.error) durations.push(result.durationMs);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, samples) }, () => worker()));
  const stats = summarize(durations, totalRequests);
  const statusBreakdown = Object.fromEntries([...statuses.entries()].sort());
  return { name, url, ...stats, expectedStatus, statusBreakdown };
}

function formatTable(rows) {
  const lines = [];
  for (const row of rows) {
    if (row.skipped) {
      lines.push(`${row.name.padEnd(7)} SKIPPED  ${row.reason}`);
      continue;
    }
    const status = row.passed ? "PASS" : "FAIL";
    lines.push(
      `${row.name.padEnd(7)} ${status}  n=${row.requests} ok=${row.ok} errors=${row.errors}  ` +
        `p50=${row.p50Ms}ms p95=${row.p95Ms}ms p99=${row.p99Ms}ms max=${row.maxMs}ms  ` +
        `budget=${row.budgetMs}ms  statuses=${JSON.stringify(row.statusBreakdown)}`,
    );
  }
  return lines.join("\n");
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const cookie = process.env.LOAD_CHECK_COOKIE?.trim() || "";
  const results = [];

  const targets = [
    { name: "health", path: "/api/health", samples: options.healthSamples, budgetMs: options.healthP95 },
  ];
  if (!options.skipReady) {
    targets.push({ name: "ready", path: "/api/ready", samples: options.readySamples, budgetMs: options.readyP95 });
  }

  for (const target of targets) {
    const row = await runTarget(target.name, `${options.baseUrl}${target.path}`, {
      samples: target.samples,
      concurrency: options.concurrency,
      timeoutMs: options.timeoutMs,
    });
    results.push({
      ...row,
      path: target.path,
      budgetMs: target.budgetMs,
      passed: row.errors === 0 && row.p95Ms <= target.budgetMs,
    });
  }

  if (options.skipRelay) {
    results.push({ name: "relay", skipped: true, reason: "disabled with --skip-relay" });
  } else if (!cookie) {
    if (options.requireRelay) fail("LOAD_CHECK_COOKIE is required for the relay check (or drop --require-relay)", 2);
    results.push({
      name: "relay",
      skipped: true,
      reason: "set LOAD_CHECK_COOKIE (signed-in Supabase + YouTube token cookies) to include the relay check",
    });
  } else {
    const row = await runTarget("relay", `${options.baseUrl}${options.relayPath}`, {
      samples: options.relaySamples,
      concurrency: options.concurrency,
      cookie,
      timeoutMs: options.timeoutMs,
    });
    results.push({
      ...row,
      path: options.relayPath.split("?")[0],
      budgetMs: options.relayP95,
      passed: row.errors === 0 && row.p95Ms <= options.relayP95,
    });
  }

  const failed = results.some((row) => !row.skipped && !row.passed);
  if (options.json) {
    console.log(JSON.stringify({ baseUrl: options.baseUrl, ok: !failed, results }, null, 2));
  } else {
    console.log(`ApexBuddy load check → ${options.baseUrl} (warm-up excluded, concurrency=${options.concurrency})`);
    console.log(formatTable(results));
    const relay = results.find((row) => row.name === "relay");
    if (relay && !relay.skipped && relay.statusBreakdown["401"]) {
      console.error("relay hint: 401 means LOAD_CHECK_COOKIE is missing an auth cookie or the YouTube token expired (reconnect YouTube).");
    }
    if (relay && !relay.skipped && relay.statusBreakdown["429"]) {
      console.error("relay hint: 429 means the per-user rate limit was hit — lower --relay-samples or wait a minute.");
    }
    console.log(failed ? "RESULT: FAIL (a budget or status check was exceeded)" : "RESULT: PASS");
  }
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error("load-check: unexpected error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
