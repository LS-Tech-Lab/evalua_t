-- 0021 · Elegir qué estudiantes presentan cada evaluación o taller.
-- · `evaluacion.solo_elegidos` (falso por defecto): si es falso, todo sigue como hasta hoy (la presentan todos
--   los matriculados del curso). Si es verdadero, solo la presentan los estudiantes activados.
-- · `evaluacion_habilitado`: un registro por estudiante y evaluación, activado o desactivado. Nada se borra:
--   desactivar es poner `habilitado = false`, así queda el historial.
-- · El estudiante nunca toca esta tabla: las funciones del servidor deciden. El docente (aal2) la lee con RLS y
--   la cambia solo con `fijar_habilitados` (vía la función de borde `admin-evaluaciones`), que deja auditoría.
-- · Quien ya empezó o entregó conserva su intento y su nota aunque se le desactive (aparece en reportes).

-- ---------------------------------------------------------------------
-- Tabla y columna
-- ---------------------------------------------------------------------
alter table public.evaluacion add column solo_elegidos boolean not null default false;

create table public.evaluacion_habilitado (
  universidad_id uuid not null,
  evaluacion_id  uuid not null,
  membresia_id   uuid not null,
  habilitado     boolean not null default true,
  actualizado_en timestamptz not null default now(),
  primary key (evaluacion_id, membresia_id),
  foreign key (evaluacion_id, universidad_id) references public.evaluacion (id, universidad_id) on delete cascade,
  foreign key (membresia_id, universidad_id)  references public.membresia (id, universidad_id)
);
create index on public.evaluacion_habilitado (universidad_id, membresia_id);

alter table public.evaluacion_habilitado enable row level security;
grant select on public.evaluacion_habilitado to authenticated;
grant all on public.evaluacion_habilitado to service_role;
create policy evaluacion_habilitado_docente on public.evaluacion_habilitado for select to authenticated
  using (universidad_id in (select public.mis_universidades()));

-- ---------------------------------------------------------------------
-- Funciones de apoyo (solo service_role)
-- ---------------------------------------------------------------------

-- ¿Puede este estudiante ver y presentar esta evaluación? (la matrícula se comprueba aparte, como siempre)
create function public.puede_presentar(p_evaluacion uuid, p_universidad uuid, p_membresia uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.evaluacion e
    where e.id = p_evaluacion and e.universidad_id = p_universidad
      and (not e.solo_elegidos
           or exists (select 1 from public.evaluacion_habilitado h
                       where h.evaluacion_id = e.id and h.universidad_id = e.universidad_id
                         and h.membresia_id = p_membresia and h.habilitado)));
$$;

