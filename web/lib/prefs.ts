// web/lib/prefs.ts
import { z } from "zod";
import { prisma } from "./prisma";
import { ASR_MODELS, DEFAULT_MODEL_ID, type AsrModelId } from "./asr-catalog";

// Derived from the catalog so the selectable set can't drift from it. (The
// Prisma column default is still hand-synced — schema files can't import TS.)
const SELECTABLE_MODEL_IDS = ASR_MODELS.filter((m) => m.available).map(
  (m) => m.id,
) as [AsrModelId, ...AsrModelId[]];

export const PreferencesSchema = z.object({
  schemaVersion: z.literal(1),
  accent: z.enum(["mint", "sage", "amber", "lilac", "coral", "electric"]),
  theme: z.enum(["dark", "light", "system"]),
  density: z.enum(["compact", "comfortable"]),
  defaultAsrModel: z.enum(SELECTABLE_MODEL_IDS),
  defaultLanguage: z.string().min(1).max(16),
  defaultDiarize: z.boolean(),
  autoTranslateToEn: z.boolean(),
  translationProvider: z.enum(["llm"]),
  defaultTranslationTarget: z.enum(["none", "en"]).default("en"),
});

export type Preferences = z.infer<typeof PreferencesSchema>;

export const DEFAULT_PREFERENCES: Preferences = {
  schemaVersion: 1,
  accent: "mint",
  theme: "system",
  density: "comfortable",
  defaultAsrModel: DEFAULT_MODEL_ID,
  defaultLanguage: "multi",
  defaultDiarize: true,
  autoTranslateToEn: false,
  translationProvider: "llm",
  defaultTranslationTarget: "en",
};

export const PreferencesPartialSchema = PreferencesSchema.partial().omit({
  schemaVersion: true,
});
export type PreferencesPartial = z.infer<typeof PreferencesPartialSchema>;

export class PreferencesParseError extends Error {
  readonly issues: z.ZodIssue[];
  constructor(issues: z.ZodIssue[]) {
    super("Stored preferences failed schema validation");
    this.name = "PreferencesParseError";
    this.issues = issues;
  }
}

export async function getPreferences(userId: string): Promise<Preferences> {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { preferences: true },
  });
  if (!row?.preferences) return DEFAULT_PREFERENCES;
  const parsed = PreferencesSchema.safeParse(row.preferences);
  if (!parsed.success) {
    console.error("[prefs] stored preferences failed schema validation", {
      userId,
      issues: parsed.error.issues,
    });
    throw new PreferencesParseError(parsed.error.issues);
  }
  return parsed.data;
}

export async function setPreferences(
  userId: string,
  patch: PreferencesPartial,
): Promise<Preferences> {
  let current: Preferences;
  try {
    current = await getPreferences(userId);
  } catch (e) {
    if (e instanceof PreferencesParseError) {
      current = DEFAULT_PREFERENCES;
    } else {
      throw e;
    }
  }
  const next: Preferences = { ...current, ...patch, schemaVersion: 1 };
  PreferencesSchema.parse(next);
  await prisma.user.update({
    where: { id: userId },
    data: { preferences: next },
  });
  return next;
}
