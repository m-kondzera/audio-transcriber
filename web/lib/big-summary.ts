import { z } from "zod";
import type { Prisma } from "@prisma/client";

const KeyPointSchema = z.object({
  title: z.string().min(1),
  detail: z.string().min(1),
  time: z.number(),
});

const ActionItemSchema = z.object({ text: z.string().min(1) });

const BigSummarySchema = z.object({
  tldr: z.string().min(1),
  tldr_long: z.string().nullish(),
  key_points: z.array(KeyPointSchema).default([]),
  actions: z.array(ActionItemSchema).default([]),
  questions: z.array(z.string()).default([]),
});

export type KeyPoint = z.infer<typeof KeyPointSchema>;
export type ActionItem = z.infer<typeof ActionItemSchema>;

export type BigSummary = {
  tldr: string;
  tldrLong?: string | null;
  keyPoints: KeyPoint[];
  actions: ActionItem[];
  questions: string[];
};

export function parseBigSummary(json: Prisma.JsonValue | null | undefined): BigSummary | null {
  if (json == null) return null;
  const parsed = BigSummarySchema.safeParse(json);
  if (!parsed.success) return null;
  const { tldr, tldr_long, key_points, actions, questions } = parsed.data;
  return {
    tldr,
    tldrLong: typeof tldr_long === "string" ? tldr_long : null,
    keyPoints: key_points,
    actions,
    questions,
  };
}

export type ActionsState = Record<string, boolean>;

export function parseActionsState(json: Prisma.JsonValue | null | undefined): ActionsState {
  if (!json || typeof json !== "object" || Array.isArray(json)) return {};
  const out: ActionsState = {};
  for (const [k, v] of Object.entries(json as Record<string, unknown>)) {
    if (/^\d+$/.test(k) && typeof v === "boolean") out[k] = v;
  }
  return out;
}
