"use client";

export function TldrBlock({
  tldr,
  wordCount,
  readingMin,
}: {
  tldr: string;
  wordCount: number;
  readingMin: number;
}) {
  return (
    <div className="mb-10">
      <div className="flex items-center gap-3">
        <div
          className="flex h-6 w-6 items-center justify-center rounded-md"
          style={{ background: "rgba(0,226,142,0.1)", color: "var(--accent)" }}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
          </svg>
        </div>
        <h2 className="text-[12px] font-bold uppercase tracking-[0.15em]">TL;DR</h2>
        <div className="h-px flex-1" style={{ background: "var(--border)" }} />
        <span className="font-mono text-[10.5px]" style={{ color: "var(--muted-2)" }}>
          ~{readingMin} min read
        </span>
      </div>
      <p className="mt-3 text-[15px] leading-relaxed" style={{ color: "var(--foreground)" }}>
        {tldr}
      </p>
    </div>
  );
}
