-- 0011 · Dos ajustes de reglas:
--  1) Al desbloquear un intento, el contador de salidas NO vuelve a cero: se conserva.
--     Como el máximo es 1 salida justificada, cualquier salida nueva tras el desbloqueo bloquea otra vez.
--  2) El bloqueo de ingreso por códigos errados se cuenta por estudiante Y red (IP):
--     5 fallos desde la misma red bloquean a ese estudiante solo desde esa red por 15 minutos.
--     Tope general: 25 fallos en 15 minutos desde cualquier red bloquean al estudiante en todas
--     (protege contra quien cambie de IP o llame directo a la función).
begin;

-- ---------------------------------------------------------------- 1) desbloqueo sin reinicio
create or replace function public.desbloquear_intento(p_universidad uuid, p_intento uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare i public.intento_examen;
begin
  select * into i from public.intento_examen where id = p_intento and universidad_id = p_universidad for update;
  if not found then raise exception 'intento_invalido'; end if;
  if i.estado <> 'en_curso' or not i.bloqueado then raise exception 'sin_bloqueo'; end if;
  -- Se conservan las salidas: no hay segunda salida justificada. El tiempo del examen no se detuvo.
  update public.intento_examen set bloqueado = false, bloqueado_en = null, pendiente_justificacion = false where id = i.id;
  insert into public.evento_intento (universidad_id, intento_id, tipo, detalle)
  values (i.universidad_id, i.id, 'desbloqueo', jsonb_build_object('por', p_actor, 'salidas', i.salidas));
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id)
  values (p_universidad, 'docente', p_actor, 'desbloquear_intento', 'intento_examen', i.id);
end;
$$;

-- ---------------------------------------------------------------- 2) bloqueo por estudiante + red
create table public.ingreso_fallo (
  estudiante_id   uuid not null references public.estudiante(id) on delete cascade,
  ip              text not null,
  fallos          int  not null default 0,   -- se reinicia al llegar a 5 (y se bloquea)
  total           int  not null default 0,   -- fallos de esta red en la ventana, para el tope general
  ultimo_en       timestamptz not null default now(),
  bloqueado_hasta timestamptz,
  primary key (estudiante_id, ip)
);
alter table public.ingreso_fallo enable row level security;  -- sin políticas: solo service_role
revoke all on public.ingreso_fallo from public, anon, authenticated;
grant all on public.ingreso_fallo to service_role;

drop function if exists public.registrar_fallo_ingreso(uuid);

create function public.registrar_fallo_ingreso(p_estudiante uuid, p_ip text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  f public.ingreso_fallo;
  general int;
  hasta timestamptz;
begin
  insert into public.ingreso_fallo (estudiante_id, ip) values (p_estudiante, coalesce(nullif(p_ip, ''), 'desconocida'))
  on conflict (estudiante_id, ip) do nothing;

  select * into f from public.ingreso_fallo
   where estudiante_id = p_estudiante and ip = coalesce(nullif(p_ip, ''), 'desconocida') for update;

  -- Una pausa de más de 15 minutos borra la cuenta de esta red.
  if f.ultimo_en < now() - interval '15 minutes' then f.fallos := 0; f.total := 0; end if;
  f.fallos := f.fallos + 1;
  f.total  := f.total + 1;
  hasta := null;
  if f.fallos >= 5 then hasta := now() + interval '15 minutes'; f.fallos := 0; end if;

  update public.ingreso_fallo
     set fallos = f.fallos, total = f.total, ultimo_en = now(),
         bloqueado_hasta = coalesce(hasta, case when bloqueado_hasta > now() then bloqueado_hasta end)
   where estudiante_id = p_estudiante and ip = f.ip
  returning bloqueado_hasta into hasta;

  -- Tope general: demasiados fallos desde cualquier red en 15 minutos.
  select coalesce(sum(total), 0) into general from public.ingreso_fallo
   where estudiante_id = p_estudiante and ultimo_en > now() - interval '15 minutes';
  if general >= 25 then
    update public.estudiante set bloqueado_hasta = now() + interval '15 minutes' where id = p_estudiante;
    update public.ingreso_fallo set total = 0, fallos = 0 where estudiante_id = p_estudiante;
    return now() + interval '15 minutes';
  end if;
  return hasta;
end;
$$;

create function public.ingreso_bloqueado(p_estudiante uuid, p_ip text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select e.bloqueado_hasta > now() from public.estudiante e where e.id = p_estudiante), false)
  or exists (select 1 from public.ingreso_fallo f
              where f.estudiante_id = p_estudiante and f.ip = coalesce(nullif(p_ip, ''), 'desconocida')
                and f.bloqueado_hasta > now());
$$;

revoke all on function public.registrar_fallo_ingreso(uuid, text) from public, anon, authenticated;
revoke all on function public.ingreso_bloqueado(uuid, text) from public, anon, authenticated;
grant execute on function public.registrar_fallo_ingreso(uuid, text) to service_role;
grant execute on function public.ingreso_bloqueado(uuid, text) to service_role;

-- Ingreso correcto: se limpia la cuenta de esa red (las demás redes siguen con la suya).
create or replace function public.crear_sesion_estudiante(p_membresia uuid, p_universidad uuid, p_token_hash text, p_ip text, p_agente text, p_codigo uuid, p_horas integer default 8) returns uuid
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
  delete from public.ingreso_fallo where estudiante_id = est and ip = coalesce(nullif(p_ip, ''), 'desconocida');
  update public.codigo_acceso set ultimo_uso = now() where id = p_codigo and universidad_id = p_universidad;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, ip)
  values (p_universidad, 'estudiante', p_membresia, 'ingreso_estudiante', 'sesion_estudiante', nueva, p_ip);
  return nueva;
end;
$$;

-- El docente desbloquea al estudiante en todas las redes.
create or replace function public.desbloquear_estudiante(p_universidad uuid, p_membresia uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare est uuid;
begin
  select estudiante_id into est from public.membresia where id = p_membresia and universidad_id = p_universidad;
  if est is null then raise exception 'membresia_invalida'; end if;
  update public.estudiante set intentos_fallidos = 0, bloqueado_hasta = null where id = est;
  delete from public.ingreso_fallo where estudiante_id = est;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id)
  values (p_universidad, 'docente', p_actor, 'desbloquear_estudiante', 'membresia', p_membresia);
end;
$$;

-- La lista del docente muestra el bloqueo si lo hay en cualquier red.
create or replace function public.admin_listar_estudiantes(p_universidad uuid, p_curso uuid default null)
returns table(membresia_id uuid, nombre text, estado text, cedula_cifrada text, bloqueado_hasta timestamptz,
              codigo_estado text, ultimo_uso timestamptz, cursos jsonb)
language sql stable security definer set search_path = public as $$
  select
    m.id, m.nombre, m.estado, e.cedula_cifrada,
    (select max(x) from unnest(array[
        case when e.bloqueado_hasta > now() then e.bloqueado_hasta end,
        (select max(f.bloqueado_hasta) from public.ingreso_fallo f where f.estudiante_id = e.id and f.bloqueado_hasta > now())
     ]) x),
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

commit;
