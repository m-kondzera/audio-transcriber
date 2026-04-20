// web/app/(app)/layout.tsx
import { getCurrentUser } from "@/lib/auth";
import {
  getPreferences,
  DEFAULT_PREFERENCES,
  PreferencesParseError,
} from "@/lib/prefs";
import type { Preferences } from "@/lib/prefs";
import { ssrAccentStyleBlock } from "@/lib/accents";
import { PreferencesProvider } from "@/components/shell/preferences-provider";
import { Sidebar } from "@/components/shell/sidebar";
import { prisma } from "@/lib/prisma";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();

  // Fetch prefs with fallback on parse error (Concern C).
  let prefs: Preferences;
  try {
    prefs = await getPreferences(user.id);
  } catch (e) {
    if (e instanceof PreferencesParseError) {
      console.error("[layout] preferences parse error, falling back", e.issues);
      prefs = DEFAULT_PREFERENCES;
    } else {
      throw e;
    }
  }

  // Folder list and transcript count can run in parallel (no dependency on prefs).
  const [folders, transcriptCount] = await Promise.all([
    prisma.folder.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        _count: { select: { transcripts: true } },
      },
    }),
    prisma.transcript.count({ where: { userId: user.id } }),
  ]);

  // SSR accent vars — emits both dark (:root) and light (html.light) palettes so the
  // anti-flash class flip cascades to accent tokens with no flicker for system-theme users.
  const styleTag = ssrAccentStyleBlock(prefs.accent);

  return (
    <PreferencesProvider initial={prefs}>
      <style dangerouslySetInnerHTML={{ __html: styleTag }} />
      <div
        className="flex h-screen w-screen overflow-hidden"
        style={{ background: "var(--bg)" }}
      >
        <Sidebar
          user={{ id: user.id, name: user.name, email: user.email, image: user.image }}
          folders={folders.map((f) => ({ id: f.id, name: f.name, count: f._count.transcripts }))}
          transcriptCount={transcriptCount}
        />
        <main className="flex-1 min-w-0 flex flex-col">{children}</main>
      </div>
    </PreferencesProvider>
  );
}
