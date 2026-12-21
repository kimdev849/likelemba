import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { loadEnv } from '../config/env';

let cached: SupabaseClient | null | undefined;

/** Crée un client Supabase côté serveur si les variables sont configurées. */
export function getSupabaseServerClient(): SupabaseClient | null {
  if (cached !== undefined) return cached;

  const env = loadEnv();
  const url = env.supabaseUrl;
  const key = env.supabaseSecretKey ?? env.supabasePublishableKey;

  if (!url || !key) {
    cached = null;
    return null;
  }

  cached = createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  return cached;
}