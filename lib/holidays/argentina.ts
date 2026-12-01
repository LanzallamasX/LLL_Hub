export type Holiday = {
  date: string;
  localName: string;
  kind: "holiday" | "non_working";
  nonWorkingReason?: "tourism" | "religious" | "general";
};
export function holidayKindLabel(h: Holiday) {
  if (h.kind === "holiday") return h.nonWorkingReason ? "Feriado nacional / Día no laborable" : "Feriado nacional";
  return h.nonWorkingReason === "tourism" ? "Día no laborable turístico" : "Día no laborable";
}

// Jueves Santo es día no laborable por Ley 27.399, art. 1.
// Cálculo gregoriano de Pascua (Meeus/Jones/Butcher), independiente del proveedor.
export function maundyThursday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day - 3)).toISOString().slice(0, 10);
}

export function withNonWorkingDays(year: number, items: Holiday[]): Holiday[] {
  const byDate = new Map<string, Holiday>();
  const thursday: Holiday = { date: maundyThursday(year), localName: "Jueves Santo", kind: "non_working", nonWorkingReason: "religious" };
  for (const item of [...items, thursday]) {
    const existing = byDate.get(item.date);
    if (!existing) {
      byDate.set(item.date, { ...item });
      continue;
    }
    byDate.set(item.date, {
      date: item.date,
      localName: [...new Set([...existing.localName.split(" / "), ...item.localName.split(" / ")])].join(" / "),
      kind: existing.kind === "holiday" || item.kind === "holiday" ? "holiday" : "non_working",
      nonWorkingReason: existing.nonWorkingReason ?? item.nonWorkingReason,
    });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}
// Revisado el 01/12/2026: argentina.gob.ar/feriados, Resolución 164/2025 y DNU 1103/2026.
// Alcance nacional. Los no laborables se informan sin excluirlos del cómputo hábil.
export const holidays2026: Holiday[] = [
  { date: "2026-01-01", localName: "Año Nuevo", kind: "holiday" },
  { date: "2026-02-16", localName: "Carnaval", kind: "holiday" },
  { date: "2026-02-17", localName: "Carnaval", kind: "holiday" },
  { date: "2026-03-24", localName: "Día Nacional de la Memoria por la Verdad y la Justicia", kind: "holiday" },
  { date: "2026-04-02", localName: "Día del Veterano y de los Caídos en la Guerra de Malvinas", kind: "holiday" },
  { date: "2026-04-03", localName: "Viernes Santo", kind: "holiday" },
  { date: "2026-05-01", localName: "Día del Trabajador", kind: "holiday" },
  { date: "2026-05-25", localName: "Día de la Revolución de Mayo", kind: "holiday" },
  { date: "2026-06-15", localName: "Paso a la Inmortalidad del General Martín Miguel de Güemes", kind: "holiday" },
  { date: "2026-06-20", localName: "Paso a la Inmortalidad del General Manuel Belgrano", kind: "holiday" },
  { date: "2026-07-09", localName: "Día de la Independencia", kind: "holiday" },
  { date: "2026-08-17", localName: "Paso a la Inmortalidad del General José de San Martín", kind: "holiday" },
  { date: "2026-10-12", localName: "Día del Respeto a la Diversidad Cultural", kind: "holiday" },
  { date: "2026-11-09", localName: "Visita de Su Santidad el Papa León XIV", kind: "holiday" },
  { date: "2026-11-23", localName: "Día de la Soberanía Nacional", kind: "holiday" },
  { date: "2026-12-08", localName: "Día de la Inmaculada Concepción de María", kind: "holiday" },
  { date: "2026-12-25", localName: "Navidad", kind: "holiday" },
  { date: "2026-03-23", localName: "Día no laborable con fines turísticos", kind: "non_working", nonWorkingReason: "tourism" },
  { date: "2026-07-10", localName: "Día no laborable con fines turísticos", kind: "non_working", nonWorkingReason: "tourism" },
  { date: "2026-12-07", localName: "Día no laborable con fines turísticos", kind: "non_working", nonWorkingReason: "tourism" },
];
