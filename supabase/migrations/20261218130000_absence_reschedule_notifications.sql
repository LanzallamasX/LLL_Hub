-- A reschedule is a new owner decision, even when the requester is also an owner.
begin;

alter table public.absence_reschedules
  add column if not exists notification_id uuid references public.notifications(id) on delete set null;
alter table public.absence_messages
  add column if not exists system_event text;

-- System request messages have their own notification and email below.
drop trigger if exists trg_notify_absence_message_created on public.absence_messages;
create trigger trg_notify_absence_message_created after insert on public.absence_messages
for each row when (new.system_event is null)
execute function public.notify_absence_message_created();

create or replace function public.enqueue_absence_reschedule_notification(p_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  r public.absence_reschedules;
  a public.absences;
  n_id uuid;
  selected_count integer;
  employee_html text;
begin
  select * into r from public.absence_reschedules where id = p_id for update;
  if not found or r.status <> 'pendiente' then return null; end if;
  if r.notification_id is not null then return r.notification_id; end if;
  select * into a from public.absences where id = r.absence_id;
  if not found then return null; end if;

  select count(*) into selected_count from public.profiles p
  where p.active = true and p.role = 'owner'
    and p.id = any(coalesce(a.notify_owner_ids, array[]::uuid[]));

  -- Reuse the supported new-request type: inbox links open the owner requests page.
  insert into public.notifications(type, title, body, actor_id, entity_type, entity_id)
  values('absence_created', 'Reprogramación pendiente',
    a.user_name || ' solicita cambiar ' || r.original_from || ' → ' || r.original_to ||
      ' por ' || r.date_from || ' → ' || r.date_to,
    r.requested_by, 'absence', a.id)
  returning id into n_id;

  insert into public.notification_recipients(notification_id, user_id)
  select n_id, p.id from public.profiles p
  where p.active = true and p.role = 'owner'
    and (selected_count = 0 or p.id = any(coalesce(a.notify_owner_ids, array[]::uuid[])));

  employee_html := replace(replace(replace(coalesce(a.user_name, 'Colaborador'), '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
  insert into public.email_outbox(user_id, notification_id, to_email, subject, html)
  select p.id, n_id, p.email, 'LLL Hub - Reprogramación pendiente',
    '<html><body style="font-family:Arial,sans-serif">' ||
    '<h2>Reprogramación pendiente</h2><p>' || employee_html || ' solicita cambiar las fechas de una ausencia aprobada.</p>' ||
    '<p>Fechas aprobadas: ' || r.original_from || ' → ' || r.original_to || '</p>' ||
    '<p>Fechas propuestas: ' || r.date_from || ' → ' || r.date_to || '</p>' ||
    '<p>Las fechas originales siguen vigentes hasta aprobar el cambio.</p>' ||
    '<a href="https://lll-hub.vercel.app/owner/requests?focus=' || a.id || '">Revisar reprogramación</a></body></html>'
  from public.notification_recipients recipient join public.profiles p on p.id = recipient.user_id
  where recipient.notification_id = n_id and coalesce(p.email, '') <> '';

  update public.absence_reschedules set notification_id = n_id where id = r.id;
  return n_id;
end;
$$;
revoke all on function public.enqueue_absence_reschedule_notification(uuid) from public;

create or replace function public.notify_absence_reschedule_requested()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.enqueue_absence_reschedule_notification(new.id);
  return new;
end;
$$;
revoke all on function public.notify_absence_reschedule_requested() from public;
drop trigger if exists notify_absence_reschedule_requested on public.absence_reschedules;
create trigger notify_absence_reschedule_requested after insert on public.absence_reschedules
for each row execute function public.notify_absence_reschedule_requested();

create or replace function public.request_absence_reschedule(p_absence_id uuid, p_from date, p_to date, p_reason text)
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
  insert into public.absence_messages(absence_id, author_id, body, system_event)
  values(a.id, auth.uid(), format('Reprogramación solicitada: %s → %s. Motivo: %s', p_from, p_to, left(btrim(p_reason), 1800)), 'absence_reschedule_requested');
  select * into r from public.absence_reschedules where id = r.id;
  return r;
end;
$$;

-- Repair earlier pending proposals once; repeated execution does not duplicate alerts.
do $$
declare proposal record;
begin
  for proposal in select id from public.absence_reschedules where status = 'pendiente' and notification_id is null loop
    perform public.enqueue_absence_reschedule_notification(proposal.id);
  end loop;
end;
$$;
commit;
