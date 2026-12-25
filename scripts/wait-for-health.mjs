#!/usr/bin/env node
/**
 * Waits until /api/health and /api/ready both report healthy.
 * Used after deploys (and available locally after `npm run start`).
 *
 * Usage:
 *   node scripts/wait-for-health.mjs --base-url http://localhost:3000
 *   node scripts/wait-for-health.mjs --base-url https://your-app.vercel.app --timeout-sec 180 --interval-sec 5
 *
 * Exit codes: 0 = healthy, 1 = timed out / still unhealthy.
 */
const HELP = `wait-for-health

Options:
  --base-url URL       Target origin (default: $HEALTH_BASE_URL or http://localhost:3000)
  --timeout-sec N      Total time to keep polling (default: 180)
  --interval-sec N     Delay between attempts in seconds (default: 5)
  --help               Show this help
`;

function fail(message) {
  console.error(`wait-for-health: ${message}`);
  process.exit(2);
}

function positiveNumber(raw, name) {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) fail(`${name} must be a positive number`);
  return value;
}

function parseArgs(argv) {
  const options = {
    baseUrl: process.env.HEALTH_BASE_URL?.trim() || "http://localhost:3000",
    timeoutSec: 180,
    intervalSec: 5,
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
      case "--timeout-sec":
        options.timeoutSec = positiveNumber(next(), "--timeout-sec");
        break;
      case "--interval-sec":
        options.intervalSec = positiveNumber(next(), "--interval-sec");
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function probe(url, expectedHttpStatus, expectedBodyStatus, timeoutMs) {
  const startedAt = Date.now();
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    const statusOk = response.status === expectedHttpStatus;
    const bodyOk = body && body.status === expectedBodyStatus;
    return {
      ok: statusOk && bodyOk,
      status: response.status,
      bodyStatus: body && typeof body.status === "string" ? body.status : "invalid_body",
      durationMs: Date.now() - startedAt,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      bodyStatus: err instanceof Error && err.name === "TimeoutError" ? "timeout" : "network_error",
      durationMs: Date.now() - startedAt,
    };
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const deadline = Date.now() + options.timeoutSec * 1000;
  let attempt = 0;

  while (true) {
    attempt += 1;
    // Allow enough time for /api/ready's own 3 s Supabase probe plus serverless latency.
    const perRequestTimeoutMs = 8000;
    const [health, ready] = await Promise.all([
      probe(`${options.baseUrl}/api/health`, 200, "ok", perRequestTimeoutMs),
      probe(`${options.baseUrl}/api/ready`, 200, "ready", perRequestTimeoutMs),
    ]);
    console.log(
      `attempt ${attempt}: health=${health.status || health.bodyStatus}${health.bodyStatus !== "ok" ? ` (${health.bodyStatus})` : ""} (${health.durationMs}ms) ` +
        `ready=${ready.status || ready.bodyStatus}${ready.bodyStatus !== "ready" ? ` (${ready.bodyStatus})` : ""} (${ready.durationMs}ms)`,
    );
    if (health.ok && ready.ok) {
      console.log(`healthy: ${options.baseUrl}/api/health and /api/ready both passed`);
      process.exit(0);
    }
    if (Date.now() + options.intervalSec * 1000 > deadline) break;
    await sleep(options.intervalSec * 1000);
  }

  console.error(`wait-for-health: not healthy after ${options.timeoutSec}s (${attempt} attempts)`);
  process.exit(1);
}

main().catch((err) => {
  console.error("wait-for-health: unexpected error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
