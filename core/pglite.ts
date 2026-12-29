import type { PGlite, Transaction } from "@electric-sql/pglite";
import type { Db } from "./db.ts";

export function pgliteDb(lite: PGlite): Db {
  const wrap = (runner: PGlite | Transaction): Db => ({
    query: async <T>(sql: string, values: unknown[] = []) => (await runner.query<T>(sql, values)).rows,
    transaction: (work) =>
      "transaction" in runner ? runner.transaction((tx) => work(wrap(tx))) : work(wrap(runner)),
  });
  return wrap(lite);
}
