import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/db.js";
import { purge } from "../src/drops.js";
import { age, call, reset, setup } from "./helpers.js";

let db: Db;
let app: FastifyInstance;
beforeAll(async () => ({ db, app } = await setup()));
beforeEach(() => reset(db));
afterAll(async () => {
  await app.close();
  await db.end();
});

const envelope = '{"v":1,"iv":"aXY=","ct":"Y2lwaGVydGV4dA=="}';
const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

describe("burn after reading", () => {
  it("opens exactly once, then leaves only a tombstone", async () => {
    const { body: drop } = await call(app, "POST", "/api/drops", { ritual: "burn", envelope });

    const first = await call(app, "POST", `/api/drops/${drop.id}/open`);
    expect(first.status).toBe(200);
    expect(first.body.envelope).toBe(envelope);

    const second = await call(app, "POST", `/api/drops/${drop.id}/open`);
    expect(second.status).toBe(410);

    const { rows } = await db.query("SELECT envelope, opened_at FROM drops WHERE id = $1", [drop.id]);
    expect(rows[0].envelope).toBeNull();
    expect(rows[0].opened_at).not.toBeNull();
  });

  it("checking the status never burns it (link previews are safe)", async () => {
    const { body: drop } = await call(app, "POST", "/api/drops", { ritual: "burn", envelope });
    for (let i = 0; i < 3; i++) {
      const status = await call(app, "GET", `/api/drops/${drop.id}`);
      expect(status.body.state).toBe("ready");
      expect(status.body).not.toHaveProperty("envelope");
    }
    expect((await call(app, "POST", `/api/drops/${drop.id}/open`)).status).toBe(200);
  });

  it("expires unread after its TTL", async () => {
    const { body: drop } = await call(app, "POST", "/api/drops", { ritual: "burn", envelope, ttl_hours: 1 });
    await age(db, drop.id, 2);
    expect((await call(app, "POST", `/api/drops/${drop.id}/open`)).status).toBe(404);
  });
});

describe("time capsule", () => {
  it("stays sealed until unlock_at, then opens for everyone", async () => {
    const { body: drop } = await call(app, "POST", "/api/drops", {
      ritual: "capsule",
      envelope,
      unlock_at: inHours(24),
    });

    const early = await call(app, "POST", `/api/drops/${drop.id}/open`);
    expect(early.status).toBe(423);
    expect((await call(app, "GET", `/api/drops/${drop.id}`)).body.state).toBe("sealed");

    await age(db, drop.id, 25);
    for (let i = 0; i < 2; i++) {
      const open = await call(app, "POST", `/api/drops/${drop.id}/open`);
      expect(open.status).toBe(200);
      expect(open.body.envelope).toBe(envelope);
    }
  });

  it("rejects capsules that open too soon or too far away", async () => {
    const soon = await call(app, "POST", "/api/drops", { ritual: "capsule", envelope, unlock_at: inHours(0) });
    const far = await call(app, "POST", "/api/drops", { ritual: "capsule", envelope, unlock_at: inHours(24 * 365 * 11) });
    expect(soon.status).toBe(422);
    expect(far.status).toBe(422);
  });
});

describe("vigil (dead man's switch)", () => {
  async function vigil(hours = 24) {
    const { body } = await call(app, "POST", "/api/drops", { ritual: "vigil", envelope, vigil_hours: hours });
    return body as { id: string; manage_token: string };
  }

  it("stays sealed while the sender keeps checking in", async () => {
    const drop = await vigil(24);
    for (let day = 0; day < 3; day++) {
      await age(db, drop.id, 20);
      const kept = await call(app, "POST", `/api/drops/${drop.id}/vigil`, undefined, {
        "x-manage-token": drop.manage_token,
      });
      expect(kept.status).toBe(200);
      expect((await call(app, "POST", `/api/drops/${drop.id}/open`)).status).toBe(423);
    }
  });

  it("releases when the sender goes silent, and cannot be resealed", async () => {
    const drop = await vigil(24);
    await age(db, drop.id, 25);

    const open = await call(app, "POST", `/api/drops/${drop.id}/open`);
    expect(open.status).toBe(200);
    expect(open.body.envelope).toBe(envelope);

    const late = await call(app, "POST", `/api/drops/${drop.id}/vigil`, undefined, {
      "x-manage-token": drop.manage_token,
    });
    expect(late.status).toBe(409);
  });

  it("does not reveal when the vigil would release", async () => {
    const drop = await vigil(24);
    const { body } = await call(app, "GET", `/api/drops/${drop.id}`);
    expect(body.state).toBe("sealed");
    expect(body).not.toHaveProperty("releases_if_silent_after");
  });
});

describe("manage token", () => {
  it("is required to keep a vigil or destroy a drop", async () => {
    const { body: drop } = await call(app, "POST", "/api/drops", { ritual: "vigil", envelope, vigil_hours: 24 });
    const wrong = { "x-manage-token": "not-the-token" };

    expect((await call(app, "POST", `/api/drops/${drop.id}/vigil`, undefined, wrong)).status).toBe(404);
    expect((await call(app, "DELETE", `/api/drops/${drop.id}`, undefined, wrong)).status).toBe(404);
    expect((await call(app, "DELETE", `/api/drops/${drop.id}`)).status).toBe(404);

    const ok = await call(app, "DELETE", `/api/drops/${drop.id}`, undefined, { "x-manage-token": drop.manage_token });
    expect(ok.status).toBe(204);
    expect((await call(app, "GET", `/api/drops/${drop.id}`)).status).toBe(404);
  });

  it("is stored only as a hash", async () => {
    const { body: drop } = await call(app, "POST", "/api/drops", { ritual: "burn", envelope });
    const { rows } = await db.query("SELECT manage_token_hash FROM drops WHERE id = $1", [drop.id]);
    expect(rows[0].manage_token_hash.length).toBe(32);
    expect(rows[0].manage_token_hash.toString("base64url")).not.toBe(drop.manage_token);
  });
});

