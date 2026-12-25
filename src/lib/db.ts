import postgres from "postgres";
import { requireEnv } from "./env";

function connect() {
  return postgres(requireEnv("DATABASE_URL"), {
    max: Number(process.env.DATABASE_POOL_MAX ?? 8),
    idle_timeout: 30,
    // Supabase's transaction pooler does not support prepared statements.
    prepare: false,
    onnotice: () => {},
    types: {
      // numeric and int8 fit comfortably in a JS number at this company's scale.
      numeric: { to: 1700, from: [1700], serialize: (v: number) => String(v), parse: (v: string) => Number(v) },
      int8: { to: 20, from: [20], serialize: (v: number) => String(v), parse: (v: string) => Number(v) },
      // Keep calendar dates as "YYYY-MM-DD"; a JS Date would shift them across time zones.
      date: { to: 1082, from: [1082], serialize: (v: string) => v, parse: (v: string) => v },
    },
  });
}

export type Sql = ReturnType<typeof connect>;
const store = globalThis as unknown as { __agencySql?: Sql };

/** Shared pool, created on first use so builds and tooling do not need a database. */
export function db(): Sql {
  return (store.__agencySql ??= connect());
}

export async function closeDb() {
  await store.__agencySql?.end({ timeout: 5 });
  store.__agencySql = undefined;
}

/** Runs `fn` in one transaction. The handle is typed as Sql so helpers can accept either. */
export function tx<T>(fn: (sql: Sql) => Promise<T>): Promise<T> {
  return db().begin((t) => fn(t as unknown as Sql)) as Promise<T>;
}

/** Wraps a value for a jsonb column. */
export function json(value: unknown) {
  return db().json(value as never);
}
