import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let browserClient: SupabaseClient | null = null;

/** Set from the server-rendered page when present; fixes empty client bundle env on some deploys. */
let browserPublicConfig: { url: string; key: string } | null = null;

export function setBrowserSupabasePublicConfig(config: { url: string; key: string } | null): void {
  if (
    browserPublicConfig &&
    config &&
    browserPublicConfig.url === config.url &&
    browserPublicConfig.key === config.key
  ) {
    return;
  }
  browserPublicConfig = config;
  browserClient = null;
}

export function resolveSupabasePublicEnv(overrides?: {
  url?: string | null;
  key?: string | null;
}): { url: string; key: string } | null {
  const url = String(overrides?.url ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const key = String(overrides?.key ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
  if (!url || !key) {
    return null;
  }
  return { url, key };
}

export function hasSupabasePublicEnv(overrides?: {
  url?: string | null;
  key?: string | null;
}): boolean {
  return resolveSupabasePublicEnv(overrides) !== null;
}

/** @deprecated use hasSupabasePublicEnv — kept for call-site clarity */
export function hasSupabaseEnv(): boolean {
  return hasSupabasePublicEnv();
}

export function getSupabaseBrowserClient(): SupabaseClient {
  const resolved = browserPublicConfig ?? resolveSupabasePublicEnv();
  if (!resolved) {
    throw new Error(
      "Missing Supabase environment variables. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    );
  }

  if (!browserClient) {
    browserClient = createClient(resolved.url, resolved.key, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    });
  }

  return browserClient;
}
