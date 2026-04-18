import Link from "next/link";
import { ArrowRight, Sparkles, Shield, Zap } from "lucide-react";

export default function Landing() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-6">
      <section className="flex flex-col items-center pt-24 pb-20 text-center md:pt-32 md:pb-28">
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface/50 px-3 py-1 text-xs font-medium text-muted backdrop-blur-xl">
          <Sparkles className="h-3 w-3 text-accent" />
          Local-first transcription powered by Whisper & Parakeet
        </div>
        <h1 className="text-balance text-5xl font-bold tracking-tight md:text-6xl lg:text-7xl">
          Turn audio into{" "}
          <span className="bg-gradient-to-r from-accent to-indigo-400 bg-clip-text text-transparent">
            searchable text
          </span>
        </h1>
        <p className="mt-6 max-w-2xl text-pretty text-lg text-foreground/70 md:text-xl">
          Upload a recording, get an accurate transcript with timestamps,
          summaries, chapters, and highlights — all processed on your own
          hardware.
        </p>
        <div className="mt-10 flex flex-col items-center gap-3 sm:flex-row">
          <Link
            href="/signup"
            className="group flex items-center gap-2 rounded-xl bg-gradient-to-r from-accent to-emerald-500 px-6 py-3 text-sm font-semibold text-white shadow-lg transition-all hover:scale-[1.02] hover:shadow-xl hover:shadow-accent/30 active:scale-[0.98]"
          >
            Get started — it&apos;s free
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </Link>
          <Link
            href="/login"
            className="rounded-xl border border-border bg-surface/50 px-6 py-3 text-sm font-semibold text-foreground backdrop-blur-xl transition-colors hover:bg-surface"
          >
            Sign in
          </Link>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 pb-24 md:grid-cols-3">
        <FeatureCard
          icon={<Shield className="h-5 w-5" />}
          title="Local-first"
          description="Audio and transcripts never leave your machine. Bring your own ASR keys, own your data."
        />
        <FeatureCard
          icon={<Zap className="h-5 w-5" />}
          title="Parakeet + Whisper"
          description="Fast NVIDIA Parakeet for long recordings, with an automatic Whisper fallback when it matters."
        />
        <FeatureCard
          icon={<Sparkles className="h-5 w-5" />}
          title="Summaries & chapters"
          description="Auto-generate a summary, timestamped chapters, and highlight reels for every transcript."
        />
      </section>
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="glass-panel rounded-2xl p-6">
      <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-accent/20 to-emerald-500/10 text-accent">
        {icon}
      </div>
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="mt-2 text-sm text-foreground/70">{description}</p>
    </div>
  );
}

