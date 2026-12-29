import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { format } from "node:util";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../core/db.ts";
import { Attempts } from "../server/accounts.ts";
import { createApp } from "../server/app.ts";
import { databases } from "./databases.ts";

const person = { email: "imran@example.com", password: "correct horse battery", currency: "GBP" };
const mapping = {
  orderRef: "order",
  soldOn: "date",
  sku: "sku",
  name: null,
  channel: null,
  quantity: "qty",
  revenue: "total",
  fees: null,
  postage: null,
};

describe.each(databases)("server on %s", (_, open) => {
  let db: Db;
  let close: () => Promise<void>;
  let server: Server;
  let base: string;

  beforeAll(async () => ({ db, close } = await open()), 30_000);
  afterAll(() => close());
  beforeEach(async () => {
    server?.close();
    await db.query("DELETE FROM users");
    server = createApp(db, { secureCookies: false, attempts: new Attempts(3) }).listen(0);
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => void server.close());

  /** A tiny browser: keeps the cookie between calls. */
  function visitor() {
    let cookie = "";
    return async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const response = await fetch(base + path, {
        method,
        headers: {
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          cookie,
          ...headers,
        },
        ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
      });
      const set = response.headers.get("set-cookie");
      if (set) cookie = set.split(";")[0] ?? "";
      const text = await response.text();
      return {
        status: response.status,
        body: text ? JSON.parse(text) : null,
        set,
        headers: response.headers,
      };
    };
  }
  async function signedUp(email = person.email) {
    const visit = visitor();
    expect((await visit("POST", "/api/users", { ...person, email })).status).toBe(201);
    return visit;
  }

  it("signs up, signs out and signs back in", async () => {
    const visit = await signedUp();
    expect((await visit("GET", "/api/me")).body).toEqual({ email: person.email, currency: "GBP" });
    expect((await visit("DELETE", "/api/session")).status).toBe(204);
    expect((await visit("GET", "/api/me")).status).toBe(401);
    const again = visitor();
    expect((await again("POST", "/api/session", { ...person, email: "IMRAN@example.com" })).status).toBe(204);
    expect((await again("GET", "/api/me")).status).toBe(200);
  });

  it("makes a signed-out cookie useless", async () => {
    const visit = await signedUp();
    const { set } = await visit("POST", "/api/session", person);
    const stolen = set?.split(";")[0] ?? "";
    await visit("DELETE", "/api/session");
    expect((await visitor()("GET", "/api/me", undefined, { cookie: stolen })).status).toBe(401);
  });

  it("sets a cookie that scripts can't read, and stores no password or token", async () => {
    const { set } = await visitor()("POST", "/api/users", person);
    expect(set).toMatch(/HttpOnly/);
    expect(set).toMatch(/SameSite=Lax/);
    const token = /session=([^;]+)/.exec(set ?? "")?.[1] ?? "";
    const stored = JSON.stringify([
      await db.query("SELECT * FROM users"),
      await db.query("SELECT encode(token_hash, 'escape') FROM sessions"),
    ]);
    expect(stored).not.toContain(person.password);
    expect(stored).not.toContain(token);
  });

  it("gives the same answer for a wrong password and an unknown email, then blocks", async () => {
    await signedUp();
    const visit = visitor();
    const unknown = await visit("POST", "/api/session", { email: "no@example.com", password: "x" });
    const wrong = await visit("POST", "/api/session", { ...person, password: "x" });
    expect(unknown).toMatchObject({ status: 401, body: wrong.body });
    await visit("POST", "/api/session", { ...person, password: "y" });
    await visit("POST", "/api/session", { ...person, password: "z" });
    expect((await visit("POST", "/api/session", person)).status).toBe(429);
  });

  it("refuses an email that is taken, whatever its capitals", async () => {
    await signedUp();
    expect((await visitor()("POST", "/api/users", { ...person, email: "Imran@Example.com" })).status).toBe(
      409,
    );
  });

  it("needs a session for everything else", async () => {
    for (const path of [
      "me",
      "report?from=2026-01-01&to=2026-01-31",
      "products",
      "stock",
      "expenses",
      "channels",
    ]) {
      expect((await visitor()("GET", `/api/${path}`)).status, path).toBe(401);
    }
  });

  it("refuses changes that come from another site", async () => {
    const visit = await signedUp();
    for (const origin of ["https://evil.example", "null"]) {
      expect((await visit("DELETE", "/api/session", undefined, { origin })).status).toBe(403);
    }
    expect((await visit("DELETE", "/api/session", undefined, { origin: base })).status).toBe(204);
  });

  it("imports a file and reports on it", async () => {
    const visit = await signedUp();
    const csv = "order,date,sku,qty,total\n1,05/01/2026,MUG,2,10.00\n2,06/01/2026,MUG,x,10.00\n";
    const result = await visit("POST", "/api/imports", { csv, mapping, dateOrder: "dmy", channel: "eBay" });
    expect(result.body).toEqual({
      added: 1,
      updated: 0,
      problems: [{ line: 3, message: 'Quantity "x" is not a whole number above 0' }],
    });
    expect((await visit("PATCH", "/api/products/MUG", { unitCost: 150, stock: 4 })).status).toBe(204);
    const report = await visit("GET", "/api/report?from=2026-01-01&to=2026-01-31");
    expect(report.body.totals).toMatchObject({ revenue: 1_000, stockCost: 300, kept: 700 });
    expect(report.headers.get("cache-control")).toBe("no-store");

    const other = await signedUp("other@example.com");
    expect((await other("PATCH", "/api/products/MUG", { stock: 1 })).status).toBe(404);
  });

  it("adds and deletes an expense", async () => {
    const visit = await signedUp();
    const expense = { spentOn: "2026-01-05", category: "Packaging", note: "Boxes", amount: 1_250 };
    expect((await visit("POST", "/api/expenses", expense)).status).toBe(204);
    const { body } = await visit("GET", "/api/expenses?from=2026-01-01&to=2026-01-31");
    expect(body).toEqual([{ id: expect.any(String), ...expense }]);
    expect((await visit("DELETE", `/api/expenses/${body[0].id}`)).status).toBe(204);
    expect((await visit("DELETE", `/api/expenses/${body[0].id}`)).status).toBe(404);
    expect((await visit("DELETE", "/api/expenses/1%27--")).status).toBe(404);
  });

  it.each([
    ["POST", "/api/users", { ...person, password: "short" }, 400, /password: Use at least 10/],
    ["POST", "/api/users", { ...person, email: "nope" }, 400, /email/],
    ["POST", "/api/users", { ...person, currency: "XXX" }, 400, /currency/],
    ["POST", "/api/users", "{broken", 400, /JSON/],
    ["POST", "/api/session", { email: "a@b.co", password: "x".repeat(30_000) }, 413, /large/],
  ])("%s %s with bad input %#", async (method, path, body, status, message) => {
    const reply = await visitor()(method, path, body);
    expect(reply.status).toBe(status);
    expect(reply.body.error).toMatch(message);
  });

  it("refuses an impossible range", async () => {
    const visit = await signedUp();
    for (const q of [
      "from=2026-02-01&to=2026-01-01",
      "from=2026-02-30&to=2026-03-01",
      "from=1990-01-01&to=2026-01-01",
    ]) {
      expect((await visit("GET", `/api/report?${q}`)).status, q).toBe(400);
    }
  });

  it("reports that it is healthy", async () => {
    expect((await visitor()("GET", "/healthz")).body).toEqual({ status: "ok" });
  });
});

it("logs a failure without reading the address as formatting", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const broken = {
    query: () => Promise.reject(new Error("database is down")),
  } as unknown as Db;
  const server = createApp(broken, { secureCookies: false, attempts: new Attempts(3) }).listen(0);
  try {
    const { port } = server.address() as AddressInfo;
    const response = await fetch(`http://localhost:${port}/api/%s`, { headers: { cookie: "session=x" } });
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("database");
    const [first, ...rest] = log.mock.calls[0] ?? [];
    expect(format(first, ...rest)).toMatch(/^GET \/api\/%s Error: database is down/);
  } finally {
    server.close();
    log.mockRestore();
  }
});
