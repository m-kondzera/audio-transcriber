// web/components/ui/tabs.tsx
"use client";

export type TabItem<T extends string> = {
  id: T;
  label: React.ReactNode;
  count?: number;
  icon?: React.ReactNode;
  sub?: string;
  disabled?: boolean;
};

export function Tabs<T extends string>({
  items,
  active,
  onChange,
  variant = "underline",
}: {
  items: TabItem<T>[];
  active: T;
  onChange: (id: T) => void;
  variant?: "underline" | "segment" | "segment-sub";
}) {
  if (variant === "segment" || variant === "segment-sub") {
    return (
      <div
        className="inline-flex p-0.5 rounded-lg"
        style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
      >
        {items.map((t) => {
          const isActive = active === t.id;
          return (
            <button
              key={t.id}
              type="button"
              disabled={t.disabled}
              onClick={() => !t.disabled && onChange(t.id)}
              className={
                "h-8 px-3 rounded-md text-[12.5px] font-medium transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed " +
                (isActive
                  ? ""
                  : "text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--fg)] disabled:hover:bg-transparent disabled:hover:text-[var(--muted)]")
              }
              style={
                isActive
                  ? { background: "var(--surface-2)", color: "var(--fg)" }
                  : undefined
              }
            >
              {t.icon}
              {t.label}
              {variant === "segment-sub" && t.sub ? (
                <span
                  className="font-mono text-[9.5px] px-1 py-0.5 rounded"
                  style={{
                    background: isActive
                      ? "color-mix(in srgb, var(--accent) 15%, transparent)"
                      : "transparent",
                    color: isActive ? "var(--accent)" : "var(--muted)",
                  }}
                >
                  {t.sub}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    );
  }

  // Underline variant — used by Detail tab rail.
  return (
    <div
      className="flex items-center gap-1"
      style={{ borderBottom: "1px solid var(--border)" }}
    >
      {items.map((t) => {
        const isActive = active === t.id;
        return (
          <button
            key={t.id}
            type="button"
            disabled={t.disabled}
            onClick={() => !t.disabled && onChange(t.id)}
            className={
              "relative flex items-center gap-1.5 h-10 px-4 text-[13px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed " +
              (isActive
                ? ""
                : "text-[var(--muted)] hover:text-[var(--fg)] disabled:hover:text-[var(--muted)]")
            }
            style={isActive ? { color: "var(--fg)" } : undefined}
          >
            {t.icon}
            {t.label}
            {t.count !== undefined ? (
              <span
                className="font-mono text-[10px] px-1 py-0.5 rounded"
                style={{
                  background: isActive
                    ? "color-mix(in srgb, var(--accent) 14%, transparent)"
                    : "var(--surface-2)",
                  color: isActive ? "var(--accent)" : "var(--muted)",
                }}
              >
                {t.count}
              </span>
            ) : null}
            {isActive ? (
              <span
                className="absolute left-0 right-0 bottom-[-1px] h-[2px] rounded-t"
                style={{ background: "var(--accent)" }}
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
