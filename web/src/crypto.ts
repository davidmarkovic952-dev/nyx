/**
 * Everything secret happens here, in the browser.
 *
 * Nyx uses two locks:
 *
 *  1. The link key. 32 random bytes that live in the URL fragment (#k.<key>).
 *     Browsers never send the fragment to the server.
 *  2. The passphrase (optional, on by default in the UI). It is stretched with
 *     PBKDF2 and mixed with the link key, so you need BOTH to read the message:
 *     a leaked link is useless without the passphrase, and the passphrase is
 *     useless without the link.
 *
 * From that secret material HKDF derives two independent values:
 *  - the AES-256-GCM key that encrypts the message, and
 *  - an access proof. The server stores only SHA-256(proof) and hands out the
 *    ciphertext only to someone who can present the proof.
 *
 * The second point matters: someone who steals the link cannot even download
 * the ciphertext to brute-force the passphrase offline. Every guess has to go
 * through the server, which counts them and destroys the message after five
 * wrong ones. The server still learns nothing: the proof and the encryption key
 * come out of HKDF with different labels, so one says nothing about the other.
 */

export const PBKDF2_ITERATIONS = 600_000; // OWASP 2023 recommendation for PBKDF2-SHA256
// Plaintext is padded to a multiple of this, so ciphertext length does not
// reveal the exact length of the message ("yes" vs. a long confession).
const PAD_BLOCK = 256;
const enc = new TextEncoder();

export interface Envelope {
  v: 2;
  iv: string;
  ct: string;
}

export interface Keys {
  key: CryptoKey;
  /** Sent to the server when opening. */
  proof: string;
  /** Sent once, when sealing. The server keeps only this. */
  proofHash: string;
}

export const b64u = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const fromB64u = (s: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

function pad(text: string): Uint8Array<ArrayBuffer> {
  const body = enc.encode(text);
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

async function hkdf(ikm: CryptoKey, info: string, bits = 256) {
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: enc.encode(info) }, ikm, bits),
  );
}

/** Turns the link key (+ passphrase, if any) into the encryption key and the access proof. */
export async function deriveKeys(linkKey: Uint8Array<ArrayBuffer>, passphrase?: string): Promise<Keys> {
  let material = linkKey;
  if (passphrase) {
    // The salt comes from the link key, so it is unique per message and the
    // server never has to store or reveal it.
    const linkIkm = await crypto.subtle.importKey("raw", linkKey, "HKDF", false, ["deriveBits"]);
    const salt = await hkdf(linkIkm, "nyx v2 passphrase salt", 128);
    const pw = await crypto.subtle.importKey("raw", enc.encode(passphrase.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
    const stretched = new Uint8Array(
      await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS }, pw, 256),
    );
    material = new Uint8Array(64);
    material.set(linkKey, 0);
    material.set(stretched, 32);
  }

  const ikm = await crypto.subtle.importKey("raw", material, "HKDF", false, ["deriveBits"]);
  const keyBytes = await hkdf(ikm, "nyx v2 encryption key");
  const proof = await hkdf(ikm, "nyx v2 access proof");
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["encrypt", "decrypt"]);
  const proofHash = new Uint8Array(await crypto.subtle.digest("SHA-256", proof));
  return { key, proof: b64u(proof), proofHash: b64u(proofHash) };
}

export function linkKeyFrom(fragment: string): Uint8Array<ArrayBuffer> {
  if (!fragment.startsWith("k.")) throw new Error("the key is missing from the link");
  const key = fromB64u(fragment.slice(2));
  if (key.length !== 32) throw new Error("the key in the link is damaged");
  return key;
}

export async function seal(message: string, passphrase?: string) {
  const linkKey = crypto.getRandomValues(new Uint8Array(32));
  const { key, proofHash } = await deriveKeys(linkKey, passphrase);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, pad(message));
  const envelope: Envelope = { v: 2, iv: b64u(iv), ct: b64u(new Uint8Array(ct)) };
  return { envelope: JSON.stringify(envelope), fragment: `k.${b64u(linkKey)}`, proofHash };
}

/** AES-GCM is authenticated: a wrong key or a tampered envelope throws. */
export async function decrypt(envelopeJson: string, key: CryptoKey): Promise<string> {
  const env = JSON.parse(envelopeJson) as Envelope;
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64u(env.iv) }, key, fromB64u(env.ct));
  return unpad(new Uint8Array(plain));
}

export async function unseal(envelopeJson: string, fragment: string, passphrase?: string): Promise<string> {
  const { key } = await deriveKeys(linkKeyFrom(fragment), passphrase);
  return decrypt(envelopeJson, key);
}

/** Rough passphrase strength, for the meter only. Not a security boundary. */
export function strength(p: string): 0 | 1 | 2 | 3 {
  if (p.length < 8) return 0;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  const words = p.trim().split(/[\s\-_.]+/).length;
  if (p.length >= 16 || (words >= 4 && p.length >= 14)) return 3;
  if (p.length >= 12 && classes >= 2) return 2;
  return 1;
}
