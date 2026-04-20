"use client";

import { List, Sparkles, Star, Text } from "lucide-react";
import { Tabs, type TabItem } from "@/components/ui/tabs";

export type DetailTab = "summary" | "transcript" | "chapters" | "highlights";

export function TabRail({
  active,
  counts,
  onChange,
}: {
  active: DetailTab;
  counts: { transcript: number; chapters: number; highlights: number };
  onChange: (t: DetailTab) => void;
}) {
  const items: TabItem<DetailTab>[] = [
    { id: "summary",    label: "Summary",    icon: <Sparkles size={13} /> },
    { id: "transcript", label: "Transcript", icon: <Text size={13} />,  count: counts.transcript },
    { id: "chapters",   label: "Chapters",   icon: <List size={13} />,  count: counts.chapters },
    { id: "highlights", label: "Highlights", icon: <Star size={13} />,  count: counts.highlights },
  ];
  return (
    <div className="px-8 pt-4" style={{ background: "var(--bg)" }}>
      <Tabs items={items} active={active} onChange={onChange} variant="underline" />
    </div>
  );
}
