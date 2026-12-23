/* eslint-disable @typescript-eslint/no-require-imports -- Render the real calendar with external data isolated. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

let calendarProps;
function load(file) {
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", code)((id) => {
    if (id.endsWith(".css")) return {};
    if (id === "react-day-picker") return { DayPicker: (props) => { calendarProps = props; return null; }, DayButton: () => null };
    if (id === "@/lib/holidays/useHolidays") return { useHolidays: () => ({ items: [], byDate: new Map(), loading: false, error: null }) };
    if (id === "@/lib/absences/useTeamAvailability") return { useTeamAvailability: () => ({ items: [], loading: false, error: null }) };
    return id.startsWith("@/") ? load(`${id.slice(2)}.ts`) : require(id);
  }, mod, mod.exports);
  return mod.exports;
}
const Calendar = load("components/ui/DateRangePickerLLL.tsx").default;

test("clicking another day replaces the full remote range, including when clicking before the old start", () => {
  for (const duration of [7, 15]) {
    let selected;
    renderToStaticMarkup(React.createElement(Calendar, {
      fixedDays: duration,
      value: { from: new Date(2027, 0, 10), to: new Date(2027, 0, 16) },
      onChange: (next) => { selected = next; },
    }));
    const clicked = new Date(2026, 11, 28);
    calendarProps.onSelect({ from: clicked, to: new Date(2027, 0, 16) }, clicked);
    assert.equal(selected.from.getTime(), clicked.getTime());
    assert.equal(selected.to.getFullYear(), 2027);
    assert.equal(selected.to.getMonth(), 0);
    assert.equal(selected.to.getDate(), duration === 7 ? 3 : 11);
  }
});

test("remote calendar blocks starts whose automatic end would overlap another request", () => {
  renderToStaticMarkup(React.createElement(Calendar, {
    fixedDays: 7, value: {}, onChange: () => {},
    blockedRanges: [{ from: new Date(2027, 0, 4), to: new Date(2027, 0, 4), status: "aprobado" }],
  }));
  const disabled = calendarProps.disabled[0];
  assert.equal(disabled(new Date(2026, 11, 28)), false);
  assert.equal(disabled(new Date(2026, 11, 29)), true);
});

test("ordinary calendar keeps manual range selection", () => {
  let selected;
  renderToStaticMarkup(React.createElement(Calendar, { value: {}, onChange: (next) => { selected = next; } }));
  const range = { from: new Date(2027, 0, 2), to: new Date(2027, 0, 5) };
  calendarProps.onSelect(range, range.to);
  assert.deepEqual(selected, range);
});
