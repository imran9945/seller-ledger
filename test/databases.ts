import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { migrate, type Db } from "../core/db.ts";
import { pgliteDb } from "../core/pglite.ts";
import { pgDb } from "../server/pg.ts";

const url = process.env["TEST_DATABASE_URL"];

/** Every database test runs on PGlite, and again on a real server when TEST_DATABASE_URL is set, as in CI. */
export const databases: [string, () => Promise<{ db: Db; close: () => Promise<void> }>][] = [
  [
    "PGlite",
    async () => {
      const lite = new PGlite();
      const db = pgliteDb(lite);
      await migrate(db);
      return { db, close: () => lite.close() };
    },
  ],
  ...(url
    ? ([
        [
          "PostgreSQL",
          async () => {
            const pool = new pg.Pool({ connectionString: url });
            await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
            const db = pgDb(pool);
            await migrate(db);
            return { db, close: () => pool.end() };
          },
        ],
      ] as typeof databases)
    : []),
];

export async function addUser(db: Db, email = "a@example.com"): Promise<string> {
  const [user] = await db.query<{ id: string }>(
    "INSERT INTO users (email, password_hash, currency) VALUES ($1, 'x', 'GBP') RETURNING id",
    [email],
  );
  return user?.id ?? "";
}
