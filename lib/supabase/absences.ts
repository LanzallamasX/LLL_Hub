// lib/supabase/absences.ts
import { supabase } from "@/lib/supabase/client";
import type { AbsenceTypeId } from "@/lib/absenceTypes";
import type { DeductionPayload } from "@/lib/absenceDeductions";
import { processPendingEmails } from "@/lib/email/processPendingEmails";
import type { LicenseSubtype } from "@/lib/absencePolicies"; // ✅ NUEVO

export type AbsenceStatus = "pendiente" | "aprobado" | "rechazado";

export type AbsenceReschedule = {
  id: string;
  absence_id: string;
  original_from: string;
  original_to: string;
  date_from: string;
  date_to: string;
  reason: string;
  status: AbsenceStatus;
  decision_reason: string | null;
  created_at: string;
};

export async function requestAbsenceReschedule(absence: Absence, from: string, to: string, reason: string): Promise<AbsenceReschedule> {
  if (absence.status !== "aprobado") throw new Error("Solo se pueden reprogramar solicitudes aprobadas.");
  if (from === absence.from && to === absence.to) throw new Error("Elegí fechas diferentes a las aprobadas.");
  if (!reason.trim() || reason.trim().length > 2000) throw new Error("Indicá un motivo de hasta 2000 caracteres.");
  const { data, error } = await supabase.rpc("request_absence_reschedule", {
    p_absence_id: absence.id, p_from: from, p_to: to, p_reason: reason.trim(),
  });
  if (error) throw error;
  if (!data?.id || data.absence_id !== absence.id || data.status !== "pendiente"
    || data.date_from !== from || data.date_to !== to) {
    throw new Error("No se pudo confirmar que el pedido quedó guardado. Actualizá tus solicitudes antes de volver a enviarlo.");
  }
  return data as AbsenceReschedule;
}

const ABSENCE_SELECT_WITH_DECIDER = `
  *,
  decided_by_profile:profiles!absences_decided_by_fkey(full_name,email)
`;

function isMissingReschedules(error: { code?: string; message?: string }) {
  return ["PGRST200", "PGRST205", "42P01"].includes(error.code ?? "")
    && (error.message ?? "").includes("absence_reschedules");
}

export type ProfileLite = {
  full_name: string | null;
  email: string | null;
};

export type AbsenceRow = {
  rejection_reason?: string | null;
  reschedules?: AbsenceReschedule[];
  id: string;

  user_id: string;
  user_name: string;

  type: AbsenceTypeId;
  status: AbsenceStatus;

  date_from: string; // YYYY-MM-DD
  date_to: string; // YYYY-MM-DD

  note: string | null;

  created_at: string; // ISO
  updated_at: string; // ISO

  decided_by: string | null;
  decided_at: string | null;

  // ✅ tipado fuerte
  subtype?: LicenseSubtype | null;
  hours?: number | null;
  time_from?: string | null;
  time_to?: string | null;
  prescription_path?: string | null;
  notifyOwnerIds?: string[];
};

// Tu modelo “frontend”
export type Absence = {
  reschedulingAvailable?: boolean;
  rejectionReason?: string | null;
  reschedules?: AbsenceReschedule[];
  id: string;
  userId: string;
  userName: string;
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
  type: AbsenceTypeId;
  status: AbsenceStatus;
  note?: string | null;
  createdAt: string; // ISO

  updatedAt?: string;
  decidedBy?: string | null;
  decidedAt?: string | null;
  decidedByProfile?: { fullName: string | null; email: string | null } | null;

  // ✅ tipado fuerte
  subtype?: LicenseSubtype | null;
  hours?: number | null;
  timeFrom?: string | null;
  timeTo?: string | null;
  prescriptionPath?: string | null;
  notifyOwnerIds?: string[];
};

export type CreateAbsenceInput = {
  userId: string;
  userName: string;
  from: string;
  to: string;
  type: AbsenceTypeId;
  note?: string;

  // ✅ tipado fuerte
  subtype?: LicenseSubtype | null;
  hours?: number | null;
  timeFrom?: string | null;
  timeTo?: string | null;
  prescriptionPath?: string | null;
  notifyOwnerIds?: string[];
};

export type UpdateAbsenceInput = {
  from: string;
  to: string;
  type: AbsenceTypeId;
  note?: string;

  // ✅ tipado fuerte
  subtype?: LicenseSubtype | null;
  hours?: number | null;
  timeFrom?: string | null;
  timeTo?: string | null;
  prescriptionPath?: string | null;
};

export function mapRowToAbsence(
  r: AbsenceRow & { decided_by_profile?: ProfileLite | null }
): Absence {
  return {
    rejectionReason: r.rejection_reason,
    reschedules: r.reschedules ?? [],
    id: r.id,
    userId: r.user_id,
    userName: r.user_name,
    type: r.type,
    status: r.status,
    from: r.date_from,
    to: r.date_to,
    note: r.note ?? undefined,

    subtype: r.subtype ?? null,
    hours: r.hours ?? null,
    timeFrom: r.time_from ?? null,
    timeTo: r.time_to ?? null,
    prescriptionPath: r.prescription_path ?? null,

    createdAt: r.created_at,
    updatedAt: r.updated_at,
    decidedBy: r.decided_by,
    decidedAt: r.decided_at,
    decidedByProfile: r.decided_by_profile
      ? { fullName: r.decided_by_profile.full_name, email: r.decided_by_profile.email }
      : null,
  };
}

