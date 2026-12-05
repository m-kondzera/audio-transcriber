import Link from "next/link";
import {
  ArrowRight,
  CheckCircle,
  Download,
  FolderOpen,
  Languages,
  Link2,
  List,
  Search,
  Server,
  Sparkles,
  Star,
  Text,
  UploadCloud,
  Users,
} from "lucide-react";

const FORMATS = ["TXT", "SRT", "VTT", "JSON", "DOCX", "PDF"];

const STEPS = [
  {
    icon: <UploadCloud size={18} />,
    title: "Add a recording",
    text: "Drop in an audio or video file — WAV, MP3, M4A, OGG, FLAC, OPUS, WEBM, MP4 — or paste a YouTube link.",
  },
  {
    icon: <Text size={18} />,
    title: "Get the transcript",
    text: "Pick a model and a language, or leave it on auto-detect. Progress streams live, stage by stage.",
  },
  {
    icon: <Sparkles size={18} />,
    title: "Read the short version",
    text: "A summary, chapters, and highlights are generated automatically. Export whatever you need.",
  },
];

const FEATURES = [
  {
    icon: <Sparkles size={18} />,
    title: "Summaries that link back",
    text: "TL;DR, key points with timestamps, action items you can tick off, Q&A, and notable quotes.",
  },
  {
    icon: <List size={18} />,
    title: "Chapters & highlights",
    text: "Long recordings are split into timestamped chapters. Click any chapter or highlight to jump there.",
  },
  {
    icon: <Users size={18} />,
    title: "Speaker labels",
    text: "Turn on diarization to see who said what, with word-level timestamps on Parakeet.",
  },
  {
    icon: <Search size={18} />,
    title: "Search & synced playback",
    text: "Search inside the transcript, follow along as audio plays, change speed, click a line to seek.",
  },
  {
    icon: <Languages size={18} />,
    title: "Translate to English",
    text: "Read the transcript and its summary in English next to the original language.",
  },
  {
    icon: <FolderOpen size={18} />,
    title: "An organized library",
    text: "Folders, table and card views, sorting, and bulk actions for everything you've transcribed.",
  },
];

// Deterministic pseudo-waveform for the preview (no randomness → no hydration drift).
const WAVE = Array.from({ length: 72 }, (_, i) =>
  Math.round(22 + 60 * Math.abs(Math.sin(i * 0.7) * Math.cos(i * 0.23))),
);

export default function Landing() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-6">
      {/* Hero */}
      <section className="flex flex-col items-center pt-20 pb-12 text-center md:pt-28">
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          NVIDIA Parakeet + Whisper Large v3
        </div>
        <h1 className="max-w-3xl text-balance text-[40px] font-semibold leading-[1.08] tracking-tight md:text-[60px]">
          From recording to transcript, summary, and{" "}
          <span className="text-accent">chapters</span>
        </h1>
        <p className="mt-6 max-w-2xl text-pretty text-[17px] leading-relaxed text-muted md:text-lg">
          Upload a file or paste a YouTube link. Scribe transcribes it with
          timestamps and speaker labels, then writes the summary, action items,
          and highlights for you.
        </p>
        <div className="mt-9 flex flex-col items-center gap-3 sm:flex-row">
          <Link
            href="/signup"
            className="group flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-fg transition-colors hover:bg-accent-strong"
          >
            Get started
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
          <Link
            href="/login"
            className="flex h-11 items-center rounded-xl border border-border bg-surface px-5 text-sm font-semibold transition-colors hover:bg-surface-2"
          >
            Sign in
          </Link>
        </div>
      </section>

      <ProductPreview />

      {/* How it works */}
      <section className="py-20">
        <SectionHeading eyebrow="How it works" title="From audio to answers in three steps" />
        <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <div key={s.title} className="rounded-2xl border border-border bg-surface p-6">
              <div className="flex items-center justify-between">
                <IconTile>{s.icon}</IconTile>
                <span className="font-mono text-xs text-muted">0{i + 1}</span>
              </div>
              <h3 className="mt-5 text-base font-semibold">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Features */}
      <section className="pb-20">
        <SectionHeading eyebrow="Features" title="More than a wall of text" />
        <div className="mt-10 grid grid-cols-1 gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="flex gap-4">
              <IconTile>{f.icon}</IconTile>
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{f.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Models + export */}
      <section className="grid grid-cols-1 gap-4 pb-20 lg:grid-cols-3">
        <ModelCard
          name="Parakeet multilingual"
          tag="Recommended"
          line="Fast · 25 languages"
          points={["Word-level timestamps", "Speaker diarization", "Falls back to Whisper automatically"]}
        />
        <ModelCard
          name="Whisper Large v3"
          line="Most accurate · 99 languages"
          points={["Widest language coverage", "Native translation to English", "Auto language detection"]}
        />
        <div className="rounded-2xl border border-border bg-surface p-6">
          <div className="flex items-center gap-2 text-[15px] font-semibold">
            <Download size={16} className="text-accent" />
            Export anywhere
          </div>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Subtitles for video editors, structured data for scripts, or a
            print-ready report with the summary included.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {FORMATS.map((f) => (
              <span
                key={f}
                className="rounded-md border border-border bg-surface-2 px-2 py-1 font-mono text-[11px] font-semibold text-muted"
              >
                {f}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Self-hosting */}
      <section className="mb-20 flex flex-col gap-5 rounded-2xl border border-border bg-surface p-7 md:flex-row md:items-center md:gap-8 md:p-9">
        <IconTile>
          <Server size={18} />
        </IconTile>
        <div className="flex-1">
          <h2 className="text-lg font-semibold tracking-tight">Runs on your own server</h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
            One Docker Compose stack. Audio files and the database stay on your
            host; speech recognition and summaries run through NVIDIA&apos;s
            inference APIs with your own key.
          </p>
        </div>
        <Link
          href="/signup"
          className="flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-fg transition-colors hover:bg-accent-strong"
        >
          Create an account
          <ArrowRight className="h-4 w-4" />
        </Link>
      </section>
    </div>
  );
}

function SectionHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
        {eyebrow}
      </div>
      <h2 className="mt-2 text-[28px] font-semibold leading-tight tracking-tight md:text-[32px]">
        {title}
      </h2>
    </div>
  );
}

function IconTile({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-accent"
      style={{ background: "color-mix(in srgb, var(--accent) 14%, transparent)" }}
    >
      {children}
    </div>
  );
}

function ModelCard({
  name,
  tag,
  line,
  points,
}: {
  name: string;
  tag?: string;
  line: string;
  points: string[];
}) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-6">
      <div className="flex items-center gap-2">
        <span className="text-[15px] font-semibold">{name}</span>
        {tag ? (
          <span
            className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold text-accent"
            style={{ background: "color-mix(in srgb, var(--accent) 14%, transparent)" }}
          >
            {tag}
          </span>
        ) : null}
      </div>
      <div className="mt-1 font-mono text-[11.5px] text-muted">{line}</div>
      <ul className="mt-4 space-y-2">
        {points.map((p) => (
          <li key={p} className="flex items-start gap-2 text-sm text-muted">
            <CheckCircle size={14} className="mt-0.5 shrink-0 text-accent" />
            {p}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* Static, illustrative mock of the transcript page. */
function ProductPreview() {
  const tabs = [
    { label: "Summary", icon: <Sparkles size={12} />, active: true },
    { label: "Transcript", icon: <Text size={12} /> },
    { label: "Chapters", icon: <List size={12} /> },
    { label: "Highlights", icon: <Star size={12} /> },
  ];
  const keyPoints = [
    { t: "02:14", text: "Onboarding drop-off is concentrated on the import step" },
    { t: "11:40", text: "Beta moves to the 18th to fit the billing fix" },
    { t: "23:05", text: "Support wants searchable call notes by next sprint" },
  ];
  const lines = [
    { who: "Speaker 1", t: "11:38", text: "If billing lands Thursday, are we still comfortable with the date?" },
    { who: "Speaker 2", t: "11:44", text: "I'd move the beta to the 18th. It gives QA two full days." },
    { who: "Speaker 1", t: "11:52", text: "Fine by me. Let's write that down as a decision." },
  ];

  return (
    <div
      aria-hidden
      className="overflow-hidden rounded-2xl border border-border bg-surface text-left"
      style={{ boxShadow: "0 40px 80px -40px color-mix(in srgb, var(--accent) 30%, transparent)" }}
    >
      {/* Player bar */}
      <div className="flex items-center gap-4 border-b border-border px-5 py-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
            <path d="M2.5 1.2v9.6L10.5 6z" />
          </svg>
        </div>
        <div className="min-w-0 shrink-0">
          <div className="truncate text-sm font-semibold">Weekly product sync</div>
          <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10.5px] text-muted">
            <Link2 size={10} /> 11:44 / 38:20 · EN · 2 speakers
          </div>
        </div>
        <div className="hidden h-9 flex-1 items-center gap-[3px] sm:flex">
          {WAVE.map((h, i) => (
            <span
              key={i}
              className="flex-1 rounded-full"
              style={{
                height: `${h}%`,
                background:
                  i < 22 ? "var(--accent)" : "color-mix(in srgb, var(--accent) 22%, transparent)",
              }}
            />
          ))}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-5 border-b border-border px-5">
        {tabs.map((t) => (
          <div
            key={t.label}
            className={
              "flex items-center gap-1.5 border-b-2 py-3 text-[12.5px] font-medium " +
              (t.active ? "border-accent text-fg" : "border-transparent text-muted")
            }
          >
            {t.icon}
            {t.label}
          </div>
        ))}
      </div>

      {/* Body */}
      <div className="grid grid-cols-1 gap-5 bg-bg p-5 md:grid-cols-5">
        <div className="space-y-3 md:col-span-3">
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-accent">
              TL;DR
            </div>
            <p className="mt-2 text-[14px] leading-relaxed">
              The team agreed to move the beta to the 18th so the billing fix
              ships first, and to prioritize the import step, where most new
              users drop off.
            </p>
          </div>
          {keyPoints.map((k) => (
            <div
              key={k.t}
              className="flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3"
            >
              <span
                className="rounded-md px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-accent"
                style={{ background: "color-mix(in srgb, var(--accent) 14%, transparent)" }}
              >
                {k.t}
              </span>
              <span className="text-[13px]">{k.text}</span>
            </div>
          ))}
        </div>
        <div className="space-y-4 rounded-xl border border-border bg-surface p-4 md:col-span-2">
          {lines.map((l, i) => (
            <div key={l.t}>
              <div className="flex items-center gap-2 text-[11px]">
                <span className={i === 1 ? "font-semibold text-lilac" : "font-semibold text-warm"}>
                  {l.who}
                </span>
                <span className="font-mono text-muted">{l.t}</span>
              </div>
              <p className={"mt-1 text-[13px] leading-relaxed " + (i === 1 ? "text-fg" : "text-muted")}>
                {l.text}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
