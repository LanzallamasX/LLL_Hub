import type { Absence } from "@/lib/supabase/absences";

export function remoteWorkEnd(from: string, days: 7 | 15): string {
  const date = new Date(`${from}T00:00:00Z`);
  if (!Number.isFinite(date.getTime())) return "";
  date.setUTCDate(date.getUTCDate() + days - 1);
  return date.toISOString().slice(0, 10);
}

export function remoteWorkDays(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  return Number.isFinite(start) && Number.isFinite(end) && end >= start
    ? (end - start) / 86400000 + 1 : 0;
}

export function remoteOfficeDates(from: string, to: string): string[] {
  const dates: string[] = [];
  if (!remoteWorkDays(from, to)) return dates;
  const date = new Date(`${from}T00:00:00Z`);
  while (date.toISOString().slice(0, 10) <= to) {
    if (date.getUTCDay() === 2 || date.getUTCDay() === 4) dates.push(date.toISOString().slice(0, 10));
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return dates;
}

// Derived movements only: no extra requests are saved or sent for approval.
// Single dates let each Home Office charge follow its own annual cycle.
export function withRemoteHomeOfficeCharges(absences: Absence[]): Absence[] {
  return absences.flatMap((absence) => absence.type !== "trabajo_remoto" ? [absence] : [
    absence,
    ...remoteOfficeDates(absence.from, absence.to).map((date) => ({
      ...absence, id: `${absence.id}:home-office:${date}`, type: "home_office" as const,
      from: date, to: date, note: "Home Office por Trabajo Remoto",
    })),
  ]);
}
