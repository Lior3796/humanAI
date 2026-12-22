import postgres from "postgres";

/** A connection, a transaction, or a savepoint: the engine works with any. */
export type Sql = postgres.Sql | postgres.TransactionSql;

const globalForSql = globalThis as unknown as { humanaiSql?: postgres.Sql };

/**
 * The service connection (`DATABASE_URL`, role `postgres`, bypasses RLS) for
 * trusted background code: the agent engine and its Inngest functions. Shares
 * the pool with `lib/db/as-user.ts`. Code that acts for a signed-in user must
 * use `asUser` instead, so row level security applies.
 */
export function serviceSql(): postgres.Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. See .env.example.");
  globalForSql.humanaiSql ??= postgres(url, { prepare: false });
  return globalForSql.humanaiSql;
}

/** Runs `fn` atomically: a transaction on a pool, a savepoint inside one. */
export async function atomic<T>(
  sql: Sql,
  fn: (tx: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  if ("begin" in sql) {
    return (await (sql as postgres.Sql).begin(fn)) as T;
  }
  return (await (sql as postgres.TransactionSql).savepoint(fn)) as T;
}
