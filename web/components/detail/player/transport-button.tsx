"use client";

export function TransportButton({
  icon,
  onClick,
  title,
}: {
  icon: React.ReactNode;
  onClick: () => void;
  title: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className="h-9 w-9 flex items-center justify-center rounded-lg transition-colors hover:bg-[var(--surface-2)]"
      style={{ color: "var(--muted)" }}
    >
      {icon}
    </button>
  );
}
