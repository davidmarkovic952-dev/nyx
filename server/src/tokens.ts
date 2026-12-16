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
