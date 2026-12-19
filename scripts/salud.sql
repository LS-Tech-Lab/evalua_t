-- Revisión de salud de la base (SOLO LECTURA). Pégala en el editor SQL de Supabase. Cada fila es una prueba: «ok» debe ser true.
-- No modifica nada y no muestra datos de estudiantes.
select 'Tablas públicas sin RLS' as prueba,
       coalesce(string_agg(c.relname, ', '), 'ninguna') as detalle,
       count(*) = 0 as ok
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
union all
select 'Permisos de anon sobre tablas', coalesce(string_agg(distinct table_name, ', '), 'ninguno'), count(*) = 0
  from information_schema.role_table_grants where table_schema = 'public' and grantee = 'anon'
union all
-- Las funciones de disparador (trigger) no son llamables como RPC; se listan aparte, no cuentan como fallo.
select 'Funciones que anon puede ejecutar (sin triggers)', coalesce(string_agg(p.proname, ', '), 'ninguna'), count(*) = 0
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') and p.prorettype <> 'trigger'::regtype
union all
select 'Buckets de Storage públicos', coalesce(string_agg(name, ', '), 'ninguno'), count(*) = 0
  from storage.buckets where public
union all
select 'Última migración aplicada', (select name || ' (' || version || ')' from supabase_migrations.schema_migrations order by version desc limit 1),
       (select count(*) from supabase_migrations.schema_migrations) >= 38
union all
select 'Tareas programadas activas (esperadas: 3)', coalesce(string_agg(jobname, ', ' order by jobid), 'ninguna'), count(*) = 3
  from cron.job where active
union all
select 'Tareas programadas con fallo en las últimas 48 h',
       coalesce(string_agg(j.jobname || ' ' || d.start_time::date, ', '), 'ninguna'), count(*) = 0
  from cron.job_run_details d join cron.job j on j.jobid = d.jobid
 where d.status = 'failed' and d.start_time > now() - interval '48 hours'
union all
select 'Auditoría: último evento', coalesce((select accion || ' ' || creado_en::date from public.registro_auditoria order by creado_en desc limit 1), 'sin eventos'), true;
