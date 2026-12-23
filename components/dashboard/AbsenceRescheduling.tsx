"use client";

import { useState } from "react";
import type { Absence } from "@/lib/supabase/absences";
import { supabase } from "@/lib/supabase/client";
import { useAbsences } from "@/contexts/AbsencesContext";
import { formatAR, formatARDateTime } from "@/lib/date";
import { findTeamOverlaps } from "@/lib/absences/overlap";
import { processPendingEmails } from "@/lib/email/processPendingEmails";
import DateRangePickerLLL, { type BlockedRange } from "@/components/ui/DateRangePickerLLL";
import { remoteWorkDays, remoteWorkEnd, remoteOfficeDates } from "@/lib/absences/remoteWork";
import { toDate00 } from "@/lib/date";
import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import RemoteDurationSelector from "@/components/ui/RemoteDurationSelector";

function dateISO(date?: Date) {
  if (!date) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function AbsenceRescheduling({ absence, owner = false, showHistory = false }: { absence: Absence; owner?: boolean; showHistory?: boolean }) {
  const { absences, loadAllAbsences, loadMyAbsences, requestReschedule } = useAbsences();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(absence.from);
  const [to, setTo] = useState(absence.to);
  const [reason, setReason] = useState("");
  const [decisionReason, setDecisionReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [remoteDuration, setRemoteDuration] = useState<7 | 15>(remoteWorkDays(absence.from, absence.to) === 15 ? 15 : 7);
  const remote = absence.type === "trabajo_remoto";
  const singleDay = Number(absence.hours ?? 0) > 0;
  const blockedRanges: BlockedRange[] = absences.filter((a) => a.userId === absence.userId && a.id !== absence.id && a.status !== "rechazado")
    .map((a) => ({ from: toDate00(a.from), to: toDate00(a.to), status: a.status === "aprobado" ? "aprobado" : "pendiente" }));
  const overlap = blockedRanges.some((range) => from && to && toDate00(from) <= range.to && toDate00(to) >= range.from);
  const proposals = [...(absence.reschedules ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const pending = proposals.find((r) => r.status === "pendiente");
  const visibleProposals = showHistory ? [...proposals].reverse() : proposals.slice(0, 1);
  const inputClass = "rounded-lg border border-lll-border bg-lll-bg-softer px-3 py-2 text-sm text-lll-text outline-none focus-visible:border-lll-accent-alt focus-visible:ring-2 focus-visible:ring-lll-accent-alt/30";

  async function run(decision?: "aprobado" | "rechazado") {
    setBusy(true); setMessage(""); setFailed(false);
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
        await requestReschedule(absence, from, to, reason);
      }
      setOpen(false); setReason(""); setDecisionReason("");
      setMessage(warning || (decision ? "Reprogramación resuelta." : "Solicitud enviada. Quedó pendiente de reprogramación y ya está en la bandeja de pendientes del owner."));
      if (decision) await (owner ? loadAllAbsences() : loadMyAbsences(absence.userId));
      window.dispatchEvent(new Event("absences:changed"));
      void processPendingEmails("absence reschedule");
    } catch (error) {
      setFailed(true);
      setMessage(error && typeof error === "object" && "message" in error ? String(error.message) : "No se pudo guardar la reprogramación.");
    } finally { setBusy(false); }
  }

  if (absence.reschedulingAvailable === false) return absence.rejectionReason
    ? <p className="mt-3 text-sm text-red-200">Motivo del rechazo: {absence.rejectionReason}</p> : null;

  return <div className="mt-3 space-y-2 text-sm">
    {absence.rejectionReason && <p className="text-red-200">Motivo del rechazo: {absence.rejectionReason}</p>}
    {message && <p role={failed ? "alert" : "status"} className={`rounded-xl border p-3 ${failed ? "border-red-400/40 bg-red-500/10 text-red-200" : "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"}`}>{message}</p>}
    {absence.status === "aprobado" && !pending && !open && <Button type="button" variant="secondary" disabled={busy} className="min-h-11 w-full gap-2 !border-lll-accent-alt/50 !bg-lll-accent-alt/10 !text-lll-accent-alt hover:!bg-lll-accent-alt/20 sm:w-auto" onClick={() => { setFrom(absence.from); setTo(absence.to); setMessage(""); setOpen(true); }}><AppIcon name="calendar" className="h-4 w-4" />Solicitar modificación de fechas<AppIcon name="arrowRight" className="h-4 w-4" /></Button>}
    {open && !pending && absence.status === "aprobado" && <form className="space-y-4 rounded-2xl border border-lll-accent-alt/30 bg-lll-bg-soft p-4 sm:p-5" onSubmit={(e) => { e.preventDefault(); void run(); }}>
      <p className="flex items-center gap-2 font-semibold"><AppIcon name="calendar" className="h-5 w-5 text-lll-accent-alt" />Elegí las nuevas fechas</p>
      <p className="text-lll-text-soft">El pedido vuelve a pendientes para que el owner lo revise. Las fechas vigentes se reemplazan cuando apruebe el cambio.</p>
      <fieldset disabled={busy} className="space-y-3">
        {remote && <div className="space-y-3"><p className="font-medium">Duración de Trabajo Remoto</p><RemoteDurationSelector value={remoteDuration} disabled={busy} onChange={(days) => { setRemoteDuration(days); if (from) setTo(remoteWorkEnd(from, days)); }} /><p className="text-xs text-lll-text-soft">Tocá el día de inicio y seleccionamos automáticamente el período completo.</p></div>}
        <div className="max-w-lg"><DateRangePickerLLL
          showTeamAbsences
          blockedRanges={blockedRanges}
          selectionMode={singleDay ? "single" : "range"}
          selectedDates={singleDay && from ? [toDate00(from)] : []}
          onSelectedDatesChange={(dates) => { const date = dateISO(dates[0]); setFrom(date); setTo(date); setMessage(""); }}
          fixedDays={remote ? remoteDuration : undefined}
          value={{ from: from ? toDate00(from) : undefined, to: to ? toDate00(to) : undefined }}
          onChange={(next) => { setFrom(dateISO(next.from)); setTo(dateISO(next.to)); setMessage(""); }}
          label={remote ? `${remoteDuration} días de corrido` : "Nuevo período"}
        /></div>
        {remote && from && to && <p className="text-xs text-lll-text-soft">Consume {remoteWorkDays(from, to)} días de Trabajo Remoto y {remoteOfficeDates(from, to).length} días de Home Office.</p>}
        {overlap && <p role="alert" className="text-red-200">Las fechas coinciden con otra solicitud tuya. Elegí otro inicio.</p>}
      </fieldset>
      <label className="grid gap-2 font-medium">Motivo del cambio<textarea className={`${inputClass} min-h-24 resize-y font-normal`} placeholder="Contale al owner por qué necesitás cambiar las fechas…" required maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} disabled={busy} /></label>
      <div className="flex flex-col gap-3 rounded-xl border border-lll-border bg-lll-bg-softer p-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-lll-text-soft">{from && to ? `${formatAR(from)} → ${formatAR(to)}` : "Seleccioná las nuevas fechas"}</p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="secondary" className="min-h-11 gap-2" disabled={busy} onClick={() => { setOpen(false); setMessage(""); }}><AppIcon name="close" className="h-4 w-4" />Cancelar</Button>
          <Button className="min-h-11 gap-2 font-semibold" disabled={busy || overlap || !from || !to || to < from || !reason.trim() || (remote && ![7, 15].includes(remoteWorkDays(from, to))) || from === absence.from && to === absence.to} type="submit"><AppIcon name={busy ? "clock" : "arrowRight"} className="h-4 w-4" />{busy ? "Enviando solicitud…" : "Enviar a aprobación"}</Button>
        </div>
      </div>
    </form>}
    {showHistory && proposals.length > 0 && <p className="pt-2 text-xs font-semibold uppercase tracking-wide text-lll-text-soft">Historial de modificaciones</p>}
    {visibleProposals.map((r) => {
      const overlaps = owner ? findTeamOverlaps(absences, { ...absence, from: r.date_from, to: r.date_to }) : [];
      return <div key={r.id} className="space-y-2 rounded-xl border border-lll-border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold">Cambio de fechas: {r.status === "pendiente" ? "pendiente de aprobación" : r.status === "aprobado" ? "aprobado" : "rechazado"}</p>
          <p className="text-xs text-lll-text-soft">Solicitado: {formatARDateTime(r.created_at)}</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg bg-lll-bg-softer p-3"><p className="text-xs text-lll-text-soft">Fechas anteriores{r.status === "pendiente" ? " · siguen vigentes" : ""}</p><p>{formatAR(r.original_from)} → {formatAR(r.original_to)}</p></div>
          <div className="rounded-lg border border-lll-border p-3"><p className="text-xs text-lll-text-soft">{r.status === "aprobado" ? "Fechas aprobadas en este cambio" : "Fechas propuestas"}</p><p>{formatAR(r.date_from)} → {formatAR(r.date_to)}</p></div>
        </div>
        <p className="text-lll-text-soft">Motivo: {r.reason}</p>
        {r.decision_reason && <p>Respuesta: {r.decision_reason}</p>}
        {r.status === "pendiente" && <p className="text-amber-200">El saldo sigue calculado con las fechas vigentes. Al aprobar, las nuevas fechas las reemplazan; no se suman como otra ausencia.</p>}
        {r.status === "pendiente" && owner && <>
          {overlaps.length > 0 && <p className="text-amber-200">Coincide con {Array.from(new Set(overlaps.map((a) => a.userName))).join(", ")}. Es una advertencia y no impide aprobar.</p>}
          <label className="grid gap-2 border-t border-lll-border pt-4 font-medium">Motivo de rechazo<span className="text-xs font-normal text-lll-text-soft">Completalo sólo si vas a rechazar el cambio.</span><textarea className={`${inputClass} min-h-20 font-normal`} placeholder="Explicá por qué no se puede aprobar…" maxLength={2000} value={decisionReason} onChange={(e) => setDecisionReason(e.target.value)} disabled={busy} /></label>
          <div className="flex flex-col gap-3 border-t border-lll-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-lll-text-soft">Revisá las fechas propuestas antes de decidir.</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="button" className="min-h-11 gap-2 font-semibold" disabled={busy} onClick={() => void run("aprobado")}><AppIcon name={busy ? "clock" : "check"} className="h-4 w-4" />{busy ? "Procesando…" : "Aprobar reprogramación"}</Button>
              <button type="button" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-red-400/50 bg-red-500/10 px-4 py-2 font-semibold text-red-200 transition hover:bg-red-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 disabled:cursor-not-allowed disabled:opacity-50" disabled={busy || !decisionReason.trim()} onClick={() => void run("rechazado")}><AppIcon name="close" className="h-4 w-4" />Rechazar cambio</button>
            </div>
          </div>
        </>}
      </div>;
    })}
  </div>;
}
