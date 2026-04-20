// web/lib/prefs.ts
import { z } from "zod";
import { prisma } from "./prisma";

export const PreferencesSchema = z.object({
  schemaVersion: z.literal(1),
  accent: z.enum(["mint", "sage", "amber", "lilac", "coral", "electric"]),
  theme: z.enum(["dark", "light", "system"]),
  density: z.enum(["compact", "comfortable"]),
  defaultAsrModel: z.enum([
    "parakeet-1.1b-rnnt-multilingual",
    "whisper-large-v3",
  ]),
  defaultLanguage: z.string().min(1).max(16),
  defaultDiarize: z.boolean(),
  autoTranslateToEn: z.boolean(),
  translationProvider: z.enum(["llm"]),
});

export type Preferences = z.infer<typeof PreferencesSchema>;

export const DEFAULT_PREFERENCES: Preferences = {
  schemaVersion: 1,
  accent: "mint",
  theme: "system",
  density: "comfortable",
  defaultAsrModel: "parakeet-1.1b-rnnt-multilingual",
  defaultLanguage: "multi",
  defaultDiarize: true,
  autoTranslateToEn: false,
  translationProvider: "llm",
};

export const PreferencesPartialSchema = PreferencesSchema.partial().omit({
  schemaVersion: true,
});
export type PreferencesPartial = z.infer<typeof PreferencesPartialSchema>;

export async function getPreferences(userId: string): Promise<Preferences> {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { preferences: true },
  });
  if (!row?.preferences) return DEFAULT_PREFERENCES;
  const parsed = PreferencesSchema.safeParse(row.preferences);
  return parsed.success ? parsed.data : DEFAULT_PREFERENCES;
}

export async function setPreferences(
  userId: string,
  patch: PreferencesPartial,
): Promise<Preferences> {
  const current = await getPreferences(userId);
  const next: Preferences = { ...current, ...patch, schemaVersion: 1 };
  PreferencesSchema.parse(next);
  await prisma.user.update({
    where: { id: userId },
    data: { preferences: next },
  });
  return next;
}
