-- =====================================================================
-- Cambio obligatorio de la clave temporal en el primer ingreso.
-- Quien entra con la clave temporal (los 4 últimos dígitos de la cédula) recibe una sesión
-- RESTRINGIDA: solo puede crear su clave nueva (o salir). Hasta que la cambie, el servidor
-- rechaza todo lo demás. Tras cambiarla, la clave temporal deja de servir.
-- =====================================================================

alter table public.sesion_estudiante add column debe_cambiar_clave boolean not null default false;

-- ---- Abrir sesión: ahora puede marcarla como restringida -------------------------------
-- Se reemplaza la versión de 7 parámetros por una de 8 (el último, con valor por defecto, para no romper llamadas viejas).
drop function public.crear_sesion_estudiante(uuid, uuid, text, text, text, uuid, integer);

create function public.crear_sesion_estudiante(
  p_membresia uuid, p_universidad uuid, p_token_hash text, p_ip text, p_agente text, p_codigo uuid,
  p_horas integer default 8, p_debe_cambiar boolean default false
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

  insert into public.sesion_estudiante (universidad_id, membresia_id, token_hash, expira_en, ip, agente, debe_cambiar_clave)
  values (p_universidad, p_membresia, p_token_hash, now() + make_interval(hours => p_horas), p_ip, left(p_agente, 300), coalesce(p_debe_cambiar, false))
  returning id into nueva;

  update public.estudiante set intentos_fallidos = 0, bloqueado_hasta = null where id = est;
  delete from public.ingreso_fallo where estudiante_id = est and ip = coalesce(nullif(p_ip, ''), 'desconocida');
  update public.codigo_acceso set ultimo_uso = now() where id = p_codigo and universidad_id = p_universidad;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, ip, detalle)
  values (p_universidad, 'estudiante', p_membresia, 'ingreso_estudiante', 'sesion_estudiante', nueva, p_ip,
          jsonb_build_object('clave_temporal', coalesce(p_debe_cambiar, false)));
  return nueva;
end;
$$;

-- ---- Validar sesión: ahora dice si debe cambiar la clave -------------------------------
drop function public.validar_sesion_estudiante(text);

create function public.validar_sesion_estudiante(p_token_hash text)
returns table (membresia_id uuid, universidad_id uuid, debe_cambiar_clave boolean)
language sql security definer set search_path = public as $$
  update public.sesion_estudiante s set ultima_actividad = now()
  from public.membresia m
  where s.token_hash = p_token_hash
    and s.revocada_en is null
    and s.expira_en > now()
    and s.ultima_actividad > now() - interval '30 minutes'
    and m.id = s.membresia_id and m.universidad_id = s.universidad_id and m.estado = 'activa'
  returning s.membresia_id, s.universidad_id, s.debe_cambiar_clave;
$$;

-- ---- Cambiar la clave (solo desde una sesión restringida) ------------------------------
-- Reemplaza el código activo por el nuevo, quita la restricción de esta sesión y cierra las demás.
create function public.cambiar_clave_estudiante(p_membresia uuid, p_universidad uuid, p_token_hash text, p_hash text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  ses   uuid;
  nuevo uuid;
begin
  select s.id into ses from public.sesion_estudiante s
   where s.token_hash = p_token_hash and s.membresia_id = p_membresia and s.universidad_id = p_universidad
     and s.revocada_en is null and s.expira_en > now() and s.debe_cambiar_clave
   for update;
  if ses is null then raise exception 'cambio_no_permitido'; end if;

  update public.codigo_acceso set estado = 'reemplazado', revocado_en = now()
   where membresia_id = p_membresia and universidad_id = p_universidad and estado = 'activo';
  insert into public.codigo_acceso (universidad_id, membresia_id, hash, ultimo_uso)
  values (p_universidad, p_membresia, p_hash, now()) returning id into nuevo;

  update public.sesion_estudiante set debe_cambiar_clave = false where id = ses;
  update public.sesion_estudiante set revocada_en = now()
   where membresia_id = p_membresia and universidad_id = p_universidad and revocada_en is null and id <> ses;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id)
  values (p_universidad, 'estudiante', p_membresia, 'cambiar_clave_estudiante', 'membresia', p_membresia);
end;
$$;

-- Solo service_role (un CREATE FUNCTION nuevo no conserva permisos).
do $$
declare
  f text;
begin
  foreach f in array array[
    'crear_sesion_estudiante(uuid, uuid, text, text, text, uuid, integer, boolean)',
    'validar_sesion_estudiante(text)',
    'cambiar_clave_estudiante(uuid, uuid, text, text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
