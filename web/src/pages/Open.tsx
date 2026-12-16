import { useEffect, useState } from "react";
import { ApiError, api, type DropStatus } from "../api";
import { Countdown } from "../components/Countdown";
import { Eye, Flame, Hourglass, Key, LinkIcon, Lock } from "../components/Icons";
import { decrypt, deriveKeys, linkKeyFrom } from "../crypto";

export function Open({ id, fragment }: { id: string; fragment: string }) {
  const [status, setStatus] = useState<DropStatus | null>(null);
  const [missing, setMissing] = useState(false);
  const [destroyed, setDestroyed] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.status(id).then(setStatus, () => setMissing(true));
  }, [id]);

  async function unlock(e: React.FormEvent) {
    e.preventDefault();
    if (!status) return;
    setError("");
    setBusy(true);
    try {
      const keys = await deriveKeys(linkKeyFrom(fragment), status.has_passphrase ? passphrase : undefined);
      // The server checks the proof first. A wrong passphrase costs one attempt,
      // never the message itself.
      const { envelope } = await api.open(id, keys.proof);
      setMessage(await decrypt(envelope, keys.key));
      if (status.ritual === "burn") setStatus({ ...status, state: "burned" });
    } catch (err) {
      if (err instanceof ApiError && err.code === "wrong_key") {
        const left = Number(err.data.attempts_left);
        setStatus({ ...status, attempts_left: left });
        setError(
          status.has_passphrase
            ? `Wrong passphrase. ${left} ${left === 1 ? "try" : "tries"} left before the message destroys itself.`
            : "This link is damaged. Ask the sender for the full link.",
        );
      } else if (err instanceof ApiError && err.code === "destroyed") setDestroyed(true);
      else if (err instanceof ApiError && err.status === 410) setStatus({ ...status, state: "burned" });
      else setError(err instanceof Error ? err.message : "Could not open");
    } finally {
      setBusy(false);
    }
  }

  if (destroyed)
    return <Notice icon={<Lock size={36} />} title="Destroyed." text="Too many wrong passphrases. The message deleted itself to stay safe." />;
  if (missing) return <Notice title="Nothing here." text="This message never existed, or it has expired." />;
  if (!status) return <p className="muted center">Loading…</p>;

  if (message !== null) {
    return (
      <section className="card">
        <div className="opened-head">
          <h2>Message unlocked</h2>
          {status.ritual === "burn" && <span className="pill danger-pill">Deleted from server</span>}
        </div>
        <div className="letter">
          <pre className="revealed">{message}</pre>
        </div>
        {status.ritual === "burn" && (
          <p className="hint">This was the only copy. Refreshing the page will not bring it back.</p>
        )}
      </section>
    );
  }

  if (status.state === "burned")
    return <Notice icon={<Flame size={36} />} title="Already read." text="Someone opened this message before you. It no longer exists." />;

  if (status.state === "sealed") {
    return status.ritual === "capsule" ? (
      <section className="card center">
        <span className="state-icon"><Hourglass size={36} /></span>
        <h2>Not yet.</h2>
        <p className="muted">This time capsule unlocks in</p>
        <Countdown until={status.unlock_at!} onDone={() => setStatus({ ...status, state: "ready" })} />
      </section>
    ) : (
      <Notice icon={<Eye size={36} />} title="Still locked." text="This message opens only if its sender stops checking in." />
    );
  }

  return (
    <form className="card" onSubmit={unlock}>
      <span className="ring"><span className="state-icon"><Lock size={26} /></span></span>
      <h2 className="center">A message is waiting for you.</h2>
      <div className="locks compact">
        <div className="lock on"><span className="lock-icon"><LinkIcon /></span><div><strong>Lock 1 · Secret link</strong><span>Opened by your link</span></div></div>
        {status.has_passphrase && (
          <div className="lock"><span className="lock-icon"><Key /></span><div><strong>Lock 2 · Passphrase</strong><span>{status.attempts_left} tries left</span></div></div>
        )}
      </div>
      {status.ritual === "burn" && <p className="warn">You can read it once. After that it is deleted for everyone.</p>}
      {status.has_passphrase && (
        <label>
          Passphrase
          <input type="password" autoFocus value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
        </label>
      )}
      {error && <p className="error">{error}</p>}
      <button className="primary" disabled={busy || (status.has_passphrase && !passphrase)}>
        {busy ? "Unlocking…" : "Unlock message"}
      </button>
    </form>
  );
}

function Notice({ title, text, icon }: { title: string; text: string; icon?: React.ReactNode }) {
  return (
    <section className="card center">
      {icon && <span className="state-icon">{icon}</span>}
      <h2>{title}</h2>
      <p className="muted">{text}</p>
      <a className="ghost" href="/">
        Send your own message
      </a>
    </section>
  );
}
