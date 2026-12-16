import { Key, LinkIcon, Shield } from "./Icons";

/** The "how it is protected" summary shown under the main card. */
export function SecurityStrip() {
  return (
    <section className="strip" aria-label="How Nyx protects a message">
      <div>
        <span className="strip-icon"><Shield /></span>
        <strong>Zero-knowledge</strong>
        <p>Encrypted in your browser with AES-256-GCM. The server stores ciphertext it cannot read.</p>
      </div>
      <div>
        <span className="strip-icon"><LinkIcon /></span>
        <strong>Lock 1 · the link</strong>
        <p>A random 256-bit key lives after the # in the link. Browsers never send it to the server.</p>
      </div>
      <div>
        <span className="strip-icon"><Key /></span>
        <strong>Lock 2 · the passphrase</strong>
        <p>Mixed with the link key. Five wrong tries and the message destroys itself.</p>
      </div>
    </section>
  );
}
