import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isAuthConfigured = Boolean(url && anonKey && !url.includes("YOUR_PROJECT") && !anonKey.includes("YOUR_SUPABASE"));

/**
 * No Supabase keys yet: the app authenticates through the backend's local
 * dev sign-in (`POST /auth/dev-login`) instead. Flips to the Supabase path
 * automatically once both values are filled in.
 */
export const isDevAuth = !isAuthConfigured;

let client: SupabaseClient | undefined;

export function getSupabaseClient() {
  if (!isAuthConfigured) {
    throw new Error("Authentication is not configured. Add Supabase values to frontend/.env.");
  }
  client ??= createClient(url!, anonKey!);
  return client;
}
