import { NextResponse } from "next/server";
import { holidays2026 } from "@/lib/holidays/argentina";
export async function GET(req: Request) {
  const year = new URL(req.url).searchParams.get("year") ?? String(new Date().getFullYear());
  if (!/^\d{4}$/.test(year) || Number(year) < 1900 || Number(year) > 2100)
    return NextResponse.json({ error: "Año inválido" }, { status: 400 });
  if (year === "2026") return NextResponse.json({ holidays: holidays2026 });
  try {
    const res = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/AR`, {
      next: { revalidate: 86400 }, signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error("Holiday provider unavailable");
    const data = await res.json();
    if (!Array.isArray(data) || !data.length || data.some((h) =>
      typeof h.date !== "string" || !h.date.startsWith(`${year}-`) || typeof h.localName !== "string"
    )) throw new Error("Invalid holiday data");
    return NextResponse.json({ holidays: data.filter((h) => h.global && h.types?.includes("Public"))
      .map((h) => ({ date: h.date, localName: h.localName, kind: "holiday" })) });
  } catch {
    return NextResponse.json({ error: "No se pudieron cargar los feriados." }, { status: 502 });
  }
}
