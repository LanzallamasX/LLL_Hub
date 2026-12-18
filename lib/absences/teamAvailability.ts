import { getAbsenceTypeLabel, type AbsenceTypeId } from "@/lib/absenceTypes";

export type TeamAbsence = {
  id: string;
  user_name: string;
  type: AbsenceTypeId;
  status: "pendiente" | "aprobado";
  date_from: string;
  date_to: string;
};

export function teamAbsencesOnDate(absences: TeamAbsence[], date: string) {
  return absences.filter((a) => a.date_from <= date && a.date_to >= date);
}

export function describeTeamAbsence(absence: TeamAbsence) {
  return `${absence.user_name} · ${getAbsenceTypeLabel(absence.type)} · ${absence.status === "aprobado" ? "Aprobado" : "Pendiente"}`;
}
