-- =====================================================================
-- Hito 1 - Funciones atómicas que usan SOLO las funciones del servidor (service_role).
-- Ninguna es accesible desde el navegador (ni anon ni authenticated).
-- Todas exigen el universidad_id y comprueban que cada fila sea de esa universidad.
-- =====================================================================

-- Cuenta un intento fallido por cédula; al quinto bloquea 15 minutos.
create function public.registrar_fallo_ingreso(p_estudiante uuid) returns timestamptz
language sql security definer set search_path = public as $$
  update public.estudiante e set
    intentos_fallidos = case when e.intentos_fallidos + 1 >= 5 then 0 else e.intentos_fallidos + 1 end,
    bloqueado_hasta   = case when e.intentos_fallidos + 1 >= 5 then now() + interval '15 minutes' else e.bloqueado_hasta end
  where e.id = p_estudiante
  returning e.bloqueado_hasta;
$$;

-- Abre la sesión del estudiante: cierra las anteriores de esa membresía (una a la vez),
-- limpia el contador de fallos y anota el último uso del código.
create function public.crear_sesion_estudiante(
  p_membresia uuid, p_universidad uuid, p_token_hash text,
  p_ip text, p_agente text, p_codigo uuid, p_horas int default 8
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  nueva uuid;
  est   uuid;
begin
  select estudiante_id into est from public.membresia
   where id = p_membresia and universidad_id = p_universidad and estado = 'activa';
  if est is null then raise exception 'membresia_invalida'; end if;

  update public.sesion_estudiante set revocada_en = now()
   where membresia_id = p_membresia and universidad_id = p_universidad and revocada_en is null;

  insert into public.sesion_estudiante (universidad_id, membresia_id, token_hash, expira_en, ip, agente)
  values (p_universidad, p_membresia, p_token_hash, now() + make_interval(hours => p_horas), p_ip, left(p_agente, 300))
  returning id into nueva;

  update public.estudiante set intentos_fallidos = 0, bloqueado_hasta = null where id = est;
  update public.codigo_acceso set ultimo_uso = now() where id = p_codigo and universidad_id = p_universidad;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, ip)
  values (p_universidad, 'estudiante', p_membresia, 'ingreso_estudiante', 'sesion_estudiante', nueva, p_ip);
  return nueva;
end;
$$;

-- Valida una sesión (vigente, con menos de 30 min de inactividad) y renueva la actividad.
create function public.validar_sesion_estudiante(p_token_hash text)
returns table (membresia_id uuid, universidad_id uuid)
language sql security definer set search_path = public as $$
  update public.sesion_estudiante s set ultima_actividad = now()
  from public.membresia m
  where s.token_hash = p_token_hash
    and s.revocada_en is null
    and s.expira_en > now()
    and s.ultima_actividad > now() - interval '30 minutes'
    and m.id = s.membresia_id and m.universidad_id = s.universidad_id and m.estado = 'activa'
  returning s.membresia_id, s.universidad_id;
$$;

-- Matricula una membresía existente en un curso (de la misma universidad, por las claves compuestas).
create function public.matricular_membresia(p_universidad uuid, p_curso uuid, p_membresia uuid, p_actor uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  mat uuid;
begin
  insert into public.matricula (universidad_id, curso_id, membresia_id)
  values (p_universidad, p_curso, p_membresia)
  on conflict (curso_id, membresia_id) do update set estado = 'activa'
  returning id into mat;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'docente', p_actor, 'matricular', 'matricula', mat, jsonb_build_object('curso_id', p_curso, 'membresia_id', p_membresia));
  return mat;
end;
$$;

-- Busca la membresía de una cédula en UNA universidad (nunca en otra).
create function public.buscar_membresia(p_universidad uuid, p_cedula_busqueda text) returns uuid
language sql stable security definer set search_path = public as $$
  select m.id from public.membresia m
  join public.estudiante e on e.id = m.estudiante_id
  where m.universidad_id = p_universidad and e.cedula_busqueda = p_cedula_busqueda;
$$;

