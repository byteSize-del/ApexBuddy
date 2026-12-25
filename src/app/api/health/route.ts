import { NextResponse, type NextRequest } from "next/server";
import { logRequest, REQUEST_ID_HEADER, resolveRequestId } from "@/lib/server/logger";
import { buildHealthPayload } from "@/lib/server/health";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Liveness probe: process is up. Deliberately skips env vars, database and
 * external services (only a request-id header + one structured log line), so
 * it stays well under the 300 ms P95 budget.
 */
export function GET(request: NextRequest) {
  const startedAt = Date.now();
  const requestId = resolveRequestId(request);
  const response = NextResponse.json(buildHealthPayload(), {
    status: 200,
    headers: { ...NO_STORE, [REQUEST_ID_HEADER]: requestId },
  });
  logRequest({
    requestId,
    method: request.method,
    path: "/api/health",
    status: 200,
    durationMs: Date.now() - startedAt,
  });
  return response;
}