-- ¿Entra en la lista de esta evaluación (reportes, panel, notas)? Quien puede presentarla, y también quien ya
-- tiene intento o entrega: a esos nunca se les esconde una nota aunque después se les desactive.
create function public.participa_en_evaluacion(p_evaluacion uuid, p_universidad uuid, p_membresia uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select public.puede_presentar(p_evaluacion, p_universidad, p_membresia)
      or exists (select 1 from public.intento_examen i
                  where i.evaluacion_id = p_evaluacion and i.universidad_id = p_universidad and i.membresia_id = p_membresia)
      or exists (select 1 from public.entrega en
                  where en.evaluacion_id = p_evaluacion and en.universidad_id = p_universidad and en.membresia_id = p_membresia);
$$;

-- Avisa «Nueva evaluación / Nuevo taller» a quienes pueden presentarla y aún no tienen el aviso.
-- Lo usan el trigger al publicar y `fijar_habilitados` cuando se activan estudiantes después.
create function public.notificar_evaluacion(p_evaluacion uuid)
returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into public.notificacion (universidad_id, membresia_id, tipo, titulo, cuerpo, evaluacion_id)
  select e.universidad_id, m.membresia_id, 'evaluacion_nueva',
         case when e.tipo = 'taller' then 'Nuevo taller: ' else 'Nueva evaluación: ' end || left(e.titulo, 150),
         'Cierra el ' || to_char(e.cierra_en at time zone 'America/Caracas', 'DD/MM/YYYY HH24:MI'),
         e.id
    from public.evaluacion e
    join public.matricula m on m.curso_id = e.curso_id and m.universidad_id = e.universidad_id
    join public.membresia me on me.id = m.membresia_id and me.universidad_id = m.universidad_id
   where e.id = p_evaluacion and e.estado = 'publicada' and e.cierra_en is not null and e.cierra_en > now()
     and m.estado = 'activa' and me.estado = 'activa'
     and public.puede_presentar(e.id, e.universidad_id, m.membresia_id)
     and not exists (select 1 from public.notificacion x
                      where x.evaluacion_id = e.id and x.membresia_id = m.membresia_id and x.tipo = 'evaluacion_nueva');
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ---------------------------------------------------------------------
-- Funciones del docente (las llama `admin-evaluaciones` con service_role)
-- ---------------------------------------------------------------------

-- Estado actual: el interruptor y los matriculados del curso con su casilla.
create function public.listar_habilitados(p_universidad uuid, p_evaluacion uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e public.evaluacion;
begin
  select * into e from public.evaluacion
   where id = p_evaluacion and universidad_id = p_universidad and borrada_en is null;
  if not found then raise exception 'no_disponible'; end if;
  return jsonb_build_object(
    'solo_elegidos', e.solo_elegidos,
    'estudiantes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'membresia_id', me.id,
               'nombre', me.nombre,
               'habilitado', coalesce(h.habilitado, false),
               'con_actividad',
                 exists (select 1 from public.intento_examen i
                          where i.evaluacion_id = e.id and i.universidad_id = e.universidad_id
                            and i.membresia_id = me.id and i.estado <> 'anulado')
                 or exists (select 1 from public.entrega en
                             where en.evaluacion_id = e.id and en.universidad_id = e.universidad_id and en.membresia_id = me.id))
             order by me.nombre)
        from public.matricula m
        join public.membresia me on me.id = m.membresia_id and me.universidad_id = m.universidad_id
        left join public.evaluacion_habilitado h
               on h.evaluacion_id = e.id and h.universidad_id = e.universidad_id and h.membresia_id = me.id
       where m.curso_id = e.curso_id and m.universidad_id = e.universidad_id and m.estado = 'activa'), '[]'::jsonb));
end;
$$;

-- Guarda el interruptor y la lista de estudiantes activados (todo o nada). Deja auditoría y avisa a quienes
-- se activan si la evaluación ya está publicada.
create function public.fijar_habilitados(p_universidad uuid, p_evaluacion uuid, p_solo boolean, p_membresias uuid[], p_actor uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e public.evaluacion;
  ids uuid[] := coalesce(p_membresias, '{}'::uuid[]);
  invalidos integer;
  antes boolean;
  avisados integer := 0;
begin
  if p_solo is null or cardinality(ids) > 2000 then raise exception 'datos_invalidos'; end if;

  select * into e from public.evaluacion
   where id = p_evaluacion and universidad_id = p_universidad and borrada_en is null for update;
  if not found then raise exception 'no_disponible'; end if;
  antes := e.solo_elegidos;

  if p_solo then
    -- Cada estudiante elegido debe tener matrícula activa en el curso de esta evaluación.
    select count(*) into invalidos
      from (select distinct x from unnest(ids) x) u
     where not exists (select 1 from public.matricula m
                        where m.membresia_id = u.x and m.curso_id = e.curso_id
                          and m.universidad_id = e.universidad_id and m.estado = 'activa');
    if invalidos > 0 then raise exception 'estudiante_invalido'; end if;

    insert into public.evaluacion_habilitado (universidad_id, evaluacion_id, membresia_id, habilitado)
    select e.universidad_id, e.id, u.x, true from (select distinct x from unnest(ids) x) u
    on conflict (evaluacion_id, membresia_id) do update set habilitado = true, actualizado_en = now()
      where not public.evaluacion_habilitado.habilitado;

    update public.evaluacion_habilitado h set habilitado = false, actualizado_en = now()
     where h.evaluacion_id = e.id and h.universidad_id = e.universidad_id and h.habilitado
       and not (h.membresia_id = any (ids));
  end if;

  if antes is distinct from p_solo then
    update public.evaluacion set solo_elegidos = p_solo where id = e.id and universidad_id = e.universidad_id;
  end if;

  if e.estado = 'publicada' then avisados := public.notificar_evaluacion(e.id); end if;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_actor, 'fijar_habilitados', 'evaluacion', e.id,
          jsonb_build_object('solo_elegidos_antes', antes, 'solo_elegidos', p_solo,
                             'habilitados', case when p_solo then (select coalesce(jsonb_agg(distinct x), '[]'::jsonb) from unnest(ids) x) else null end,
                             'avisados', avisados));

  return jsonb_build_object('solo_elegidos', p_solo,
    'habilitados', (select count(*) from public.evaluacion_habilitado h
                     where h.evaluacion_id = e.id and h.universidad_id = e.universidad_id and h.habilitado),
    'avisados', avisados);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'puede_presentar(uuid, uuid, uuid)',
    'participa_en_evaluacion(uuid, uuid, uuid)',
    'notificar_evaluacion(uuid)',
    'listar_habilitados(uuid, uuid)',
    'fijar_habilitados(uuid, uuid, boolean, uuid[], uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- El aviso al publicar ahora respeta la lista (solo avisa a quienes pueden presentarla).
