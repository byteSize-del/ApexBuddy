import { NextResponse, type NextRequest } from "next/server";
import { logRequest, REQUEST_ID_HEADER, resolveRequestId } from "@/lib/server/logger";
import { getReadiness } from "@/lib/server/health";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Readiness probe: Supabase env vars exist and PostgREST answers within 3 s.
 * Returns 503 when either check fails so deploy verification and uptime
 * monitors can react. Never returns secrets — only "ok" / failure categories.
 */
export async function GET(request: NextRequest) {
  const startedAt = Date.now();
  const requestId = resolveRequestId(request);
  const { ok, body } = await getReadiness();
  const status = ok ? 200 : 503;
  const response = NextResponse.json(body, {
    status,
    headers: { ...NO_STORE, [REQUEST_ID_HEADER]: requestId },
  });
  logRequest({
    requestId,
    method: request.method,
    path: "/api/ready",
    status,
    durationMs: Date.now() - startedAt,
    errorCode: ok ? null : "notReady",
  });
  return response;
}
