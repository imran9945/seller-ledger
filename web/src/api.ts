import type { z } from "zod";
import type {
  Import,
  ImportResult,
  NewExpense,
  ProductChange,
  SignUp,
  LogIn,
  User,
} from "../../core/contract.ts";
import type { Expense, ProductLine, Range, Report, StockLine } from "../../core/ledger.ts";

/** What the screens need. One version talks to the server, the other runs the same code in the browser. */
export interface Api {
  me(): Promise<User | null>;
  signUp(input: z.infer<typeof SignUp>): Promise<void>;
  logIn(input: z.infer<typeof LogIn>): Promise<void>;
  logOut(): Promise<void>;
  channels(): Promise<string[]>;
  report(range: Range): Promise<Report>;
  products(range: Range): Promise<ProductLine[]>;
  stock(): Promise<StockLine[]>;
  saveProduct(sku: string, change: z.infer<typeof ProductChange>): Promise<void>;
  importSales(input: z.infer<typeof Import>): Promise<ImportResult>;
  expenses(range: Range): Promise<Expense[]>;
  addExpense(expense: z.infer<typeof NewExpense>): Promise<void>;
  deleteExpense(id: string): Promise<void>;
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again");
  }
  const text = await response.text();
  const data = text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : null;
  if (!response.ok)
    throw new ApiError(response.status, data?.error ?? `The server answered ${response.status}`);
  return data as T;
}
const query = (range: Range) =>
  new URLSearchParams({
    from: range.from,
    to: range.to,
    ...(range.channel ? { channel: range.channel } : {}),
  });

export const httpApi: Api = {
  me: () =>
    call<User>("GET", "me").catch((error) => {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }),
  signUp: (input) => call("POST", "users", input),
  logIn: (input) => call("POST", "session", input),
  logOut: () => call("DELETE", "session"),
  channels: () => call("GET", "channels"),
  report: (range) => call("GET", `report?${query(range)}`),
  products: (range) => call("GET", `products?${query(range)}`),
  stock: () => call("GET", "stock"),
  saveProduct: (sku, change) => call("PATCH", `products/${encodeURIComponent(sku)}`, change),
  importSales: (input) => call("POST", "imports", input),
  expenses: (range) => call("GET", `expenses?${query(range)}`),
  addExpense: (expense) => call("POST", "expenses", expense),
  deleteExpense: (id) => call("DELETE", `expenses/${id}`),
};
