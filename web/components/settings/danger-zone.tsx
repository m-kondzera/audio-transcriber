"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Row, Section } from "./section";

export function DangerZone() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const canConfirm = confirm === "DELETE" && !submitting;

  const run = async () => {
    if (!canConfirm) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/transcriptions/bulk", { method: "DELETE" });
      const data = await res.json();
      setResult(`Deleted ${data.count} transcripts${data.errors?.length ? ` · ${data.errors.length} storage errors` : ""}`);
      setOpen(false);
      setConfirm("");
      router.push("/library");
      router.refresh();
    } catch (e) {
      setResult((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Section title="Danger zone">
      <Row
        label="Delete all transcripts"
        help="Permanently removes every transcript, its audio file, and all derived insights. Cannot be undone."
      >
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="h-9 px-3 rounded-lg text-[12px] font-medium flex items-center gap-1.5 transition-colors bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] hover:bg-[color-mix(in_srgb,var(--danger)_18%,transparent)] border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] hover:border-[color-mix(in_srgb,var(--danger)_50%,transparent)]"
          style={{ color: "var(--danger)" }}
        >
          <Trash2 size={11} />
          Delete all transcripts
        </button>
        {result ? (
          <div className="mt-2 text-[12px]" style={{ color: "var(--muted)" }}>
            {result}
          </div>
        ) : null}
      </Row>

      <Dialog open={open} onClose={() => setOpen(false)} labelledBy="danger-title" maxWidth={420}>
        <div className="p-5">
          <div
            id="danger-title"
            className="text-[18px] font-semibold tracking-tight leading-tight mb-1"
            style={{ color: "var(--fg)" }}
          >
            Delete all transcripts?
          </div>
          <div className="text-[12.5px] mb-4" style={{ color: "var(--muted)" }}>
            This removes every transcript you&apos;ve created and all of their audio files. This action cannot be undone.
          </div>
          <label
            className="text-[11.5px] font-semibold uppercase tracking-[0.12em] block mb-1.5"
            style={{ color: "var(--muted)" }}
          >
            Type <span style={{ color: "var(--danger)" }}>DELETE</span> to confirm
          </label>
          <input
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="w-full h-10 px-3 rounded-lg text-[13px] font-mono outline-none"
            style={{
              background: "var(--surface-2)",
              border: "1px solid var(--border)",
              color: "var(--fg)",
            }}
            autoFocus
          />
          <div className="flex items-center gap-3 mt-5">
            <button
              type="button"
              onClick={() => { setOpen(false); setConfirm(""); }}
              className="h-10 px-4 rounded-lg text-[13px] font-medium transition-colors hover:bg-[var(--surface-2)]"
              style={{ color: "var(--muted)" }}
            >
              Cancel
            </button>
            <div className="flex-1" />
            <button
              type="button"
              disabled={!canConfirm}
              onClick={run}
              className="h-10 px-4 rounded-lg text-[13px] font-semibold transition-all hover:opacity-90 disabled:opacity-40 disabled:hover:opacity-40"
              style={{
                background: "var(--danger)",
                color: "var(--accent-fg)",
              }}
            >
              {submitting ? "Deleting…" : "Delete all"}
            </button>
          </div>
        </div>
      </Dialog>
    </Section>
  );
}
