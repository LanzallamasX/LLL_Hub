/* eslint-disable @typescript-eslint/no-require-imports -- Node test runner uses CommonJS to load TypeScript without an extra dependency. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

function load(file, imports = {}) {
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const loadedModule = { exports: {} };
  new Function("require", "module", "exports", code)(
    (name) => imports[name] ?? require(name), loadedModule, loadedModule.exports
  );
  return loadedModule.exports;
}
const holidays = load("lib/holidays/argentina.ts");
const { countChargeableDays } = load("lib/vacations/dateCount.ts");
const { GET } = load("app/api/holidays/route.ts", {
  "@/lib/holidays/argentina": holidays,
  "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
});

test("2026 includes national holidays and separately identifies tourist days", () => {
  const list = holidays.holidays2026;
  assert.equal(list.filter((h) => h.kind === "holiday").length, 17);
  assert.deepEqual(list.filter((h) => h.kind === "non_working").map((h) => h.date),
    ["2026-03-23", "2026-07-10", "2026-12-07"]);
  assert.equal(new Set(list.map((h) => h.date)).size, list.length);
  assert.ok(list.every((h) => h.localName && !h.localName.includes("?")));
  assert.equal(list.find((h) => h.date === "2026-11-09").kind, "holiday");
});

test("business day count excludes national holidays and retains tourist days", () => {
  const dates = new Set(holidays.holidays2026.filter((h) => h.kind === "holiday").map((h) => h.date));
  assert.equal(countChargeableDays("2026-12-07", "2026-12-09", "business_days", dates), 2);
  assert.equal(countChargeableDays("2026-11-09", "2026-11-09", "business_days", dates), 0);
  assert.equal(countChargeableDays("2026-12-07", "2026-12-09", "calendar_days", dates), 3);
  assert.equal(countChargeableDays("2026-12-31", "2027-01-04", "business_days",
    new Set([...dates, "2027-01-01"])), 2);
});

test("2026 works offline; invalid years and provider failures are explicit", async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => { throw new Error("offline"); };
  try {
    const result = await GET(new Request("http://localhost/api/holidays?year=2026"));
    assert.equal(result.status, 200);
    assert.equal((await result.json()).holidays.length, 20);
    assert.equal((await GET(new Request("http://localhost/api/holidays?year=2027"))).status, 502);
    assert.equal((await GET(new Request("http://localhost/api/holidays?year=abc"))).status, 400);
  } finally { global.fetch = originalFetch; }
});

test("other years include optional days and Jueves Santo, but exclude regional observances", async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => Response.json([
    { date: "2027-01-01", localName: "New year", global: true, types: ["Public"] },
    { date: "2027-02-01", localName: "Regional", global: false, types: ["Public"] },
    { date: "2027-03-01", localName: "Optional", global: true, types: ["Optional"] },
    { date: "2027-03-02", localName: "Observance", global: true, types: ["Observance"] },
  ]);
  try {
    const result = await GET(new Request("http://localhost/api/holidays?year=2027"));
    assert.deepEqual((await result.json()).holidays,
      [
        { date: "2027-01-01", localName: "New year", kind: "holiday" },
        { date: "2027-03-01", localName: "Optional", kind: "non_working", nonWorkingReason: "general" },
        { date: "2027-03-25", localName: "Jueves Santo", kind: "non_working", nonWorkingReason: "religious" },
      ]);
  } finally { global.fetch = originalFetch; }
});

test("Jueves Santo is calculated across years, independently of the provider", () => {
  for (const [year, date] of [[2024, "2024-03-28"], [2025, "2025-04-17"],
    [2026, "2026-04-02"], [2027, "2027-03-25"], [2028, "2028-04-13"]]) {
    assert.equal(holidays.maundyThursday(year), date);
  }
  const day = holidays.withNonWorkingDays(2027, [])[0];
  assert.equal(holidays.holidayKindLabel(day), "Día no laborable");
  assert.equal(holidays.holidayKindLabel(holidays.holidays2026.find((h) => h.nonWorkingReason === "tourism")), "Día no laborable turístico");
  assert.equal(countChargeableDays(day.date, day.date, "business_days", new Set()), 1);
});

test("coinciding dates retain both names and national holiday status without duplicates", async () => {
  const result = await GET(new Request("http://localhost/api/holidays?year=2026"));
  const { holidays: items } = await result.json();
  const day = items.find((h) => h.date === "2026-04-02");
  assert.equal(items.length, 20);
  assert.ok(day.localName.includes("Malvinas"));
  assert.ok(day.localName.includes("Jueves Santo"));
  assert.equal(day.kind, "holiday");
  assert.equal(holidays.holidayKindLabel(day), "Feriado nacional / Día no laborable");
  assert.deepEqual(holidays.withNonWorkingDays(2026, items), items);
});

test("personal and team calendars render the holiday name and accessible detail", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  for (const holiday of [holidays.holidays2026.find((h) => h.date === "2026-12-08"),
    holidays.withNonWorkingDays(2027, [])[0]]) {
  const Calendar = load("components/dashboard/CalendarMonth.tsx", {
    "@/lib/absenceTypes": { getAbsenceTypeLabel: () => "Ausencia" },
    "@/lib/date": { formatAR: (s) => s, toDate00: (s) => new Date(`${s}T00:00:00`) },
    "@/components/ui/usePresence": { usePresence: () => ({ shouldRender: false }) },
    "@/components/ui/AppIcon": { AppIcon: () => null },
    "@/lib/absences/timeRange": { getAbsenceTimeRangeLabel: () => "" },
    "@/lib/holidays/argentina": holidays,
    "@/lib/holidays/useHolidays": { useHolidays: () => ({ byDate: new Map([[holiday.date, holiday]]), loading: false, error: null }) },
  }).default;
  for (const mode of ["owner", "user"]) {
    const html = renderToStaticMarkup(React.createElement(Calendar, {
      absences: [], viewYear: Number(holiday.date.slice(0, 4)), viewMonth: Number(holiday.date.slice(5, 7)) - 1, mode,
      onPrevMonth() {}, onNextMonth() {}, onToday() {},
    }));
    assert.ok(html.includes(holiday.localName));
    assert.ok(html.includes(`aria-label="${holidays.holidayKindLabel(holiday)}: ${holiday.localName}.`));
    assert.ok(html.includes("border-sky-400/40"));
  }
  }
});

test("date selectors show holiday names in range, single and multiple modes", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const holiday = holidays.holidays2026.find((h) => h.date === "2026-12-08");
  const Picker = load("components/ui/DateRangePickerLLL.tsx", {
    "@/lib/absences/useTeamAvailability": { useTeamAvailability: () => ({ items: [], loading: false, error: null }) },
    "@/lib/absences/teamAvailability": { teamAbsencesOnDate: () => [], describeTeamAbsence: () => "" },
    "react-day-picker/dist/style.css": {},
    "@/lib/holidays/argentina": holidays,
    "@/lib/holidays/useHolidays": { useHolidays: () => ({
      items: [holiday], byDate: new Map([[holiday.date, holiday]]), loading: false, error: null,
    }) },
  }).default;
  for (const selectionMode of ["range", "single", "multiple"]) {
    const html = renderToStaticMarkup(React.createElement(Picker, {
      selectionMode, value: { from: new Date(2026, 11, 8) }, selectedDates: [new Date(2026, 11, 8)], onChange() {},
    }));
    assert.ok(html.includes(holiday.localName));
    assert.ok(html.includes(`Feriado nacional - ${holiday.localName}`));
    assert.ok(html.includes("Incluye feriado"));
  }
});
