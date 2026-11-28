-- 0010 · Hito 6: salidas de la página, bloqueo, registro de eventos, panel en vivo,
--        reinicio (archivar) de intentos y abrir/cerrar a mano.
-- Regla: 1 salida permitida con justificación escrita al volver; a la segunda, el intento se bloquea
-- hasta que el docente lo desbloquee. El control vive en el servidor: recargar la página no lo salta.
begin;

-- ------------------------------------------------------------------ columnas del intento
alter table public.intento_examen
  add column salidas                  int  not null default 0,
  add column pendiente_justificacion  boolean not null default false,
  add column bloqueado                boolean not null default false,
  add column bloqueado_en             timestamptz,
  add column ultima_actividad         timestamptz,
  add column anulado_en               timestamptz,
  add column anulado_por              uuid,
  add column anulado_motivo           text;

do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.intento_examen'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%en_curso%';
  if c is not null then execute format('alter table public.intento_examen drop constraint %I', c); end if;
end $$;
alter table public.intento_examen add constraint intento_examen_estado_check check (estado in ('en_curso', 'enviado', 'anulado'));

-- ------------------------------------------------------------------ eventos (solo se agregan)
create table public.evento_intento (
  id              bigint generated always as identity primary key,
  universidad_id  uuid not null,
  intento_id      uuid not null,
  tipo            text not null check (tipo in ('salida', 'justificacion', 'bloqueo', 'desbloqueo', 'anulacion')),
  detalle         jsonb not null default '{}'::jsonb,
  creado_en       timestamptz not null default now(),
  foreign key (intento_id, universidad_id) references public.intento_examen (id, universidad_id)
);
create index on public.evento_intento (universidad_id, intento_id, creado_en);
create trigger evento_sin_update before update or delete on public.evento_intento
  for each row execute function public.auditoria_inmutable();
create trigger evento_sin_truncate before truncate on public.evento_intento
  for each statement execute function public.auditoria_inmutable();
alter table public.evento_intento enable row level security;
create policy evento_docente on public.evento_intento for select to authenticated
  using (universidad_id in (select public.mis_universidades()));
revoke all on public.evento_intento from anon, authenticated;
grant select on public.evento_intento to authenticated;

-- ------------------------------------------------------------------ funciones existentes ajustadas
create or replace function public.iniciar_intento(p_membresia uuid, p_universidad uuid, p_evaluacion uuid) returns uuid
language plpgsql security definer set search_path = public as $$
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
        where membresia_id = p_membresia and curso_id = e.curso_id and universidad_id = p_universidad and estado = 'activa') then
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
$$;

create or replace function public.guardar_respuestas(p_membresia uuid, p_universidad uuid, p_intento uuid, p_respuestas jsonb)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  i public.intento_examen;
  x jsonb;
  pid uuid;
  v jsonb;
begin
  select * into i from public.intento_examen
   where id = p_intento and membresia_id = p_membresia and universidad_id = p_universidad for update;
  if not found then raise exception 'intento_invalido'; end if;
  if i.estado <> 'en_curso' then raise exception 'intento_cerrado'; end if;
  if now() > i.vence_en + interval '15 seconds' then
    perform public.cerrar_intento(i.id);
    return null;
  end if;
  if i.bloqueado then raise exception 'intento_bloqueado'; end if;
  if i.pendiente_justificacion then raise exception 'justificacion_pendiente'; end if;

  if p_respuestas is null or jsonb_typeof(p_respuestas) <> 'array' or jsonb_array_length(p_respuestas) > 200 then
    raise exception 'datos_invalidos';
  end if;

  for x in select * from jsonb_array_elements(p_respuestas) loop
    begin
      pid := (x ->> 'pregunta')::uuid;
    exception when others then
      raise exception 'datos_invalidos';
    end;
    v := x -> 'valor';
    if v is null or jsonb_typeof(v) <> 'object' or octet_length(v::text) > 40000 then
      raise exception 'datos_invalidos';
    end if;
    -- Solo preguntas que le tocaron a ESTE intento.
    if not exists (select 1 from public.preguntas_intento(i.id) q(id) where q.id = pid) then
      raise exception 'datos_invalidos';
    end if;
    insert into public.respuesta (universidad_id, intento_id, evaluacion_pregunta_id, valor)
    values (p_universidad, i.id, pid, v)
    on conflict (intento_id, evaluacion_pregunta_id)
      do update set valor = excluded.valor, actualizado_en = now();
  end loop;
  update public.intento_examen set ultima_actividad = now() where id = i.id;
  return i.vence_en;
