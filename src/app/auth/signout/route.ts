import { NextResponse, type NextRequest } from "next/server";
import { logWarn, REQUEST_ID_HEADER, resolveRequestId } from "@/lib/server/logger";
import { clearYouTubeSessionCookies, isSecureRequestLike } from "@/lib/server/youtube-session";
import {
  clearSupabaseAuthCookies,
  createRequestSupabaseClient,
  isSecureRequest,
} from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Server-side sign-out: revokes the Supabase session when possible, clears all
 * Supabase auth cookies and deletes the HttpOnly YouTube token cookies.
 */
export async function POST(request: NextRequest) {
  const requestId = resolveRequestId(request);
  const secure = isSecureRequest(request);
  const context = createRequestSupabaseClient(request);

  if (context) {
    try {
      const { error } = await context.supabase.auth.signOut();
      if (error) {
        logWarn("auth.signout.revoke_failed", {
          requestId,
          errorCode: error.code ?? error.status ?? "unknown",
        });
      }
    } catch (err) {
      logWarn("auth.signout.revoke_failed", {
        requestId,
        errorCode: err instanceof Error ? err.name : "unknown",
      });
    }
  }

  const response = NextResponse.json(
    { ok: true },
    { status: 200, headers: { "Cache-Control": "no-store", [REQUEST_ID_HEADER]: requestId } },
  );
  if (context) context.applyCookies(response);

  // Safety net: remove any Supabase auth cookies still present on the request
  // (also covers chunked cookies and a failed/offline revoke call).
  clearSupabaseAuthCookies(request, response, secure);
  clearYouTubeSessionCookies(response, isSecureRequestLike(request));

  return response;
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: { Allow: "POST" } });
}
