type MarkProps = { size?: number; className?: string };

/** Stacked-bars mark: individual bids stacking up, lighting up cyan once they clear. */
export function LogoMark({ size = 28, className }: MarkProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect x="8" y="22" width="16" height="6" fill="var(--text)" opacity="0.35" />
      <rect x="8" y="14" width="16" height="6" fill="var(--text)" opacity="0.65" />
      <rect x="8" y="6" width="16" height="6" fill="var(--cyan)" />
    </svg>
  );
}

export function Logo({ size = 28, className }: MarkProps) {
  return (
    <span className={`logo-lockup ${className ?? ""}`}>
      <LogoMark size={size} />
      <span className="logo-word">StackUp</span>
    </span>
  );
}
