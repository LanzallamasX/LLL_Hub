-- Replaced RPC bodies are appended below. Approval updates the original row once;
-- balances are derived from that row, so rejection never changes consumption.
begin;

create or replace function public.assert_rescheduled_absence_balance(p_absence_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  a public.absences;
  balance jsonb;
  mode text := 'anniversary';
  check_date date;
  period_start date;
  period_end date;
  allowance numeric;
  consumed numeric;
  hourly boolean := false;
  birthday boolean := false;
begin
  select * into strict a from public.absences where id = p_absence_id;
  if to_regclass('public.vacation_policy_settings') is not null then
    execute 'select policy_mode from public.vacation_policy_settings limit 1' into mode;
  end if;
  if a.type = 'vacaciones' then
    -- Use each person's configured entitlement, migration balance and reservations.
    for check_date in select distinct d from unnest(array[current_date, a.date_from, a.date_to]) d loop
      if mode = 'october' then
        execute 'select public.get_vacation_balance_october_preview_for_user_at($1,$2)'
          into balance using a.user_id, check_date;
      else
        -- Anniversary balances include all future reservations at today's entitlement.
        if check_date <> current_date then continue; end if;
        execute 'select public.get_vacation_balance_for_user_at($1,$2)'
          into balance using a.user_id, current_date;
      end if;
      if balance is null or not (balance ? 'granted' and balance ? 'used' and balance ? 'reserved') then
        raise exception 'No se pudo verificar el saldo de vacaciones';
      end if;
      if (balance->>'granted')::numeric - (balance->>'used')::numeric
        - (balance->>'reserved')::numeric - coalesce((balance->>'reserved_pending')::numeric, 0) < 0 then
        raise exception 'Las nuevas fechas superan el saldo disponible de vacaciones';
      end if;
    end loop;
    return;
  end if;
  if a.type = 'enfermedad' then return; end if;
  birthday := a.type = 'cumple' or (a.type = 'licencia' and a.subtype = 'CUMPLEANIOS_LIBRE');
  hourly := a.type = 'licencia' and a.subtype in ('TRAMITE_PERSONAL','TRATAMIENTO_SALUD_PROLONGADO','TURNO_MEDICO');
  allowance := case
    when birthday then 1 when a.type = 'home_office' then 15
    when a.type = 'licencia' then case a.subtype
      when 'ATENCION_GRUPO_FAMILIAR' then 20 when 'EXAMEN' then 10
      when 'FALLECIMIENTO_CONYUGE_HIJO_PADRES' then 3 when 'FALLECIMIENTO_HERMANO' then 1
      when 'PATERNIDAD' then 2 when 'MATERNIDAD' then 90 when 'MUDANZA' then 1
      when 'RAZONES_PARTICULARES_LCT' then 6 when 'TRAMITE_PERSONAL' then 12
      when 'TRATAMIENTO_SALUD_PROLONGADO' then 24 when 'TURNO_MEDICO' then 6 end
    end;
  if allowance is null then raise exception 'No se pudo verificar la política de esta solicitud'; end if;
  for check_date in select generate_series(a.date_from::timestamp,a.date_to::timestamp,interval '1 year')::date
    union select a.date_to loop
    period_start := make_date(extract(year from check_date)::int,1,1);
    if a.type = 'home_office' and mode = 'october' then
      period_start := make_date(extract(year from check_date)::int - case when extract(month from check_date)<10 then 1 else 0 end,10,1);
    end if;
    period_end := (period_start + interval '1 year' - interval '1 day')::date;
    select coalesce(sum(case
      when hourly then case when b.date_from between period_start and period_end then coalesce(b.hours,0) else 0 end
      else public.reschedule_day_count(b.type::text, greatest(b.date_from,period_start),least(b.date_to,period_end)) end),0)
    into consumed from public.absences b
    where b.user_id=a.user_id and b.status in ('pendiente','aprobado')
      and b.date_from<=period_end and b.date_to>=period_start
      and (case when birthday then b.type='cumple' or (b.type='licencia' and b.subtype='CUMPLEANIOS_LIBRE')
        else b.type=a.type and (a.type<>'licencia' or b.subtype=a.subtype) end);
    if consumed>allowance then raise exception 'Las nuevas fechas superan el límite disponible de esta política'; end if;
  end loop;
end;
$$;
revoke all on function public.assert_rescheduled_absence_balance(uuid) from public;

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
  if coalesce(a.hours,0)>0 and p_from<>p_to then raise exception 'Las solicitudes por horas deben corresponder a un solo d?a'; end if;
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


create or replace function public.decide_absence_reschedule(p_id uuid, p_status text, p_reason text default null)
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
    if exists(select 1 from public.absences b where b.user_id = a.user_id and b.id <> a.id
      and b.status in ('pendiente','aprobado') and b.date_from <= r.date_to and b.date_to >= r.date_from) then
      raise exception 'Las fechas coinciden con otra solicitud de esta persona';
    end if;
    if coalesce(a.hours,0)>0 and r.date_from<>r.date_to then raise exception 'Las solicitudes por horas deben corresponder a un solo d?a'; end if;
    if exists(select 1 from public.absence_blocked_periods b where b.active and a.type=any(b.absence_types) and b.date_from<=r.date_to and b.date_to>=r.date_from) then raise exception 'Las fechas pertenecen a un per?odo bloqueado'; end if;
    update public.absences set date_from = r.date_from, date_to = r.date_to where id = a.id returning * into a;
    perform public.assert_rescheduled_absence_balance(a.id);
  end if;
  update public.absence_reschedules set status = p_status, decision_reason = nullif(btrim(p_reason), ''),
    decided_by = auth.uid(), decided_at = now() where id = r.id;
  insert into public.absence_messages(absence_id, author_id, body)
  values(a.id, auth.uid(), format('Reprogramación: %s. Fechas propuestas: %s → %s. %s', p_status, r.date_from, r.date_to, left(coalesce(p_reason,''), 1800)));
  return a;
end;
$$;

commit;
