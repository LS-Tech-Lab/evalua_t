-- Pruebas de la migración 0036 (IP recortada y anonimización). Después de 0001 a 0036.
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/tests/auditoria_ip.sql
begin;
create function pg_temp.debe_fallar(p_nombre text, p_sql text, p_patron text default '%') returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm ilike p_patron then raise notice 'OK  % (falló como debe: %)', p_nombre, left(sqlerrm, 60); return; end if;
    raise exception 'FALLO: "%" falló por otra razón: %', p_nombre, sqlerrm;
  end;
  raise exception 'FALLO: "%" debía fallar y no falló', p_nombre;
end $$;
create function pg_temp.eq(p_nombre text, p_sql text, p_esperado text) returns void language plpgsql as $$
declare r text;
begin execute p_sql into r;
  if r is distinct from p_esperado then raise exception 'FALLO: % (esperado %, real %)', p_nombre, p_esperado, r; end if;
  raise notice 'OK  % = %', p_nombre, r;
end $$;

-- 1. Recorte
select pg_temp.eq('IPv4 /24', $q$select public.ip_recortada('203.0.113.9')$q$, '203.0.113.0');
select pg_temp.eq('IPv6 /48', $q$select public.ip_recortada('2001:db8:abcd:1234::77')$q$, '2001:db8:abcd::');
select pg_temp.eq('directa se deja', $q$select public.ip_recortada('directa')$q$, 'directa');
select pg_temp.eq('desconocida se deja', $q$select public.ip_recortada('desconocida')$q$, 'desconocida');
select pg_temp.eq('nulo', $q$select coalesce(public.ip_recortada(null), 'NULO')$q$, 'NULO');

insert into public.registro_auditoria (actor_tipo, accion, ip) values ('sistema', 'ip_nueva', '198.51.100.77'), ('sistema', 'ip_directa', 'directa'), ('sistema', 'sin_ip', null);
select pg_temp.eq('al insertar se recorta', $q$select ip from public.registro_auditoria where accion = 'ip_nueva'$q$, '198.51.100.0');
select pg_temp.eq('directa intacta', $q$select ip from public.registro_auditoria where accion = 'ip_directa'$q$, 'directa');

-- 2. Sigue siendo inmutable
select pg_temp.debe_fallar('no se actualiza la acción', $q$update public.registro_auditoria set accion = 'z' where accion = 'ip_nueva'$q$, '%no se puede modificar%');
select pg_temp.debe_fallar('no se anula la IP a mano', $q$update public.registro_auditoria set ip = null where accion = 'ip_nueva'$q$, '%no se puede modificar%');
select pg_temp.debe_fallar('no se borra', $q$delete from public.registro_auditoria$q$, '%no se puede modificar%');
select pg_temp.debe_fallar('no se vacía', $q$truncate public.registro_auditoria$q$, '%no se puede modificar%');
-- aunque alguien active la bandera, solo vale anular la IP
select set_config('app.anonimizando_ip', 'on', true);
select pg_temp.debe_fallar('con bandera, otra columna no', $q$update public.registro_auditoria set accion = 'z' where accion = 'ip_nueva'$q$, '%no se puede modificar%');
select pg_temp.debe_fallar('con bandera, IP a otro valor no', $q$update public.registro_auditoria set ip = '1.1.1.1' where accion = 'ip_nueva'$q$, '%no se puede modificar%');
select pg_temp.debe_fallar('con bandera, borrar no', $q$delete from public.registro_auditoria$q$, '%no se puede modificar%');
select set_config('app.anonimizando_ip', 'off', true);

-- 3. Anonimización
-- (las filas viejas se simulan con el trigger de insertar: se inserta con fecha antigua)
insert into public.registro_auditoria (actor_tipo, accion, ip, creado_en) values
  ('sistema', 'vieja_100d', '192.0.2.50', now() - interval '100 days'),
  ('sistema', 'reciente_10d', '192.0.2.60', now() - interval '10 days');
select pg_temp.debe_fallar('mínimo 30 días', $q$select public.anonimizar_ips_auditoria(7)$q$, '%dias_invalido%');
select pg_temp.eq('anonimiza solo las viejas', $q$select public.anonimizar_ips_auditoria(90)::text$q$, '1');
select pg_temp.eq('la vieja quedó sin IP', $q$select coalesce(ip, 'NULO') from public.registro_auditoria where accion = 'vieja_100d'$q$, 'NULO');
select pg_temp.eq('la vieja conserva la acción', $q$select count(*)::text from public.registro_auditoria where accion = 'vieja_100d'$q$, '1');
select pg_temp.eq('la reciente conserva su IP', $q$select ip from public.registro_auditoria where accion = 'reciente_10d'$q$, '192.0.2.0');
select pg_temp.eq('deja constancia', $q$select detalle->>'filas' from public.registro_auditoria where accion = 'anonimizar_ips'$q$, '1');
select pg_temp.eq('repetir no cambia nada', $q$select public.anonimizar_ips_auditoria(90)::text$q$, '0');
select pg_temp.debe_fallar('la bandera no queda activa', $q$update public.registro_auditoria set ip = null where accion = 'reciente_10d'$q$, '%no se puede modificar%');

-- 4. Permisos: solo service_role
select pg_temp.eq('anon no puede', $q$select has_function_privilege('anon', 'public.anonimizar_ips_auditoria(int)', 'execute')::text$q$, 'false');
select pg_temp.eq('authenticated no puede', $q$select has_function_privilege('authenticated', 'public.anonimizar_ips_auditoria(int)', 'execute')::text$q$, 'false');
select pg_temp.eq('service_role sí', $q$select has_function_privilege('service_role', 'public.anonimizar_ips_auditoria(int)', 'execute')::text$q$, 'true');
rollback;
