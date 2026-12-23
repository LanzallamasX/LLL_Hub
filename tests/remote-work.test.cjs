/* eslint-disable @typescript-eslint/no-require-imports -- Exercise TS helpers and real PostgreSQL rules. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const { PGlite } = require("@electric-sql/pglite");
function load(file) {
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", code)((id) => id.startsWith("@/") ? load(id.slice(2) + ".ts") : require(id), mod, mod.exports);
  return mod.exports;
}
const remote = load("lib/absences/remoteWork.ts");
const { computeUsageByBalanceKey } = load("lib/balances/usage.ts");
const { computeBalanceStatsByKey, buildHistoryRows } = load("lib/balances/stats.ts");
const absence = { id: "remote", userId: "me", userName: "Ana", type: "trabajo_remoto", status: "pendiente", from: "2027-01-04", to: "2027-01-10" };

test("remote end dates include the starting day across months, years and daylight saving", () => {
  for (const from of ["2026-12-28", "2027-01-28", "2028-02-25", "2027-03-10", "2027-11-01"]) {
    for (const duration of [7, 15]) assert.equal(remote.remoteWorkDays(from, remote.remoteWorkEnd(from, duration)), duration);
  }
  assert.equal(remote.remoteWorkEnd("2026-12-28", 7), "2027-01-03");
  assert.equal(remote.remoteWorkEnd("2026-12-28", 15), "2027-01-11");
});

test("balance history dates match the charged period and pending reschedules do not add consumption", () => {
  const original = { ...absence, type: "vacaciones", status: "aprobado", from: "2026-12-30", to: "2027-01-03" };
  const pending = { ...original, reschedules: [{ status: "pendiente", date_from: "2027-02-01", date_to: "2027-02-07" }] };
  const rows = buildHistoryRows([pending], 2027);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].dateFrom, "2027-01-01");
  assert.equal(rows[0].dateTo, "2027-01-03");
  assert.equal(rows[0].amount, 1);
  assert.equal(rows[0].proposedFrom, "2027-02-01");
  assert.deepEqual(computeBalanceStatsByKey([pending], 2027), computeBalanceStatsByKey([original], 2027));
  const approved = { ...pending, from: "2027-02-01", to: "2027-02-07", reschedules: [{ ...pending.reschedules[0], status: "aprobado" }] };
  const updated = buildHistoryRows([approved], 2027);
  assert.equal(updated.length, 1);
  assert.equal(updated[0].dateFrom, "2027-02-01");
  assert.equal(updated[0].amount, 5);
  assert.equal(updated[0].proposedFrom, undefined);
});

test("seven calendar days consume seven remote days and two Home Office days", () => {
  assert.equal(remote.remoteWorkDays(absence.from, absence.to), 7);
  assert.deepEqual(remote.remoteOfficeDates(absence.from, absence.to), ["2027-01-05", "2027-01-07"]);
  for (const result of [computeUsageByBalanceKey([absence], 2027), computeBalanceStatsByKey([absence], 2027)]) {
    assert.equal(result.get("REMOTE_WORK_DAYS").reserved, 7);
    assert.equal(result.get("HOME_OFFICE_DAYS").reserved, 2);
  }
  const history = buildHistoryRows([absence], 2027);
  assert.equal(history.filter((r) => r.balanceKey === "HOME_OFFICE_DAYS").reduce((n,r) => n+r.amount,0), 2);
  assert.equal(new Set(history.map((r) => r.id)).size, history.length);
});

test("year and October cycle boundaries split each balance independently; rejection releases both", () => {
  const crossYear = { ...absence, from: "2026-12-28", to: "2027-01-03" };
  const usage = computeUsageByBalanceKey([crossYear], 2027, { asOfISO: "2027-01-01", homeOfficeCycleStartMonth: 10 });
  assert.equal(usage.get("REMOTE_WORK_DAYS").reserved, 3);
  assert.equal(usage.get("HOME_OFFICE_DAYS").reserved, 2);
  assert.equal(computeUsageByBalanceKey([{ ...absence, status: "rechazado" }], 2027).size, 0);
  const october = { ...absence, from: "2026-09-28", to: "2026-10-04" };
  const stats = computeBalanceStatsByKey([october], 2026, undefined, { asOfISO: "2026-10-01", homeOfficeCycleStartMonth: 10 });
  assert.equal(stats.get("REMOTE_WORK_DAYS").reserved, 7);
  assert.equal(stats.get("HOME_OFFICE_DAYS").reserved, 1);
});

test("database enforces durations, both quotas, approval, rescheduling and release", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create table absences(id uuid primary key default gen_random_uuid(),user_id uuid,
        type text check(type in ('home_office','vacaciones','licencia','cumple','enfermedad')),
        status text,date_from date,date_to date,subtype text,hours numeric);
      create table absence_reschedules(absence_id uuid,date_from date,date_to date);
      create table vacation_policy_settings(policy_mode text);
      insert into vacation_policy_settings values ('anniversary');
      create function reschedule_day_count(t text,f date,e date) returns integer language sql as $$
        select count(*)::integer from generate_series(f::timestamp,e::timestamp,interval '1 day') d where extract(isodow from d)<6
      $$;
    `);
    await db.exec(fs.readFileSync("supabase/migrations/20261221120000_remote_work_type.sql", "utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261221121000_remote_work_policy.sql", "utf8"));
    await db.exec(fs.readFileSync("supabase/migrations/20261221130000_remote_work_seven_or_fifteen.sql", "utf8"));
    const insert = (type, from, to, status = "pendiente") => db.query(`insert into absences(user_id,type,status,date_from,date_to)
      values ('00000000-0000-0000-0000-000000000001',$1,$2,$3,$4) returning id`, [type, status, from, to]);
    await assert.rejects(insert("trabajo_remoto", "2027-01-04", "2027-01-11"), /7 o 15/);
    await assert.rejects(insert("trabajo_remoto", "2027-01-04", "2027-01-17"), /7 o 15/);
    const first = (await insert("trabajo_remoto", "2027-01-04", "2027-01-10")).rows[0].id;
    await insert("trabajo_remoto", "2027-02-01", "2027-02-07");
    await assert.rejects(insert("trabajo_remoto", "2027-03-01", "2027-03-07"), /límite anual/);
    await db.query("update absences set status='aprobado' where id=$1", [first]);
    await db.query("select assert_rescheduled_absence_balance($1)", [first]);
    await assert.rejects(db.query("insert into absence_reschedules values($1,'2027-06-01','2027-06-08')", [first]), /7 o 15/);
    await assert.rejects(db.query("insert into absence_reschedules values($1,'2027-06-01','2027-06-14')", [first]), /7 o 15/);
    await db.query("insert into absence_reschedules values($1,'2027-06-01','2027-06-15')", [first]);
    await assert.rejects(db.query("update absences set date_to='2027-01-11' where id=$1", [first]), /7 o 15/);
    await db.exec("delete from absences");
    await insert("home_office", "2027-04-01", "2027-04-20"); // 14 weekdays
    await assert.rejects(insert("trabajo_remoto", "2027-05-03", "2027-05-09"), /Home Office/);
    await db.exec("update absences set status='rechazado'");
    const full = (await insert("trabajo_remoto", "2027-05-03", "2027-05-17")).rows[0].id;
    await db.query("update absences set date_from='2027-06-01',date_to='2027-06-15' where id=$1", [full]);
    await db.exec("delete from absences");
    await insert("trabajo_remoto", "2026-12-28", "2027-01-03");
    await insert("trabajo_remoto", "2027-02-01", "2027-02-07");
    await assert.rejects(insert("trabajo_remoto", "2027-03-01", "2027-03-07"), /límite anual/);
  } finally { await db.close(); }
});
