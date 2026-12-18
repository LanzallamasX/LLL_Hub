/* eslint-disable @typescript-eslint/no-require-imports -- Node's test runner exercises the actual SQL and TS helpers. */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const { PGlite } = require("@electric-sql/pglite");
function load(file, imports = {}) {
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", code)((id) => imports[id] ?? require(id), mod, mod.exports);
  return mod.exports;
}
const { needsOwnerReview, sortRequestsByActivity } = load("lib/absences/requestQueue.ts");
const sql = (file) => fs.readFileSync(`supabase/migrations/${file}.sql`, "utf8");
const ids = {
  owner: "00000000-0000-0000-0000-000000000001",
  selected: "00000000-0000-0000-0000-000000000002",
  inactive: "00000000-0000-0000-0000-000000000003",
  employee: "00000000-0000-0000-0000-000000000004",
  absence: "00000000-0000-0000-0000-000000000010",
};
let db;
before(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated; create role anon;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table public.profiles(id uuid primary key, full_name text, email text, role text, active boolean,
      vacation_allowance numeric default 30);
    create function public.is_owner() returns boolean language sql stable as
      $$ select exists(select 1 from public.profiles where id=auth.uid() and role='owner' and active) $$;
    create table public.absences(id uuid primary key, user_id uuid, user_name text, type text, status text,
      date_from date, date_to date, hours numeric, subtype text, created_at timestamptz default now(),
      decided_by uuid, decided_at timestamptz, google_event_id text);
    create table public.absence_messages(id uuid primary key default gen_random_uuid(), absence_id uuid,
      author_id uuid, body text, created_at timestamptz default now());
    create table public.absence_blocked_periods(id uuid primary key default gen_random_uuid(), active boolean,
      absence_types text[], date_from date, date_to date);
    create table public.notifications(id uuid primary key default gen_random_uuid(), type text, title text,
      body text, actor_id uuid, entity_type text, entity_id uuid, created_at timestamptz default now());
    create table public.notification_recipients(notification_id uuid references notifications(id) on delete cascade,
      user_id uuid, read_at timestamptz, primary key(notification_id,user_id));
    create table public.email_outbox(id uuid primary key default gen_random_uuid(), user_id uuid,
      notification_id uuid references notifications(id) on delete cascade, to_email text, subject text, html text);
    grant usage on schema public,auth to authenticated;
    grant select on absences,profiles to authenticated;
    alter table absences enable row level security;
    create policy absence_participants on absences for select to authenticated
      using(user_id=auth.uid() or public.is_owner());
    -- A configurable entitlement and real absence-derived reservations exercise the
    -- migration's balance contract without connecting tests to the shared database.
    create function public.get_vacation_balance_for_user_at(p_user_id uuid,p_at date)
    returns jsonb language sql as $$
      select jsonb_build_object('granted',p.vacation_allowance,'used',0,'reserved',
        coalesce((select sum(a.date_to-a.date_from+1) from absences a
          where a.user_id=p.id and a.type='vacaciones' and a.status in ('pendiente','aprobado')),0))
      from profiles p where p.id=p_user_id
    $$;
  `);
  await db.exec(sql("20260508123000_absence_notification_selected_owners"));
  await db.exec(sql("20260804120000_absence_message_email_notifications"));
  await db.exec(sql("20261218120000_absence_rescheduling"));
  await db.exec(sql("20261218130000_absence_reschedule_notifications"));
  await db.exec(sql("20261218140000_absence_reschedule_policy_balances"));
});
after(async () => { await db?.close(); });

async function fixture(actor = ids.owner, selected = [ids.selected]) {
  await db.exec("begin");
  await db.query(`select set_config('request.jwt.claim.sub',$1,true)`, [actor]);
  await db.query(`insert into profiles(id,full_name,email,role,active) values
    ($1,'Owner requester','requester@example.com','owner',true),
    ($2,'Selected owner','selected@example.com','owner',true),
    ($3,'Inactive owner','inactive@example.com','owner',false),
    ($4,'Employee','employee@example.com','user',true)`, Object.values(ids).slice(0, 4));
  await db.query(`insert into absences(id,user_id,user_name,type,status,date_from,date_to,created_at,notify_owner_ids)
    values($1,$2,'Test <employee>','vacaciones','aprobado','2027-01-05','2027-01-06','2025-01-01',$3::uuid[])`,
  [ids.absence, actor, selected]);
  await db.exec("delete from email_outbox; delete from notification_recipients; delete from notifications;");
}
async function request() {
  const { requestAbsenceReschedule } = load("lib/supabase/absences.ts", {
    "@/lib/supabase/client": { supabase: { rpc: async (name, params) => {
      assert.equal(name, "request_absence_reschedule");
      const result = await db.query("select * from request_absence_reschedule($1,$2::date,$3::date,$4)",
        [params.p_absence_id, params.p_from, params.p_to, params.p_reason]);
      const row = result.rows[0];
      const dateText = (value) => typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10);
      return { data: { ...row, date_from: dateText(row.date_from), date_to: dateText(row.date_to) }, error: null };
    } } },
    "@/lib/email/processPendingEmails": {},
  });
  return requestAbsenceReschedule({ id: ids.absence, status: "aprobado", from: "2027-01-05", to: "2027-01-06" },
    "2027-01-12", "2027-01-13", "Cambio de fechas");
}
async function count(table) { return Number((await db.query(`select count(*) as n from ${table}`)).rows[0].n); }

test("owner requesting their own reschedule creates an owner alert and targeted email atomically", async () => {
  try {
    await fixture();
    const proposal = await request();
    assert.equal(proposal.status, "pendiente");
    assert.ok(proposal.notification_id);
    const recipients = (await db.query("select user_id from notification_recipients")).rows;
    assert.deepEqual(recipients, [{ user_id: ids.selected }]);
    const notification = (await db.query("select * from notifications")).rows[0];
    assert.equal(notification.entity_id, ids.absence);
    assert.equal(notification.type, "absence_created");
    assert.equal(notification.title, "Reprogramación pendiente");
    const emails = (await db.query("select * from email_outbox")).rows;
    assert.equal(emails.length, 1, "system conversation entry must not send a duplicate generic email");
    assert.equal(emails[0].user_id, ids.selected);
    assert.match(emails[0].html, /Test &lt;employee&gt;/);
    assert.match(emails[0].html, /owner\/requests\?focus=/);
    const original = (await db.query("select status,date_from::text,date_to::text from absences")).rows[0];
    assert.deepEqual(original, { status: "aprobado", date_from: "2027-01-05", date_to: "2027-01-06" });
  } finally { await db.exec("rollback"); }
});

test("normal employee requests use the same selected-owner recipients without duplicate emails", async () => {
  try {
    await fixture(ids.employee);
    await request();
    assert.equal(await count("notifications"), 1);
    assert.equal(await count("email_outbox"), 1);
    assert.deepEqual((await db.query("select user_id from notification_recipients")).rows, [{ user_id: ids.selected }]);
  } finally { await db.exec("rollback"); }
});

test("invalid/inactive owner selection falls back to active owners, including an owner requester", async () => {
  try {
    await fixture(ids.owner, [ids.inactive]);
    await request();
    assert.deepEqual((await db.query("select user_id from notification_recipients order by user_id")).rows,
      [{ user_id: ids.owner }, { user_id: ids.selected }]);
    assert.equal(await count("email_outbox"), 2);
  } finally { await db.exec("rollback"); }
});

test("the selected owner can read the joined proposal and it reappears first in the pending queue", async () => {
  try {
    await fixture();
    await request();
    await db.query(`select set_config('request.jwt.claim.sub',$1,true)`, [ids.selected]);
    await db.exec("set local role authenticated");
    const rows = (await db.query(`select a.*,coalesce((select json_agg(r.*) from absence_reschedules r where r.absence_id=a.id),'[]') as reschedules from absences a`)).rows;
    assert.equal(rows[0].reschedules.length, 1);
    const { mapRowToAbsence } = load("lib/supabase/absences.ts", { "@/lib/supabase/client": {}, "@/lib/email/processPendingEmails": {} });
    const absence = mapRowToAbsence(rows[0]);
    assert.equal(absence.status, "aprobado");
    assert.equal(needsOwnerReview(absence), true);
    const newerOriginal = { ...absence, id: "newer-original", createdAt: "2026-12-01", status: "pendiente", reschedules: [] };
    assert.equal(sortRequestsByActivity([newerOriginal, absence])[0].id, absence.id);
  } finally { await db.exec("rollback"); }
});

test("retrying notification enqueue does not duplicate alerts or mail", async () => {
  try {
    await fixture();
    const proposal = await request();
    await db.query("select enqueue_absence_reschedule_notification($1)", [proposal.id]);
    assert.equal(await count("notifications"), 1);
    assert.equal(await count("email_outbox"), 1);
  } finally { await db.exec("rollback"); }
});

test("the migration recovers previously saved pending requests exactly once", async () => {
  try {
    await fixture();
    await db.exec("alter table absence_reschedules disable trigger notify_absence_reschedule_requested");
    await request();
    assert.equal(await count("notifications"), 0);
    await db.exec("alter table absence_reschedules enable trigger notify_absence_reschedule_requested");
    const migration = sql("20261218130000_absence_reschedule_notifications");
    const recovery = migration.slice(migration.lastIndexOf("do $$"), migration.lastIndexOf("commit;"));
    await db.exec(recovery);
    await db.exec(recovery);
    assert.equal(await count("notifications"), 1);
    assert.equal(await count("email_outbox"), 1);
  } finally { await db.exec("rollback"); }
});

test("another employee cannot read or decide someone else's proposal", async () => {
  try {
    await fixture();
    const proposal = await request();
    await db.query(`select set_config('request.jwt.claim.sub',$1,true)`, [ids.employee]);
    await db.exec("set local role authenticated");
    assert.equal(await count("absence_reschedules"), 0);
    await db.exec("savepoint unauthorized_decision");
    await assert.rejects(db.query("select decide_absence_reschedule($1,'aprobado',null)", [proposal.id]), /No autorizado/);
    await db.exec("rollback to savepoint unauthorized_decision");
  } finally { await db.exec("rollback"); }
});

test("request failures roll back proposals, messages and owner alerts together", async () => {
  try {
    await fixture();
    await db.exec(`create function public.test_reject_outbox() returns trigger language plpgsql as
      $$ begin raise exception 'test outbox failure'; end $$;
      create trigger test_reject_outbox before insert on email_outbox for each row execute function test_reject_outbox();
      savepoint request_attempt;`);
    await assert.rejects(request(), /test outbox failure/);
    await db.exec("rollback to savepoint request_attempt");
    assert.equal(await count("absence_reschedules"), 0);
    assert.equal(await count("notifications"), 0);
    assert.equal(await count("absence_messages"), 0);
  } finally { await db.exec("rollback"); }
});

test("approval/rejection resolve the queue without double-counting the approved absence", async () => {
  for (const decision of ["aprobado", "rechazado"]) {
    try {
      await fixture();
      const proposal = await request();
      await db.query(`select set_config('request.jwt.claim.sub',$1,true)`, [ids.selected]);
      await db.query("select * from decide_absence_reschedule($1,$2,'Motivo de decisión')", [proposal.id, decision]);
      const original = (await db.query("select status,date_from::text,date_to::text from absences")).rows[0];
      assert.equal(original.status, "aprobado");
      assert.equal(original.date_from, decision === "aprobado" ? "2027-01-12" : "2027-01-05");
      const proposals = (await db.query("select * from absence_reschedules")).rows;
      assert.equal(needsOwnerReview({ status: original.status, reschedules: proposals }), false);
      assert.equal(await count("absences"), 1);
    } finally { await db.exec("rollback"); }
  }
});

test("different durations are proposed in the original thread and approval recalculates consumption once", async () => {
  for (const [to,days] of [["2027-01-12",1],["2027-01-16",5]]) {
    try {
      await fixture(ids.employee);
      const proposal=(await db.query("select * from request_absence_reschedule($1,'2027-01-12',$2,'Cambio de duración')",[ids.absence,to])).rows[0];
      const balance=async()=> (await db.query("select get_vacation_balance_for_user_at($1,current_date) as b",[ids.employee])).rows[0].b;
      assert.equal((await balance()).reserved,2,"pending proposals do not change the current balance");
      assert.equal((await db.query("select absence_id from absence_messages")).rows[0].absence_id,ids.absence);
      await db.query("select set_config('request.jwt.claim.sub',$1,true)",[ids.selected]);
      await db.query("select decide_absence_reschedule($1,'aprobado',null)",[proposal.id]);
      assert.equal((await balance()).reserved,days);
      assert.equal(await count("absences"),1);
    } finally { await db.exec("rollback"); }
  }
});

test("rejecting a longer request preserves dates and consumption", async () => {
  try {
    await fixture();
    const proposal=(await db.query("select * from request_absence_reschedule($1,'2027-01-12','2027-01-20','Más días')",[ids.absence])).rows[0];
    await db.query("select decide_absence_reschedule($1,'rechazado','Sin cobertura')",[proposal.id]);
    assert.deepEqual((await db.query("select date_from::text,date_to::text from absences")).rows[0],{date_from:"2027-01-05",date_to:"2027-01-06"});
  } finally { await db.exec("rollback"); }
});

test("individual entitlement prevents overdraw and rolls approval back atomically", async () => {
  try {
    await fixture(ids.employee);
    await db.query("update profiles set vacation_allowance=3 where id=$1",[ids.employee]);
    const proposal=(await db.query("select * from request_absence_reschedule($1,'2027-01-12','2027-01-16','Más días')",[ids.absence])).rows[0];
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[ids.selected]);
    await db.exec("savepoint overdraw");
    await assert.rejects(db.query("select decide_absence_reschedule($1,'aprobado',null)",[proposal.id]),/saldo disponible/);
    await db.exec("rollback to savepoint overdraw");
    assert.equal((await db.query("select date_from::text from absences")).rows[0].date_from,"2027-01-05");
    assert.equal((await db.query("select status from absence_reschedules")).rows[0].status,"pendiente");
  } finally { await db.exec("rollback"); }
});

test("license limits are checked again at approval", async () => {
  try {
    await fixture();
    await db.exec("update absences set type='licencia',subtype='MUDANZA',date_to=date_from");
    const proposal=(await db.query("select * from request_absence_reschedule($1,'2027-01-12','2027-01-13','Mudanza')",[ids.absence])).rows[0];
    await db.exec("savepoint policy_limit");
    await assert.rejects(db.query("select decide_absence_reschedule($1,'aprobado',null)",[proposal.id]),/límite disponible/);
    await db.exec("rollback to savepoint policy_limit");
    assert.equal((await db.query("select date_from::text from absences")).rows[0].date_from,"2027-01-05");
  } finally { await db.exec("rollback"); }
});

test("refresh updates a visible owner queue on focus/change/poll and cleans up listeners", async () => {
  const originalWindow = global.window;
  const originalDocument = global.document;
  const win = new EventTarget();
  const doc = new EventTarget();
  doc.visibilityState = "visible";
  let tick, cleared = false, refreshes = 0;
  win.setInterval = (callback) => { tick = callback; return 1; };
  win.clearInterval = () => { cleared = true; };
  global.window = win; global.document = doc;
  try {
    const { watchAbsenceChanges } = load("lib/absences/refresh.ts");
    const cleanup = watchAbsenceChanges(async () => { refreshes += 1; });
    win.dispatchEvent(new Event("focus"));
    win.dispatchEvent(new Event("absences:changed"));
    tick();
    assert.equal(refreshes, 3);
    doc.visibilityState = "hidden"; tick();
    assert.equal(refreshes, 3);
    doc.visibilityState = "visible"; doc.dispatchEvent(new Event("visibilitychange"));
    assert.equal(refreshes, 4);
    cleanup();
    win.dispatchEvent(new Event("focus"));
    assert.equal(refreshes, 4);
    assert.equal(cleared, true);
  } finally { global.window = originalWindow; global.document = originalDocument; }
});
