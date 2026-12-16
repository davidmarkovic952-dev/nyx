/**
 * End to end across the boundary: the proof hash the BROWSER computes must
 * match what the SERVER computes from the proof. Uses the real web crypto code.
 */
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, expect, it } from "vitest";
import { deriveKeys, linkKeyFrom, seal } from "../../web/src/crypto.js";
import type { Db } from "../src/db.js";
import { call, setup } from "./helpers.js";

let db: Db;
let app: FastifyInstance;
beforeAll(async () => ({ db, app } = await setup()));
afterAll(async () => {
  await app.close();
  await db.end();
});

it("a message sealed in the browser opens with the right passphrase and not with a wrong one", async () => {
  const { envelope, fragment, proofHash } = await seal("hello", "river stone ember owl");
  const { body: drop } = await call(app, "POST", "/api/drops", { ritual: "burn", envelope, access_hash: proofHash });

  const wrong = await deriveKeys(linkKeyFrom(fragment), "river stone ember own");
  const bad = await call(app, "POST", `/api/drops/${drop.id}/open`, undefined, { "x-access-proof": wrong.proof });
  expect(bad.status).toBe(403);

  const right = await deriveKeys(linkKeyFrom(fragment), "river stone ember owl");
  const good = await call(app, "POST", `/api/drops/${drop.id}/open`, undefined, { "x-access-proof": right.proof });
  expect(good.status).toBe(200);
  expect(good.body.envelope).toBe(envelope);
});
