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
      setNote("Checked in. The message stays locked.");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Could not keep the vigil");
    }
  }

  async function destroy() {
    if (!window.confirm("Delete this message for good?")) return;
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
        <h2>Deleted.</h2>
        <p className="muted">This message no longer exists.</p>
      </section>
    );
  }
  if (!status) return <p className="muted center">Loading…</p>;

  const released = status.ritual === "vigil" && status.state === "ready";
  return (
    <section className="card">
      <h2>Manage your message</h2>
      <p className="muted">
        Type: <strong>{status.ritual}</strong> · Status: <strong>{status.state}</strong>
      </p>
      {status.ritual === "vigil" && !released && (
        <button className="primary" onClick={keep}>
          Check in: I'm still here
        </button>
      )}
      {released && <p className="warn">You didn't check in in time. The message has been released.</p>}
      {note && <p className="muted">{note}</p>}
      <button className="danger" onClick={destroy}>
        Delete message
      </button>
    </section>
  );
}
