import type { Db } from "./db.ts";
import type { SaleLine } from "./csv.ts";

export interface Totals {
  orders: number;
  units: number;
  revenue: number;
  stockCost: number;
  fees: number;
  postage: number;
  expenses: number;
  /** revenue - stockCost - fees - postage - expenses */
  kept: number;
}
export interface Point {
  /** First day of the day, week or month. */
  start: string;
  revenue: number;
  kept: number;
}
export interface Report {
  from: string;
  to: string;
  step: "day" | "week" | "month";
  totals: Totals;
  /** The same number of days just before `from`. */
  before: Pick<Totals, "revenue" | "kept">;
  points: Point[];
  channels: { channel: string; revenue: number; share: number }[];
  /** Products sold in this period that have no cost, so `kept` looks better than it is. */
  withoutCost: number;
}
export interface ProductLine {
  sku: string;
  name: string;
  unitCost: number | null;
  units: number;
  revenue: number;
  /** After stock, fees and postage. Null when the cost is unknown. */
  profit: number | null;
}
export interface StockLine {
  sku: string;
  name: string;
  stock: number | null;
  soldIn30Days: number;
  /** Null when there is no stock figure or nothing is selling. */
  daysLeft: number | null;
}
export interface Expense {
  id: string;
  spentOn: string;
  category: string;
  note: string;
  amount: number;
}
export interface Range {
  from: string;
  to: string;
  channel?: string | undefined;
}

const DAY = 86_400_000;
export const addDays = (day: string, n: number) =>
  new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;

/**
 * Everything one seller can do with their own data. The user id is fixed when it is made and is part of
 * every query, so no caller can forget it.
 *
 * Sums are cast to float8, which holds whole pence exactly up to 90 trillion pounds. Left as bigint, one
 * driver would return text and the other a number.
 */
