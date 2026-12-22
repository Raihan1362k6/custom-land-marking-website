import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import { SUPABASE_CA } from "./supabase-ca";

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
  __arenaNextJsPostgresqlDb?: ReturnType<typeof drizzle>;
};

/**
 * Connection string from the environment.
 * DATABASE_URL is ours. The POSTGRES_* names are added by the Supabase
 * integration for Vercel, so the app works with either one.
 */
function connectionString(): string | undefined {
  const raw =
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL_NON_POOLING;
  // Copy-paste safety: drop spaces and wrapping quotes around the value.
  return raw ? raw.trim().replace(/^["']|["']$/g, "") : undefined;
}

function isSupabaseHost(host: string): boolean {
  const h = host.toLowerCase();
  return h === "supabase.com" || h.endsWith(".supabase.com") || h.endsWith(".supabase.co");
}

/**
 * Build the pool options. Supabase signs its connections with its own root
 * certificate, so trust that certificate directly and keep full checking on.
 * pg ignores the `ssl` option when the URL has an sslmode parameter, so the
 * SSL parameters are moved out of the URL here.
 */
function poolConfig(databaseUrl: string): PoolConfig {
  try {
    const url = new URL(databaseUrl);
    if (isSupabaseHost(url.hostname)) {
      url.searchParams.delete("sslmode");
      url.searchParams.delete("sslrootcert");
      url.searchParams.delete("uselibpqcompat");
      return {
        connectionString: url.toString(),
        ssl: { ca: SUPABASE_CA, rejectUnauthorized: true },
      };
    }
    if (url.searchParams.get("sslmode") === "no-verify") {
      url.searchParams.delete("sslmode");
      return { connectionString: url.toString(), ssl: { rejectUnauthorized: false } };
    }
  } catch {
    // Not a URL; let pg handle it as before.
  }
  return { connectionString: databaseUrl };
}

/** Create the connection pool on first use, so builds do not need DATABASE_URL. */
export function getPool(): Pool {
  const databaseUrl = connectionString();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required");
  }
  if (!globalForDb.__arenaNextJsPostgresqlPool) {
    globalForDb.__arenaNextJsPostgresqlPool = new Pool(poolConfig(databaseUrl));
  }
  return globalForDb.__arenaNextJsPostgresqlPool;
}

export function getDb() {
  if (!globalForDb.__arenaNextJsPostgresqlDb) {
    globalForDb.__arenaNextJsPostgresqlDb = drizzle(getPool());
  }
  return globalForDb.__arenaNextJsPostgresqlDb;
}
