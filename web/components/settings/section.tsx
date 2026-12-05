// web/components/settings/section.tsx
export function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-4">
        <h2 className="text-[18px] font-semibold tracking-tight leading-tight" style={{ color: "var(--fg)" }}>
          {title}
        </h2>
        {subtitle ? (
          <p className="text-[12.5px] mt-0.5" style={{ color: "var(--muted)" }}>
            {subtitle}
          </p>
        ) : null}
      </div>
      <div
        className="rounded-xl divide-y overflow-hidden"
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderColor: "var(--border)",
        }}
      >
        {children}
      </div>
    </section>
  );
}

export function Row({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="px-5 py-4 grid items-start gap-5"
      style={{ gridTemplateColumns: "220px 1fr" }}
    >
      <div className="pt-1">
        <div className="text-[12.5px] font-semibold" style={{ color: "var(--fg)" }}>
          {label}
        </div>
        {help ? (
          <div className="text-[11.5px] mt-0.5 leading-snug" style={{ color: "var(--muted)" }}>
            {help}
          </div>
        ) : null}
      </div>
      <div>{children}</div>
    </div>
  );
}