end;
$$;

create or replace function public.enviar_intento(p_membresia uuid, p_universidad uuid, p_intento uuid, p_respuestas jsonb default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  i public.intento_examen;
begin
  select * into i from public.intento_examen
   where id = p_intento and membresia_id = p_membresia and universidad_id = p_universidad for update;
  if not found then raise exception 'intento_invalido'; end if;
  if i.estado = 'enviado' then return; end if;
  if i.estado = 'anulado' then raise exception 'intento_cerrado'; end if;
  if now() <= i.vence_en + interval '15 seconds' then
    if i.bloqueado then raise exception 'intento_bloqueado'; end if;
    if i.pendiente_justificacion then raise exception 'justificacion_pendiente'; end if;
  end if;

  if p_respuestas is not null and jsonb_array_length(p_respuestas) > 0 and now() <= i.vence_en + interval '15 seconds' then
    perform public.guardar_respuestas(p_membresia, p_universidad, p_intento, p_respuestas);
  end if;
  perform public.cerrar_intento(i.id);

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id)
  values (p_universidad, 'estudiante', p_membresia, 'enviar_intento', 'intento_examen', i.id);
end;
$$;

create or replace function public.listar_evaluaciones_estudiante(p_membresia uuid, p_universidad uuid)
returns table (
  evaluacion_id uuid, curso_codigo text, curso_nombre text, titulo text,
  abre_en timestamptz, cierra_en timestamptz, tiempo_limite_min int, intentos int,
  intentos_usados int, intento_en_curso uuid, intento_vence timestamptz, ventana text, ahora timestamptz
)
language plpgsql security definer set search_path = public as $$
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
   order by e.cierra_en, e.titulo;
end;
$$;

create or replace function public.reporte_evaluacion(p_universidad uuid, p_evaluacion uuid)
returns table (
  membresia_id uuid, nombre text, cedula_cifrada text, estado text, intentos int, nota numeric, nota_maxima numeric, ultima_actividad timestamptz
)
language plpgsql stable security definer set search_path = public as $$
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
     order by me.nombre;
  end if;
end;
$$;

