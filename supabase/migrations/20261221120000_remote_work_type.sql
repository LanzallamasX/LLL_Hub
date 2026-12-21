-- The original installation can use either text or an enum for absence types.
-- Commit enum changes before using the new value in the following migration.
do $$
declare type_schema text; type_name text;
begin
  select n.nspname, t.typname into type_schema, type_name
  from pg_attribute a join pg_type t on t.oid = a.atttypid
  join pg_namespace n on n.oid = t.typnamespace
  where a.attrelid = 'public.absences'::regclass and a.attname = 'type' and t.typtype = 'e';
  if type_name is not null then
    execute format('alter type %I.%I add value if not exists %L', type_schema, type_name, 'trabajo_remoto');
  end if;
end $$;
