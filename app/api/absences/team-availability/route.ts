import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

function validDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export async function GET(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return Response.json({ error: "No autenticado" }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  if (!validDate(from) || !validDate(to) || to < from || (Date.parse(to) - Date.parse(from)) / 86400000 > 62) {
    return Response.json({ error: "Indicá un rango válido de hasta 63 días." }, { status: 400 });
  }
  try {
    const authClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false },
    });
    const { data: { user }, error: authError } = await authClient.auth.getUser();
    if (authError || !user) return Response.json({ error: "No autenticado" }, { status: 401 });
    const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
    const { data: profile, error: profileError } = await admin.from("profiles").select("active").eq("id", user.id).single();
    if (profileError || !profile?.active) return Response.json({ error: "No autorizado" }, { status: 403 });
    // Share scheduling context only; notes, medical subtypes and attachments stay private.
    const { data, error } = await admin.from("absences")
      .select("id,user_name,type,status,date_from,date_to")
      .neq("user_id", user.id).in("status", ["pendiente", "aprobado"])
      .lte("date_from", to).gte("date_to", from).order("date_from");
    if (error) throw error;
    return Response.json({ absences: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Team availability error:", error);
    return Response.json({ error: "No se pudo cargar la disponibilidad del equipo." }, { status: 500 });
  }
}
