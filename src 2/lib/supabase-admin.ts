import { createClient } from "@supabase/supabase-js";

/**
 * Server-side Supabase client using the SECRET key.
 * Only import this from server code (API routes, server components).
 * Never import it from a component that runs in the browser.
 */
export function supabaseAdmin() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
