import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().url().optional(),
  FRONTEND_ORIGIN: z.string().url().default("http://localhost:5173"),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_ANON_KEY: z.string().optional(),
  /** Server-only key used to create Supabase Auth accounts during provisioning. Never expose to the browser. */
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_JWT_ISSUER: z.string().optional(),
  SUPABASE_JWT_AUDIENCE: z.string().default("authenticated"),
  /**
   * Local development sign-in (role-based demo login without Supabase keys).
   * Opt-in with ALLOW_DEV_LOGIN=true and hard-refused when NODE_ENV=production.
   */
  ALLOW_DEV_LOGIN: z.string().optional(),
  /** Shared password for dev sign-in; required while dev login is enabled. */
  DEV_LOGIN_PASSWORD: z.string().min(8).optional(),
  /** HS256 secret for locally issued dev tokens; minimum 32 characters. */
  DEV_LOGIN_SECRET: z.string().min(32).optional(),
  /**
   * Finance vault: money figures (fee totals, dues, receipts) are refused
   * without a vault token minted by POST /auth/vault with this password.
   * Read at call time so tests can assert both configured and not.
   */
  VAULT_PASSWORD: z.string().min(8).optional(),
});

export const env = schema.parse(process.env);

/**
 * Whether the dev sign-in endpoint accepts requests. Read from `process.env`
 * at call time (not the parsed snapshot) so the flag can be toggled per
 * environment — and asserted both ways in tests — without a code change.
 * Production never enables it, whatever the flag says.
 */
export function devLoginEnabled(): boolean {
  return process.env.ALLOW_DEV_LOGIN === "true" && env.NODE_ENV !== "production";
}

/** Database access is intentionally optional until the migration phase is run. */
export function requireDatabaseUrl() {
  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for database operations. Add it to backend/.env.");
  }
  return env.DATABASE_URL;
}
