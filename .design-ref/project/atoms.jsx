// Small presentational atoms and icons. Icons are inline SVG (lucide-style).

const Icon = ({ name, size = 16, className = "", stroke = 1.75 }) => {
  const paths = {
    search: <circle cx="11" cy="11" r="7" />,
    searchLine: <line x1="16.5" y1="16.5" x2="21" y2="21" />,
    plus: <><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></>,
    mic: <><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0" /><line x1="12" y1="18" x2="12" y2="22" /></>,
    library: <><path d="M3 4h4v16H3z" /><path d="M9 4h4v16H9z" /><path d="M15 6l4 1-3 14-4-1z" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
    download: <><path d="M12 3v12" /><path d="M6 11l6 6 6-6" /><path d="M4 21h16" /></>,
    folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
    trash: <><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="M6 6l1 14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-14" /></>,
    pencil: <><path d="M17 3l4 4-12 12H5v-4z" /></>,
    copy: <><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>,
    share: <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.6" y1="10.6" x2="15.4" y2="6.4" /><line x1="8.6" y1="13.4" x2="15.4" y2="17.6" /></>,
    play: <polygon points="6,4 20,12 6,20" />,
    pause: <><rect x="6" y="4" width="4" height="16" /><rect x="14" y="4" width="4" height="16" /></>,
    rewind: <><polygon points="11 4 3 12 11 20 11 14 20 14 20 10 11 10" /></>,
    forward: <polygon points="13 4 21 12 13 20 13 14 4 14 4 10 13 10" />,
    more: <><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /></>,
    check: <polyline points="4,12 10,18 20,6" />,
    x: <><line x1="6" y1="6" x2="18" y2="18" /><line x1="18" y1="6" x2="6" y2="18" /></>,
    grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    list: <><line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" /><circle cx="4" cy="6" r="1" /><circle cx="4" cy="12" r="1" /><circle cx="4" cy="18" r="1" /></>,
    table: <><rect x="3" y="4" width="18" height="16" rx="2" /><line x1="3" y1="10" x2="21" y2="10" /><line x1="3" y1="15" x2="21" y2="15" /><line x1="9" y1="4" x2="9" y2="20" /></>,
    sparkles: <><path d="M12 2l1.9 5.1L19 9l-5.1 1.9L12 16l-1.9-5.1L5 9l5.1-1.9z" /><path d="M18 17l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" /></>,
    chevronDown: <polyline points="6,9 12,15 18,9" />,
    chevronLeft: <polyline points="15,6 9,12 15,18" />,
    chevronRight: <polyline points="9,6 15,12 9,18" />,
    audioLines: <><line x1="2" y1="10" x2="2" y2="14" /><line x1="6" y1="6" x2="6" y2="18" /><line x1="10" y1="4" x2="10" y2="20" /><line x1="14" y1="8" x2="14" y2="16" /><line x1="18" y1="5" x2="18" y2="19" /><line x1="22" y1="10" x2="22" y2="14" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><polyline points="12,7 12,12 16,14" /></>,
    users: <><path d="M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 20v-2a4 4 0 0 0-3-3.9" /><path d="M16 3.1a4 4 0 0 1 0 7.8" /></>,
    globe: <><circle cx="12" cy="12" r="9" /><line x1="3" y1="12" x2="21" y2="12" /><path d="M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18" /></>,
    translate: <><path d="M4 5h10" /><path d="M9 3v2" /><path d="M11 15l-5-10-5 10" /><path d="M14 13l5 9 5-9" /><path d="M15 19h8" /></>,
    hash: <><line x1="4" y1="9" x2="20" y2="9" /><line x1="4" y1="15" x2="20" y2="15" /><line x1="10" y1="3" x2="8" y2="21" /><line x1="16" y1="3" x2="14" y2="21" /></>,
    quote: <><path d="M7 7h4v6a4 4 0 0 1-4 4" /><path d="M15 7h4v6a4 4 0 0 1-4 4" /></>,
    bookmark: <path d="M6 3h12v18l-6-4-6 4z" />,
    layers: <><polygon points="12 2 3 7 12 12 21 7 12 2" /><polyline points="3 12 12 17 21 12" /><polyline points="3 17 12 22 21 17" /></>,
    square: <rect x="4" y="4" width="16" height="16" rx="2" />,
    squareCheck: <><rect x="4" y="4" width="16" height="16" rx="2" /><polyline points="8,12 11,15 16,9" /></>,
    arrowLeft: <><line x1="19" y1="12" x2="5" y2="12" /><polyline points="12,19 5,12 12,5" /></>,
    arrowRight: <><line x1="5" y1="12" x2="19" y2="12" /><polyline points="12,5 19,12 12,19" /></>,
    expand: <><polyline points="4,14 4,20 10,20" /><polyline points="20,10 20,4 14,4" /><line x1="14" y1="10" x2="21" y2="3" /><line x1="3" y1="21" x2="10" y2="14" /></>,
    at: <><circle cx="12" cy="12" r="4" /><path d="M16 8v5a3 3 0 0 0 6 0 10 10 0 1 0-3.9 7.9" /></>,
    file: <><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><polyline points="14,3 14,9 20,9" /></>,
    tag: <><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" /><circle cx="7.5" cy="7.5" r="1" /></>,
    list2: <><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /></>,
    book: <><path d="M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4V4z" /><path d="M4 16a4 4 0 0 1 4-4h12" /></>,
  };
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round"
      className={className}>
      {name === "search" ? (<><circle cx="11" cy="11" r="7" /><line x1="16.5" y1="16.5" x2="21" y2="21" /></>) : paths[name]}
    </svg>
  );
};