create or replace function public.notificar_evaluacion_nueva() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.notificar_evaluacion(new.id);
  return null;
end;
$$;

-- ---------------------------------------------------------------------
-- Funciones que ya existían: ahora respetan la lista
-- (CREATE OR REPLACE conserva los permisos que ya tenían)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.listar_evaluaciones_estudiante(p_membresia uuid, p_universidad uuid)
 RETURNS TABLE(evaluacion_id uuid, curso_codigo text, curso_nombre text, titulo text, abre_en timestamp with time zone, cierra_en timestamp with time zone, tiempo_limite_min integer, intentos integer, intentos_usados integer, intento_en_curso uuid, intento_vence timestamp with time zone, ventana text, ahora timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r record;
begin
  -- Cierra lo que se haya vencido de este estudiante.
  for r in select id from public.intento_examen
            where membresia_id = p_membresia and universidad_id = p_universidad
              and estado = 'en_curso' and vence_en + interval '15 seconds' < now() loop
    perform public.cerrar_intento(r.id);
  end loop;

  return query
  select e.id, c.codigo, c.nombre, e.titulo, e.abre_en, e.cierra_en, e.tiempo_limite_min, e.intentos,
         (select count(*)::int from public.intento_examen i where i.evaluacion_id = e.id and i.membresia_id = p_membresia and i.estado <> 'anulado'),
         (select i.id from public.intento_examen i where i.evaluacion_id = e.id and i.membresia_id = p_membresia and i.estado = 'en_curso'),
         (select i.vence_en from public.intento_examen i where i.evaluacion_id = e.id and i.membresia_id = p_membresia and i.estado = 'en_curso'),
         case when now() < e.abre_en then 'proxima' when now() > e.cierra_en then 'cerrada' else 'abierta' end,
         now()
    from public.matricula m
    join public.evaluacion e on e.curso_id = m.curso_id and e.universidad_id = m.universidad_id
    join public.curso c on c.id = e.curso_id and c.universidad_id = e.universidad_id
   where m.membresia_id = p_membresia and m.universidad_id = p_universidad and m.estado = 'activa'
     and e.tipo = 'examen' and e.estado = 'publicada'
     and public.puede_presentar(e.id, e.universidad_id, m.membresia_id)
   order by e.cierra_en, e.titulo;
end;
$function$;

CREATE OR REPLACE FUNCTION public.listar_talleres_estudiante(p_membresia uuid, p_universidad uuid)
 RETURNS TABLE(evaluacion_id uuid, curso_codigo text, curso_nombre text, titulo text, instrucciones text, abre_en timestamp with time zone, cierra_en timestamp with time zone, max_archivos integer, tam_max_mb integer, ventana text, ahora timestamp with time zone, calificada boolean, archivos jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select e.id, c.codigo, c.nombre, e.titulo, e.instrucciones, e.abre_en, x.cierre, e.max_archivos, e.tam_max_mb,
         case when now() < e.abre_en then 'proxima' when now() > x.cierre then 'cerrada' else 'abierta' end,
         now(),
         coalesce(x.nota is not null, false),
         coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'tam_bytes', a.tam_bytes, 'subido_en', a.subido_en) order by a.creado_en)
                     from public.entrega en
                     join public.entrega_archivo a on a.entrega_id = en.id and a.universidad_id = en.universidad_id and a.estado = 'subido'
                    where en.evaluacion_id = e.id and en.membresia_id = p_membresia), '[]'::jsonb)
    from public.matricula m
    join public.evaluacion e on e.curso_id = m.curso_id and e.universidad_id = m.universidad_id
    join public.curso c on c.id = e.curso_id and c.universidad_id = e.universidad_id
    left join public.entrega en2 on en2.evaluacion_id = e.id and en2.membresia_id = p_membresia and en2.universidad_id = e.universidad_id
    cross join lateral (select en2.nota as nota, greatest(e.cierra_en, coalesce(en2.reabierta_hasta, e.cierra_en)) as cierre) x
   where m.membresia_id = p_membresia and m.universidad_id = p_universidad and m.estado = 'activa'
     and e.tipo = 'taller' and e.estado = 'publicada'
     and public.puede_presentar(e.id, e.universidad_id, m.membresia_id)
   order by x.cierre, e.titulo;
