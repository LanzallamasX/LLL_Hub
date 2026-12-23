import type { Absence } from "@/lib/supabase/absences";

export function pendingReschedule(absence: Absence) {
  return absence.reschedules?.find((proposal) => proposal.status === "pendiente");
}

export function needsOwnerReview(absence: Absence) {
  return absence.status === "pendiente" || Boolean(pendingReschedule(absence));
}

/** Request workflow status; approved dates remain effective until the change is decided. */
export function requestStatus(absence: Absence) {
  return pendingReschedule(absence) ? "pendiente" : absence.status;
}

export function requestActivityAt(absence: Absence) {
  return pendingReschedule(absence)?.created_at ?? absence.createdAt;
}

export function sortRequestsByActivity(absences: Absence[]) {
  return [...absences].sort((a, b) => requestActivityAt(b).localeCompare(requestActivityAt(a)));
}
