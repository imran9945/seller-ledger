import { PGlite } from "@electric-sql/pglite";
import * as contract from "../../core/contract.ts";
import { readSales } from "../../core/csv.ts";
import { migrate } from "../../core/db.ts";
import { ledgerFor } from "../../core/ledger.ts";
import { pgliteDb } from "../../core/pglite.ts";
import type { Api } from "./api.ts";
import { today } from "./format.ts";
import { sample } from "./sample.ts";

/** The whole app without a server: the same queries, on a PostgreSQL that lives in this tab. */
async function start() {
  const db = pgliteDb(new PGlite());
  await migrate(db);
  const [user] = await db.query<{ id: string }>(
    "INSERT INTO users (email, password_hash, currency) VALUES ('demo', '', 'GBP') RETURNING id",
  );
  const ledger = ledgerFor(db, user?.id ?? "");
  const { products, sales, expenses } = sample(today());
  await ledger.importSales(sales);
  for (const p of products) await ledger.saveProduct(p.sku, { unitCost: p.cost, stock: p.stock });
  for (const expense of expenses) await ledger.addExpense(expense);
  return ledger;
}
let started: ReturnType<typeof start> | undefined;
const ledger = () => (started ??= start());
const unavailable = () => Promise.reject(new Error("The demo has no accounts"));

export const demoApi: Api = {
  me: async () => (await ledger(), { email: "Demo", currency: "GBP" }),
  signUp: unavailable,
  logIn: unavailable,
  logOut: unavailable,
  channels: async () => (await ledger()).channels(),
  report: async (range) => (await ledger()).report(contract.Range.parse(range)),
  products: async (range) => (await ledger()).products(contract.Range.parse(range)),
  stock: async () => (await ledger()).stock(today()),
  async saveProduct(sku, change) {
    const { unitCost, stock } = contract.ProductChange.parse(change);
    await (
      await ledger()
    ).saveProduct(sku, {
      ...(unitCost === undefined ? {} : { unitCost }),
      ...(stock === undefined ? {} : { stock }),
    });
  },
  async importSales(input) {
    const { csv, mapping, dateOrder, channel } = contract.Import.parse(input);
    const { sales, problems } = readSales(csv, mapping, dateOrder, channel);
    const saved = sales.length ? await (await ledger()).importSales(sales) : { added: 0, updated: 0 };
    return { ...saved, problems };
  },
  expenses: async (range) => (await ledger()).expenses(contract.Range.parse(range)),
  addExpense: async (expense) => (await ledger()).addExpense(contract.NewExpense.parse(expense)),
  async deleteExpense(id) {
    await (await ledger()).deleteExpense(id);
  },
};
