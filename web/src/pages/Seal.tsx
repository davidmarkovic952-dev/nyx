import type { ReactNode } from "react";
import { useState } from "react";
import { api, type Ritual } from "../api";
import { CopyField } from "../components/CopyField";
import { Eye, Flame, Hourglass, WaxSeal } from "../components/Icons";
import { seal } from "../crypto";

const RITUALS: { id: Ritual; icon: ReactNode; name: string; text: string }[] = [
  { id: "burn", icon: <Flame />, name: "Burn after reading", text: "Opens once. Then it is ash." },
  { id: "capsule", icon: <Hourglass />, name: "Time capsule", text: "Stays sealed until the hour you choose." },
  { id: "vigil", icon: <Eye />, name: "Vigil", text: "Opens only if you stop checking in." },
];

export function Seal() {
  const [ritual, setRitual] = useState<Ritual>("burn");
  const [message, setMessage] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [ttlHours, setTtlHours] = useState(24 * 7);
  const [unlockAt, setUnlockAt] = useState("");
  const [vigilHours, setVigilHours] = useState(24 * 7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ read: string; manage: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { envelope, fragment } = await seal(message, passphrase || undefined);
      const extra =
        ritual === "burn"
          ? { ttl_hours: ttlHours }
          : ritual === "capsule"
            ? { unlock_at: new Date(unlockAt).toISOString() }
            : { vigil_hours: vigilHours };
      const drop = await api.create({ ritual, envelope, has_passphrase: Boolean(passphrase), ...extra });
      const origin = window.location.origin;
      setResult({ read: `${origin}/d/${drop.id}#${fragment}`, manage: `${origin}/m/${drop.id}#${drop.manage_token}` });
      setMessage("");
      setPassphrase("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not seal the message");
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <section className="card sealed">
        <WaxSeal />
        <h1>Sealed.</h1>
        <p className="muted">Send this link to the one it is meant for. Whoever holds it holds the key.</p>
        <CopyField label="Reader's link" value={result.read} />
        <p className="muted">
          Keep this one for yourself.{ritual === "vigil" ? " Open it to keep your vigil." : ""} It is shown only now.
        </p>
        <CopyField label="Your keeper's link" value={result.manage} />
        <button className="ghost" onClick={() => setResult(null)}>
          Seal another
        </button>
      </section>
    );
  }

  return (
    <form className="card" onSubmit={submit}>
      <h1>Seal a message</h1>
      <div className="rituals" role="radiogroup" aria-label="Ritual">
        {RITUALS.map((r) => (
          <button
            type="button"
            key={r.id}
            role="radio"
            aria-checked={ritual === r.id}
            className={`ritual ${ritual === r.id ? "chosen" : ""}`}
            onClick={() => setRitual(r.id)}
          >
            <span className="glyph">{r.icon}</span>
            <strong>{r.name}</strong>
            <span>{r.text}</span>
          </button>
        ))}
      </div>

      <label>
        Your message
        <textarea required maxLength={60_000} rows={7} value={message} onChange={(e) => setMessage(e.target.value)} />
      </label>

      {ritual === "burn" && (
        <label>
          If nobody opens it, it fades after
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
          Unseal on
          <input type="datetime-local" required value={unlockAt} onChange={(e) => setUnlockAt(e.target.value)} />
        </label>
      )}
      {ritual === "vigil" && (
        <label>
          Release it if I stay silent for
          <select value={vigilHours} onChange={(e) => setVigilHours(Number(e.target.value))}>
            <option value={24}>1 day</option>
            <option value={24 * 7}>1 week</option>
            <option value={24 * 30}>30 days</option>
            <option value={24 * 90}>90 days</option>
            <option value={24 * 365}>1 year</option>
          </select>
        </label>
      )}

      <label>
        <span>
          Passphrase <span className="muted">(optional, share it separately)</span>
        </span>
        <input type="password" autoComplete="new-password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
      </label>

      {error && <p className="error">{error}</p>}
      <button className="primary" disabled={busy || !message}>
        {busy ? "Sealing…" : "Seal it"}
      </button>
    </form>
  );
}
