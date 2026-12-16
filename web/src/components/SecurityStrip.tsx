/** The "how it is protected" summary under the main card. */
export function SecurityStrip() {
  return (
    <section className="strip" aria-label="How Nyx protects a message">
      <div>
        <span className="num">01</span>
        <strong>Zero-knowledge</strong>
        <p>Encrypted in your browser with AES-256-GCM. The server stores ciphertext it cannot read.</p>
      </div>
      <div>
        <span className="num">02</span>
        <strong>The link</strong>
        <p>A random 256-bit key lives after the # in the link. Browsers never send it to the server.</p>
      </div>
      <div>
        <span className="num">03</span>
        <strong>The passphrase</strong>
        <p>Mixed with the link key. Five wrong tries and the message destroys itself.</p>
      </div>
    </section>
  );
}
