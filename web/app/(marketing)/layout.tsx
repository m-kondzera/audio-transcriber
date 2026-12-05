import Link from "next/link";
import { ScribeMark } from "@/components/shell/scribe-mark";

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-1 flex-col">
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/70 backdrop-blur-xl">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <ScribeMark size={26} />
            <span className="text-[17px] font-semibold tracking-tight">Scribe</span>
          </Link>
          <nav className="flex items-center gap-1.5 text-[13px]">
            <Link
              href="/login"
              className="rounded-lg px-3 py-2 font-medium text-muted transition-colors hover:text-fg"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="rounded-lg bg-accent px-3.5 py-2 font-semibold text-accent-fg transition-colors hover:bg-accent-strong"
            >
              Sign up
            </Link>
          </nav>
        </div>
      </header>
      <main className="flex flex-1 flex-col">{children}</main>
      <footer className="border-t border-border/60">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6 text-[12.5px] text-muted">
          <span>Scribe — audio transcription</span>
          <span className="font-mono text-[11px]">Parakeet · Whisper Large v3</span>
        </div>
      </footer>
    </div>
  );
}
