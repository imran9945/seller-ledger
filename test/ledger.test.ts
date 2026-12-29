import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { SaleLine } from "../core/csv.ts";
import { migrate, type Db } from "../core/db.ts";
import { addDays, daysBetween, ledgerFor, type Ledger } from "../core/ledger.ts";
import { addUser, databases } from "./databases.ts";

const sale = (change: Partial<SaleLine> = {}): SaleLine => ({
  orderRef: "1",
  soldOn: "2026-03-10",
  sku: "MUG",
  name: "Mug",
  channel: "eBay",
  quantity: 1,
  revenue: 1_000,
  fees: 136,
  postage: 300,
  ...change,
});
const march = { from: "2026-03-01", to: "2026-03-31" };

describe.each(databases)("ledger on %s", (_, open) => {
  let db: Db;
  let close: () => Promise<void>;
  let mine: Ledger;
  let theirs: Ledger;
  beforeAll(async () => ({ db, close } = await open()), 30_000);
  afterAll(() => close());
  beforeEach(async () => {
    await db.query("DELETE FROM users");
    mine = ledgerFor(db, await addUser(db));
    theirs = ledgerFor(db, await addUser(db, "b@example.com"));
  });

  it("works out what was kept: revenue - stock - fees - postage - expenses", async () => {
    await mine.importSales([sale({ quantity: 2 }), sale({ orderRef: "2", sku: "CUP", name: "Cup" })]);
    await mine.saveProduct("MUG", { unitCost: 200 });
    await mine.saveProduct("CUP", { unitCost: 50 });
    await mine.addExpense({ spentOn: "2026-03-31", category: "Packaging", note: "", amount: 99 });
    const { totals, withoutCost } = await mine.report(march);
    expect(totals).toEqual({
      orders: 2,
      units: 3,
      revenue: 2_000,
      stockCost: 450,
      fees: 272,
      postage: 600,
      expenses: 99,
      kept: 579,
    });
    expect(withoutCost).toBe(0);
  });

  it("does not count anything twice when a file is imported again", async () => {
    expect(await mine.importSales([sale(), sale({ orderRef: "2" })])).toEqual({ added: 2, updated: 0 });
    expect(await mine.importSales([sale({ fees: 150 }), sale({ orderRef: "3" })])).toEqual({
      added: 1,
      updated: 1,
    });
    expect((await mine.report(march)).totals).toMatchObject({ orders: 3, fees: 150 + 136 * 2 });
  });

  it("keeps a known name when a later file has none, and the cost you typed in", async () => {
    await mine.importSales([sale()]);
    await mine.saveProduct("MUG", { unitCost: 200 });
    await mine.importSales([sale({ orderRef: "2", name: "MUG" })]);
    expect((await mine.products(march))[0]).toMatchObject({ name: "Mug", unitCost: 200 });
  });

  it("says when a cost is missing instead of calling it zero", async () => {
    await mine.importSales([sale()]);
    expect((await mine.report(march)).withoutCost).toBe(1);
    expect((await mine.products(march))[0]?.profit).toBeNull();
  });

  it("tells a cost of nothing from a cost not known", async () => {
    await mine.importSales([sale()]);
    await mine.saveProduct("MUG", { unitCost: 0 });
    expect((await mine.products(march))[0]?.profit).toBe(564);
    await mine.saveProduct("MUG", { unitCost: null });
    expect((await mine.products(march))[0]?.profit).toBeNull();
  });

  it("changes only the field it was given", async () => {
    await mine.importSales([sale()]);
    await mine.saveProduct("MUG", { unitCost: 200, stock: 5 });
    await mine.saveProduct("MUG", { stock: 4 });
    expect((await mine.products(march))[0]?.unitCost).toBe(200);
    expect(await mine.saveProduct("NOPE", { stock: 1 })).toBe(false);
  });

  it("compares with the same number of days before", async () => {
    await mine.importSales([
      sale({ soldOn: "2026-03-01" }),
      sale({ orderRef: "2", soldOn: "2026-02-28", revenue: 700 }),
      sale({ orderRef: "3", soldOn: "2026-01-29", revenue: 50 }),
      sale({ orderRef: "4", soldOn: "2026-01-28", revenue: 9_999 }),
    ]);
    // 31 days before 1 March starts on 29 January.
    expect((await mine.report(march)).before.revenue).toBe(750);
  });

  it("has a point for every step, also the empty ones, and they add up to the totals", async () => {
    await mine.importSales([sale(), sale({ orderRef: "2", soldOn: "2026-03-20", revenue: 555 })]);
    await mine.addExpense({ spentOn: "2026-03-05", category: "Other", note: "", amount: 77 });
    for (const [to, step, count] of [
      ["2026-03-31", "day", 31],
      ["2026-06-30", "week", 19],
      ["2026-12-31", "month", 10],
    ] as const) {
      const r = await mine.report({ from: "2026-03-01", to });
      expect([r.step, r.points.length]).toEqual([step, count]);
      expect(r.points.reduce((n, p) => n + p.revenue, 0)).toBe(r.totals.revenue);
      expect(r.points.reduce((n, p) => n + p.kept, 0)).toBe(r.totals.kept);
    }
  });

  it("filters by channel, and leaves out shared expenses when it does", async () => {
    await mine.importSales([sale(), sale({ orderRef: "2", channel: "Etsy", revenue: 3_000 })]);
    await mine.addExpense({ spentOn: "2026-03-05", category: "Other", note: "", amount: 500 });
    const etsy = await mine.report({ ...march, channel: "Etsy" });
    expect([etsy.totals.revenue, etsy.totals.expenses]).toEqual([3_000, 0]);
    expect(etsy.channels).toEqual([
      { channel: "Etsy", revenue: 3_000, share: 0.75 },
      { channel: "eBay", revenue: 1_000, share: 0.25 },
    ]);
    expect((await mine.channels()).sort()).toEqual(["Etsy", "eBay"]);
  });

  it("works out how many days of stock are left", async () => {
    await mine.importSales([
      sale({ quantity: 15, soldOn: "2026-03-30" }),
      sale({ orderRef: "2", quantity: 99, soldOn: "2026-03-01" }),
      sale({ orderRef: "3", sku: "OLD", soldOn: "2025-01-01" }),
    ]);
    await mine.saveProduct("MUG", { stock: 8 });
    await mine.saveProduct("OLD", { stock: 8 });
    expect(await mine.stock("2026-03-31")).toEqual([
      { sku: "MUG", name: "Mug", stock: 8, soldIn30Days: 15, daysLeft: 16 },
      { sku: "OLD", name: "Mug", stock: 8, soldIn30Days: 0, daysLeft: null },
    ]);
  });

  it("copes with no data", async () => {
    const r = await mine.report(march);
    expect(r.totals).toMatchObject({ orders: 0, revenue: 0, kept: 0 });
    expect(r.channels).toEqual([]);
  });

  it("never shows or changes another seller's data", async () => {
    await mine.importSales([sale()]);
    await mine.addExpense({ spentOn: "2026-03-05", category: "Other", note: "", amount: 500 });
    const [expense] = await mine.expenses(march);
    expect((await theirs.report(march)).totals.revenue).toBe(0);
    expect(await theirs.products(march)).toEqual([]);
    expect(await theirs.stock("2026-03-31")).toEqual([]);
    expect(await theirs.expenses(march)).toEqual([]);
    expect(await theirs.saveProduct("MUG", { unitCost: 1 })).toBe(false);
    expect(await theirs.deleteExpense(expense?.id ?? "")).toBe(false);
    // The same order number and SKU in two accounts are two different sales.
    expect(await theirs.importSales([sale()])).toEqual({ added: 1, updated: 0 });
    expect(await mine.deleteExpense(expense?.id ?? "")).toBe(true);
  });

  it("saves all of an import or none of it", async () => {
    const broken = [sale(), sale({ orderRef: "2", sku: "NEW", quantity: 0 })];
    await expect(mine.importSales(broken)).rejects.toThrow();
    expect(await mine.products(march)).toEqual([]);
  });

  it("migrates only once", async () => expect(await migrate(db)).toEqual([]));
});

it("counts days", () => {
  expect(daysBetween("2026-03-01", "2026-03-31")).toBe(31);
  expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
});
