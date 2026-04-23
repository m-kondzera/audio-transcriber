"use client";

export function TransportButton({
  icon,
  onClick,
  title,
  disabled,
}: {
  icon: React.ReactNode;
  onClick: () => void;
  title: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className="h-9 w-9 flex items-center justify-center rounded-lg transition-colors cursor-pointer hover:bg-[var(--surface-2)] disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed"
      style={{ color: "var(--muted)" }}
    >
      {icon}
    </button>
  );
}
