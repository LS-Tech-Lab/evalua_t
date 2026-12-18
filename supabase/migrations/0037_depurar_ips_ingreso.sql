-- 0037: limpieza automática de las IP de ingreso y programación diaria (pg_cron).
-- Qué IP se guardan y por cuánto tiempo (solo lo que los límites de ingreso necesitan):
--   · sesion_estudiante.ip   30 días: la «red conocida» del bloqueo general (ingreso_bloqueado, 0030) mira esa ventana.
--                            Pasado ese tiempo no sirve para nada: se pone en NULO (la sesión sigue existiendo).
--   · ingreso_fallo          7 días: el bloqueo dura 15 min. Se borran las filas viejas que no estén bloqueando ahora.
--   · intento_ingreso        24 h: los contadores solo miran los últimos minutos. Se borra lo anterior.
-- depurar_ips_ingreso() solo la ejecuta service_role (o pg_cron). Deja una anotación en la auditoría SOLO si cambió algo,
-- con conteos y sin IP. anonimizar_ips_auditoria (0036) se reemplaza para que haga lo mismo (sin anotación si anonimizó 0).

create function public.depurar_ips_ingreso(p_dias_sesion int default 31) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s bigint; f bigint; i bigint;
begin
  if p_dias_sesion is null or p_dias_sesion < 30 then raise exception 'dias_invalido: mínimo 30 (la red conocida usa 30 días)'; end if;
  update public.sesion_estudiante set ip = null
   where ip is not null and creada_en < now() - make_interval(days => p_dias_sesion);
  get diagnostics s = row_count;
  delete from public.ingreso_fallo
   where ultimo_en < now() - interval '7 days' and (bloqueado_hasta is null or bloqueado_hasta < now());
  get diagnostics f = row_count;
  delete from public.intento_ingreso where creado_en < now() - interval '24 hours';
  get diagnostics i = row_count;
  if s + f + i > 0 then
    insert into public.registro_auditoria (universidad_id, actor_tipo, accion, entidad, detalle)
    values (null, 'sistema', 'depurar_ips_ingreso', 'sesion_estudiante',
            jsonb_build_object('sesiones_sin_ip', s, 'fallos_borrados', f, 'intentos_borrados', i));
  end if;
  return jsonb_build_object('sesiones_sin_ip', s, 'fallos_borrados', f, 'intentos_borrados', i);
end;
$$;
revoke all on function public.depurar_ips_ingreso(int) from public, anon, authenticated;
grant execute on function public.depurar_ips_ingreso(int) to service_role;

-- Misma función de 0036, pero sin anotar cuando no hubo nada que anonimizar (así la tarea diaria no llena la auditoría).
create or replace function public.anonimizar_ips_auditoria(p_dias int default 90) returns bigint
language plpgsql security definer set search_path = public as $$
declare n bigint;
begin
  if p_dias is null or p_dias < 30 then raise exception 'dias_invalido: mínimo 30'; end if;
  perform set_config('app.anonimizando_ip', 'on', true);
  update public.registro_auditoria set ip = null
   where ip is not null and creado_en < now() - make_interval(days => p_dias);
  get diagnostics n = row_count;
  perform set_config('app.anonimizando_ip', 'off', true);
  if n > 0 then
    insert into public.registro_auditoria (universidad_id, actor_tipo, accion, entidad, detalle)
    values (null, 'sistema', 'anonimizar_ips', 'registro_auditoria', jsonb_build_object('filas', n, 'mayores_a_dias', p_dias));
  end if;
  return n;
end;
$$;

-- Tareas diarias (03:30 y 03:40 hora de Caracas = 07:30 y 07:40 UTC), si pg_cron está disponible.
-- cron.schedule con nombre actualiza la tarea si ya existe. Si no hay pg_cron, se ejecutan a mano (docs/auditoria.md).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      perform cron.schedule('depurar-ips-ingreso', '30 7 * * *', 'select public.depurar_ips_ingreso()');
      perform cron.schedule('anonimizar-ips-auditoria', '40 7 * * *', 'select public.anonimizar_ips_auditoria(90)');
    exception when others then
      raise notice 'No se pudo programar pg_cron (%); ejecútalo a mano', sqlerrm;
    end;
  end if;
end $$;