$function$;

CREATE OR REPLACE FUNCTION public.iniciar_intento(p_membresia uuid, p_universidad uuid, p_evaluacion uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  e public.evaluacion;
  actual public.intento_examen;
  usados int;
  maxnum int;
  nuevo uuid;
  sem int;
begin
  perform pg_advisory_xact_lock(hashtext(p_membresia::text || p_evaluacion::text));

  select * into e from public.evaluacion
   where id = p_evaluacion and universidad_id = p_universidad and estado = 'publicada' and tipo = 'examen';
  if not found or not exists (
       select 1 from public.matricula
        where membresia_id = p_membresia and curso_id = e.curso_id and universidad_id = p_universidad and estado = 'activa')
     or not public.puede_presentar(e.id, p_universidad, p_membresia) then
    raise exception 'no_disponible';
  end if;

  select * into actual from public.intento_examen
   where evaluacion_id = e.id and membresia_id = p_membresia and estado = 'en_curso';
  if found then
    if actual.vence_en + interval '15 seconds' >= now() then
      return actual.id;
    end if;
    perform public.cerrar_intento(actual.id);
  end if;

  if now() < e.abre_en or now() > e.cierra_en then raise exception 'fuera_de_ventana'; end if;

  select count(*), coalesce(max(numero), 0) into usados, maxnum from public.intento_examen
   where evaluacion_id = e.id and membresia_id = p_membresia and estado <> 'anulado';
  select coalesce(max(numero), 0) into maxnum from public.intento_examen where evaluacion_id = e.id and membresia_id = p_membresia;
  if usados >= e.intentos then raise exception 'sin_intentos'; end if;

  insert into public.intento_examen (universidad_id, evaluacion_id, membresia_id, numero, vence_en)
  values (p_universidad, e.id, p_membresia, maxnum + 1,
          least(e.cierra_en, case when e.tiempo_limite_min is null then e.cierra_en
                                  else now() + make_interval(mins => e.tiempo_limite_min) end))
  returning id, semilla into nuevo, sem;

  if e.plantilla is not null then
    update public.intento_examen set variables = public.generar_variantes(e.id, sem) where id = nuevo;
  end if;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'estudiante', p_membresia, 'iniciar_intento', 'intento_examen', nuevo,
          jsonb_build_object('evaluacion_id', e.id, 'numero', maxnum + 1));
  return nuevo;