describe("api hygiene", () => {
  it("never lets responses be cached", async () => {
    const { headers } = await call(app, "GET", "/api/health");
    expect(headers["cache-control"]).toBe("no-store");
    expect(headers["referrer-policy"]).toBe("no-referrer");
  });

  it("rejects malformed ids and oversized envelopes", async () => {
    expect((await call(app, "GET", "/api/drops/../../etc")).status).toBe(404);
    expect((await call(app, "GET", "/api/drops/short")).status).toBe(422);
    const huge = await call(app, "POST", "/api/drops", { ritual: "burn", envelope: "x".repeat(150_000) });
    expect([413, 422]).toContain(huge.status);
  });
});

describe("purge", () => {
  it("removes expired drops and old tombstones, keeps the rest", async () => {
    const keep = (await call(app, "POST", "/api/drops", { ritual: "burn", envelope })).body;
    const expired = (await call(app, "POST", "/api/drops", { ritual: "burn", envelope, ttl_hours: 1 })).body;
    const burned = (await call(app, "POST", "/api/drops", { ritual: "burn", envelope })).body;
    await call(app, "POST", `/api/drops/${burned.id}/open`);

    await age(db, expired.id, 2);
    await age(db, burned.id, 24 * 8);

    expect(await purge(db, 7)).toBe(2);
    const { rows } = await db.query("SELECT id FROM drops");
    expect(rows.map((r) => r.id)).toEqual([keep.id]);
  });
});

describe("rate limiting", () => {
  it("limits the API per client", async () => {
    const { buildApp } = await import("../src/app.js");
    const { loadConfig } = await import("../src/config.js");
    const strict = await buildApp(db, loadConfig({ RATE_LIMIT_PER_MINUTE: "3" }));
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await strict.inject({ method: "GET", url: "/api/health" })).statusCode);
    expect(codes).toEqual([200, 200, 200, 429, 429]);
    await strict.close();
  });
});

describe("double lock: the access proof", () => {
  const wrong = { "x-access-proof": "not-the-proof" };

  it("hands out nothing without the proof, and a wrong proof does not burn the message", async () => {
    const { body: drop } = await call(app, "POST", "/api/drops", { ritual: "burn", envelope });

    const missing = await call(app, "POST", `/api/drops/${drop.id}/open`, undefined, { "x-access-proof": "" });
    expect(missing.status).toBe(403);
    expect(missing.body).not.toHaveProperty("envelope");

    const bad = await call(app, "POST", `/api/drops/${drop.id}/open`, undefined, wrong);
    expect(bad.status).toBe(403);
    expect(bad.body.attempts_left).toBe(3);

    // The real reader still gets it.
    const good = await call(app, "POST", `/api/drops/${drop.id}/open`);
    expect(good.status).toBe(200);
    expect(good.body.envelope).toBe(envelope);
  });

  it("destroys the message after five wrong proofs", async () => {
    const { body: drop } = await call(app, "POST", "/api/drops", {
      ritual: "capsule",
      envelope,
      unlock_at: inHours(1),
    });
    await age(db, drop.id, 2);

    for (let left = 4; left >= 1; left--) {
      const res = await call(app, "POST", `/api/drops/${drop.id}/open`, undefined, wrong);
      expect(res.body.attempts_left).toBe(left);
    }
    const last = await call(app, "POST", `/api/drops/${drop.id}/open`, undefined, wrong);
    expect(last.status).toBe(410);
    expect(last.body.error).toBe("destroyed");

    expect((await call(app, "POST", `/api/drops/${drop.id}/open`)).status).toBe(404);
    const { rowCount } = await db.query("SELECT 1 FROM drops WHERE id = $1", [drop.id]);
    expect(rowCount).toBe(0);
  });

  it("wrong guesses while a capsule is still sealed are not counted", async () => {
    const { body: drop } = await call(app, "POST", "/api/drops", {
      ritual: "capsule",
      envelope,
      unlock_at: inHours(24),
    });
    for (let i = 0; i < 6; i++) {
      expect((await call(app, "POST", `/api/drops/${drop.id}/open`, undefined, wrong)).status).toBe(423);
    }
    expect((await call(app, "GET", `/api/drops/${drop.id}`)).body.attempts_left).toBe(5);
  });

  it("refuses to seal a message without a proof hash", async () => {
    const res = await call(app, "POST", "/api/drops", { ritual: "burn", envelope, access_hash: "short" });
    expect(res.status).toBe(422);
  });
});

describe("hardening", () => {
  it("sends security headers on every response", async () => {
    const res = await call(app, "GET", "/api/health");
    expect(res.headers["content-security-policy"]).toContain("script-src 'self'");
    expect(res.headers["x-frame-options"]).toBe("DENY");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
  });
});
