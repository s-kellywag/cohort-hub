import "server-only";

import { createClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";
import { isDemoMode } from "@/lib/demo/mode";
import { DemoClient } from "@/lib/demo/client";

/**
 * Service-role Supabase client — **bypasses Row-Level Security**.
 *
 * SERVER ONLY. Use sparingly and only for trusted operations that legitimately
 * need to act outside a user's RLS scope, e.g.:
 *  - the pre-auth allowlist check (before any session exists),
 *  - admin allowlist/role management performed after a server-side admin check.
 *
 * Never return raw rows from this client to a `member` without authorization
 * checks first — RLS is not protecting you here.
 */
export function createAdminClient() {
  if (isDemoMode()) {
    return new DemoClient(null, null, true) as unknown as ReturnType<typeof createRealAdminClient>;
  }
  return createRealAdminClient();
}

function createRealAdminClient() {
  return createClient(serverEnv.supabaseUrl, serverEnv.supabaseServiceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
