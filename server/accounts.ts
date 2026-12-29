import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Db } from "../core/db.ts";

export const SESSION_DAYS = 14;
// OWASP's minimum for scrypt: N=2^17, r=8, p=1. It needs 128 MB, so allow a little more than that.
const COST = { N: 2 ** 17, r: 8, p: 1, maxmem: 160 * 1024 * 1024 };

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 32, COST, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("base64")}:${(await derive(password, salt)).toString("base64")}`;
}

async function matches(password: string, stored: string): Promise<boolean> {
  const [salt = "", key = ""] = stored.split(":");
  const expected = Buffer.from(key, "base64");
  const actual = await derive(password, Buffer.from(salt, "base64"));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

const hashToken = (token: string) => createHash("sha256").update(token).digest();
let decoy: Promise<string> | undefined;

export function accounts(db: Db) {
  return {
    /** Returns null when the email is taken. */
    async create(email: string, password: string, currency: string): Promise<string | null> {
      const hash = await hashPassword(password);
      const [user] = await db.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, currency) VALUES ($1, $2, $3)
         ON CONFLICT (lower(email)) DO NOTHING RETURNING id`,
        [email, hash, currency],
      );
      return user?.id ?? null;
    },

    async check(email: string, password: string): Promise<string | null> {
      const [user] = await db.query<{ id: string; hash: string }>(
        `SELECT id, password_hash AS "hash" FROM users WHERE lower(email) = lower($1)`,
        [email],
      );
      // Do the slow work for unknown emails too, or the quick answer would reveal who has an account.
      decoy ??= hashPassword(randomBytes(16).toString("hex"));
      const right = await matches(password, user?.hash ?? (await decoy));
      return user && right ? user.id : null;
    },

    /** Only a hash of the token is stored, so a copy of the database can't be used to sign in. */
    async openSession(user: string): Promise<string> {
      const token = randomBytes(32).toString("base64url");
      await db.query("DELETE FROM sessions WHERE expires_at < now()");
      await db.query("INSERT INTO sessions VALUES ($1, $2, now() + make_interval(days => $3::integer))", [
        hashToken(token),
        user,
        SESSION_DAYS,
      ]);
      return token;
    },

    async findSession(token: string) {
      const [user] = await db.query<{ id: string; email: string; currency: string }>(
        `SELECT u.id, u.email, u.currency FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now()`,
        [hashToken(token)],
      );
      return user ?? null;
    },

    async closeSession(token: string): Promise<void> {
      await db.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
    },
  };
}

/** Counts failed sign-ins in memory. Enough for one server. Several would need to share the counts. */
export class Attempts {
  readonly #seen = new Map<string, { count: number; until: number }>();
  readonly #limit: number;
  readonly #windowMs: number;

  constructor(limit = 10, windowMs = 15 * 60_000) {
    this.#limit = limit;
    this.#windowMs = windowMs;
  }

  blocked(key: string, now = Date.now()): boolean {
    const entry = this.#seen.get(key);
    return entry !== undefined && entry.until > now && entry.count >= this.#limit;
  }

  failed(key: string, now = Date.now()): void {
    const entry = this.#seen.get(key);
    if (entry && entry.until > now) entry.count++;
    else this.#seen.set(key, { count: 1, until: now + this.#windowMs });
    if (this.#seen.size > 10_000) for (const [k, v] of this.#seen) if (v.until <= now) this.#seen.delete(k);
  }

  succeeded(key: string): void {
    this.#seen.delete(key);
  }
}
