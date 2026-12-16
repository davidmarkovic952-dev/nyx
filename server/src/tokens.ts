import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** 22 base62 characters ≈ 131 random bits. Rejection sampling keeps every character uniform. */
export function newDropId(): string {
  let id = "";
  while (id.length < 22) {
    for (const byte of randomBytes(32)) {
      if (byte < 248 && id.length < 22) id += BASE62[byte % 62];
    }
  }
  return id;
}

export const newManageToken = (): string => randomBytes(32).toString("base64url");

export const hashToken = (token: string): Buffer => createHash("sha256").update(token).digest();

export function tokenMatches(token: string | undefined, storedHash: Buffer): boolean {
  if (!token) return false;
  const given = hashToken(token);
  return given.length === storedHash.length && timingSafeEqual(given, storedHash);
}

/**
 * The access proof arrives as base64url of 32 raw bytes, and the browser
 * stored SHA-256 of those bytes. Anything malformed hashes to a value that
 * can never match a real proof hash.
 */
export function hashProof(proof: string | undefined): Buffer {
  const bytes = /^[A-Za-z0-9_-]{43}$/.test(proof ?? "") ? Buffer.from(proof!, "base64url") : Buffer.alloc(0);
  return createHash("sha256").update(bytes.length === 32 ? bytes : Buffer.from("invalid")).digest();
}
