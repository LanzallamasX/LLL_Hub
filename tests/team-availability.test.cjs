/* eslint-disable @typescript-eslint/no-require-imports -- Tests load TS using the installed compiler. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
function load(file, imports = {}) {
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", code)((id) => imports[id] ?? require(id), mod, mod.exports);
  return mod.exports;
}
const types = load("lib/absenceTypes.ts");
const availability = load("lib/absences/teamAvailability.ts", { "@/lib/absenceTypes": types });
const homeOffice = { id: "ho", user_name: "Ana", type: "home_office", status: "pendiente", date_from: "2026-12-08", date_to: "2026-12-08" };
const vacation = { id: "vac", user_name: "Bruno", type: "vacaciones", status: "aprobado", date_from: "2026-12-07", date_to: "2026-12-09" };

test("team dates include the start and end; description distinguishes type and status", () => {
  assert.equal(availability.teamAbsencesOnDate([vacation], "2026-12-07").length, 1);
  assert.equal(availability.teamAbsencesOnDate([vacation], "2026-12-09").length, 1);
  assert.equal(availability.teamAbsencesOnDate([vacation], "2026-12-10").length, 0);
  assert.equal(availability.describeTeamAbsence(homeOffice), "Ana · Home Office · Pendiente");
});

test("all picker modes show colleagues, accessible details and selectable team dates", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const Picker = load("components/ui/DateRangePickerLLL.tsx", {
    "react-day-picker/dist/style.css": {},
    "@/lib/holidays/useHolidays": { useHolidays: () => ({ items: [], byDate: new Map(), loading: false, error: null }) },
    "@/lib/holidays/argentina": { holidayKindLabel: () => "" },
    "@/lib/absences/teamAvailability": availability,
    "@/lib/absences/useTeamAvailability": { useTeamAvailability: () => ({ items: [homeOffice, vacation], loading: false, error: null }) },
  }).default;
  for (const selectionMode of ["range", "single", "multiple"]) {
    const html = renderToStaticMarkup(React.createElement(Picker, {
      showTeamAbsences: true, selectionMode, value: { from: new Date(2026, 11, 8), to: new Date(2026, 11, 8) },
      selectedDates: [new Date(2026, 11, 8)], onChange() {},
    }));
    assert.ok(html.includes("Ana · Home Office · Pendiente"));
    assert.ok(html.includes("Bruno · Vacaciones · Aprobado"));
    assert.ok(html.includes("bg-cyan-300"));
    assert.ok(html.includes("bg-violet-300"));
    assert.ok(html.includes("Podés enviar la solicitud"));
    const dayButton = html.match(/<button[^>]*aria-label="[^"]*Equipo: Ana[^>]*>/)?.[0];
    assert.ok(dayButton, "team day has an accessible description");
    assert.ok(!dayButton.includes("disabled"), "a colleague's absence must not disable selection");
    assert.ok(dayButton.includes("title="), "hover shows the same detail");
  }
});

function setup({ active = true, user = { id: "me" }, queryError = null } = {}) {
  const calls = [];
  const query = {};
  for (const method of ["select", "neq", "in", "lte", "gte"]) query[method] = (...args) => { calls.push([method, ...args]); return query; };
  query.order = async (...args) => { calls.push(["order", ...args]); return { data: [homeOffice], error: queryError }; };
  const admin = { from: (table) => table === "profiles"
    ? { select: () => ({ eq: () => ({ single: async () => ({ data: { active } }) }) }) }
    : query };
  let clients = 0;
  const { GET } = load("app/api/absences/team-availability/route.ts", {
    "@supabase/supabase-js": { createClient: () => ++clients === 1
      ? { auth: { getUser: async () => ({ data: { user } }) } } : admin },
  });
  const request = (range = "from=2026-12-01&to=2027-01-11", auth = true) => new Request(`http://localhost/api/absences/team-availability?${range}`, { headers: auth ? { Authorization: "Bearer test" } : {} });
  return { GET, request, calls };
}
test("availability endpoint requires authentication and a valid bounded range", async () => {
  const { GET, request, calls } = setup();
  assert.equal((await GET(request(undefined, false))).status, 401);
  for (const range of ["from=2026-02-30&to=2026-03-01", "from=2026-12-31&to=2026-12-01", "from=2026-01-01&to=2026-12-31"]) {
    assert.equal((await GET(request(range))).status, 400);
  }
  assert.equal(calls.length, 0);
});
test("inactive profiles cannot inspect team availability", async () => {
  const { GET, request, calls } = setup({ active: false });
  assert.equal((await GET(request())).status, 403);
  assert.equal(calls.length, 0);
});
test("availability returns only scheduling fields and queries pending/approved colleagues' requests within the range", async () => {
  const { GET, request, calls } = setup();
  const response = await GET(request());
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).absences, [homeOffice]);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(calls.slice(0, 5), [
    ["select", "id,user_name,type,status,date_from,date_to"], ["neq", "user_id", "me"],
    ["in", "status", ["pendiente", "aprobado"]], ["lte", "date_from", "2027-01-11"], ["gte", "date_to", "2026-12-01"],
  ]);
});
