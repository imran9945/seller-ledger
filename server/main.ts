import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { z } from "zod";
import { migrate } from "../core/db.ts";
import { createApp } from "./app.ts";
import { pgDb } from "./pg.ts";

const Env = z.object({
  DATABASE_URL: z.string().startsWith("postgres"),
  PORT: z.coerce.number().int().default(3000),
  SECURE_COOKIES: z.enum(["true", "false"]).default("true"),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
});
const env = Env.safeParse(process.env);
if (!env.success) {
  console.error(env.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n"));
  process.exit(2);
}

const pool = new pg.Pool({ connectionString: env.data.DATABASE_URL, max: 10 });
pool.on("error", (error) => console.error("Idle database connection failed", error.message));
const db = pgDb(pool);
const done = await migrate(db);
if (done.length > 0) console.log(`Applied ${done.join(", ")}`);

const staticDir = fileURLToPath(new URL("../web/dist", import.meta.url));
const server = createApp(db, {
  secureCookies: env.data.SECURE_COOKIES === "true",
  trustProxy: env.data.TRUST_PROXY,
  ...(existsSync(staticDir) ? { staticDir } : {}),
}).listen(env.data.PORT, () => console.log(`Listening on http://localhost:${env.data.PORT}`));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => server.close(() => void pool.end()));
}
