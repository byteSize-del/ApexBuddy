import { NextResponse, type NextRequest } from "next/server";
import { YT_COOKIE, YT_COOKIE_AT } from "@/lib/constants";
import { clearYouTubeSessionCookies, isSecureRequestLike, readYouTubeSession } from "@/lib/server/youtube-session";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** Reports whether an HttpOnly YouTube token cookie is present and when it was stored. */
export async function GET(request: NextRequest) {
  const session = readYouTubeSession(request);
  const response = NextResponse.json(
    {
      connected: Boolean(session),
      savedAt: session?.savedAt ?? null,
    },
    { status: 200, headers: NO_STORE },
  );
  if (!session) {
    // Clean up a half-present / stale pair so the status endpoint stays consistent.
    if (request.cookies.get(YT_COOKIE) || request.cookies.get(YT_COOKIE_AT)) {
      clearYouTubeSessionCookies(response, isSecureRequestLike(request));
    }
  }
  return response;
}

/** Clears the YouTube token cookies (called when access is revoked or expires). */
export async function DELETE(request: NextRequest) {
  const response = NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE });
  clearYouTubeSessionCookies(response, isSecureRequestLike(request));
  return response;
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: { Allow: "GET, DELETE", ...NO_STORE } });
}
