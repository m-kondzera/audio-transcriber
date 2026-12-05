import Link from "next/link";

export function LibraryHeader({
  count,
  folderName,
}: {
  count: number;
  folderName: string | null;
}) {
  return (
    <header className="flex items-baseline gap-3 px-8 pt-7 pb-5">
      <h1
        className="text-[26px] font-semibold leading-none tracking-tight"
        style={{ color: "var(--fg)" }}
      >
        {folderName ?? "Library"}
      </h1>
      <span className="text-[13px]" style={{ color: "var(--muted)" }}>
        {count} transcript{count === 1 ? "" : "s"}
      </span>
      {folderName ? (
        <Link
          href="/library"
          className="ml-2 text-[12px] px-2 py-1 rounded-md hover:bg-[var(--surface-2)]"
          style={{ color: "var(--muted)" }}
        >
          ← All transcripts
        </Link>
      ) : null}
    </header>
  );
}
