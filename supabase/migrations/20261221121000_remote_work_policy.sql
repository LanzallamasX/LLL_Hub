begin;

-- Extend single-column type checks while preserving every existing allowed type.
do $$
declare c record;
begin
  for c in select conname, pg_get_constraintdef(oid) as definition
    from pg_constraint where conrelid = 'public.absences'::regclass and contype = 'c'
      and conkey = array[(select attnum from pg_attribute where attrelid = 'public.absences'::regclass and attname = 'type')]::smallint[]
  loop
    execute format('alter table public.absences drop constraint %I', c.conname);
    execute format('alter table public.absences add constraint %I check ((%s) or type::text = %L)',
      c.conname, substring(c.definition from 8 for length(c.definition)-8), 'trabajo_remoto');
  end loop;
end $$;

create function public.remote_office_day_count(p_from date, p_to date)
returns integer language sql immutable set search_path = public as $$
  select count(*)::integer from generate_series(p_from::timestamp,p_to::timestamp,interval '1 day') d
  where extract(isodow from d) in (2,4);
$$;

create function public.validate_remote_work_request()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.type::text not in ('trabajo_remoto','home_office') then return new; end if;
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));
  if new.type::text = 'trabajo_remoto' and new.status in ('pendiente','aprobado') then
    if new.date_from is null or new.date_to is null or new.date_to-new.date_from+1 not in (7,14,15) then
      raise exception 'Trabajo Remoto requiere 7, 14 o 15 días de corrido';
    end if;
    if new.subtype is not null or coalesce(new.hours,0) <> 0 then
      raise exception 'Trabajo Remoto se solicita por días completos';
    end if;
    if exists(select 1 from public.absences b where b.user_id=new.user_id and b.id<>new.id
      and b.status in ('pendiente','aprobado') and b.date_from<=new.date_to and b.date_to>=new.date_from) then
      raise exception 'Las fechas coinciden con otra solicitud de esta persona';
    end if;
  end if;
  return new;
end $$;
create trigger validate_remote_work_request before insert or update on public.absences
for each row execute function public.validate_remote_work_request();

create function public.enforce_remote_work_balances()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  period_start date; period_end date; check_date date; consumed numeric; mode text;
begin
  if new.type::text not in ('trabajo_remoto','home_office') or new.status not in ('pendiente','aprobado') then return new; end if;
  select policy_mode into mode from public.vacation_policy_settings limit 1;
  -- Check each date so ranges crossing January or October validate both periods.
  for check_date in select generate_series(new.date_from::timestamp,new.date_to::timestamp,interval '1 day')::date loop
    if new.type::text = 'trabajo_remoto' then
      period_start := make_date(extract(year from check_date)::int,1,1);
      period_end := (period_start+interval '1 year'-interval '1 day')::date;
      select coalesce(sum(least(b.date_to,period_end)-greatest(b.date_from,period_start)+1),0) into consumed
      from public.absences b where b.user_id=new.user_id and b.type::text='trabajo_remoto'
        and b.status in ('pendiente','aprobado') and b.date_from<=period_end and b.date_to>=period_start;
      if consumed>15 then raise exception 'Saldo insuficiente de Trabajo Remoto: límite anual de 15 días'; end if;
    end if;
    period_start := make_date(extract(year from check_date)::int,1,1);
    if mode='october' then
      period_start := make_date(extract(year from check_date)::int-case when extract(month from check_date)<10 then 1 else 0 end,10,1);
    end if;
    period_end := (period_start+interval '1 year'-interval '1 day')::date;
    select coalesce(sum(case when b.type::text='trabajo_remoto' then
      public.remote_office_day_count(greatest(b.date_from,period_start),least(b.date_to,period_end))
      else public.reschedule_day_count('home_office',greatest(b.date_from,period_start),least(b.date_to,period_end)) end),0)
    into consumed from public.absences b where b.user_id=new.user_id and b.type::text in ('home_office','trabajo_remoto')
      and b.status in ('pendiente','aprobado') and b.date_from<=period_end and b.date_to>=period_start;
    if consumed>15 then raise exception 'Saldo insuficiente de Home Office para este período'; end if;
  end loop;
  return new;
end $$;
create trigger enforce_remote_work_balances after insert or update on public.absences
for each row execute function public.enforce_remote_work_balances();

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
    when birthday then 1 when a.type in ('home_office','trabajo_remoto') then 15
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
      when a.type = 'home_office' and b.type = 'trabajo_remoto' then public.remote_office_day_count(greatest(b.date_from,period_start),least(b.date_to,period_end))
      else public.reschedule_day_count(b.type::text, greatest(b.date_from,period_start),least(b.date_to,period_end)) end),0)
    into consumed from public.absences b
    where b.user_id=a.user_id and b.status in ('pendiente','aprobado')
      and b.date_from<=period_end and b.date_to>=period_start
      and (case when birthday then b.type='cumple' or (b.type='licencia' and b.subtype='CUMPLEANIOS_LIBRE')
        when a.type = 'home_office' then b.type in ('home_office','trabajo_remoto')
        else b.type=a.type and (a.type<>'licencia' or b.subtype=a.subtype) end);
    if consumed>allowance then raise exception 'Las nuevas fechas superan el límite disponible de esta política'; end if;
  end loop;
end;
$$;
revoke all on function public.assert_rescheduled_absence_balance(uuid) from public;


create function public.validate_remote_work_reschedule()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists(select 1 from public.absences where id=new.absence_id and type::text='trabajo_remoto')
    and new.date_to-new.date_from+1 not in (7,14,15) then
    raise exception 'Trabajo Remoto requiere 7, 14 o 15 días de corrido';
  end if;
  return new;
end $$;
create trigger validate_remote_work_reschedule before insert or update on public.absence_reschedules
for each row execute function public.validate_remote_work_reschedule();

commit;
