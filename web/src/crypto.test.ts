import { describe, expect, it } from "vitest";
import { seal, unseal } from "./crypto";

describe("browser crypto", () => {
  it("round-trips with the key from the link", async () => {
    const { envelope, fragment } = await seal("meet me where the river bends 🌙");
    expect(await unseal(envelope, fragment)).toBe("meet me where the river bends 🌙");
  });

  it("never puts the plaintext or the key into the envelope", async () => {
    const { envelope, fragment } = await seal("the vault code is under the third stone");
    expect(envelope).not.toContain("third stone");
    expect(envelope).not.toContain(fragment.slice(2));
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

    // Flip one bit in the middle of the ciphertext.
    const env = JSON.parse(envelope);
    const i = Math.floor(env.ct.length / 2);
    const swapped = env.ct[i] === "A" ? "B" : "A";
    env.ct = env.ct.slice(0, i) + swapped + env.ct.slice(i + 1);
    await expect(unseal(JSON.stringify(env), fragment)).rejects.toThrow();
  });

  it("with a passphrase, the link alone opens nothing", async () => {
    const { envelope, fragment } = await seal("only for you", "moonlit-orchard");
    expect(fragment).toBe("p");
    await expect(unseal(envelope, fragment)).rejects.toThrow();
    await expect(unseal(envelope, fragment, "wrong guess")).rejects.toThrow();
    expect(await unseal(envelope, fragment, "moonlit-orchard")).toBe("only for you");
  });
});
