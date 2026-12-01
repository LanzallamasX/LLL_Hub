export type Holiday = { date: string; localName: string; kind: "holiday" | "non_working" };
export function holidayKindLabel(h: Holiday) {
  return h.kind === "non_working" ? "Día no laborable turístico" : "Feriado nacional";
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
  { date: "2026-03-23", localName: "Día no laborable con fines turísticos", kind: "non_working" },
  { date: "2026-07-10", localName: "Día no laborable con fines turísticos", kind: "non_working" },
  { date: "2026-12-07", localName: "Día no laborable con fines turísticos", kind: "non_working" },
];
