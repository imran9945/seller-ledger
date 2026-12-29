/**
 * The few things this app needs from PostgreSQL. The server passes a `pg` pool, and the browser demo and
 * most tests pass PGlite, which is PostgreSQL compiled to WebAssembly. All three run the same SQL.
 */
export interface Db {
  query<T>(sql: string, values?: unknown[]): Promise<T[]>;
  transaction<T>(work: (db: Db) => Promise<T>): Promise<T>;
}

const MIGRATIONS = [
  {
    name: "001-start",
    sql: `
      CREATE TABLE users (
        id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email         text NOT NULL,
        password_hash text NOT NULL,
        currency      text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
        created_at    timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX users_email ON users (lower(email));

      CREATE TABLE sessions (
        token_hash bytea PRIMARY KEY,
        user_id    uuid NOT NULL REFERENCES users ON DELETE CASCADE,
        expires_at timestamptz NOT NULL
      );

      -- Money is always whole pence or cents.
      CREATE TABLE products (
        user_id   uuid NOT NULL REFERENCES users ON DELETE CASCADE,
        sku       text NOT NULL,
        name      text NOT NULL,
        unit_cost integer CHECK (unit_cost >= 0),
        stock     integer CHECK (stock >= 0),
        PRIMARY KEY (user_id, sku)
      );

      CREATE TABLE sales (
        user_id   uuid NOT NULL,
        order_ref text NOT NULL,
        sku       text NOT NULL,
        sold_on   date NOT NULL,
        channel   text NOT NULL,
        quantity  integer NOT NULL CHECK (quantity > 0),
        revenue   integer NOT NULL CHECK (revenue >= 0),
        fees      integer NOT NULL DEFAULT 0 CHECK (fees >= 0),
        postage   integer NOT NULL DEFAULT 0 CHECK (postage >= 0),
        -- The same line of the same order can be imported twice without counting twice.
        PRIMARY KEY (user_id, order_ref, sku),
        FOREIGN KEY (user_id, sku) REFERENCES products ON DELETE CASCADE
      );
      CREATE INDEX sales_by_day ON sales (user_id, sold_on);

      CREATE TABLE expenses (
        id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id  uuid NOT NULL REFERENCES users ON DELETE CASCADE,
        spent_on date NOT NULL,
        category text NOT NULL,
        note     text NOT NULL DEFAULT '',
        amount   integer NOT NULL CHECK (amount > 0)
      );
      CREATE INDEX expenses_by_day ON expenses (user_id, spent_on);
    `,
  },
];

export async function migrate(db: Db): Promise<string[]> {
  return db.transaction(async (tx) => {
    // Two servers starting together would otherwise both try to create the tables.
    await tx.query("SELECT pg_advisory_xact_lock(918273)");
    await tx.query("CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY)");
    const done = new Set(
      (await tx.query<{ name: string }>("SELECT name FROM migrations")).map((m) => m.name),
    );
    const waiting = MIGRATIONS.filter((m) => !done.has(m.name));
    for (const migration of waiting) {
      for (const statement of statements(migration.sql)) await tx.query(statement);
      await tx.query("INSERT INTO migrations (name) VALUES ($1)", [migration.name]);
    }
    return waiting.map((m) => m.name);
  });
}

/** Drivers prepare one statement at a time. Comments go first, because they may contain a semicolon. */
const statements = (sql: string) =>
  sql
    .replace(/--.*$/gm, "")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
