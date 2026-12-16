/**
 * The promise of "burn after reading" only matters if it holds when several
 * people (or one person's two tabs) open the link at the same moment.
 */
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Db } from "../src/db.js";
import { createDrop, DropError, openDrop } from "../src/drops.js";
import { ACCESS_HASH, PROOF, reset, setup } from "./helpers.js";

let db: Db;
beforeAll(async () => {
  ({ db } = await setup());
  await reset(db);
});
afterAll(() => db.end());

const READERS = 15;

it(`${READERS} readers opening the same burn message at once: exactly one reads it`, async () => {
  for (let round = 0; round < 10; round++) {
    const drop = await createDrop(db, { ritual: "burn", envelope: `secret-${round}`, hasPassphrase: false,
      accessHash: Buffer.from(ACCESS_HASH, "base64url"),
    });

    const results = await Promise.allSettled(Array.from({ length: READERS }, () => openDrop(db, drop.id, PROOF)));

    const readers = results.filter((r) => r.status === "fulfilled");
    const turnedAway = results.filter(
      (r) => r.status === "rejected" && r.reason instanceof DropError && r.reason.statusCode === 410,
    );
    expect(readers).toHaveLength(1);
    expect(turnedAway).toHaveLength(READERS - 1);
    expect((readers[0] as PromiseFulfilledResult<{ envelope: string }>).value.envelope).toBe(`secret-${round}`);
  }
});
