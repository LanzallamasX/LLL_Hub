-- Date changes are proposals: the approved absence remains effective until acceptance.
begin;
create table public.absence_reschedules (
  id uuid primary key default gen_random_uuid(),
  absence_id uuid not null references public.absences(id) on delete cascade,
  requested_by uuid not null references public.profiles(id),
  original_from date not null,
  original_to date not null,
  date_from date not null,
  date_to date not null check (date_to >= date_from),
  reason text not null check (length(btrim(reason)) between 1 and 2000),
  status text not null default 'pendiente' check (status in ('pendiente','aprobado','rechazado')),
  decision_reason text,
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index absence_reschedules_one_pending on public.absence_reschedules(absence_id)
  where status = 'pendiente';
alter table public.absence_reschedules enable row level security;
grant select on public.absence_reschedules to authenticated;
create policy reschedule_participants on public.absence_reschedules for select to authenticated
using (public.is_owner() or exists (
  select 1 from public.absences a where a.id = absence_id and a.user_id = auth.uid()
));

-- This first version changes dates only, preserving the approved number of days/hours.
create function public.reschedule_day_count(p_type text, p_from date, p_to date)
returns integer language sql immutable set search_path = public as $$
  select case when p_type = 'home_office' then
    (select count(*)::integer from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
      where extract(isodow from d) < 6)
  else p_to - p_from + 1 end;
$$;

create function public.request_absence_reschedule(p_absence_id uuid, p_from date, p_to date, p_reason text)
returns public.absence_reschedules language plpgsql security definer set search_path = public as $$
declare a public.absences; r public.absence_reschedules;
begin
  if auth.uid() is null or not exists(select 1 from public.profiles where id = auth.uid() and active = true) then
    raise exception 'No autorizado';
  end if;
  select * into a from public.absences where id = p_absence_id for update;
  if not found or (a.user_id <> auth.uid() and not public.is_owner()) then raise exception 'No autorizado'; end if;
  if a.status <> 'aprobado' then raise exception 'Solo se pueden reprogramar solicitudes aprobadas'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_reason is null or length(btrim(p_reason)) not between 1 and 2000 then
    raise exception 'Completá fechas válidas y un motivo de hasta 2000 caracteres';
  end if;
  if p_from = a.date_from and p_to = a.date_to then raise exception 'Elegí fechas diferentes'; end if;
  if public.reschedule_day_count(a.type::text, p_from, p_to) <> public.reschedule_day_count(a.type::text, a.date_from, a.date_to) then
    raise exception 'La reprogramación debe conservar la cantidad de días aprobados';
  end if;
  if exists(select 1 from public.absences b where b.user_id = a.user_id and b.id <> a.id
    and b.status in ('pendiente','aprobado') and b.date_from <= p_to and b.date_to >= p_from) then
    raise exception 'Las fechas coinciden con otra solicitud de esta persona';
  end if;
  if exists(select 1 from public.absence_blocked_periods b where b.active and a.type = any(b.absence_types)
    and b.date_from <= p_to and b.date_to >= p_from) then raise exception 'Las fechas pertenecen a un período bloqueado'; end if;
  insert into public.absence_reschedules(absence_id, requested_by, original_from, original_to, date_from, date_to, reason)
  values(a.id, auth.uid(), a.date_from, a.date_to, p_from, p_to, btrim(p_reason)) returning * into r;
  insert into public.absence_messages(absence_id, author_id, body)
  values(a.id, auth.uid(), format('Reprogramación solicitada: %s → %s. Motivo: %s', p_from, p_to, left(btrim(p_reason), 1800)));
  return r;
end;
$$;

create function public.decide_absence_reschedule(p_id uuid, p_status text, p_reason text default null)
returns public.absences language plpgsql security definer set search_path = public as $$
declare a public.absences; r public.absence_reschedules;
begin
  if auth.uid() is null or not public.is_owner() or not exists(select 1 from public.profiles where id = auth.uid() and active = true) then
    raise exception 'No autorizado';
  end if;
  -- Always lock the absence before the proposal, matching the request path.
  select * into a from public.absences where id = (select absence_id from public.absence_reschedules where id = p_id) for update;
  select * into r from public.absence_reschedules where id = p_id for update;
  if not found or r.status <> 'pendiente' then raise exception 'La reprogramación ya fue resuelta o no existe'; end if;
  if p_status is null or p_status not in ('aprobado','rechazado') then raise exception 'Estado inválido'; end if;
  if p_status = 'rechazado' and (p_reason is null or length(btrim(p_reason)) not between 1 and 2000) then raise exception 'Indicá el motivo del rechazo (hasta 2000 caracteres)'; end if;
  if p_status = 'aprobado' and (a.status <> 'aprobado' or a.date_from <> r.original_from or a.date_to <> r.original_to) then
    raise exception 'La solicitud original cambió. Revisá sus fechas y estado';
  end if;
  if p_status = 'aprobado' then
    perform pg_advisory_xact_lock(hashtext(a.user_id::text));
    if public.reschedule_day_count(a.type::text, r.date_from, r.date_to) <> public.reschedule_day_count(a.type::text, a.date_from, a.date_to) then
      raise exception 'La reprogramación debe conservar la cantidad de días aprobados';
    end if;
    if exists(select 1 from public.absences b where b.user_id = a.user_id and b.id <> a.id
      and b.status in ('pendiente','aprobado') and b.date_from <= r.date_to and b.date_to >= r.date_from) then
      raise exception 'Las fechas coinciden con otra solicitud de esta persona';
    end if;
    update public.absences set date_from = r.date_from, date_to = r.date_to where id = a.id returning * into a;
  end if;
  update public.absence_reschedules set status = p_status, decision_reason = nullif(btrim(p_reason), ''),
    decided_by = auth.uid(), decided_at = now() where id = r.id;
  insert into public.absence_messages(absence_id, author_id, body)
  values(a.id, auth.uid(), format('Reprogramación: %s. Fechas propuestas: %s → %s. %s', p_status, r.date_from, r.date_to, left(coalesce(p_reason,''), 1800)));
  return a;
end;
$$;
revoke all on function public.request_absence_reschedule(uuid,date,date,text) from public;
revoke all on function public.decide_absence_reschedule(uuid,text,text) from public;
revoke all on function public.reschedule_day_count(text,date,date) from public;
grant execute on function public.request_absence_reschedule(uuid,date,date,text) to authenticated;
grant execute on function public.decide_absence_reschedule(uuid,text,text) to authenticated;

-- Require a rejection reason even for callers outside the current UI; keep it in the conversation.
alter table public.absences add column rejection_reason text;
create function public.require_absence_rejection_reason()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'rechazado' and old.status is distinct from new.status then
    if new.rejection_reason is null or length(btrim(new.rejection_reason)) not between 1 and 2000 then
      raise exception 'Indicá el motivo del rechazo (hasta 2000 caracteres)';
    end if;
  elsif new.status <> 'rechazado' then new.rejection_reason := null;
  end if;
  return new;
end;
$$;
create trigger require_absence_rejection_reason before update on public.absences
for each row execute function public.require_absence_rejection_reason();
commit;
