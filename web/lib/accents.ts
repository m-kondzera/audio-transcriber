// web/lib/accents.ts
export type AccentName = "mint" | "sage" | "amber" | "lilac" | "coral" | "electric";

type AccentPalette = {
  accent: string;        // dark-mode accent
  strong: string;        // dark-mode interactive
  fg: string;            // dark-mode accent text color
  light: string;         // light-mode accent
  lightStrong: string;   // light-mode interactive
  lightFg: string;       // light-mode accent text color
};

export const ACCENTS: Record<AccentName, AccentPalette> = {
  mint:     { accent: "#7DD3A8", strong: "#5EBF90", fg: "#07120D", light: "#3C9469", lightStrong: "#2E7A54", lightFg: "#FBF8F2" },
  sage:     { accent: "#A3BFA0", strong: "#7FA181", fg: "#0A1310", light: "#5C7D5E", lightStrong: "#476A49", lightFg: "#FBF8F2" },
  amber:    { accent: "#E8C888", strong: "#D4AE64", fg: "#1A1408", light: "#A67B32", lightStrong: "#8B631E", lightFg: "#FBF8F2" },
  lilac:    { accent: "#C7B8E8", strong: "#A898D4", fg: "#15101F", light: "#6B5A96", lightStrong: "#55467B", lightFg: "#FBF8F2" },
  coral:    { accent: "#F5A794", strong: "#E08874", fg: "#1F0E09", light: "#C15A3E", lightStrong: "#A0442B", lightFg: "#FBF8F2" },
  electric: { accent: "#00E28E", strong: "#00BE78", fg: "#051A10", light: "#00A065", lightStrong: "#008551", lightFg: "#FBF8F2" },
};

export const ACCENT_ORDER: AccentName[] = ["mint", "sage", "amber", "lilac", "coral", "electric"];

export const ACCENT_META: { id: AccentName; label: string; note: string }[] = [
  { id: "mint",     label: "Mint",     note: "Default · soft editorial green" },
  { id: "sage",     label: "Sage",     note: "Muted olive — low contrast, easy on eyes" },
  { id: "amber",    label: "Amber",    note: "Warm tan — great on cream theme" },
  { id: "lilac",    label: "Lilac",     note: "Cool violet — feels calm & studious" },
  { id: "coral",    label: "Coral",    note: "Warm apricot — high energy" },
  { id: "electric", label: "Electric", note: "Original vibrant green" },
];

/**
 * Apply the given accent to the document root as CSS variables.
 * Pass `isLight=true` to emit the light-mode palette.
 * Called client-side on pref changes; server renders initial tokens via
 * `<style>` block in the shell layout (see Task 1.7).
 */
export function applyAccent(name: AccentName, isLight: boolean): void {
  const a = ACCENTS[name] ?? ACCENTS.mint;
  const root = document.documentElement;
  if (isLight) {
    root.style.setProperty("--accent", a.light);
    root.style.setProperty("--accent-strong", a.lightStrong);
    root.style.setProperty("--accent-fg", a.lightFg);
  } else {
    root.style.setProperty("--accent", a.accent);
    root.style.setProperty("--accent-strong", a.strong);
    root.style.setProperty("--accent-fg", a.fg);
  }
}

/**
 * Server-side equivalent: render inline `<style>` with accent vars.
 * Used by `app/(app)/layout.tsx` to avoid first-paint flicker.
 */
export function accentStyleBlock(name: AccentName, isLight: boolean): string {
  const a = ACCENTS[name] ?? ACCENTS.mint;
  const accent = isLight ? a.light : a.accent;
  const strong = isLight ? a.lightStrong : a.strong;
  const fg = isLight ? a.lightFg : a.fg;
  return `:root{--accent:${accent};--accent-strong:${strong};--accent-fg:${fg};}`;
}

/**
 * SSR accent block that covers BOTH dark and light themes in one `<style>` tag.
 * Emits `:root{...}` for the dark palette and `html.light{...}` for the light palette,
 * so the anti-flash script's `html.light` class flip cascades to accent vars too —
 * preventing flicker for `theme: "system"` users on a light OS.
 */
export function ssrAccentStyleBlock(name: AccentName): string {
  const darkBlock = accentStyleBlock(name, false);
  const lightBlock = accentStyleBlock(name, true).replace(/:root\{/, "html.light{");
  return `${darkBlock}\n${lightBlock}`;
}
