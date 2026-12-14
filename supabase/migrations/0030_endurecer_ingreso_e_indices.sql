-- 0030 · Endurecer el ingreso, índices de claves foráneas y políticas RLS más rápidas
--  1) El bloqueo GENERAL del estudiante (25 fallos desde cualquier red) ya no le impide entrar desde una red
--     donde ya ingresó bien en los últimos 30 días. Así, alguien que adivine su cédula desde otro lugar
--     no puede dejarlo fuera de su casa o de su universidad. El bloqueo por red (5 fallos, 15 min) sigue igual.
--  2) Índice por fecha en intento_ingreso (para el tope global de intentos por minuto y para la limpieza).
--  3) Índice para cada clave foránea de `public` que no lo tenga (aviso 0001 del linter de Supabase).
--  4) Las dos políticas del docente evalúan auth.uid() una sola vez por consulta (aviso 0003 del linter).
begin;

-- ---------------------------------------------------------------- 1) bloqueo general menos abusable
create or replace function public.ingreso_bloqueado(p_estudiante uuid, p_ip text) returns boolean
language sql stable security definer set search_path = public as $$
  select
    (
      coalesce((select e.bloqueado_hasta > now() from public.estudiante e where e.id = p_estudiante), false)
      -- Excepción: una red desde la que este estudiante ya entró bien en los últimos 30 días.
      and not exists (
        select 1
          from public.sesion_estudiante s
          join public.membresia m on m.id = s.membresia_id and m.universidad_id = s.universidad_id
         where m.estudiante_id = p_estudiante
           and s.ip = coalesce(nullif(p_ip, ''), 'desconocida')
           and s.creada_en > now() - interval '30 days'
      )
    )
    or exists (select 1 from public.ingreso_fallo f
                where f.estudiante_id = p_estudiante and f.ip = coalesce(nullif(p_ip, ''), 'desconocida')
                  and f.bloqueado_hasta > now());
$$;

revoke all on function public.ingreso_bloqueado(uuid, text) from public, anon, authenticated;
grant execute on function public.ingreso_bloqueado(uuid, text) to service_role;

-- ---------------------------------------------------------------- 2) índice por fecha
create index if not exists intento_ingreso_creado_en_idx on public.intento_ingreso (creado_en);

-- ---------------------------------------------------------------- 3) índices de claves foráneas
do $$
declare
  r record;
  cols text;
begin
  for r in
    select c.conrelid, c.conname, c.conkey, cl.relname
      from pg_constraint c
      join pg_class cl on cl.oid = c.conrelid
      join pg_namespace ns on ns.oid = cl.relnamespace
     where c.contype = 'f'
       and ns.nspname = 'public'
       and not exists (
         select 1 from pg_index i
          where i.indrelid = c.conrelid
            and i.indisvalid
            and i.indpred is null
            and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] = c.conkey
       )
     order by cl.relname, c.conname
  loop
    select string_agg(quote_ident(a.attname), ', ' order by k.ord) into cols
      from unnest(r.conkey) with ordinality as k(attnum, ord)
      join pg_attribute a on a.attrelid = r.conrelid and a.attnum = k.attnum;
    execute format('create index if not exists %I on public.%I (%s)', left('ix_' || r.relname || '_' || r.conname, 63), r.relname, cols);
  end loop;
end $$;

-- ---------------------------------------------------------------- 4) políticas del docente
drop policy if exists docente_propio on public.docente;
create policy docente_propio on public.docente for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists docente_univ_propio on public.docente_universidad;
create policy docente_univ_propio on public.docente_universidad for select to authenticated
  using (docente_id = (select auth.uid()));

commit;
