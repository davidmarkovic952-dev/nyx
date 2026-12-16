import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { type Config, loadConfig } from "../src/config.js";
import { createPool, type Db, migrate } from "../src/db.js";

export const cfg: Config = loadConfig({
  DATABASE_URL: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/nyx_test",
  RATE_LIMIT_PER_MINUTE: "10000",
});

export async function setup(): Promise<{ db: Db; app: FastifyInstance }> {
  const db = createPool(cfg.DATABASE_URL);
  await migrate(db);
  const app = await buildApp(db, cfg);
  return { db, app };
}

export const reset = (db: Db) => db.query("TRUNCATE drops");

export async function call(
  app: FastifyInstance,
  method: "GET" | "POST" | "DELETE",
  url: string,
  payload?: object,
  headers: Record<string, string> = {},
) {
  const res = await app.inject({ method, url, payload, headers });
  return { status: res.statusCode, body: res.body ? res.json() : undefined, headers: res.headers };
}

/** Moves a drop's clock instead of waiting: shifts every timestamp back by `hours`. */
export const age = (db: Db, id: string, hours: number) =>
  db.query(
    `UPDATE drops SET created_at = created_at - make_interval(hours => $2),
                      unlock_at = unlock_at - make_interval(hours => $2),
                      last_vigil_at = last_vigil_at - make_interval(hours => $2),
                      opened_at = opened_at - make_interval(hours => $2),
                      expires_at = expires_at - make_interval(hours => $2)
      WHERE id = $1`,
    [id, hours],
  );
