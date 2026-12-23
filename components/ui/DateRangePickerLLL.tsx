"use client";

import * as React from "react";
import { DayPicker, DayButton, type DayButtonProps, type DateRange, type Matcher } from "react-day-picker";
import "react-day-picker/dist/style.css";
import { format } from "date-fns";
import { es } from "date-fns/locale";

import { useHolidays } from "@/lib/holidays/useHolidays";
import { holidayKindLabel } from "@/lib/holidays/argentina";
import { useTeamAvailability } from "@/lib/absences/useTeamAvailability";
import { describeTeamAbsence, teamAbsencesOnDate } from "@/lib/absences/teamAvailability";

export type BlockedRange = {
  from: Date;
  to: Date;
  status: "pendiente" | "aprobado" | "bloqueado";
  label?: string;
};

type Props = {
  showTeamAbsences?: boolean;
  holidaysISO?: Set<string>;
  blockedRanges?: BlockedRange[];
  value: { from?: Date; to?: Date };
  onChange: (next: { from?: Date; to?: Date }) => void;
  selectionMode?: "range" | "multiple" | "single";
  selectedDates?: Date[];
  onSelectedDatesChange?: (dates: Date[]) => void;
  maxSelectedDates?: number;
  minDate?: Date;
  label?: string;
  showLegend?: boolean;
  fixedDays?: 7 | 15;
};

