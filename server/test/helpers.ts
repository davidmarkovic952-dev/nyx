import { createHash } from "node:crypto";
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

/** A stand-in for the proof the browser derives from the link key + passphrase. */
export const PROOF = Buffer.alloc(32, 7).toString("base64url");
export const ACCESS_HASH = createHash("sha256").update(Buffer.from(PROOF, "base64url")).digest("base64url");

/**
 * Sends a request the way the web app would: new drops carry ACCESS_HASH and
 * opening sends PROOF, unless a test passes its own values to check the gate.
 */
export async function call(
  app: FastifyInstance,
  method: "GET" | "POST" | "DELETE",
  url: string,
  payload?: object,
  headers: Record<string, string> = {},
) {
  if (method === "POST" && url === "/api/drops" && payload && !("access_hash" in payload)) {
    payload = { ...payload, access_hash: ACCESS_HASH };
  }
  if (url.endsWith("/open") && !("x-access-proof" in headers)) headers = { ...headers, "x-access-proof": PROOF };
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
