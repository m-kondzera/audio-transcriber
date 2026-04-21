import { Row, Section } from "./section";

export function AccountSection({ email }: { email: string | null }) {
  return (
    <Section title="Account">
      <Row label="Email">
        <span className="text-[13px] font-mono" style={{ color: "var(--muted)" }}>
          {email ?? "—"}
        </span>
      </Row>
      <Row label="Plan">
        <div className="flex items-center gap-2">
          <span
            className="px-2 py-0.5 rounded text-[10.5px] font-mono font-semibold uppercase tracking-wider"
            style={{
              background: "color-mix(in srgb, var(--accent) 14%, transparent)",
              color: "var(--accent)",
            }}
          >
            Free
          </span>
          <span className="text-[11.5px]" style={{ color: "var(--muted)" }}>
            Billing lives elsewhere — this is a placeholder until the plan feature lands.
          </span>
        </div>
      </Row>
    </Section>
  );
}
