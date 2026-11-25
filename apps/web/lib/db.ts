import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export type Db = SupabaseClient<Database>;

let cached: Db | undefined;

/**
 * Server-side Supabase client using the service key (bypasses RLS).
 * Never import this from client components: the service key must stay on the server.
 */
export function getDb(): Db {
  if (cached) return cached;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  const missing = [
    !url && "SUPABASE_URL",
    !key && "SUPABASE_SERVICE_KEY",
  ].filter(Boolean);
  if (!url || !key) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(", ")}`,
    );
  }

  cached = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}

/** Test helper: drop the memoized client so env changes take effect. */
export function resetDbForTests(): void {
  cached = undefined;
}
