"use client";

export function QuestionsSection({ questions }: { questions: string[] }) {
  return (
    <div className="max-w-3xl">
      <div className="flex items-center gap-3">
        <div
          className="flex h-6 w-6 items-center justify-center rounded-md"
          style={{ background: "rgba(0,226,142,0.1)", color: "var(--accent)" }}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z" />
            <path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z" />
          </svg>
        </div>
        <h2 className="text-[12px] font-bold uppercase tracking-[0.15em]">
          Core questions addressed · {questions.length}
        </h2>
        <div className="h-px flex-1" style={{ background: "var(--border)" }} />
      </div>
      <ol className="mt-4 flex flex-col gap-2">
        {questions.map((q, i) => (
          <li
            key={i}
            className="flex gap-3 rounded-lg p-3.5"
            style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)" }}
          >
            <span
              className="shrink-0 font-mono text-[12px] font-bold"
              style={{ color: "var(--accent)" }}
            >
              Q{i + 1}
            </span>
            <span className="text-[14.5px] leading-relaxed">{q}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
