import { createClient } from "@supabase/supabase-js";
import { createCalendarEvent } from "@/lib/google/createCalendarEvent";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return Response.json({ error: "No autenticado" }, { status: 401 });
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false },
  });
  const { data: { user } } = await client.auth.getUser();
  if (!user) return Response.json({ error: "No autenticado" }, { status: 401 });
  let input;
  try { input = await req.json(); } catch { return Response.json({ error: "Solicitud inválida" }, { status: 400 }); }
  if (!input || typeof input.id !== "string" || !["aprobado", "rechazado"].includes(input.status)
    || (input.reason != null && typeof input.reason !== "string")) {
    return Response.json({ error: "Solicitud inválida" }, { status: 400 });
  }
  const { data: absence, error } = await client.rpc("decide_absence_reschedule", {
    p_id: input.id, p_status: input.status, p_reason: input.reason ?? null,
  });
  if (error) return Response.json({ error: error.message }, { status: 400 });
  let warning: string | null = null;
  if (input.status === "aprobado") {
    try {
      const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
        auth: { persistSession: false },
      });
      const { data: profile } = await admin.from("profiles").select("email").eq("id", absence.user_id).single();
      const eventId = await createCalendarEvent({ ...absence, user_email: profile?.email, eventId: absence.google_event_id });
      if (eventId) {
        const { error: calendarError } = await admin.from("absences").update({ google_event_id: eventId }).eq("id", absence.id);
        if (calendarError) throw calendarError;
      }
    } catch (error) {
      console.error("Reschedule calendar sync failed:", error);
      warning = "La reprogramación se aprobó, pero no se pudo sincronizar Google Calendar.";
    }
  }
  return Response.json({ absence, warning });
}