export async function listMyAbsences(userId: string): Promise<Absence[]> {
  let { data, error } = await supabase
    .from("absences")
    //.select(ABSENCE_SELECT_WITH_DECIDER)
    .select("*, reschedules:absence_reschedules(*)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  const unavailable = error ? isMissingReschedules(error) : false;
  if (unavailable) {
    ({ data, error } = await supabase.from("absences").select("*")
      .eq("user_id", userId).order("created_at", { ascending: false }));
  }
  if (error) throw error;
  return ((data ?? []) as AbsenceRow[]).map((row) => ({ ...mapRowToAbsence(row), reschedulingAvailable: !unavailable }));
}

export async function listAllAbsencesForOwner(): Promise<Absence[]> {
  let { data, error } = await supabase
    .from("absences")
    .select(`${ABSENCE_SELECT_WITH_DECIDER}, reschedules:absence_reschedules(*)`)
    .order("created_at", { ascending: false });

  const unavailable = error ? isMissingReschedules(error) : false;
  if (unavailable) {
    ({ data, error } = await supabase.from("absences").select(ABSENCE_SELECT_WITH_DECIDER)
      .order("created_at", { ascending: false }));
  }
  if (error) throw error;
  return ((data ?? []) as AbsenceRow[]).map((row) => ({ ...mapRowToAbsence(row), reschedulingAvailable: !unavailable }));
}

export async function createAbsence(input: CreateAbsenceInput): Promise<Absence> {
  const payload: Record<string, unknown> = {
    user_id: input.userId,
    user_name: input.userName,
    type: input.type,
    status: "pendiente" as const,
    date_from: input.from,
    date_to: input.to,
    note: input.note ?? null,
    subtype: input.subtype ?? null,
    hours: input.hours ?? null,
    time_from: input.timeFrom ?? null,
    time_to: input.timeTo ?? null,
    prescription_path: input.prescriptionPath ?? null,
  };

  if (input.notifyOwnerIds?.length) {
    payload.notify_owner_ids = input.notifyOwnerIds;
  }

  const { data, error } = await supabase
    .from("absences")
    .insert(payload)
    .select("*")        // ✅ SIN join acá
    .single();

  if (error) throw error;

  // OJO: acá decided_by_profile no va a venir (está bien)
  return mapRowToAbsence(data as AbsenceRow);
}


/*
export async function updateAbsenceStatus(
  id: string,
  status: AbsenceStatus
): Promise<Absence> {


  const { data, error } = await supabase.rpc("set_absence_status", {
    p_absence_id: id,
    p_status: status,
  });


  if (error) throw error;

  // 🚀 DISPARA EMAIL
  fetch("/api/process-emails").catch(() => {});


  return mapRowToAbsence(data as any);
}

*/

export async function updateAbsenceStatus(
  id: string,
  status: AbsenceStatus,
  reason?: string
): Promise<Absence> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error("No session token");

  const res = await fetch("/api/absences/approve", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ id, status, reason }),
  });

  if (!res.ok) {
    const body = await res.json();
    throw new Error(body.error ?? "Error actualizando el estado");
  }

  const { absence } = await res.json();
  await processPendingEmails(`absence ${status}`);

  return mapRowToAbsence(absence);
}

export async function approveAbsence(
  id: string,
  deduction?: DeductionPayload
): Promise<Absence> {

  // 🔥 Si hay deducción → primero ejecutás RPC
  if (deduction) {
    const { error } = await supabase.rpc("approve_absence_with_deduction", {
      p_absence_id: id,
      p_balance_key: deduction.balanceKey,
      p_unit: deduction.unit,
      p_amount: deduction.amount,
    });

    if (error) {
      const msg = error.message ?? "";
      if (msg.toLowerCase().includes("saldo insuficiente")) {
        throw new Error("Saldo insuficiente para aprobar estas vacaciones.");
      }
      throw error;
    }
  }

  // 🔥 SIEMPRE pasás por backend (calendar + consistencia)
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error("No session token");

  const res = await fetch("/api/absences/approve", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      id,
      status: "aprobado",
    }),
  });

  // 🚀 emails
  if (!res.ok) {
    const text = await res.text();
    console.error("API ERROR:", text);
    throw new Error("Error approving absence");
  }

  const { absence } = await res.json();

  await processPendingEmails("absence approved");

  return mapRowToAbsence(absence);
}

export async function rejectAbsence(id: string, reason?: string) {
  return updateAbsenceStatus(id, "rechazado", reason);
}

export async function updateAbsence(id: string, input: UpdateAbsenceInput): Promise<Absence> {
  const { data, error } = await supabase
    .from("absences")
    .update({
      date_from: input.from,
      date_to: input.to,
      type: input.type,
      note: input.note?.trim() ? input.note.trim() : null,

      subtype: input.subtype ?? null,
      hours: input.hours ?? null,
      time_from: input.timeFrom ?? null,
      time_to: input.timeTo ?? null,
    prescription_path: input.prescriptionPath ?? null,
    })
    .eq("id", id)
    .select(ABSENCE_SELECT_WITH_DECIDER)
    .single();

  if (error) throw error;
  return mapRowToAbsence(data as AbsenceRow);
}

export async function deleteAbsence(id: string) {
  const { data, error } = await supabase.from("absences").delete().eq("id", id).select("id");
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error("No se pudo eliminar (sin permisos o solicitud inexistente).");
  }
  return true;
}
