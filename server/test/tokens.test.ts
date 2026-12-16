import { describe, expect, it } from "vitest";
import { hashToken, newDropId, newManageToken, tokenMatches } from "../src/tokens.js";

describe("ids and tokens", () => {
  it("drop ids are 22 base62 characters and do not repeat", () => {
    const ids = new Set(Array.from({ length: 10_000 }, newDropId));
    expect(ids.size).toBe(10_000);
    for (const id of ids) expect(id).toMatch(/^[0-9A-Za-z]{22}$/);
  });

  it("every base62 character shows up (no modulo bias toward the first ones)", () => {
    const counts = new Map<string, number>();
    for (let i = 0; i < 5_000; i++) for (const c of newDropId()) counts.set(c, (counts.get(c) ?? 0) + 1);
    expect(counts.size).toBe(62);
    const values = [...counts.values()];
    // 110,000 characters over 62 symbols: about 1,774 each.
    expect(Math.min(...values)).toBeGreaterThan(1_550);
    expect(Math.max(...values)).toBeLessThan(2_000);
  });

  it("tokens match only their own hash", () => {
    const token = newManageToken();
    expect(tokenMatches(token, hashToken(token))).toBe(true);
    expect(tokenMatches(newManageToken(), hashToken(token))).toBe(false);
    expect(tokenMatches(undefined, hashToken(token))).toBe(false);
  });
});
