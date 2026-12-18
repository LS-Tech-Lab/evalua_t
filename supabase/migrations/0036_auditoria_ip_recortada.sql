-- 0036: la auditoría ya no guarda IP completas.
--  1) Toda IP que entre a registro_auditoria se recorta sola (IPv4 /24: 203.0.113.9 -> 203.0.113.0; IPv6 /48). Sirve para ver
--     patrones («muchos intentos desde la misma red») sin guardar la dirección exacta de una persona. Valores que no son IP
--     ('directa', 'desconocida') se dejan como están.
--  2) Función anonimizar_ips_auditoria(dias): pone en NULO la IP de las filas con más de `dias` días (mínimo 30; se recomienda 90).
--     Es la ÚNICA modificación que se permite en esa tabla: el trigger solo deja pasar un UPDATE que cambie `ip` de algo a NULO y
--     nada más. Borrar filas, o cambiar cualquier otra columna, sigue prohibido. Deja constancia en la propia auditoría.
-- No toca sesion_estudiante / intento_ingreso / ingreso_fallo: ahí la IP completa la usan los límites de ingreso (ver docs).

create function public.ip_recortada(p_ip text) returns text
language plpgsql immutable set search_path = public as $$
declare v inet;
begin
  if p_ip is null then return null; end if;
  begin v := p_ip::inet; exception when others then return p_ip; end;
  return host(network(set_masklen(v, case when family(v) = 4 then 24 else 48 end)));
end;
$$;
revoke all on function public.ip_recortada(text) from public, anon, authenticated;
grant execute on function public.ip_recortada(text) to service_role;

create function public.auditoria_recortar_ip() returns trigger
language plpgsql set search_path = public as $$
begin
  new.ip := public.ip_recortada(new.ip);
  return new;
end;
$$;
create trigger auditoria_recortar_ip before insert on public.registro_auditoria
  for each row execute function public.auditoria_recortar_ip();

-- Guardia de UPDATE/DELETE: solo se permite anular la IP, y solo desde anonimizar_ips_auditoria.
create function public.auditoria_guardia() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE'
     and coalesce(current_setting('app.anonimizando_ip', true), '') = 'on'
     and old.ip is not null and new.ip is null
     and new.id = old.id
     and new.universidad_id is not distinct from old.universidad_id
     and new.actor_tipo = old.actor_tipo
     and new.actor_id is not distinct from old.actor_id
     and new.accion = old.accion
     and new.entidad is not distinct from old.entidad
     and new.entidad_id is not distinct from old.entidad_id
     and new.detalle = old.detalle
     and new.creado_en = old.creado_en then
    return new;
  end if;
  raise exception 'El registro de auditoría no se puede modificar ni borrar';
end;
$$;
drop trigger auditoria_sin_update on public.registro_auditoria;
create trigger auditoria_sin_update before update or delete on public.registro_auditoria
  for each row execute function public.auditoria_guardia();

create function public.anonimizar_ips_auditoria(p_dias int default 90) returns bigint
language plpgsql security definer set search_path = public as $$
declare n bigint;
begin
  if p_dias is null or p_dias < 30 then raise exception 'dias_invalido: mínimo 30'; end if;
  perform set_config('app.anonimizando_ip', 'on', true);
  update public.registro_auditoria set ip = null
   where ip is not null and creado_en < now() - make_interval(days => p_dias);
  get diagnostics n = row_count;
  perform set_config('app.anonimizando_ip', 'off', true);
  insert into public.registro_auditoria (universidad_id, actor_tipo, accion, entidad, detalle)
  values (null, 'sistema', 'anonimizar_ips', 'registro_auditoria', jsonb_build_object('filas', n, 'mayores_a_dias', p_dias));
  return n;
end;
$$;
revoke all on function public.anonimizar_ips_auditoria(int) from public, anon, authenticated;
grant execute on function public.anonimizar_ips_auditoria(int) to service_role;
