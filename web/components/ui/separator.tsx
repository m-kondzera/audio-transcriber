export function Separator({
  orientation = "horizontal",
  className = "",
}: {
  orientation?: "horizontal" | "vertical";
  className?: string;
}) {
  return (
    <span
      className={className}
      style={{
        display: "block",
        background: "var(--border)",
        width: orientation === "vertical" ? 1 : "100%",
        height: orientation === "vertical" ? "100%" : 1,
      }}
      aria-hidden="true"
    />
  );
}