-- Regenerar / restablecer: reemplaza el código, cierra sesiones y quita el bloqueo.
create function public.regenerar_codigo(p_universidad uuid, p_membresia uuid, p_hash text, p_actor uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  nuevo uuid;
  est   uuid;
begin
  select estudiante_id into est from public.membresia where id = p_membresia and universidad_id = p_universidad;
  if est is null then raise exception 'membresia_invalida'; end if;

  update public.codigo_acceso set estado = 'reemplazado', revocado_en = now()
   where membresia_id = p_membresia and universidad_id = p_universidad and estado = 'activo';
  insert into public.codigo_acceso (universidad_id, membresia_id, hash, creado_por)
  values (p_universidad, p_membresia, p_hash, p_actor) returning id into nuevo;

  update public.sesion_estudiante set revocada_en = now()
   where membresia_id = p_membresia and universidad_id = p_universidad and revocada_en is null;
  update public.estudiante set intentos_fallidos = 0, bloqueado_hasta = null where id = est;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id)
  values (p_universidad, 'docente', p_actor, 'regenerar_codigo', 'membresia', p_membresia);
  return nuevo;
end;
$$;

create function public.revocar_codigo(p_universidad uuid, p_membresia uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.membresia where id = p_membresia and universidad_id = p_universidad) then
    raise exception 'membresia_invalida';
  end if;
  update public.codigo_acceso set estado = 'revocado', revocado_en = now()
   where membresia_id = p_membresia and universidad_id = p_universidad and estado = 'activo';
  update public.sesion_estudiante set revocada_en = now()
   where membresia_id = p_membresia and universidad_id = p_universidad and revocada_en is null;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id)
  values (p_universidad, 'docente', p_actor, 'revocar_codigo', 'membresia', p_membresia);
end;
$$;

create function public.desbloquear_estudiante(p_universidad uuid, p_membresia uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  est uuid;
begin
  select estudiante_id into est from public.membresia where id = p_membresia and universidad_id = p_universidad;
  if est is null then raise exception 'membresia_invalida'; end if;
  update public.estudiante set intentos_fallidos = 0, bloqueado_hasta = null where id = est;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id)
  values (p_universidad, 'docente', p_actor, 'desbloquear_estudiante', 'membresia', p_membresia);
end;
$$;

-- Lista para el docente: solo la universidad (y curso) pedidos. La cédula sale cifrada;
-- la función del servidor la descifra y la enmascara.
create function public.admin_listar_estudiantes(p_universidad uuid, p_curso uuid default null)
returns table (
  membresia_id uuid, nombre text, estado text, cedula_cifrada text,
  bloqueado_hasta timestamptz, codigo_estado text, ultimo_uso timestamptz, cursos jsonb
)
language sql stable security definer set search_path = public as $$
  select
    m.id, m.nombre, m.estado, e.cedula_cifrada,
    case when e.bloqueado_hasta > now() then e.bloqueado_hasta end,
    coalesce((select c.estado from public.codigo_acceso c
               where c.membresia_id = m.id and c.universidad_id = m.universidad_id
               order by (c.estado = 'activo') desc, c.creado_en desc limit 1), 'ninguno'),
    (select max(c.ultimo_uso) from public.codigo_acceso c
      where c.membresia_id = m.id and c.universidad_id = m.universidad_id),
    coalesce((select jsonb_agg(jsonb_build_object('id', cu.id, 'codigo', cu.codigo, 'nombre', cu.nombre) order by cu.codigo)
                from public.matricula ma
                join public.curso cu on cu.id = ma.curso_id and cu.universidad_id = ma.universidad_id
               where ma.membresia_id = m.id and ma.universidad_id = m.universidad_id and ma.estado = 'activa'),
             '[]'::jsonb)
  from public.membresia m
  join public.estudiante e on e.id = m.estudiante_id
  where m.universidad_id = p_universidad
    and (p_curso is null or exists (
          select 1 from public.matricula ma
           where ma.membresia_id = m.id and ma.universidad_id = m.universidad_id
             and ma.curso_id = p_curso and ma.estado = 'activa'))
  order by m.nombre;
$$;

-- Solo service_role.
do $$
declare
  f text;
begin
  foreach f in array array[
    'registrar_fallo_ingreso(uuid)',
    'crear_sesion_estudiante(uuid, uuid, text, text, text, uuid, int)',
    'validar_sesion_estudiante(text)',
    'matricular_membresia(uuid, uuid, uuid, uuid)',
    'buscar_membresia(uuid, text)',
    'regenerar_codigo(uuid, uuid, text, uuid)',
    'revocar_codigo(uuid, uuid, uuid)',
    'desbloquear_estudiante(uuid, uuid, uuid)',
    'admin_listar_estudiantes(uuid, uuid)',
    'alta_membresia(uuid, uuid, text, text, text, text, uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