function toISO(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function inRange(date: Date, range: { from: Date; to: Date }) {
  return date >= range.from && date <= range.to;
}

function sortDates(dates: Date[]) {
  return [...dates].sort((left, right) => left.getTime() - right.getTime());
}

function AvailabilityDayButton(props: DayButtonProps) {
  return <DayButton {...props} title={props["aria-label"]}>
    {props.children}
    {(props.modifiers.teamHomeOffice || props.modifiers.teamAway) && <span aria-hidden="true" className="pointer-events-none absolute bottom-1 flex gap-1">
      {props.modifiers.teamHomeOffice && <span className="h-1 w-1 rounded-full bg-cyan-300" />}
      {props.modifiers.teamAway && <span className="h-1 w-1 rounded-full bg-violet-300" />}
    </span>}
  </DayButton>;
}

const calendarClassNames = {
  root: "relative w-full",
  months: "w-full",
  month: "w-full space-y-3",
  month_caption: "relative flex h-10 items-center",
  caption_label: "text-sm font-semibold capitalize text-lll-text",
  nav: "absolute right-0 top-0 z-10 flex items-center gap-2",
  button_previous:
    "flex h-9 w-9 items-center justify-center rounded-xl border border-lll-border bg-lll-bg-softer text-lll-text-soft transition hover:text-lll-text disabled:opacity-30",
  button_next:
    "flex h-9 w-9 items-center justify-center rounded-xl border border-lll-border bg-lll-bg-softer text-lll-text-soft transition hover:text-lll-text disabled:opacity-30",
  chevron: "h-4 w-4 fill-current",
  month_grid: "w-full border-separate border-spacing-1",
  weekdays: "grid grid-cols-7",
  weekday: "py-2 text-center text-[11px] font-medium uppercase text-lll-text-soft/70",
  week: "grid grid-cols-7",
  day: "relative p-0 text-center",
  day_button:
    "relative mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.05] bg-white/[0.015] text-[12px] text-lll-text outline-none transition hover:border-white/[0.12] hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-lll-accent-alt/50",
  today: "[&>button]:border-lll-accent-alt/50 [&>button]:text-lll-accent-alt",
  selected:
    "[&>button]:border-lll-accent-alt/55 [&>button]:bg-lll-accent-alt/15 [&>button]:font-semibold [&>button]:text-lll-text",
  range_start: "[&>button]:rounded-xl",
  range_middle:
    "[&>button]:rounded-lg [&>button]:border-lll-accent-alt/20 [&>button]:bg-lll-accent-alt/[0.07]",
  range_end: "[&>button]:rounded-xl",
  outside: "opacity-25",
  disabled: "opacity-25 [&>button]:cursor-not-allowed [&>button]:hover:bg-transparent",
  hidden: "invisible",
};

export default function DateRangePickerLLL({
  showTeamAbsences = false,
  holidaysISO,
  blockedRanges = [],
  value,
  onChange,
  selectionMode = "range",
  selectedDates = [],
  onSelectedDatesChange,
  maxSelectedDates,
  minDate,
  label = "",
  showLegend = true,
  fixedDays,
}: Props) {
  const [month, setMonth] = React.useState(() => value.from ?? selectedDates[0] ?? new Date());
  const visibleStart = new Date(month.getFullYear(), month.getMonth(), 1);
  visibleStart.setDate(visibleStart.getDate() - (visibleStart.getDay() + 6) % 7);
  const visibleEnd = new Date(visibleStart);
  visibleEnd.setDate(visibleEnd.getDate() + 41);
  const team = useTeamAvailability(showTeamAbsences, toISO(visibleStart), toISO(visibleEnd));
  const [inspectedDay, setInspectedDay] = React.useState<string | null>(null);
  const years = [visibleStart, visibleEnd, value.from, value.to, ...selectedDates]
    .filter((d): d is Date => Boolean(d)).map((d) => d.getFullYear());
  const { items: monthHolidays, byDate, loading: holidaysLoading, error: holidaysError, retry } = useHolidays(Math.min(...years), Math.max(...years));
  const holidayDays = React.useMemo(() => new Set([
    ...(holidaysISO ?? []), ...monthHolidays.map((h) => h.date),
  ]), [holidaysISO, monthHolidays]);
  const selectedRange: DateRange | undefined = value.from
    ? { from: value.from, to: value.to }
    : undefined;
  const orderedSelectedDates = React.useMemo(
    () => sortDates(selectedDates),
    [selectedDates]
  );
  const isDiscrete = selectionMode !== "range";

  const disabled = React.useMemo<Matcher[]>(() => {
    if (fixedDays) return [(date: Date) => {
      for (let offset = 0; offset < fixedDays; offset++) {
        const day = new Date(date);
        day.setDate(day.getDate() + offset);
        if ((minDate && day < minDate) || blockedRanges.some((range) => inRange(day, range))) return true;
      }
      return false;
    }];
    const matchers: Matcher[] = blockedRanges.map((range) => ({
      from: range.from,
      to: range.to,
    }));
    if (minDate) matchers.push({ before: minDate });
    return matchers;
  }, [blockedRanges, minDate, fixedDays]);

  const modifiers = React.useMemo(
    () => ({
      holiday: (date: Date) => holidayDays.has(toISO(date)),
      teamHomeOffice: (date: Date) => teamAbsencesOnDate(team.items, toISO(date)).some((a) => a.type === "home_office"),
      teamAway: (date: Date) => teamAbsencesOnDate(team.items, toISO(date)).some((a) => a.type !== "home_office"),
      pending: (date: Date) =>
        blockedRanges.some(
          (range) => range.status === "pendiente" && inRange(date, range)
        ),
      approved: (date: Date) =>
        blockedRanges.some(
          (range) => range.status === "aprobado" && inRange(date, range)
        ),
      blocked: (date: Date) =>
        blockedRanges.some(
          (range) => range.status === "bloqueado" && inRange(date, range)
        ),
    }),
    [holidayDays, blockedRanges, team.items]
  );

  const selectedDaysForChecks = React.useMemo(() => {
    if (isDiscrete) return orderedSelectedDates;
    if (!value.from) return [];

    const dates: Date[] = [];
    const end = value.to ?? value.from;
    const cursor = new Date(value.from.getTime());
    while (cursor <= end) {
      dates.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    return dates;
  }, [isDiscrete, orderedSelectedDates, value.from, value.to]);

  const hasHolidaySelected = selectedDaysForChecks.some((date) =>
    holidayDays.has(toISO(date))
  );
  const hasBlockedSelected = selectedDaysForChecks.some((date) =>
    blockedRanges.some((range) => inRange(date, range))
  );
  const hasOrganizationBlockSelected = selectedDaysForChecks.some((date) =>
    blockedRanges.some(
      (range) => range.status === "bloqueado" && inRange(date, range)
    )
  );

  function updateDiscreteDates(next: Date[] | undefined) {
    onSelectedDatesChange?.(sortDates(next ?? []));
  }

  const dayLabels = { labelDayButton: (date: Date) => {
    const iso = toISO(date);
    const holiday = byDate.get(iso);
    const colleagues = teamAbsencesOnDate(team.items, iso);
    return `${format(date, "EEEE d MMMM yyyy", { locale: es })}${holiday ? `: ${holidayKindLabel(holiday)} - ${holiday.localName}` : ""}${colleagues.length ? `. Equipo: ${colleagues.map(describeTeamAbsence).join("; ")}` : ""}`;
  } };
  const inspectedAbsences = inspectedDay ? teamAbsencesOnDate(team.items, inspectedDay) : [];
  const selectedColleagues = team.items.filter((a) => selectedDaysForChecks.some((date) => a.date_from <= toISO(date) && a.date_to >= toISO(date)));

  return (
    <div className="rounded-2xl border border-lll-border bg-lll-bg-soft p-3 sm:p-4">
      <div className="mb-3 flex items-start justify-between gap-3 border-b border-lll-border pb-3">
        <div className="min-w-0">
          {label ? <p className="text-[11px] text-lll-text-soft">{label}</p> : null}
          {isDiscrete ? (
            <>
              <p className="mt-1 text-sm font-semibold text-lll-text">
                {orderedSelectedDates.length > 0
                  ? `${orderedSelectedDates.length} ${
                      orderedSelectedDates.length === 1
                        ? "día seleccionado"
                        : "días seleccionados"
                    }`
                  : selectionMode === "single"
                    ? "Seleccioná un día"
                    : "Seleccioná uno o más días"}
              </p>
              <p className="mt-1 text-[11px] text-lll-text-soft">
                {selectionMode === "single"
                  ? "La solicitud se aplicará solamente a esta fecha."
                  : "Los días intermedios no se incluyen automáticamente."}
              </p>
            </>
          ) : (
            <p className="mt-1 text-sm text-lll-text-soft">
              {value.from ? (
                <>
                  <span className="font-semibold text-lll-text">
                    {format(value.from, "d MMM yyyy", { locale: es })}
                  </span>
                  {value.to ? (
                    <>
                      <span className="mx-2 opacity-50">→</span>
                      <span className="font-semibold text-lll-text">
                        {format(value.to, "d MMM yyyy", { locale: es })}
                      </span>
                    </>
                  ) : (
                    <span className="ml-2 opacity-60">Elegí la fecha final</span>
                  )}
                </>
              ) : (
                fixedDays ? `Elegí el inicio: se seleccionan ${fixedDays} días de corrido` : "Seleccioná el inicio y el final"
              )}
            </p>
          )}
        </div>

        {(isDiscrete ? orderedSelectedDates.length > 0 : value.from) ? (
          <button
            type="button"
            className="shrink-0 rounded-lg border border-lll-border bg-lll-bg-softer px-2.5 py-1.5 text-[11px] text-lll-text-soft transition hover:text-lll-text"
            onClick={() => {
              if (isDiscrete) updateDiscreteDates([]);
              else onChange({});
            }}
          >
            Limpiar
          </button>
        ) : null}
      </div>

      {selectionMode === "range" ? (
        <DayPicker
          month={month}
          onMonthChange={setMonth}
          labels={dayLabels}
          components={{ DayButton: AvailabilityDayButton }}
          onDayMouseEnter={(date) => setInspectedDay(toISO(date))}
          onDayFocus={(date) => setInspectedDay(toISO(date))}
          onDayClick={(date) => setInspectedDay(toISO(date))}
          mode="range"
          selected={selectedRange}
          onSelect={(next, clicked) => {
            if (fixedDays) {
              const end = new Date(clicked);
              end.setDate(end.getDate() + fixedDays - 1);
              onChange({ from: clicked, to: end });
            } else onChange({ from: next?.from, to: next?.to });
          }}
          disabled={disabled}
          excludeDisabled
          modifiers={modifiers}
          modifiersClassNames={{
            holiday:
              "[&>button]:border-sky-400/30 [&>button]:bg-sky-400/[0.07]",
            approved:
              "[&>button]:border-emerald-400/30 [&>button]:bg-emerald-400/[0.06]",
            pending:
              "[&>button]:border-amber-400/30 [&>button]:bg-amber-400/[0.06]",
            blocked:
              "[&>button]:border-rose-400/40 [&>button]:bg-rose-500/[0.12] [&>button]:text-rose-200",
          }}
          classNames={calendarClassNames}
          locale={es}
          showOutsideDays
          fixedWeeks
        />
      ) : selectionMode === "single" ? (
        <DayPicker
          month={month}
          onMonthChange={setMonth}
          labels={dayLabels}
          components={{ DayButton: AvailabilityDayButton }}
          onDayMouseEnter={(date) => setInspectedDay(toISO(date))}
          onDayFocus={(date) => setInspectedDay(toISO(date))}
          onDayClick={(date) => setInspectedDay(toISO(date))}
          mode="single"
          selected={orderedSelectedDates[0]}
          onSelect={(next) => updateDiscreteDates(next ? [next] : [])}
          disabled={disabled}
          modifiers={modifiers}
          modifiersClassNames={{
            holiday:
              "[&>button]:border-sky-400/30 [&>button]:bg-sky-400/[0.07]",
            approved:
              "[&>button]:border-emerald-400/30 [&>button]:bg-emerald-400/[0.06]",
            pending:
              "[&>button]:border-amber-400/30 [&>button]:bg-amber-400/[0.06]",
            blocked:
              "[&>button]:border-rose-400/40 [&>button]:bg-rose-500/[0.12] [&>button]:text-rose-200",
          }}
          classNames={calendarClassNames}
          locale={es}
          showOutsideDays
          fixedWeeks
        />
      ) : (
        <DayPicker
          month={month}
          onMonthChange={setMonth}
          labels={dayLabels}
          components={{ DayButton: AvailabilityDayButton }}
          onDayMouseEnter={(date) => setInspectedDay(toISO(date))}
          onDayFocus={(date) => setInspectedDay(toISO(date))}
          onDayClick={(date) => setInspectedDay(toISO(date))}
          mode="multiple"
          selected={orderedSelectedDates}
          onSelect={updateDiscreteDates}
          max={maxSelectedDates}
          disabled={disabled}
          modifiers={modifiers}
          modifiersClassNames={{
            holiday:
              "[&>button]:border-sky-400/30 [&>button]:bg-sky-400/[0.07]",
            approved:
              "[&>button]:border-emerald-400/30 [&>button]:bg-emerald-400/[0.06]",
            pending:
              "[&>button]:border-amber-400/30 [&>button]:bg-amber-400/[0.06]",
            blocked:
              "[&>button]:border-rose-400/40 [&>button]:bg-rose-500/[0.12] [&>button]:text-rose-200",
          }}
          classNames={calendarClassNames}
          locale={es}
          showOutsideDays
          fixedWeeks
        />
      )}

      {showTeamAbsences && <div className="mt-3 space-y-2 text-xs" aria-live="polite">
        {team.loading && <p className="text-lll-text-soft">Cargando disponibilidad del equipo…</p>}
        {team.error && <p role="alert" className="text-amber-200">{team.error} Podés continuar con tu solicitud. <button type="button" className="underline" onClick={team.retry}>Reintentar</button></p>}
        {!team.loading && !team.error && <>
          <p className="text-lll-text-soft">Las marcas del equipo son informativas y no bloquean fechas. Tocá un día para ver el detalle.</p>
          {inspectedAbsences.length > 0 && <div className="space-y-1 rounded-xl border border-lll-border p-3">
            <p className="font-semibold">Equipo · {format(new Date(`${inspectedDay}T00:00:00`), "d MMM yyyy", { locale: es })}</p>
            {inspectedAbsences.map((a) => <p key={a.id}>{describeTeamAbsence(a)}</p>)}
          </div>}
          {selectedColleagues.length > 0 && <div className="space-y-1 rounded-xl border border-amber-400/25 bg-amber-400/[0.07] p-3 text-amber-200">
            <p className="font-semibold">Tus fechas coinciden con solicitudes del equipo:</p>
            {selectedColleagues.map((a) => <p key={a.id}>{describeTeamAbsence(a)} · {format(new Date(`${a.date_from}T00:00:00`), "d MMM", { locale: es })} → {format(new Date(`${a.date_to}T00:00:00`), "d MMM", { locale: es })}</p>)}
            <p>Podés enviar la solicitud; el owner evaluará la coincidencia.</p>
          </div>}
        </>}
      </div>}
      <div className="mt-3 space-y-1 text-[11px] text-sky-200" aria-live="polite">
        {holidaysLoading ? <p>Cargando feriados...</p> : null}
        {holidaysError ? <p role="alert">{holidaysError} <button type="button" className="underline" onClick={retry}>Reintentar</button></p> : null}
        {monthHolidays.filter((h) => h.date.startsWith(`${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`)).map((h) => (
          <p key={h.date}><strong>{Number(h.date.slice(8))}: {h.localName}</strong> · {holidayKindLabel(h)}</p>
        ))}
      </div>
      {isDiscrete && orderedSelectedDates.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-lll-border pt-3">
          {orderedSelectedDates.slice(0, 6).map((date) => (
            <button
              type="button"
              key={toISO(date)}
              onClick={() =>
                updateDiscreteDates(
                  orderedSelectedDates.filter(
                    (selectedDate) => toISO(selectedDate) !== toISO(date)
                  )
                )
              }
              className="inline-flex items-center gap-1.5 rounded-full border border-lll-accent-alt/25 bg-lll-accent-alt/10 px-2.5 py-1 text-[10px] font-medium text-lll-text transition hover:border-red-400/30 hover:bg-red-500/10"
              title="Quitar día"
            >
              {format(date, "EEE d MMM", { locale: es })}
              <span aria-hidden="true">×</span>
            </button>
          ))}
          {orderedSelectedDates.length > 6 ? (
            <span className="rounded-full border border-lll-border bg-lll-bg-softer px-2.5 py-1 text-[10px] text-lll-text-soft">
              +{orderedSelectedDates.length - 6} más
            </span>
          ) : null}
        </div>
      ) : null}

      {hasHolidaySelected || hasBlockedSelected ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {hasHolidaySelected ? (
            <span className="rounded-full border border-sky-400/25 bg-sky-400/[0.07] px-2.5 py-1 text-[10px] text-sky-200">
              Incluye feriado o día no laborable
            </span>
          ) : null}
          {hasBlockedSelected ? (
            <span className={`rounded-full border px-2.5 py-1 text-[10px] ${
              hasOrganizationBlockSelected
                ? "border-rose-400/25 bg-rose-400/[0.07] text-rose-200"
                : "border-amber-400/25 bg-amber-400/[0.07] text-amber-200"
            }`}>
              {hasOrganizationBlockSelected
                ? "Incluye un período bloqueado"
                : "Se solapa con una solicitud"}
            </span>
          ) : null}
        </div>
      ) : null}

      {showLegend ? (
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-2 border-t border-lll-border pt-3 text-[10px] text-lll-text-soft">
          {showTeamAbsences && <>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-cyan-300" /> Home office del equipo</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-violet-300" /> Otras ausencias del equipo</span>
          </>}
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-400" /> Aprobado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-amber-400" /> Pendiente
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-rose-400" /> Bloqueado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-sky-400" /> Feriado
          </span>
        </div>
      ) : null}
    </div>
  );
}
