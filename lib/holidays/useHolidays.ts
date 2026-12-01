"use client";
import { useEffect, useMemo, useState } from "react";
import type { Holiday } from "./argentina";
const cache = new Map<number, Promise<Holiday[]>>();
function loadYear(year: number) {
  if (!cache.has(year)) cache.set(year, fetch(`/api/holidays?year=${year}`).then(async (res) => {
    const json = await res.json();
    if (!res.ok || !Array.isArray(json.holidays)) throw new Error("Holiday load failed");
    return json.holidays as Holiday[];
  }).catch((error) => { cache.delete(year); throw error; }));
  return cache.get(year)!;
}
export function useHolidays(year: number, endYear = year) {
  const key = `${year}:${endYear}`;
  const [state, setState] = useState<{ key: string; items: Holiday[]; error: string | null }>({ key: "", items: [], error: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    const years = Array.from({ length: Math.max(0, endYear - year + 1) }, (_, i) => year + i);
    Promise.allSettled(years.map(loadYear)).then((results) => {
      if (alive) setState({ key,
        items: results.flatMap((r) => r.status === "fulfilled" ? r.value : []),
        error: results.some((r) => r.status === "rejected")
          ? "No se pudieron cargar todos los feriados. Intentá nuevamente." : null,
      });
    });
    return () => { alive = false; };
  }, [year, endYear, key, attempt]);
  const items = useMemo(() => state.key === key ? state.items : [], [state, key]);
  const isoSet = useMemo(() => new Set(items.filter((h) => h.kind === "holiday").map((h) => h.date)), [items]);
  const byDate = useMemo(() => new Map(items.map((h) => [h.date, h])), [items]);
  return { loading: state.key !== key, error: state.key === key ? state.error : null, items, isoSet, byDate,
    retry: () => { setState({ key: "", items: [], error: null }); setAttempt((n) => n + 1); } };
}
