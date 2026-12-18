"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import type { TeamAbsence } from "./teamAvailability";

export function useTeamAvailability(enabled: boolean, from: string, to: string) {
  const [state, setState] = useState<{ key: string; items: TeamAbsence[]; error: string | null }>({ key: "", items: [], error: null });
  const [attempt, setAttempt] = useState(0);
  const key = `${from}:${to}:${attempt}`;
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    async function fetchAvailability() {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error("Volvé a iniciar sesión para ver la disponibilidad del equipo.");
        const response = await fetch(`/api/absences/team-availability?from=${from}&to=${to}`, {
          headers: { Authorization: `Bearer ${session.access_token}` }, signal: controller.signal, cache: "no-store",
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "No se pudo cargar la disponibilidad del equipo.");
        if (!controller.signal.aborted) setState({ key, items: result.absences, error: null });
      } catch (error) {
        if (!controller.signal.aborted) setState({ key, items: [], error: error instanceof Error ? error.message : "No se pudo cargar la disponibilidad del equipo." });
      }
    }
    void fetchAvailability();
    return () => controller.abort();
  }, [enabled, from, to, key]);
  return {
    items: enabled && state.key === key ? state.items : [],
    loading: enabled && state.key !== key,
    error: enabled && state.key === key ? state.error : null,
    retry: () => setAttempt((value) => value + 1),
  };
}
