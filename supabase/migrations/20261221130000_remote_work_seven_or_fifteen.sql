-- Remote work requests and reschedules allow exactly 7 or 15 calendar days.
begin;

create or replace function public.validate_remote_work_request()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.type::text not in ('trabajo_remoto','home_office') then return new; end if;
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));
  if new.type::text = 'trabajo_remoto' and new.status in ('pendiente','aprobado') then
    if new.date_from is null or new.date_to is null or new.date_to-new.date_from+1 not in (7,15) then
      raise exception 'Trabajo Remoto requiere 7 o 15 días de corrido';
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

create or replace function public.validate_remote_work_reschedule()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists(select 1 from public.absences where id=new.absence_id and type::text='trabajo_remoto')
    and new.date_to-new.date_from+1 not in (7,15) then
    raise exception 'Trabajo Remoto requiere 7 o 15 días de corrido';
  end if;
  return new;
end $$;

commit;
