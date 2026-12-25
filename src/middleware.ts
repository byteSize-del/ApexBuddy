import { NextResponse, type NextRequest } from "next/server";
import { createRequestSupabaseClient, getAuthenticatedUser } from "@/lib/supabase/server";

/**
 * Refreshes the Supabase auth session on every /dashboard request and
 * bounces unauthenticated visitors back to the landing page.
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const context = createRequestSupabaseClient(request);
  if (!context) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "?auth=unconfigured";
    return NextResponse.redirect(url);
  }

  // Do not run code between createServerClient and getUser() — it refreshes tokens.
  const { user } = await getAuthenticatedUser(context);

  if (!user && pathname.startsWith("/dashboard")) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "?auth=required";
    return context.applyCookies(NextResponse.redirect(url));
  }

  return context.applyCookies(NextResponse.next({ request }));
}

export const config = {
  matcher: ["/dashboard/:path*"],
};
