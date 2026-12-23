/* eslint-disable @typescript-eslint/no-require-imports -- Node test runner loads TS without adding a dependency. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
function load(file, imports = {}) {
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", code)((id) => imports[id] ?? require(id), mod, mod.exports);
  return mod.exports;
}
const { findTeamOverlaps, findOverlappingAbsence } = load("lib/absences/overlap.ts");
const current = { id: "a", userId: "u1", from: "2026-12-21", to: "2026-12-23", status: "pendiente" };

test("rescheduling returns the request to pending until the owner decides", () => {
  const { requestStatus, needsOwnerReview, sortRequestsByActivity } = load("lib/absences/requestQueue.ts");
  const approved = { ...current, status: "aprobado", createdAt: "2026-12-01", reschedules: [] };
  const pending = { ...approved, reschedules: [{ status: "pendiente", created_at: "2026-12-23" }] };
  assert.equal(requestStatus(pending), "pendiente");
  assert.equal(needsOwnerReview(pending), true);
  assert.equal(pending.status, "aprobado");
  assert.equal(sortRequestsByActivity([approved, pending])[0], pending);
  for (const decision of ["aprobado", "rechazado"]) {
    const resolved = { ...pending, reschedules: [{ ...pending.reschedules[0], status: decision }] };
    assert.equal(requestStatus(resolved), "aprobado");
    assert.equal(needsOwnerReview(resolved), false);
  }
});
test("team warnings include pending/approved colleagues and inclusive boundaries", () => {
  const rows = [current,
    { ...current, id: "own", status: "aprobado" },
    { ...current, id: "approved", userId: "u2", from: "2026-12-23", status: "aprobado" },
    { ...current, id: "pending", userId: "u3" },
    { ...current, id: "rejected", userId: "u4", status: "rechazado" },
    { ...current, id: "later", userId: "u5", from: "2026-12-24", to: "2026-12-24" }];
  assert.deepEqual(findTeamOverlaps(rows, current).map((r) => r.id), ["approved", "pending"]);
  assert.equal(findOverlappingAbsence(rows.filter((r) => r.userId === current.userId), current.from, current.to, { ignoreId: current.id }).id, "own");
});

function setup({ user = { id: "owner" }, rpcError = null, calendarError = false } = {}) {
  const calls = [];
  const absence = { id: "a", user_id: "u1", google_event_id: "existing", date_from: "2026-12-28", date_to: "2026-12-30" };
  const client = {
    auth: { getUser: async () => ({ data: { user } }) },
    rpc: async (...args) => { calls.push(["rpc", ...args]); return { data: absence, error: rpcError }; },
  };
  const admin = { from: () => ({
    select: () => ({ eq: () => ({ single: async () => ({ data: { email: "employee@example.com" } }) }) }),
    update: (payload) => ({ eq: async () => { calls.push(["save-event", payload]); return {}; } }),
  }) };
  let clientCount = 0;
  const { POST } = load("app/api/absences/reschedule/route.ts", {
    "@supabase/supabase-js": { createClient: () => ++clientCount === 1 ? client : admin },
    "@/lib/google/createCalendarEvent": { createCalendarEvent: async (payload) => {
      calls.push(["calendar", payload]);
      if (calendarError) throw new Error("calendar offline");
      return "existing";
    } },
  });
  const request = (body, auth = true) => new Request("http://localhost/api/absences/reschedule", {
    method: "POST", headers: auth ? { Authorization: "Bearer test" } : {}, body: JSON.stringify(body),
  });
  return { POST, calls, request };
}
test("reschedule decisions require a valid session and input before calling RPC", async () => {
  const { POST, calls, request } = setup();
  assert.equal((await POST(request({}, false))).status, 401);
  assert.equal((await POST(request({ id: "r", status: "pendiente" }))).status, 400);
  assert.equal(calls.length, 0);
  const unauth = setup({ user: null });
  assert.equal((await unauth.POST(unauth.request({ id: "r", status: "aprobado" }))).status, 401);
});
test("RPC permissions/validation failures leave calendar untouched", async () => {
  const { POST, calls, request } = setup({ rpcError: { message: "No autorizado" } });
  const result = await POST(request({ id: "r", status: "aprobado" }));
  assert.equal(result.status, 400);
  assert.equal((await result.json()).error, "No autorizado");
  assert.deepEqual(calls.map((c) => c[0]), ["rpc"]);
});
test("rejection passes its reason to the transaction and preserves calendar", async () => {
  const { POST, calls, request } = setup();
  assert.equal((await POST(request({ id: "r", status: "rechazado", reason: "Cobertura insuficiente" }))).status, 200);
  assert.deepEqual(calls, [["rpc", "decide_absence_reschedule", { p_id: "r", p_status: "rechazado", p_reason: "Cobertura insuficiente" }]]);
});
test("approval updates the existing calendar event after the transaction succeeds", async () => {
  const { POST, calls, request } = setup();
  const response = await POST(request({ id: "r", status: "aprobado" }));
  assert.equal(response.status, 200);
  assert.deepEqual(calls.map((c) => c[0]), ["rpc", "calendar", "save-event"]);
  assert.equal(calls[1][1].eventId, "existing");
  assert.equal(calls[1][1].date_from, "2026-12-28");
});
test("calendar failure reports that approval succeeded, avoiding a duplicate decision", async () => {
  const { POST, request } = setup({ calendarError: true });
  const result = await POST(request({ id: "r", status: "aprobado" }));
  assert.equal(result.status, 200);
  assert.match((await result.json()).warning, /no se pudo sincronizar/);
});

test("ordinary rejection requires a nonempty reason before accessing the database", async () => {
  const { POST } = load("app/api/absences/approve/route.ts", {
    "@supabase/supabase-js": { createClient: () => { throw new Error("Unexpected database access"); } },
    "@/lib/google/createCalendarEvent": {},
    "@/lib/google/deleteCalendarEvent": {},
  });
  for (const reason of [undefined, "   ", "x".repeat(2001)]) {
    const response = await POST(new Request("http://localhost/api/absences/approve", {
      method: "POST", body: JSON.stringify({ id: "a", status: "rechazado", reason }),
    }));
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /motivo/);
  }
});

function absenceQueries(results) {
  const selections = [];
  const filters = [];
  const api = load("lib/supabase/absences.ts", {
    "@/lib/supabase/client": { supabase: { from: () => {
      const query = {
        select: (value) => { selections.push(value); return query; },
        eq: (...args) => { filters.push(args); return query; },
        order: async () => results.shift(),
      };
      return query;
    } } },
    "@/lib/email/processPendingEmails": {},
  });
  return { api, selections, filters };
}
const absenceRow = { id: "a", user_id: "u1", user_name: "User", date_from: "2026-12-21", date_to: "2026-12-23", status: "aprobado" };
test("missing reschedule relationship falls back to ordinary owner absences", async () => {
  const { api, selections } = absenceQueries([
    { data: null, error: { code: "PGRST200", message: "Could not find a relationship between absences and absence_reschedules" } },
    { data: [absenceRow], error: null },
  ]);
  const rows = await api.listAllAbsencesForOwner();
  assert.equal(rows[0].id, "a");
  assert.equal(rows[0].reschedulingAvailable, false);
  assert.equal(selections.length, 2);
  assert.ok(!selections[1].includes("absence_reschedules"));
  assert.ok(selections[1].includes("decided_by_profile"));
});
test("personal fallback preserves user filtering; successful schema enables rescheduling", async () => {
  const { api, filters } = absenceQueries([
    { data: null, error: { code: "PGRST205", message: "absence_reschedules not in schema cache" } },
    { data: [absenceRow], error: null },
    { data: [{ ...absenceRow, reschedules: [] }], error: null },
  ]);
  assert.equal((await api.listMyAbsences("u1"))[0].reschedulingAvailable, false);
  assert.deepEqual(filters, [["user_id", "u1"], ["user_id", "u1"]]);
  assert.equal((await api.listMyAbsences("u1"))[0].reschedulingAvailable, true);
});
test("unrelated database errors are surfaced instead of hidden by fallback", async () => {
  const error = { code: "42501", message: "permission denied" };
  const { api, selections } = absenceQueries([{ data: null, error }]);
  await assert.rejects(api.listAllAbsencesForOwner(), (actual) => actual === error);
  assert.equal(selections.length, 1);
});

test("reschedule submission never reports success without a saved pending proposal", async () => {
  let calls = 0;
  const { requestAbsenceReschedule } = load("lib/supabase/absences.ts", {
    "@/lib/supabase/client": { supabase: { rpc: async () => { calls += 1; return { data: null, error: null }; } } },
    "@/lib/email/processPendingEmails": {},
  });
  const absence = { id: "a", status: "aprobado", from: "2027-01-05", to: "2027-01-06" };
  await assert.rejects(requestAbsenceReschedule(absence, absence.from, absence.to, "Cambio"), /fechas diferentes/);
  assert.equal(calls, 0);
  await assert.rejects(requestAbsenceReschedule(absence, "2027-01-12", "2027-01-13", "Cambio"), /No se pudo confirmar/);
  assert.equal(calls, 1);
});
