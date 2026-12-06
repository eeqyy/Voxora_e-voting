import { createBrowserClient } from '@supabase/ssr';

/**
 * Creates a Supabase client for Client Components running in the browser.
 * Reads NEXT_PUBLIC_* variables directly so client bundles never touch server secrets.
 */
export function createBrowserSupabase() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY for browser Supabase client'
    );
  }

  return createBrowserClient(supabaseUrl, supabaseAnonKey);
}
