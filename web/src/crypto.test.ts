import { describe, expect, it } from "vitest";
import { deriveKeys, linkKeyFrom, seal, strength, unseal } from "./crypto";

describe("browser crypto", () => {
  it("round-trips with the key from the link", async () => {
    const { envelope, fragment } = await seal("meet me where the river bends 🌙");
    expect(await unseal(envelope, fragment)).toBe("meet me where the river bends 🌙");
  });

  it("never puts the plaintext, the key or the proof into the envelope", async () => {
    const { envelope, fragment } = await seal("the vault code is under the third stone");
    const { proof } = await deriveKeys(linkKeyFrom(fragment));
    expect(envelope).not.toContain("third stone");
    expect(envelope).not.toContain(fragment.slice(2));
    expect(envelope).not.toContain(proof);
  });

  it("hides the exact length of the message", async () => {
    const short = JSON.parse((await seal("yes")).envelope).ct;
    const longer = JSON.parse((await seal("a".repeat(200))).envelope).ct;
    expect(short.length).toBe(longer.length);
  });

  it("fails on a wrong key or a tampered envelope", async () => {
    const { envelope, fragment } = await seal("secret");
    const other = await seal("other");
    await expect(unseal(envelope, other.fragment)).rejects.toThrow();

    const env = JSON.parse(envelope);
    const i = Math.floor(env.ct.length / 2);
    env.ct = env.ct.slice(0, i) + (env.ct[i] === "A" ? "B" : "A") + env.ct.slice(i + 1);
    await expect(unseal(JSON.stringify(env), fragment)).rejects.toThrow();
  });

  it("double lock: needs both the link and the passphrase", async () => {
    const a = await seal("only for you", "moonlit-orchard-42");
    const b = await seal("someone else's", "moonlit-orchard-42");
    expect(await unseal(a.envelope, a.fragment, "moonlit-orchard-42")).toBe("only for you");
    await expect(unseal(a.envelope, a.fragment)).rejects.toThrow(); // link alone
    await expect(unseal(a.envelope, a.fragment, "wrong guess")).rejects.toThrow(); // wrong passphrase
    await expect(unseal(a.envelope, b.fragment, "moonlit-orchard-42")).rejects.toThrow(); // passphrase alone
  });

  it("the access proof depends on both locks and differs from the server's hash", async () => {
    const { fragment, proofHash } = await seal("x", "correct horse battery");
    const key = linkKeyFrom(fragment);
    const right = await deriveKeys(key, "correct horse battery");
    const wrong = await deriveKeys(key, "correct horse batteri");
    const noPass = await deriveKeys(key);
    expect(right.proofHash).toBe(proofHash);
    expect(right.proof).not.toBe(proofHash);
    expect(wrong.proofHash).not.toBe(proofHash);
    expect(noPass.proofHash).not.toBe(proofHash);
  });

  it("rates passphrases", () => {
    expect(strength("abc")).toBe(0);
    expect(strength("abcdefgh")).toBe(1);
    expect(strength("Moonlit-river1")).toBe(2);
    expect(strength("river stone ember owl")).toBe(3);
  });
});
