import { API_BASE_URL } from "@/lib/config";
import { getCurrentUser } from "@/lib/auth";
import { ThemeToggle } from "@/components/theme-toggle";
import { SignOutButton } from "@/components/auth/sign-out-button";

const IS_DEV = process.env.NODE_ENV === "development";

type Backend = {
  ok: boolean;
  storage: string;
  riva_configured: boolean;
  asr_models: string[];
  default_asr_model: string;
  llm_reachable: boolean;
  llm_model: string;
  insights_auto: boolean;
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
  const user = await getCurrentUser();
  const backend = IS_DEV ? await fetchBackend() : null;
  const initial = (user.name || user.email || "?").trim().charAt(0).toUpperCase();

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex h-16 items-center border-b border-[var(--overlay-1)] bg-background/60 backdrop-blur-xl px-6 sticky top-0 z-10">
        <h1 className="text-lg font-semibold tracking-tight">Settings</h1>
      </header>
      <div className="flex-1 px-6 py-10">
        <div className="mx-auto flex max-w-2xl flex-col gap-6">
          <Section title="Profile">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-accent to-emerald-500 text-lg font-semibold text-white">
                {user.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={user.image} alt="" className="h-full w-full object-cover" />
                ) : (
                  initial
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-foreground">
                  {user.name || "—"}
                </div>
                <div className="truncate text-xs text-muted">{user.email || "—"}</div>
              </div>
              <SignOutButton />
            </div>
          </Section>

          <Section title="Appearance">
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-4 text-sm">
                <div>
                  <div className="text-foreground">Theme</div>
                  <div className="text-xs text-muted">
                    Follow your system preference, or pick one.
                  </div>
                </div>
              </div>
              <ThemeToggle size="md" showLabels />
            </div>
          </Section>

          {IS_DEV ? (
            <>
              <Section title="Backend (dev)">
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
                      {backend?.storage ?? "—"}
                    </code>
                  }
                />
              </Section>

              <Section title="Transcription (dev)">
                <Row
                  label="NVIDIA Riva"
                  value={
                    backend?.riva_configured ? (
                      <Badge kind="ok">configured</Badge>
                    ) : (
                      <Badge kind="warn">missing NVIDIA_API_KEY</Badge>
                    )
                  }
                />
                <Row
                  label="Default model"
                  value={<code className="font-mono text-xs">{backend?.default_asr_model ?? "—"}</code>}
                />
                <Row
                  label="Registered backends"
                  value={
                    <span className="text-xs text-muted">
                      {(backend?.asr_models ?? []).join(", ") || "—"}
                    </span>
                  }
                />
              </Section>

              <Section title="Insights (dev)">
                <Row
                  label="LLM endpoint"
                  value={
                    backend?.llm_reachable ? (
                      <Badge kind="ok">online</Badge>
                    ) : (
                      <Badge kind="warn">unreachable</Badge>
                    )
                  }
                />
                <Row
                  label="Model"
                  value={<code className="font-mono text-xs">{backend?.llm_model ?? "—"}</code>}
                />
                <Row
                  label="Auto-generate on completion"
                  value={
                    <Badge kind={backend?.insights_auto ? "ok" : "muted"}>
                      {backend?.insights_auto ? "on" : "off"}
                    </Badge>
                  }
                />
                <div className="mt-2 rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] p-4 text-xs leading-relaxed text-muted">
                  Change via <code className="font-mono text-[11px]">LLM_MODEL</code>,{" "}
                  <code className="font-mono text-[11px]">LLM_BASE_URL</code>, and{" "}
                  <code className="font-mono text-[11px]">INSIGHTS_AUTO</code> in{" "}
                  <code className="font-mono text-[11px]">api/.env</code>.
                </div>
              </Section>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="glass-panel rounded-2xl border border-[var(--overlay-1)] p-5">
      <h2 className="text-[13px] font-bold uppercase tracking-[0.15em] text-muted/80">{title}</h2>
      <div className="mt-4 flex flex-col gap-3">{children}</div>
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
