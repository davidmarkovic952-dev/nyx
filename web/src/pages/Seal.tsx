import type { ReactNode } from "react";
import { useState } from "react";
import { api, type Ritual } from "../api";
import { CopyField } from "../components/CopyField";
import { Check, Eye, Flame, Hourglass, Key, LinkIcon, WaxSeal } from "../components/Icons";
import { seal, strength } from "../crypto";

const RITUALS: { id: Ritual; icon: ReactNode; name: string; text: string }[] = [
  { id: "burn", icon: <Flame size={22} />, name: "Burn after reading", text: "Opens once, then it's gone." },
  { id: "capsule", icon: <Hourglass size={22} />, name: "Time capsule", text: "Locked until a date you pick." },
  { id: "vigil", icon: <Eye size={22} />, name: "Vigil", text: "Opens only if you stop checking in." },
];

const STRENGTH = ["Too short", "Weak", "Good", "Strong"];

export function Seal() {
  const [ritual, setRitual] = useState<Ritual>("burn");
  const [message, setMessage] = useState("");
  const [doubleLock, setDoubleLock] = useState(true);
  const [passphrase, setPassphrase] = useState("");
  const [confirm, setConfirm] = useState("");
  const [ttlHours, setTtlHours] = useState(24 * 7);
  const [unlockAt, setUnlockAt] = useState("");
  const [vigilHours, setVigilHours] = useState(24 * 7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ read: string; manage: string; locked: boolean } | null>(null);

  const score = strength(passphrase);
  const passOk = !doubleLock || (score >= 1 && passphrase === confirm);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!passOk) return;
    setError("");
    setBusy(true);
    try {
      const pass = doubleLock ? passphrase : undefined;
      const { envelope, fragment, proofHash } = await seal(message, pass);
      const extra =
        ritual === "burn"
          ? { ttl_hours: ttlHours }
          : ritual === "capsule"
            ? { unlock_at: new Date(unlockAt).toISOString() }
            : { vigil_hours: vigilHours };
      const drop = await api.create({ ritual, envelope, has_passphrase: Boolean(pass), access_hash: proofHash, ...extra });
      const origin = window.location.origin;
      setResult({
        read: `${origin}/d/${drop.id}#${fragment}`,
        manage: `${origin}/m/${drop.id}#${drop.manage_token}`,
        locked: Boolean(pass),
      });
      setMessage("");
      setPassphrase("");
      setConfirm("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not seal the message");
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <section className="card sealed">
        <WaxSeal size={88} />
        <h2>Sealed.</h2>
        <ul className="checks">
          <li><Check /> Encrypted on this device</li>
          <li><Check /> Key stored only in the link</li>
          {result.locked && <li><Check /> Second lock: passphrase required</li>}
        </ul>
        <CopyField label="Link for the reader" value={result.read} />
        {result.locked && (
          <p className="hint">
            Send the passphrase a different way: say it on a call or in person. Link and passphrase in the same chat
            means one lock, not two.
          </p>
        )}
        <CopyField label="Your private manage link (shown only once)" value={result.manage} />
        <button className="ghost" onClick={() => setResult(null)}>
          Seal another message
        </button>
      </section>
    );
  }

  return (
    <form className="card" onSubmit={submit}>
      <div className="step">
        <span className="step-n">1</span> How should it open?
      </div>
      <div className="rituals" role="radiogroup" aria-label="How it opens">
        {RITUALS.map((r) => (
          <button
            type="button"
            key={r.id}
            role="radio"
            aria-checked={ritual === r.id}
            className={`ritual ${ritual === r.id ? "chosen" : ""}`}
            onClick={() => setRitual(r.id)}
          >
            <span className="radio" aria-hidden />
            <span className="glyph">{r.icon}</span>
            <strong>{r.name}</strong>
            <span>{r.text}</span>
          </button>
        ))}
      </div>

      {ritual === "burn" && (
        <label>
          If nobody opens it, delete it after
          <select value={ttlHours} onChange={(e) => setTtlHours(Number(e.target.value))}>
            <option value={1}>1 hour</option>
            <option value={24}>1 day</option>
            <option value={24 * 7}>7 days</option>
            <option value={24 * 30}>30 days</option>
          </select>
        </label>
      )}
      {ritual === "capsule" && (
        <label>
          Unlock on
          <input type="datetime-local" required value={unlockAt} onChange={(e) => setUnlockAt(e.target.value)} />
        </label>
      )}
      {ritual === "vigil" && (
        <label>
          Release it if I don't check in for
          <select value={vigilHours} onChange={(e) => setVigilHours(Number(e.target.value))}>
            <option value={24}>1 day</option>
            <option value={24 * 7}>1 week</option>
            <option value={24 * 30}>30 days</option>
            <option value={24 * 90}>90 days</option>
            <option value={24 * 365}>1 year</option>
          </select>
        </label>
      )}

      <div className="step">
        <span className="step-n">2</span> Your message
      </div>
      <textarea
        aria-label="Your message"
        required
        maxLength={60_000}
        rows={6}
        placeholder="Write something only they should read…"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
      />

      <div className="step">
        <span className="step-n">3</span> Protection
      </div>
      <div className="locks">
        <div className="lock on">
          <span className="lock-icon"><LinkIcon /></span>
          <div>
            <strong>Lock 1 · Secret link</strong>
            <span>Always on. The key is in the link, never on our server.</span>
          </div>
        </div>
        <label className={`lock toggle ${doubleLock ? "on" : ""}`}>
          <span className="lock-icon"><Key /></span>
          <div>
            <strong>Lock 2 · Passphrase</strong>
            <span>The reader needs the link and the passphrase.</span>
          </div>
          <input type="checkbox" checked={doubleLock} onChange={(e) => setDoubleLock(e.target.checked)} />
          <span className="switch" aria-hidden />
        </label>
      </div>

      {doubleLock && (
        <div className="pass">
          <label>
            Passphrase
            <input
              type="password"
              autoComplete="new-password"
              placeholder="At least 8 characters, a short sentence works well"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
            />
          </label>
          <div className={`meter s${score}`} aria-live="polite">
            <span /><span /><span />
            <em>{passphrase ? STRENGTH[score] : " "}</em>
          </div>
          <label>
            Repeat passphrase
            <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </label>
          {confirm && confirm !== passphrase && <p className="error">The passphrases don't match.</p>}
        </div>
      )}

      {error && <p className="error">{error}</p>}
      <button className="primary" disabled={busy || !message || !passOk}>
        {busy ? "Encrypting…" : doubleLock ? "Seal with two locks" : "Seal it"}
      </button>
    </form>
  );
}
