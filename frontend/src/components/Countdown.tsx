import { useEffect, useState } from "react";

function format(secondsLeft: number, closedLabel: string) {
  if (secondsLeft <= 0) return closedLabel;
  const d = Math.floor(secondsLeft / 86400);
  const h = Math.floor((secondsLeft % 86400) / 3600);
  const m = Math.floor((secondsLeft % 3600) / 60);
  const s = Math.floor(secondsLeft % 60);
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (d || h) parts.push(`${h}h`);
  if (d || h || m) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(" ");
}

type Props = {
  deadline: number;
  /** Shown while time remains, e.g. "until bidding closes" */
  openSuffix?: string;
  /** Shown when deadline has passed */
  closedLabel?: string;
};

export function Countdown({
  deadline,
  openSuffix = "until bidding closes",
  closedLabel = "Window closed",
}: Props) {
  const [now, setNow] = useState(() => Date.now() / 1000);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(id);
  }, []);

  const secondsLeft = deadline - now;

  return (
    <p className="countdown">
      <span className="num">{format(secondsLeft, closedLabel)}</span>
      {secondsLeft > 0 && <span className="muted"> {openSuffix}</span>}
    </p>
  );
}
