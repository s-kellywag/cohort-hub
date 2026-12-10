import { type NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/lib/db/proxy";

/**
 * Login wall (Next.js 16 `proxy` — the successor to `middleware`).
 *
 * Every route except the login screen and the auth callback requires a session.
 * This is an OPTIMISTIC gate (is there an auth session?); real authorization —
 * allowlist/member/admin — is enforced at the data layer (RLS) and in the DAL
 * guards. Defense in depth, per brief §4.
 */

// Routes reachable without a session. Everything else is behind the wall.
// `/api/calendar` is the per-member ICS subscribe feed — external calendar apps
// can't log in, so it's authorized by an unguessable token in the URL instead.
const PUBLIC_PATHS = ["/login", "/auth/confirm", "/auth/auth-error", "/api/calendar"];

function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

export async function proxy(request: NextRequest) {
  const { response, isAuthenticated } = await updateSession(request);
  const { pathname } = request.nextUrl;

  // Unauthenticated users may only see public paths.
  if (!isAuthenticated && !isPublic(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // Authenticated users hitting the login page go to the dashboard.
  if (isAuthenticated && pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  // Run on everything except Next internals and static assets. Auth logic must
  // not block CSS/JS/images.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
