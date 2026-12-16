import { useEffect, useState } from "react";
import { ApiError, api, type DropStatus } from "../api";
import { Countdown } from "../components/Countdown";
import { Eye, Flame, Hourglass } from "../components/Icons";
import { needsPassphrase, unseal } from "../crypto";

export function Open({ id, fragment }: { id: string; fragment: string }) {
  const [status, setStatus] = useState<DropStatus | null>(null);
  const [missing, setMissing] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.status(id).then(setStatus, () => setMissing(true));
  }, [id]);

  async function breakSeal() {
    setError("");
    setBusy(true);
    try {
      const { envelope } = await api.open(id);
      try {
        setMessage(await unseal(envelope, fragment, passphrase || undefined));
      } catch {
        setError(
          status?.ritual === "burn"
            ? "The seal broke, but the key did not fit. The message is gone."
            : "The key does not fit. Check the link or the passphrase.",
        );
      }
      if (status?.ritual === "burn") setStatus({ ...status, state: "burned" });
    } catch (err) {
      if (err instanceof ApiError && err.status === 410) setStatus((s) => (s ? { ...s, state: "burned" } : s));
      else setError(err instanceof Error ? err.message : "Could not open");
    } finally {
      setBusy(false);
    }
  }

  if (missing) return <Notice title="Nothing waits here." text="It was never sealed, or it has faded." />;
  if (!status) return <p className="muted center">Listening…</p>;

  if (message !== null) {
    return (
      <section className="card">
        <h1>The seal is broken.</h1>
        <div className="letter">
          <pre className="revealed">{message}</pre>
        </div>
        {status.ritual === "burn" && <p className="muted">This message has turned to ash. Refreshing will not bring it back.</p>}
      </section>
    );
  }

  if (status.state === "burned")
    return <Notice icon={<Flame size={40} />} title="Ash." text="Someone has already read this message. It is gone." />;

  if (status.state === "sealed") {
    return status.ritual === "capsule" ? (
      <section className="card center">
        <span className="state-icon"><Hourglass size={40} /></span>
        <h1>Not yet.</h1>
        <p className="muted">This capsule opens in</p>
        <Countdown until={status.unlock_at!} onDone={() => setStatus({ ...status, state: "ready" })} />
      </section>
    ) : (
      <Notice icon={<Eye size={40} />} title="The keeper still keeps watch." text="This message opens only if its keeper falls silent." />
    );
  }

  return (
    <section className="card">
      <h1>A message waits for you.</h1>
      {status.ritual === "burn" && <p className="warn">It can be read once. When you open it, it disappears for everyone.</p>}
      {status.ritual === "burn" && status.has_passphrase && (
        <p className="muted">Check the passphrase carefully: a wrong one still breaks the seal.</p>
      )}
      {(status.has_passphrase || needsPassphrase(fragment)) && (
        <label>
          Passphrase
          <input type="password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
        </label>
      )}
      {error && <p className="error">{error}</p>}
      <button className="primary" onClick={breakSeal} disabled={busy || (status.has_passphrase && !passphrase)}>
        {busy ? "Breaking the seal…" : "Break the seal"}
      </button>
    </section>
  );
}

function Notice({ title, text, icon }: { title: string; text: string; icon?: React.ReactNode }) {
  return (
    <section className="card center">
      {icon && <span className="state-icon">{icon}</span>}
      <h1>{title}</h1>
      <p className="muted">{text}</p>
      <a className="ghost" href="/">
        Seal your own
      </a>
    </section>
  );
}
