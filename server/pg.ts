import pg from "pg";
import type { Db } from "../core/db.ts";

export function pgDb(pool: pg.Pool): Db {
  const wrap = (runner: pg.Pool | pg.PoolClient): Db => ({
    query: async <T>(sql: string, values: unknown[] = []) => (await runner.query(sql, values)).rows as T[],
    async transaction(work) {
      if (!(runner instanceof pg.Pool)) return work(wrap(runner));
      const client = await runner.connect();
      try {
        await client.query("BEGIN");
        const result = await work(wrap(client));
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
  });
  return wrap(pool);
}
