import { API_BASE_URL, STORAGE_DIR } from "@/lib/config";

type Backend = {
  ok: boolean;
  storage: string;
  riva_configured: boolean;
  diarization_enabled: boolean;
};

async function fetchBackend(): Promise<Backend | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    return (await res.json()) as Backend;
  } catch {
    return null;
  }
}

export default async function SettingsPage() {
  const backend = await fetchBackend();
  return (
    <div className="flex flex-1 flex-col">
      <header className="flex h-16 items-center border-b border-border px-6">
        <h1 className="text-lg font-semibold tracking-tight">Settings</h1>
      </header>
      <div className="flex-1 px-6 py-10">
        <div className="mx-auto flex max-w-2xl flex-col gap-6">
          <Section title="Backend">
            <Row
              label="API URL"
              value={<code className="font-mono text-xs">{API_BASE_URL}</code>}
            />
            <Row
              label="Status"
              value={
                backend ? (
                  <span className="text-accent">Online</span>
                ) : (
                  <span className="text-danger">Unreachable</span>
                )
              }
            />
            <Row
              label="Storage"
              value={
                <code className="truncate font-mono text-xs">
                  {backend?.storage ?? STORAGE_DIR}
                </code>
              }
            />
          </Section>

          <Section title="Transcription">
            <Row
              label="NVIDIA Riva (whisper-large-v3)"
              value={
                backend?.riva_configured ? (
                  <Badge kind="ok">configured</Badge>
                ) : (
                  <Badge kind="warn">missing NVIDIA_API_KEY</Badge>
                )
              }
            />
          </Section>

          <Section title="Diarization">
            <Row
              label="pyannote.audio (speaker labels)"
              value={
                backend?.diarization_enabled ? (
                  <Badge kind="ok">enabled</Badge>
                ) : (
                  <Badge kind="muted">disabled</Badge>
                )
              }
            />
            {!backend?.diarization_enabled ? (
              <div className="mt-2 rounded-lg border border-border bg-background p-4 text-xs leading-relaxed text-muted">
                <div className="mb-1 font-medium text-foreground">Enable diarization:</div>
                <ol className="list-decimal space-y-1 pl-4">
                  <li>
                    Get a HuggingFace access token at{" "}
                    <code className="font-mono text-[11px]">huggingface.co/settings/tokens</code>.
                  </li>
                  <li>
                    Accept the user agreement for{" "}
                    <code className="font-mono text-[11px]">pyannote/speaker-diarization-3.1</code>{" "}
                    and <code className="font-mono text-[11px]">pyannote/segmentation-3.0</code>.
                  </li>
                  <li>
                    Install deps in the api venv:{" "}
                    <code className="font-mono text-[11px]">
                      pip install pyannote.audio torch
                    </code>
                    .
                  </li>
                  <li>
                    Set <code className="font-mono text-[11px]">HF_TOKEN</code> in{" "}
                    <code className="font-mono text-[11px]">api/.env</code> and restart.
                  </li>
                </ol>
              </div>
            ) : null}
          </Section>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-5">
      <h2 className="mb-4 text-xs uppercase tracking-wide text-muted">{title}</h2>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      <span className="text-muted">{label}</span>
      <span className="min-w-0 truncate text-right">{value}</span>
    </div>
  );
}

function Badge({ kind, children }: { kind: "ok" | "warn" | "muted"; children: React.ReactNode }) {
  const cls =
    kind === "ok"
      ? "bg-accent/15 text-accent"
      : kind === "warn"
        ? "bg-danger/15 text-danger"
        : "bg-foreground/10 text-muted";
  return (
    <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${cls}`}>{children}</span>
  );
}