function formatDuration(sec) {
  if (!sec || sec < 0) sec = 0;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatRelative(iso) {
  const then = new Date(iso).getTime();
  const now = new Date("2026-04-18T17:00:00Z").getTime();
  const diff = Math.max(0, (now - then) / 1000);
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff/60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff/3600)}h ago`;
  if (diff < 86400*7) return `${Math.floor(diff/86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

const StatusBadge = ({ status, progress }) => {
  if (status === "done") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
        style={{ background: "rgba(16,185,129,0.1)", color: "#34d399", border: "1px solid rgba(16,185,129,0.2)" }}>
        <Icon name="sparkles" size={11} /> Done
      </span>
    );
  }
  if (status === "processing") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
        style={{ background: "rgba(0,226,142,0.1)", color: "var(--accent)", border: "1px solid rgba(0,226,142,0.25)" }}>
        <span className="dot-pulse" style={{ width: 6, height: 6, borderRadius: 999, background: "var(--accent)" }} />
        {progress}%
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
        style={{ background: "rgba(239,68,68,0.12)", color: "var(--danger)", border: "1px solid rgba(239,68,68,0.25)" }}>
        Failed
      </span>
    );
  }
  return null;
};

// Deterministic "waveform" pattern per id, so a row always renders the same bars.
function waveSeed(id, length = 40) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const bars = [];
  for (let i = 0; i < length; i++) {
    h = (h * 1103515245 + 12345) & 0x7fffffff;
    const v = 0.3 + ((h % 1000) / 1000) * 0.7;
    // shape with a gentle envelope
    const env = Math.sin((i / length) * Math.PI) * 0.4 + 0.6;
    bars.push(v * env);
  }
  return bars;
}

const MiniWave = ({ id, played = 0, width = 80, height = 22 }) => {
  const bars = waveSeed(id, 28);
  return (
    <span className="wave-bars" style={{ width, height }}>
      {bars.map((v, i) => (
        <span key={i} className={i / bars.length <= played ? "played" : ""} style={{ height: `${Math.max(12, v*100)}%` }} />
      ))}
    </span>
  );
};

Object.assign(window, { Icon, formatDuration, formatRelative, StatusBadge, MiniWave, waveSeed });
