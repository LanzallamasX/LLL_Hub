"use client";

import { useState } from "react";
import type { Absence } from "@/lib/supabase/absences";
import { requestAbsenceReschedule } from "@/lib/supabase/absences";
import { supabase } from "@/lib/supabase/client";
import { useAbsences } from "@/contexts/AbsencesContext";
import { formatAR } from "@/lib/date";
import { findTeamOverlaps } from "@/lib/absences/overlap";
import { processPendingEmails } from "@/lib/email/processPendingEmails";

export default function AbsenceRescheduling({ absence, owner = false }: { absence: Absence; owner?: boolean }) {
  const { absences, loadAllAbsences, loadMyAbsences } = useAbsences();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(absence.from);
  const [to, setTo] = useState(absence.to);
  const [reason, setReason] = useState("");
  const [decisionReason, setDecisionReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const proposals = [...(absence.reschedules ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const pending = proposals.find((r) => r.status === "pendiente");
  const inputClass = "rounded-lg border border-lll-border bg-lll-bg-softer px-3 py-2 text-sm text-lll-text";
  const buttonClass = `${inputClass} disabled:opacity-50`;

  async function run(decision?: "aprobado" | "rechazado") {
    setBusy(true); setMessage("");
    try {
      let warning = "";
      if (decision && pending) {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error("Volvé a iniciar sesión.");
        const res = await fetch("/api/absences/reschedule", {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({ id: pending.id, status: decision, reason: decisionReason }),
        });
        const result = await res.json();
        if (!res.ok) throw new Error(result.error);
        warning = result.warning ?? "";
      } else {
        await requestAbsenceReschedule(absence, from, to, reason);
      }
      await (owner ? loadAllAbsences() : loadMyAbsences(absence.userId));
      window.dispatchEvent(new Event("absences:changed"));
      await processPendingEmails("absence reschedule");
      setOpen(false); setReason(""); setDecisionReason("");
      setMessage(warning || (decision ? "Reprogramación resuelta." : "Pedido enviado. Las fechas aprobadas siguen vigentes hasta su aprobación."));
    } catch (error) {
      setMessage(error && typeof error === "object" && "message" in error ? String(error.message) : "No se pudo guardar la reprogramación.");
    } finally { setBusy(false); }
  }

  if (absence.reschedulingAvailable === false) return absence.rejectionReason
    ? <p className="mt-3 text-sm text-red-200">Motivo del rechazo: {absence.rejectionReason}</p> : null;

  return <div className="mt-3 space-y-2 text-sm">
    {absence.rejectionReason && <p className="text-red-200">Motivo del rechazo: {absence.rejectionReason}</p>}
    {absence.status === "aprobado" && !pending && <button type="button" className={buttonClass} onClick={() => { setFrom(absence.from); setTo(absence.to); setOpen(!open); }}>Solicitar modificación de fechas</button>}
    {open && !pending && absence.status === "aprobado" && <form className="space-y-3 rounded-xl border border-lll-border p-3" onSubmit={(e) => { e.preventDefault(); void run(); }}>
      <p>Podés solicitar más o menos días. Proponé las nuevas fechas y explicá el cambio en esta conversación. Las fechas y el saldo actuales siguen vigentes hasta que el owner apruebe la modificación. Al aprobar se verifica el límite de tu política y se recalcula el consumo.</p>
      <div className="flex flex-wrap gap-3">
        <label className="grid gap-1">Desde<input className={inputClass} type="date" required value={from} onChange={(e) => setFrom(e.target.value)} disabled={busy} /></label>
        <label className="grid gap-1">Hasta<input className={inputClass} type="date" required min={from} value={to} onChange={(e) => setTo(e.target.value)} disabled={busy} /></label>
      </div>
      <label className="grid gap-1">Motivo<textarea className={inputClass} required maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} disabled={busy} /></label>
      <button className={buttonClass} disabled={busy || !reason.trim()} type="submit">Enviar pedido</button>
    </form>}
    {proposals.map((r) => {
      const overlaps = owner ? findTeamOverlaps(absences, { ...absence, from: r.date_from, to: r.date_to }) : [];
      return <div key={r.id} className="space-y-2 rounded-xl border border-lll-border p-3">
        <p>Reprogramación {r.status}: {formatAR(r.original_from)} → {formatAR(r.original_to)} por {formatAR(r.date_from)} → {formatAR(r.date_to)}</p>
        <p className="text-lll-text-soft">Motivo: {r.reason}</p>
        {r.decision_reason && <p>Respuesta: {r.decision_reason}</p>}
        {r.status === "pendiente" && <p className="text-amber-200">Las fechas originales continúan aprobadas.</p>}
        {r.status === "pendiente" && owner && <>
          {overlaps.length > 0 && <p className="text-amber-200">Coincide con {Array.from(new Set(overlaps.map((a) => a.userName))).join(", ")}. Es una advertencia y no impide aprobar.</p>}
          <label className="grid gap-1">Motivo de rechazo<textarea className={inputClass} maxLength={2000} value={decisionReason} onChange={(e) => setDecisionReason(e.target.value)} disabled={busy} /></label>
          <div className="flex gap-2">
            <button type="button" className={buttonClass} disabled={busy} onClick={() => void run("aprobado")}>Aprobar reprogramación</button>
            <button type="button" className={buttonClass} disabled={busy || !decisionReason.trim()} onClick={() => void run("rechazado")}>Rechazar reprogramación</button>
          </div>
        </>}
      </div>;
    })}
    {message && <p role="status">{message}</p>}
  </div>;
}
