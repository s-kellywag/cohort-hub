import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env";
import { DEMO_SESSION_COOKIE, isDemoMode } from "@/lib/demo/mode";

/**
 * Refreshes the Supabase session on every request and reports whether a user is
 * authenticated. Called from `proxy.ts` (the Next.js 16 successor to
 * `middleware.ts`).
 *
 * Important: this performs an OPTIMISTIC auth check only (is there a valid auth
 * session?). It does NOT check allowlist/member status — that is enforced at the
 * data layer by RLS and by the `members` row gate. Keep DB role checks out of
 * the proxy for performance, per Next.js guidance.
 */
export async function updateSession(request: NextRequest): Promise<{
  response: NextResponse;
  isAuthenticated: boolean;
}> {
  let response = NextResponse.next({ request });

  // DEMO_MODE: a demo session is just a cookie; real checks happen in the DAL.
  if (isDemoMode()) {
    return { response, isAuthenticated: Boolean(request.cookies.get(DEMO_SESSION_COOKIE)?.value) };
  }

  // If Supabase isn't configured yet (local dev before creds), don't crash the
  // whole app — treat as unauthenticated so the login wall still holds.
  if (!publicEnv.supabaseUrl || !publicEnv.supabaseAnonKey) {
    return { response, isAuthenticated: false };
  }

  const supabase = createServerClient(
    publicEnv.supabaseUrl,
    publicEnv.supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // Do not run code between createServerClient and getUser() — it refreshes the
  // token and rewrites cookies onto `response`.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return { response, isAuthenticated: Boolean(user) };
}
