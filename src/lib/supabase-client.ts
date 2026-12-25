import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let browserClient: SupabaseClient | null = null;

export function getSupabaseBrowserClient() {
  const url = import.meta.env["VITE_SUPABASE_URL"]?.trim();
  const anonKey = import.meta.env["VITE_SUPABASE_ANON_KEY"]?.trim();
  if (!url || !anonKey || typeof window === "undefined") return null;

  browserClient ??= createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  return browserClient;
}
