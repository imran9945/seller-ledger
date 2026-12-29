import express, { type NextFunction, type Request, type Response } from "express";
import { ZodError } from "zod";
import * as contract from "../core/contract.ts";
import { readSales } from "../core/csv.ts";
import type { Db } from "../core/db.ts";
import { ledgerFor, type Ledger } from "../core/ledger.ts";
import { accounts, Attempts, SESSION_DAYS } from "./accounts.ts";

export interface AppOptions {
  /** Cookies are only sent over HTTPS. Turn off for local development. */
  secureCookies: boolean;
  /** How many proxies sit in front, so the client address can be trusted. */
  trustProxy?: number;
  /** Folder with the built web app. */
  staticDir?: string;
  attempts?: Attempts;
}

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface Seller {
  token: string;
  email: string;
  currency: string;
  ledger: Ledger;
}

export function createApp(db: Db, options: AppOptions) {
  const app = express();
  const people = accounts(db);
  const attempts = options.attempts ?? new Attempts();
  const cookie = options.secureCookies ? "__Host-session" : "session";
  app.disable("x-powered-by");
  app.set("trust proxy", options.trustProxy ?? 0);

  app.use((req, res, next) => {
    res.set({
      "Content-Security-Policy":
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
    });
    if (options.secureCookies) res.set("Strict-Transport-Security", "max-age=31536000");
    // SameSite cookies already stop most cross-site requests. This stops the rest.
    const origin = req.get("origin");
    if (!["GET", "HEAD"].includes(req.method) && origin && hostOf(origin) !== req.get("host")) {
      throw new HttpError(403, "This request came from another site");
    }
    next();
  });
  app.get("/healthz", async (_req, res) => {
    await db.query("SELECT 1");
    res.json({ status: "ok" });
  });

  const api = express.Router();
  api.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  // Imports carry a whole file. Everything else is tiny, so a large body there is refused early.
  api.use("/imports", express.json({ limit: "11mb" }));
  api.use(express.json({ limit: "20kb" }));

  const startSession = async (res: Response, user: string) => {
    res.cookie(cookie, await people.openSession(user), {
      httpOnly: true,
      secure: options.secureCookies,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_DAYS * 86_400_000,
    });
  };

  api.post("/users", async (req, res) => {
    const { email, password, currency } = contract.SignUp.parse(req.body);
    const user = await people.create(email, password, currency);
    if (!user) throw new HttpError(409, "There is already an account with this email");
    await startSession(res, user);
    res.status(201).json({ email, currency } satisfies contract.User);
  });

  api.post("/session", async (req, res) => {
    const { email, password } = contract.LogIn.parse(req.body);
    const key = `${req.ip} ${email.toLowerCase()}`;
    if (attempts.blocked(key)) throw new HttpError(429, "Too many tries. Wait 15 minutes");
    const user = await people.check(email, password);
    if (!user) {
      attempts.failed(key);
      throw new HttpError(401, "The email or password is wrong");
    }
    attempts.succeeded(key);
    await startSession(res, user);
    res.status(204).end();
  });

  const seller = async (req: Request, res: Response, next: NextFunction) => {
    const token = readCookie(req.get("cookie"), cookie);
    const user = token ? await people.findSession(token) : null;
    if (!token || !user) throw new HttpError(401, "Sign in first");
    res.locals["seller"] = {
      token,
      email: user.email,
      currency: user.currency,
      ledger: ledgerFor(db, user.id),
    } satisfies Seller;
    next();
  };
  api.use(seller);
  const me = (res: Response) => res.locals["seller"] as Seller;

  api.get("/me", (_req, res) => {
    const { email, currency } = me(res);
    res.json({ email, currency } satisfies contract.User);
  });
  api.delete("/session", async (_req, res) => {
    await people.closeSession(me(res).token);
    res.clearCookie(cookie, { path: "/", secure: options.secureCookies }).status(204).end();
  });
  api.get("/channels", async (_req, res) => void res.json(await me(res).ledger.channels()));
  api.get(
    "/report",
    async (req, res) => void res.json(await me(res).ledger.report(contract.Range.parse(req.query))),
  );
  api.get(
    "/products",
    async (req, res) => void res.json(await me(res).ledger.products(contract.Range.parse(req.query))),
  );
  api.get(
    "/stock",
    async (_req, res) => void res.json(await me(res).ledger.stock(new Date().toISOString().slice(0, 10))),
  );
  api.patch("/products/:sku", async (req, res) => {
    const saved = await me(res).ledger.saveProduct(
      req.params.sku,
      dropUndefined(contract.ProductChange.parse(req.body)),
    );
    if (!saved) throw new HttpError(404, "No such product");
    res.status(204).end();
  });
  api.post("/imports", async (req, res) => {
    const { csv, mapping, dateOrder, channel } = contract.Import.parse(req.body);
    const { sales, problems } = readSales(csv, mapping, dateOrder, channel);
    const saved = sales.length ? await me(res).ledger.importSales(sales) : { added: 0, updated: 0 };
    res.json({ ...saved, problems } satisfies contract.ImportResult);
  });
  api.get(
    "/expenses",
    async (req, res) => void res.json(await me(res).ledger.expenses(contract.Range.parse(req.query))),
  );
  api.post("/expenses", async (req, res) => {
    await me(res).ledger.addExpense(contract.NewExpense.parse(req.body));
    res.status(204).end();
  });
  api.delete("/expenses/:id", async (req, res) => {
    const id = /^[0-9a-f-]{36}$/i.test(req.params.id) ? req.params.id : null;
    if (!id || !(await me(res).ledger.deleteExpense(id))) throw new HttpError(404, "No such expense");
    res.status(204).end();
  });
  api.use(() => {
    throw new HttpError(404, "No such page");
  });
  app.use("/api", api);
  if (options.staticDir) app.use(express.static(options.staticDir, { maxAge: "1h" }));

  app.use((error: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error);
    if (error instanceof ZodError) {
      const [first] = error.issues;
      const message = first ? [first.path.join("."), first.message].filter(Boolean).join(": ") : "Bad input";
      return void res.status(400).json({ error: message });
    }
    // Express marks errors that are safe to show, such as broken JSON or a body that is too large.
    const status = error instanceof HttpError ? error.status : exposedStatus(error);
    if (status) return void res.status(status).json({ error: (error as Error).message });
    // The path is passed as a value, so a "%s" in an address is not read as formatting.
    console.error("%s %s", req.method, req.path, error);
    res.status(500).json({ error: "Something went wrong on our side. Try again" });
  });
  return app;
}

const exposedStatus = (error: unknown): number | null =>
  error instanceof Error && "expose" in error && error.expose === true && "status" in error
    ? Number(error.status)
    : null;

/** Sandboxed pages send the word "null" instead of an address. */
const hostOf = (origin: string) => (URL.canParse(origin) ? new URL(origin).host : null);

const readCookie = (header: string | undefined, name: string) =>
  header
    ?.split(";")
    .map((c) => c.trim().split("="))
    .find(([k]) => k === name)?.[1];

function dropUndefined(change: { unitCost?: number | null | undefined; stock?: number | null | undefined }) {
  return {
    ...(change.unitCost !== undefined ? { unitCost: change.unitCost } : {}),
    ...(change.stock !== undefined ? { stock: change.stock } : {}),
  };
}