end;
$function$;

CREATE OR REPLACE FUNCTION public.preparar_archivo_entrega(p_membresia uuid, p_universidad uuid, p_evaluacion uuid, p_nombre text, p_tam bigint)
 RETURNS TABLE(archivo_id uuid, ruta text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  e public.evaluacion;
  ent public.entrega;
  ext text;
  usados int;
  nuevo uuid := gen_random_uuid();
  nombre_limpio text;
  reab timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('entrega' || p_membresia::text || p_evaluacion::text));

  select * into e from public.evaluacion
   where id = p_evaluacion and universidad_id = p_universidad and estado = 'publicada' and tipo = 'taller';
  if not found or not exists (
       select 1 from public.matricula
        where membresia_id = p_membresia and curso_id = e.curso_id and universidad_id = p_universidad and estado = 'activa')
     or not public.puede_presentar(e.id, p_universidad, p_membresia) then
    raise exception 'no_disponible';
  end if;
  select en.reabierta_hasta into reab from public.entrega en
   where en.evaluacion_id = p_evaluacion and en.membresia_id = p_membresia and en.universidad_id = p_universidad;
  if now() < e.abre_en or now() > greatest(e.cierra_en, coalesce(reab, e.cierra_en)) then raise exception 'fuera_de_ventana'; end if;

  nombre_limpio := left(btrim(regexp_replace(coalesce(p_nombre, ''), '^.*[\\/]', '')), 200);
  ext := public.extension_permitida(nombre_limpio);
  if nombre_limpio = '' or ext is null then raise exception 'tipo_no_permitido'; end if;
  if p_tam is null or p_tam <= 0 or p_tam > e.tam_max_mb::bigint * 1024 * 1024 then raise exception 'archivo_grande'; end if;

  insert into public.entrega (universidad_id, evaluacion_id, membresia_id)
  values (p_universidad, p_evaluacion, p_membresia)
  on conflict (evaluacion_id, membresia_id) do nothing;
  select * into ent from public.entrega where evaluacion_id = p_evaluacion and membresia_id = p_membresia;
  if ent.nota is not null then raise exception 'entrega_calificada'; end if;

  -- Reservas que nunca se completaron (más de una hora) se descartan
  delete from public.entrega_archivo
   where entrega_id = ent.id and universidad_id = p_universidad and estado = 'pendiente' and creado_en < now() - interval '1 hour';

  select count(*) into usados from public.entrega_archivo where entrega_id = ent.id and universidad_id = p_universidad;
  if usados >= e.max_archivos then raise exception 'demasiados_archivos'; end if;

  insert into public.entrega_archivo (id, universidad_id, entrega_id, ruta, nombre, tam_bytes)
  values (nuevo, p_universidad, ent.id,
          p_universidad || '/' || p_evaluacion || '/' || p_membresia || '/' || nuevo || '.' || ext,
          nombre_limpio, p_tam);
  return query select a.id, a.ruta from public.entrega_archivo a where a.id = nuevo;
end;
$function$;

CREATE OR REPLACE FUNCTION public.entregas_taller(p_evaluacion uuid)
 RETURNS TABLE(membresia_id uuid, nombre text, entrega_id uuid, nota numeric, comentario text, actualizada_en timestamp with time zone, archivos jsonb, reabierta_hasta timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  e public.evaluacion;
begin
  select * into e from public.evaluacion where id = p_evaluacion and tipo = 'taller';
  if not found or e.universidad_id not in (select public.mis_universidades()) then
    raise exception 'No autorizado';
  end if;
  return query
  select me.id, me.nombre, en.id, en.nota, en.comentario, en.actualizada_en,
         coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'tam_bytes', a.tam_bytes, 'subido_en', a.subido_en) order by a.creado_en)
                     from public.entrega_archivo a
                    where a.entrega_id = en.id and a.universidad_id = en.universidad_id and a.estado = 'subido'), '[]'::jsonb),
         en.reabierta_hasta
    from public.matricula m
    join public.membresia me on me.id = m.membresia_id and me.universidad_id = m.universidad_id
    left join public.entrega en on en.membresia_id = me.id and en.evaluacion_id = e.id and en.universidad_id = e.universidad_id
   where m.curso_id = e.curso_id and m.universidad_id = e.universidad_id and m.estado = 'activa'
     and public.participa_en_evaluacion(e.id, e.universidad_id, me.id)
   order by me.nombre;
