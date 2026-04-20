// Small helper to render Lucide icons by name
const { useEffect, useRef } = React;

function Icon({ name, size = 16, className = "", strokeWidth = 2, style = {} }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current && window.lucide) {
      ref.current.innerHTML = "";
      try {
        const el = window.lucide.createElement(window.lucide[toPascal(name)]);
        el.setAttribute("width", size);
        el.setAttribute("height", size);
        el.setAttribute("stroke-width", strokeWidth);
        ref.current.appendChild(el);
      } catch (e) {
        // fallback — empty
      }
    }
  }, [name, size, strokeWidth]);
  return <span ref={ref} className={className} style={{ display: "inline-flex", ...style }} />;
}

function toPascal(kebab) {
  return kebab.split("-").map(s => s[0].toUpperCase() + s.slice(1)).join("");
}

// Custom Scribe logo mark
function ScribeMark({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <defs>
        <linearGradient id="sg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--accent)" />
          <stop offset="100%" stopColor="var(--accent-strong)" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="url(#sg)" opacity="0.18"/>
      <path d="M10 20 Q12 14 14 20 T18 20 T22 20" stroke="url(#sg)" strokeWidth="2.2" strokeLinecap="round" fill="none"/>
      <circle cx="24" cy="10" r="2" fill="url(#sg)"/>
    </svg>
  );
}

Object.assign(window, { Icon, ScribeMark });
