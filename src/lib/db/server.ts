import "server-only";

import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { serverEnv } from "@/lib/env";
import { DEMO_SESSION_COOKIE, isDemoMode } from "@/lib/demo/mode";
import { DemoClient } from "@/lib/demo/client";

/**
 * Supabase client bound to the current user's session via cookies.
 *
 * This is the DEFAULT client for all app data access: it runs queries as the
 * authenticated user, so Row-Level Security decides what is visible. A leaked
 * anon key is harmless on its own — without a valid member session, RLS returns
 * nothing.
 *
 * Use in Server Components, Server Actions, and Route Handlers.
 */
export async function createClient() {
  const cookieStore = await cookies();

  if (isDemoMode()) {
    // DEMO_MODE: in-memory demo cohort, no database. See src/lib/demo/.
    const demo = new DemoClient(
      {
        get: (name) => cookieStore.get(name)?.value,
        set: (name, value) => {
          try {
            cookieStore.set(name, value, { httpOnly: true, sameSite: "lax", path: "/" });
          } catch {
            // Read-only in Server Components; sign-in runs in a Server Action.
          }
        },
        delete: (name) => {
          try {
            cookieStore.delete(name);
          } catch {
            // Read-only in Server Components.
          }
        },
      },
      cookieStore.get(DEMO_SESSION_COOKIE)?.value ?? null,
      false,
    );
    return demo as unknown as ReturnType<typeof createRealClient>;
  }

  return createRealClient(cookieStore);
}

function createRealClient(cookieStore: Awaited<ReturnType<typeof cookies>>) {
  return createServerClient(serverEnv.supabaseUrl, serverEnv.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // `setAll` was called from a Server Component, where cookies are
          // read-only. Safe to ignore when session refresh happens in proxy.ts.
        }
      },
    },
  });
}