end;
$function$;

CREATE OR REPLACE FUNCTION public.panel_en_vivo(p_universidad uuid, p_evaluacion uuid)
 RETURNS TABLE(membresia_id uuid, nombre text, estado text, intento_id uuid, numero integer, salidas integer, bloqueado boolean, pendiente_justificacion boolean, respondidas integer, total integer, iniciado_en timestamp with time zone, vence_en timestamp with time zone, enviado_en timestamp with time zone, nota numeric, ultima_actividad timestamp with time zone, anulados integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  e public.evaluacion;
  r record;
begin
  select * into e from public.evaluacion where id = p_evaluacion and universidad_id = p_universidad and tipo = 'examen';
  if not found then raise exception 'no_disponible'; end if;
  for r in select id from public.intento_examen where evaluacion_id = e.id and universidad_id = p_universidad
              and estado = 'en_curso' and vence_en + interval '15 seconds' < now() loop
    perform public.cerrar_intento(r.id);
  end loop;

  return query
  select me.id, me.nombre,
         case when x.id is null then 'sin_iniciar'
              when x.estado = 'enviado' then 'enviado'
              when x.bloqueado then 'bloqueado'
              when x.pendiente_justificacion then 'justificando'
              else 'en_curso' end,
         x.id, x.numero, coalesce(x.salidas, 0), coalesce(x.bloqueado, false), coalesce(x.pendiente_justificacion, false),
         case when x.id is null then 0 else (select count(*)::int from public.respuesta rs where rs.intento_id = x.id and rs.universidad_id = p_universidad and rs.valor <> '{}'::jsonb) end,
         case when x.id is null then 0 else (select count(*)::int from public.preguntas_intento(x.id)) end,
         x.iniciado_en, x.vence_en, x.enviado_en, x.nota, coalesce(x.ultima_actividad, x.enviado_en, x.iniciado_en),
         (select count(*)::int from public.intento_examen a where a.evaluacion_id = e.id and a.membresia_id = me.id and a.universidad_id = p_universidad and a.estado = 'anulado')
    from public.matricula m
    join public.membresia me on me.id = m.membresia_id and me.universidad_id = m.universidad_id
    left join lateral (
      select i.* from public.intento_examen i
       where i.evaluacion_id = e.id and i.membresia_id = me.id and i.universidad_id = p_universidad and i.estado <> 'anulado'
       order by i.numero desc limit 1) x on true
   where m.curso_id = e.curso_id and m.universidad_id = e.universidad_id and m.estado = 'activa'
     and public.participa_en_evaluacion(e.id, e.universidad_id, me.id)
   order by case when x.bloqueado and x.estado = 'en_curso' then 0 when x.pendiente_justificacion and x.estado = 'en_curso' then 1
                 when x.estado = 'en_curso' then 2 when x.id is null then 3 else 4 end, me.nombre;
end;
$function$;

CREATE OR REPLACE FUNCTION public.reporte_evaluacion(p_universidad uuid, p_evaluacion uuid)
 RETURNS TABLE(membresia_id uuid, nombre text, cedula_cifrada text, estado text, intentos integer, nota numeric, nota_maxima numeric, ultima_actividad timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  e public.evaluacion;
begin
  select * into e from public.evaluacion where id = p_evaluacion and universidad_id = p_universidad;
  if not found then raise exception 'no_disponible'; end if;

  if e.tipo = 'examen' then
    return query
    select me.id, me.nombre, es.cedula_cifrada,
           case when coalesce(x.en_curso, 0) > 0 then 'en_curso'
                when coalesce(x.enviados, 0) = 0 then 'no_presento'
                when coalesce(x.con_pendientes, 0) > 0 then 'por_calificar'
                else 'calificado' end,
           coalesce(x.total, 0)::int,
           case when coalesce(x.con_pendientes, 0) = 0 then x.mejor end,
           e.nota_maxima, x.ultima
      from public.matricula m
      join public.membresia me on me.id = m.membresia_id and me.universidad_id = m.universidad_id
      join public.estudiante es on es.id = me.estudiante_id
      left join lateral (
        select count(*) as total,
               count(*) filter (where i.estado = 'en_curso') as en_curso,
               count(*) filter (where i.estado = 'enviado') as enviados,
               count(*) filter (where i.estado = 'enviado' and i.pendientes > 0) as con_pendientes,
               max(i.nota) filter (where i.estado = 'enviado') as mejor,
               max(coalesce(i.enviado_en, i.iniciado_en)) as ultima
          from public.intento_examen i
         where i.evaluacion_id = e.id and i.membresia_id = me.id and i.universidad_id = e.universidad_id and i.estado <> 'anulado') x on true
     where m.curso_id = e.curso_id and m.universidad_id = e.universidad_id and m.estado = 'activa'
       and public.participa_en_evaluacion(e.id, e.universidad_id, me.id)
     order by me.nombre;
  else
    return query
    select me.id, me.nombre, es.cedula_cifrada,
           case when coalesce(x.archivos, 0) = 0 then 'no_entrego'
                when x.nota is null then 'por_calificar'
                else 'calificado' end,
           case when coalesce(x.archivos, 0) > 0 then 1 else 0 end,
           x.nota, e.nota_maxima, x.actualizada
      from public.matricula m
      join public.membresia me on me.id = m.membresia_id and me.universidad_id = m.universidad_id
      join public.estudiante es on es.id = me.estudiante_id
      left join lateral (
        select en.nota, en.actualizada_en as actualizada,
               (select count(*) from public.entrega_archivo a where a.entrega_id = en.id and a.universidad_id = en.universidad_id and a.estado = 'subido') as archivos
          from public.entrega en
         where en.evaluacion_id = e.id and en.membresia_id = me.id and en.universidad_id = e.universidad_id) x on true
     where m.curso_id = e.curso_id and m.universidad_id = e.universidad_id and m.estado = 'activa'
       and public.participa_en_evaluacion(e.id, e.universidad_id, me.id)
     order by me.nombre;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.resultados_estudiante(p_membresia uuid, p_universidad uuid)
 RETURNS TABLE(evaluacion_id uuid, tipo text, titulo text, curso_codigo text, nota numeric, nota_maxima numeric, presentado boolean, comentario text, mostrar_detalle boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select e.id, e.tipo, e.titulo, c.codigo,
         case when e.tipo = 'examen'
              then (select max(i.nota) from public.intento_examen i where i.evaluacion_id = e.id and i.membresia_id = p_membresia and i.estado = 'enviado')
              else (select en.nota from public.entrega en where en.evaluacion_id = e.id and en.membresia_id = p_membresia) end,
         e.nota_maxima,
         case when e.tipo = 'examen'
              then exists (select 1 from public.intento_examen i where i.evaluacion_id = e.id and i.membresia_id = p_membresia and i.estado = 'enviado')
              else exists (select 1 from public.entrega en where en.evaluacion_id = e.id and en.membresia_id = p_membresia) end,
         case when e.tipo = 'taller' then (select en.comentario from public.entrega en where en.evaluacion_id = e.id and en.membresia_id = p_membresia) end,
         (e.tipo = 'examen' and e.mostrar_detalle)
    from public.matricula m
    join public.evaluacion e on e.curso_id = m.curso_id and e.universidad_id = m.universidad_id
    join public.curso c on c.id = e.curso_id and c.universidad_id = e.universidad_id
   where m.membresia_id = p_membresia and m.universidad_id = p_universidad and m.estado = 'activa'
     and e.notas_publicadas
     and public.participa_en_evaluacion(e.id, e.universidad_id, m.membresia_id)
   order by e.cierra_en desc, e.titulo;
$function$;
