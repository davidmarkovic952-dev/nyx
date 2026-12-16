/**
 * Everything secret happens here, in the browser. The server only ever sees
 * the envelope (ciphertext + IV, + salt when a passphrase is used).
 *
 * Without a passphrase the AES key travels in the URL fragment (#k.<key>).
 * Browsers never send the fragment to the server, so the link is the key.
 * With a passphrase the key is derived from it (PBKDF2) and the link alone
 * opens nothing.
 */

const PBKDF2_ITERATIONS = 310_000;
// Plaintext is padded to a multiple of this, so ciphertext length does not
// reveal the exact length of the message ("yes" vs. a long confession).
const PAD_BLOCK = 256;

export interface Envelope {
  v: 1;
  iv: string;
  ct: string;
  salt?: string;
  iter?: number;
}

const b64u = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const fromB64u = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

function pad(text: string): Uint8Array<ArrayBuffer> {
  const body = new TextEncoder().encode(text);
  const total = Math.ceil((body.length + 4) / PAD_BLOCK) * PAD_BLOCK;
  const out = new Uint8Array(total);
  new DataView(out.buffer).setUint32(0, body.length);
  out.set(body, 4);
  crypto.getRandomValues(out.subarray(4 + body.length)); // random, not zeros
  return out;
}

function unpad(bytes: Uint8Array): string {
  const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
  if (length > bytes.length - 4) throw new Error("corrupt message");
  return new TextDecoder().decode(bytes.subarray(4, 4 + length));
}

async function keyFromPassphrase(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function seal(
  message: string,
  passphrase?: string,
): Promise<{ envelope: string; fragment: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  let key: CryptoKey;
  let fragment: string;
  const env: Partial<Envelope> = { v: 1, iv: b64u(iv) };

  if (passphrase) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    key = await keyFromPassphrase(passphrase, salt, PBKDF2_ITERATIONS);
    env.salt = b64u(salt);
    env.iter = PBKDF2_ITERATIONS;
    fragment = "p";
  } else {
    key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
    fragment = `k.${b64u(new Uint8Array(await crypto.subtle.exportKey("raw", key)))}`;
  }

  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, pad(message));
  env.ct = b64u(new Uint8Array(ct));
  return { envelope: JSON.stringify(env), fragment };
}

export const needsPassphrase = (fragment: string) => fragment === "p";

export async function unseal(envelopeJson: string, fragment: string, passphrase?: string): Promise<string> {
  const env = JSON.parse(envelopeJson) as Envelope;
  let key: CryptoKey;
  if (env.salt) {
    if (!passphrase) throw new Error("passphrase required");
    key = await keyFromPassphrase(passphrase, fromB64u(env.salt), env.iter ?? PBKDF2_ITERATIONS);
  } else {
    if (!fragment.startsWith("k.")) throw new Error("the key is missing from the link");
    key = await crypto.subtle.importKey("raw", fromB64u(fragment.slice(2)), "AES-GCM", false, ["decrypt"]);
  }
  // AES-GCM is authenticated: a wrong key or a tampered envelope throws here.
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64u(env.iv) }, key, fromB64u(env.ct));
  return unpad(new Uint8Array(plain));
}
