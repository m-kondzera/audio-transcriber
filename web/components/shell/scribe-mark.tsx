export function ScribeMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <defs>
        <linearGradient id="scribe-mark-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--accent)" />
          <stop offset="100%" stopColor="var(--accent-strong)" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="url(#scribe-mark-gradient)" opacity="0.18" />
      <path d="M10 20 Q12 14 14 20 T18 20 T22 20" stroke="url(#scribe-mark-gradient)" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <circle cx="24" cy="10" r="2" fill="url(#scribe-mark-gradient)" />
    </svg>
  );
}
