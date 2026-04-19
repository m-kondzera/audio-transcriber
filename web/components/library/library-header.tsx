export function LibraryHeader({
  count,
  folderName,
}: {
  count: number;
  folderName: string | null;
}) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-4 border-b border-[var(--overlay-1)] bg-background/60 px-6 shadow-sm backdrop-blur-xl">
      <h1 className="text-xl font-bold tracking-tight text-foreground">
        {folderName ?? "Library"}
        <span className="ml-3 text-xs font-medium text-muted/70">
          {count} {count === 1 ? "transcript" : "transcripts"}
        </span>
      </h1>
    </header>
  );
}