-- ------------------------------------------------------------------ salidas y bloqueo (estudiante)
create function public.estado_bloqueo(p_membresia uuid, p_universidad uuid, p_intento uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare i public.intento_examen;
begin
  select * into i from public.intento_examen where id = p_intento and membresia_id = p_membresia and universidad_id = p_universidad;
  if not found then raise exception 'intento_invalido'; end if;
  return jsonb_build_object('salidas', i.salidas, 'maximo_salidas', 1, 'bloqueado', i.bloqueado,
                            'pendiente_justificacion', i.pendiente_justificacion);
end;
$$;

-- Devuelve 'justificar' (primera salida), 'bloqueado' (segunda) o 'ignorada' (el intento ya no está en curso).
create function public.registrar_salida(p_membresia uuid, p_universidad uuid, p_intento uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i public.intento_examen;
  n int;
begin
  select * into i from public.intento_examen
   where id = p_intento and membresia_id = p_membresia and universidad_id = p_universidad for update;
  if not found then raise exception 'intento_invalido'; end if;
  if i.estado <> 'en_curso' then return jsonb_build_object('estado', 'ignorada', 'salidas', i.salidas); end if;
  if i.bloqueado then return jsonb_build_object('estado', 'bloqueado', 'salidas', i.salidas); end if;
  -- Un mismo cambio de pestaña puede avisar dos veces (blur + oculta): se cuenta una sola.
  if exists (select 1 from public.evento_intento where intento_id = i.id and universidad_id = i.universidad_id
              and tipo = 'salida' and creado_en > now() - interval '3 seconds') then
    return jsonb_build_object('estado', case when i.pendiente_justificacion then 'justificar' else 'ignorada' end, 'salidas', i.salidas);
  end if;

  n := i.salidas + 1;
  if n <= 1 then
    update public.intento_examen set salidas = n, pendiente_justificacion = true where id = i.id;
    insert into public.evento_intento (universidad_id, intento_id, tipo, detalle) values (i.universidad_id, i.id, 'salida', jsonb_build_object('n', n));
    return jsonb_build_object('estado', 'justificar', 'salidas', n);
  end if;
  update public.intento_examen set salidas = n, bloqueado = true, bloqueado_en = now(), pendiente_justificacion = false where id = i.id;
  insert into public.evento_intento (universidad_id, intento_id, tipo, detalle) values
    (i.universidad_id, i.id, 'salida', jsonb_build_object('n', n)),
    (i.universidad_id, i.id, 'bloqueo', jsonb_build_object('n', n));
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (i.universidad_id, 'estudiante', p_membresia, 'intento_bloqueado', 'intento_examen', i.id, jsonb_build_object('salidas', n));
  return jsonb_build_object('estado', 'bloqueado', 'salidas', n);
end;
$$;

create function public.justificar_salida(p_membresia uuid, p_universidad uuid, p_intento uuid, p_texto text) returns void
language plpgsql security definer set search_path = public as $$
declare
  i public.intento_examen;
  t text := btrim(coalesce(p_texto, ''));
begin
  select * into i from public.intento_examen
   where id = p_intento and membresia_id = p_membresia and universidad_id = p_universidad for update;
  if not found then raise exception 'intento_invalido'; end if;
  if i.estado <> 'en_curso' then raise exception 'intento_cerrado'; end if;
  if i.bloqueado then raise exception 'intento_bloqueado'; end if;
  if not i.pendiente_justificacion then return; end if;
  if length(t) < 10 or length(t) > 500 then raise exception 'justificacion_invalida'; end if;
  update public.intento_examen set pendiente_justificacion = false where id = i.id;
  insert into public.evento_intento (universidad_id, intento_id, tipo, detalle) values (i.universidad_id, i.id, 'justificacion', jsonb_build_object('texto', t));
end;
$$;

-- ------------------------------------------------------------------ acciones del docente
create function public.desbloquear_intento(p_universidad uuid, p_intento uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare i public.intento_examen;
begin
  select * into i from public.intento_examen where id = p_intento and universidad_id = p_universidad for update;
  if not found then raise exception 'intento_invalido'; end if;
  if i.estado <> 'en_curso' or not i.bloqueado then raise exception 'sin_bloqueo'; end if;
  -- Vuelve a tener su salida justificada disponible. El tiempo del examen no se detuvo.
  update public.intento_examen set bloqueado = false, bloqueado_en = null, pendiente_justificacion = false, salidas = 0 where id = i.id;
  insert into public.evento_intento (universidad_id, intento_id, tipo, detalle) values (i.universidad_id, i.id, 'desbloqueo', jsonb_build_object('por', p_actor));
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id)
  values (p_universidad, 'docente', p_actor, 'desbloquear_intento', 'intento_examen', i.id);
end;
$$;

-- Reinicio: el intento no se borra; queda anulado y auditado, y el estudiante puede empezar uno nuevo.
create function public.anular_intento(p_universidad uuid, p_intento uuid, p_actor uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare
  i public.intento_examen;
  m text := btrim(coalesce(p_motivo, ''));
begin
  select * into i from public.intento_examen where id = p_intento and universidad_id = p_universidad for update;
  if not found then raise exception 'intento_invalido'; end if;
  if i.estado = 'anulado' then raise exception 'ya_anulado'; end if;
  if length(m) < 3 or length(m) > 300 then raise exception 'motivo_invalido'; end if;
  if i.estado = 'enviado' and exists (select 1 from public.evaluacion e where e.id = i.evaluacion_id and e.universidad_id = i.universidad_id and e.notas_publicadas) then
    raise exception 'notas_publicadas';
  end if;
  update public.intento_examen
     set estado = 'anulado', anulado_en = now(), anulado_por = p_actor, anulado_motivo = m, bloqueado = false, pendiente_justificacion = false
   where id = i.id;
  insert into public.evento_intento (universidad_id, intento_id, tipo, detalle) values (i.universidad_id, i.id, 'anulacion', jsonb_build_object('motivo', m, 'por', p_actor, 'estado_previo', i.estado));
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_actor, 'anular_intento', 'intento_examen', i.id, jsonb_build_object('motivo', m, 'estado_previo', i.estado, 'nota', i.nota));
end;
$$;

create function public.abrir_evaluacion_ahora(p_universidad uuid, p_evaluacion uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e public.evaluacion;
begin
  select * into e from public.evaluacion where id = p_evaluacion and universidad_id = p_universidad for update;
  if not found or e.estado <> 'publicada' then raise exception 'no_disponible'; end if;
  if e.cierra_en <= now() then raise exception 'ventana_pasada'; end if;
  if e.abre_en > now() then update public.evaluacion set abre_en = now() where id = e.id; end if;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_actor, 'abrir_ahora', 'evaluacion', e.id, jsonb_build_object('abre_antes', e.abre_en));
end;
$$;

-- Cierra ya: los intentos en curso se envían con lo que tengan guardado.
create function public.cerrar_evaluacion_ahora(p_universidad uuid, p_evaluacion uuid, p_actor uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  e public.evaluacion;
  r record;
  n int := 0;
begin
  select * into e from public.evaluacion where id = p_evaluacion and universidad_id = p_universidad for update;
  if not found or e.estado <> 'publicada' then raise exception 'no_disponible'; end if;
  update public.evaluacion set abre_en = least(abre_en, now() - interval '1 second'), cierra_en = now() where id = e.id;
  for r in select id from public.intento_examen where evaluacion_id = e.id and universidad_id = p_universidad and estado = 'en_curso' loop
    update public.intento_examen set vence_en = least(vence_en, now()) where id = r.id;
    perform public.cerrar_intento(r.id);
    n := n + 1;
  end loop;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_actor, 'cerrar_ahora', 'evaluacion', e.id, jsonb_build_object('intentos_cerrados', n, 'cierre_antes', e.cierra_en));
  return n;
end;
$$;

-- ------------------------------------------------------------------ panel en vivo
create function public.panel_en_vivo(p_universidad uuid, p_evaluacion uuid)
returns table (
  membresia_id uuid, nombre text, estado text, intento_id uuid, numero int, salidas int, bloqueado boolean,
  pendiente_justificacion boolean, respondidas int, total int, iniciado_en timestamptz, vence_en timestamptz,
  enviado_en timestamptz, nota numeric, ultima_actividad timestamptz, anulados int
)
language plpgsql security definer set search_path = public as $$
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
   order by case when x.bloqueado and x.estado = 'en_curso' then 0 when x.pendiente_justificacion and x.estado = 'en_curso' then 1
                 when x.estado = 'en_curso' then 2 when x.id is null then 3 else 4 end, me.nombre;
end;
$$;

create function public.eventos_intento(p_universidad uuid, p_intento uuid) returns table (tipo text, detalle jsonb, creado_en timestamptz)
language sql stable security definer set search_path = public as $$
  select ev.tipo, ev.detalle, ev.creado_en from public.evento_intento ev
   where ev.intento_id = p_intento and ev.universidad_id = p_universidad order by ev.creado_en, ev.id;
$$;

-- ------------------------------------------------------------------ permisos: solo service_role
do $$
declare f text;
begin
  foreach f in array array[
    'estado_bloqueo(uuid, uuid, uuid)', 'registrar_salida(uuid, uuid, uuid)', 'justificar_salida(uuid, uuid, uuid, text)',
    'desbloquear_intento(uuid, uuid, uuid)', 'anular_intento(uuid, uuid, uuid, text)',
    'abrir_evaluacion_ahora(uuid, uuid, uuid)', 'cerrar_evaluacion_ahora(uuid, uuid, uuid)',
    'panel_en_vivo(uuid, uuid)', 'eventos_intento(uuid, uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

commit;
