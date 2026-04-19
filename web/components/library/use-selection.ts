"use client";
import { useCallback, useMemo, useState } from "react";

export function useSelection<T extends { id: string }>(items: T[]) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }, []);

  const clear = useCallback(() => setSelected(new Set()), []);
  const selectAll = useCallback(
    () => setSelected(new Set(items.map((i) => i.id))),
    [items],
  );
  const has = useCallback((id: string) => selected.has(id), [selected]);

  const selectedList = useMemo(
    () => items.filter((i) => selected.has(i.id)),
    [items, selected],
  );

  const allSelected = selected.size === items.length && items.length > 0;

  return { selected, selectedList, toggle, clear, selectAll, has, allSelected };
}
