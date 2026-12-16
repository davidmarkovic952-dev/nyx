import { useEffect, useState } from "react";

export function Countdown({ until, onDone }: { until: string; onDone: () => void }) {
  const target = new Date(until).getTime();
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const left = Math.max(0, target - now);
  useEffect(() => {
    if (left === 0) onDone();
  }, [left, onDone]);

  const s = Math.floor(left / 1000);
  const parts = [
    [Math.floor(s / 86400), "days"],
    [Math.floor((s % 86400) / 3600), "hours"],
    [Math.floor((s % 3600) / 60), "minutes"],
    [s % 60, "seconds"],
  ] as const;

  return (
    <div className="countdown">
      {parts.map(([n, label]) => (
        <div key={label}>
          <span>{String(n).padStart(2, "0")}</span>
          <small>{label}</small>
        </div>
      ))}
    </div>
  );
}
