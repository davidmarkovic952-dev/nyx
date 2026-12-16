import { useEffect, useState } from "react";
import { api, type DropStatus } from "../api";

export function Manage({ id, token }: { id: string; token: string }) {
  const [status, setStatus] = useState<DropStatus | null>(null);
  const [gone, setGone] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    api.status(id).then(setStatus, () => setGone(true));
  }, [id]);

  async function keep() {
    try {
      await api.keepVigil(id, token);
      setNote("Your vigil is kept. The seal holds.");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Could not keep the vigil");
    }
  }

  async function destroy() {
    if (!window.confirm("Destroy this message for good?")) return;
    try {
      await api.destroy(id, token);
      setGone(true);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Could not destroy it");
    }
  }

  if (gone) {
    return (
      <section className="card center">
        <h1>Gone.</h1>
        <p className="muted">This message no longer exists.</p>
      </section>
    );
  }
  if (!status) return <p className="muted center">Listening…</p>;

  const released = status.ritual === "vigil" && status.state === "ready";
  return (
    <section className="card">
      <h1>Keeper's room</h1>
      <p className="muted">
        Ritual: <strong>{status.ritual}</strong> · State: <strong>{status.state}</strong>
      </p>
      {status.ritual === "vigil" && !released && (
        <button className="primary" onClick={keep}>
          I am still here
        </button>
      )}
      {released && <p className="warn">The vigil lapsed. The message has been released.</p>}
      {note && <p className="muted">{note}</p>}
      <button className="danger" onClick={destroy}>
        Destroy it
      </button>
    </section>
  );
}