export function ledgerFor(db: Db, user: string) {
  const totals = async (range: Range): Promise<Totals & { withoutCost: number }> => {
    const [row] = await db.query<Omit<Totals, "kept"> & { withoutCost: number }>(
      `WITH chosen AS (
         SELECT s.*, p.unit_cost FROM sales s JOIN products p USING (user_id, sku)
         WHERE s.user_id = $1 AND s.sold_on BETWEEN $2 AND $3 AND ($4::text IS NULL OR s.channel = $4)
       )
       SELECT count(DISTINCT order_ref)::float8 AS "orders",
              coalesce(sum(quantity), 0)::float8 AS "units",
              coalesce(sum(revenue), 0)::float8 AS "revenue",
              coalesce(sum(quantity::bigint * unit_cost), 0)::float8 AS "stockCost",
              coalesce(sum(fees), 0)::float8 AS "fees",
              coalesce(sum(postage), 0)::float8 AS "postage",
              (count(DISTINCT sku) FILTER (WHERE unit_cost IS NULL))::float8 AS "withoutCost",
              -- Expenses such as packaging belong to the whole business, not to one channel.
              CASE WHEN $4::text IS NULL THEN (
                SELECT coalesce(sum(amount), 0)::float8 FROM expenses WHERE user_id = $1 AND spent_on BETWEEN $2 AND $3
              ) ELSE 0 END AS "expenses"
       FROM chosen`,
      [user, range.from, range.to, range.channel ?? null],
    );
    if (!row) throw new Error("An aggregate always returns one row");
    return { ...row, kept: row.revenue - row.stockCost - row.fees - row.postage - row.expenses };
  };

  return {
    async report(range: Range): Promise<Report> {
      const days = daysBetween(range.from, range.to);
      const step = days <= 45 ? "day" : days <= 200 ? "week" : "month";
      const { withoutCost, ...now } = await totals(range);
      const before = await totals({
        ...range,
        from: addDays(range.from, -days),
        to: addDays(range.from, -1),
      });
      const points = await db.query<Point>(
        `WITH steps AS (
           SELECT generate_series(date_trunc($5, $2::date), $3::date, ('1 ' || $5)::interval)::date AS start
         ), sold AS (
           SELECT date_trunc($5, s.sold_on)::date AS start, sum(s.revenue) AS revenue,
                  sum(s.revenue - s.fees - s.postage - s.quantity::bigint * coalesce(p.unit_cost, 0)) AS kept
           FROM sales s JOIN products p USING (user_id, sku)
           WHERE s.user_id = $1 AND s.sold_on BETWEEN $2 AND $3 AND ($4::text IS NULL OR s.channel = $4)
           GROUP BY 1
         ), spent AS (
           SELECT date_trunc($5, spent_on)::date AS start, sum(amount) AS amount
           FROM expenses WHERE user_id = $1 AND spent_on BETWEEN $2 AND $3 AND $4::text IS NULL
           GROUP BY 1
         )
         SELECT start::text, coalesce(revenue, 0)::float8 AS "revenue",
                (coalesce(kept, 0) - coalesce(amount, 0))::float8 AS "kept"
         FROM steps LEFT JOIN sold USING (start) LEFT JOIN spent USING (start) ORDER BY start`,
        [user, range.from, range.to, range.channel ?? null, step],
      );
      const channels = await db.query<Report["channels"][number]>(
        `SELECT channel, sum(revenue)::float8 AS "revenue",
                (sum(revenue) / nullif(sum(sum(revenue)) OVER (), 0))::float8 AS "share"
         FROM sales WHERE user_id = $1 AND sold_on BETWEEN $2 AND $3
         GROUP BY channel ORDER BY 2 DESC, 1`,
        [user, range.from, range.to],
      );
      return {
        from: range.from,
        to: range.to,
        step,
        totals: now,
        before: { revenue: before.revenue, kept: before.kept },
        points,
        channels,
        withoutCost,
      };
    },

    products: (range: Range) =>
      db.query<ProductLine>(
        `SELECT p.sku, p.name, p.unit_cost AS "unitCost",
                coalesce(sum(s.quantity), 0)::float8 AS "units", coalesce(sum(s.revenue), 0)::float8 AS "revenue",
                CASE WHEN p.unit_cost IS NOT NULL THEN
                  coalesce(sum(s.revenue - s.fees - s.postage - s.quantity::bigint * p.unit_cost), 0)::float8
                END AS "profit"
         FROM products p
         LEFT JOIN sales s ON s.user_id = p.user_id AND s.sku = p.sku
              AND s.sold_on BETWEEN $2 AND $3 AND ($4::text IS NULL OR s.channel = $4)
         WHERE p.user_id = $1
         GROUP BY p.user_id, p.sku ORDER BY "profit" NULLS FIRST, p.sku`,
        [user, range.from, range.to, range.channel ?? null],
      ),

    /** Days left at the pace of the 30 days up to `today`. */
    stock: (today: string) =>
      db.query<StockLine>(
        `SELECT p.sku, p.name, p.stock, coalesce(sum(s.quantity), 0)::float8 AS "soldIn30Days",
                floor(p.stock * 30.0 / nullif(sum(s.quantity), 0))::float8 AS "daysLeft"
         FROM products p
         LEFT JOIN sales s ON s.user_id = p.user_id AND s.sku = p.sku AND s.sold_on > $2::date - 30 AND s.sold_on <= $2
         WHERE p.user_id = $1
         GROUP BY p.user_id, p.sku ORDER BY "daysLeft" NULLS LAST, p.sku`,
        [user, today],
      ),

    async saveProduct(
      sku: string,
      change: { unitCost?: number | null; stock?: number | null },
    ): Promise<boolean> {
      const rows = await db.query(
        `UPDATE products SET
           unit_cost = CASE WHEN $3 THEN $4::integer ELSE unit_cost END,
           stock     = CASE WHEN $5 THEN $6::integer ELSE stock END
         WHERE user_id = $1 AND sku = $2 RETURNING sku`,
        [
          user,
          sku,
          change.unitCost !== undefined,
          change.unitCost ?? null,
          change.stock !== undefined,
          change.stock ?? null,
        ],
      );
      return rows.length > 0;
    },

    /** Adds new lines and updates ones already known, in one go. Importing a file twice changes nothing. */
    importSales: (sales: SaleLine[]): Promise<{ added: number; updated: number }> =>
      db.transaction(async (tx) => {
        const data = JSON.stringify(sales);
        await tx.query(
          `INSERT INTO products (user_id, sku, name)
           SELECT DISTINCT ON (sku) $1::uuid, sku, name FROM jsonb_to_recordset($2::text::jsonb) AS r(sku text, name text)
           ON CONFLICT (user_id, sku) DO UPDATE SET name = excluded.name
             WHERE excluded.name <> excluded.sku AND products.name <> excluded.name`,
          [user, data],
        );
        const [count] = await tx.query<{ added: number; updated: number }>(
          `WITH saved AS (
             INSERT INTO sales (user_id, order_ref, sku, sold_on, channel, quantity, revenue, fees, postage)
             SELECT $1::uuid, "orderRef", sku, "soldOn", channel, quantity, revenue, fees, postage
             FROM jsonb_to_recordset($2::text::jsonb) AS r("orderRef" text, sku text, "soldOn" date, channel text,
                  quantity integer, revenue integer, fees integer, postage integer)
             ON CONFLICT (user_id, order_ref, sku) DO UPDATE SET
               sold_on = excluded.sold_on, channel = excluded.channel, quantity = excluded.quantity,
               revenue = excluded.revenue, fees = excluded.fees, postage = excluded.postage
             RETURNING (xmax = 0) AS added
           )
           SELECT (count(*) FILTER (WHERE added))::float8 AS "added",
                  (count(*) FILTER (WHERE NOT added))::float8 AS "updated" FROM saved`,
          [user, data],
        );
        return count ?? { added: 0, updated: 0 };
      }),

    channels: async () =>
      (
        await db.query<{ channel: string }>(
          "SELECT DISTINCT channel FROM sales WHERE user_id = $1 ORDER BY 1",
          [user],
        )
      ).map((r) => r.channel),

    expenses: (range: Range) =>
      db.query<Expense>(
        `SELECT id, spent_on::text AS "spentOn", category, note, amount FROM expenses
         WHERE user_id = $1 AND spent_on BETWEEN $2 AND $3 ORDER BY spent_on DESC, id`,
        [user, range.from, range.to],
      ),
    async addExpense(expense: Omit<Expense, "id">): Promise<void> {
      await db.query(
        "INSERT INTO expenses (user_id, spent_on, category, note, amount) VALUES ($1, $2, $3, $4, $5)",
        [user, expense.spentOn, expense.category, expense.note, expense.amount],
      );
    },
    async deleteExpense(id: string): Promise<boolean> {
      const rows = await db.query("DELETE FROM expenses WHERE user_id = $1 AND id = $2 RETURNING id", [
        user,
        id,
      ]);
      return rows.length > 0;
    },
  };
}

export type Ledger = ReturnType<typeof ledgerFor>;
