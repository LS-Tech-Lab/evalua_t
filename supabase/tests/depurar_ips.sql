-- Pruebas de la migración 0037 (limpieza de IP de ingreso). Después de 0001 a 0037.
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/tests/depurar_ips.sql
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

insert into public.universidad (id, nombre, sigla) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Universidad A', 'UA');
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001');
insert into public.docente (id, nombre, correo) values ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A1', 'GER', '2026-2');
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'ANA', 'c1', 'b1', 'h1', 'd1000000-0000-0000-0000-000000000001') as ana \gset
select estudiante_id as est from public.membresia where id = :'ana' \gset

insert into public.sesion_estudiante (universidad_id, membresia_id, token_hash, creada_en, expira_en, ip) values
  ('aaaaaaaa-0000-0000-0000-000000000001', :'ana', 'tok-vieja', now() - interval '40 days', now() - interval '39 days', '198.51.100.7'),
  ('aaaaaaaa-0000-0000-0000-000000000001', :'ana', 'tok-reciente', now() - interval '10 days', now() - interval '9 days', '198.51.100.8');
insert into public.ingreso_fallo (estudiante_id, ip, fallos, total, ultimo_en, bloqueado_hasta) values
  (:'est', '203.0.113.1', 1, 1, now() - interval '10 days', null),
  (:'est', '203.0.113.2', 0, 5, now() - interval '10 days', now() + interval '5 minutes'),
  (:'est', '203.0.113.3', 1, 1, now() - interval '1 day', null);
insert into public.intento_ingreso (ip, creado_en) values ('203.0.113.9', now() - interval '3 days'), ('203.0.113.9', now() - interval '1 hour');

select pg_temp.debe_fallar('mínimo 30 días', $q$select public.depurar_ips_ingreso(7)$q$, '%dias_invalido%');
select pg_temp.eq('resultado', $q$select (public.depurar_ips_ingreso() = '{"fallos_borrados": 1, "intentos_borrados": 1, "sesiones_sin_ip": 1}'::jsonb)::text$q$, 'true');
select pg_temp.eq('sesión vieja sin IP', $q$select coalesce(ip, 'NULO') from public.sesion_estudiante where token_hash = 'tok-vieja'$q$, 'NULO');
select pg_temp.eq('la sesión sigue existiendo', $q$select count(*)::text from public.sesion_estudiante where token_hash = 'tok-vieja'$q$, '1');
select pg_temp.eq('sesión reciente conserva IP', $q$select ip from public.sesion_estudiante where token_hash = 'tok-reciente'$q$, '198.51.100.8');
select pg_temp.eq('fallo viejo sin bloqueo se borra', $q$select count(*)::text from public.ingreso_fallo where ip = '203.0.113.1'$q$, '0');
select pg_temp.eq('fallo viejo AÚN bloqueando se conserva', $q$select count(*)::text from public.ingreso_fallo where ip = '203.0.113.2'$q$, '1');
select pg_temp.eq('fallo reciente se conserva', $q$select count(*)::text from public.ingreso_fallo where ip = '203.0.113.3'$q$, '1');
select pg_temp.eq('intento de hace 3 días se borra, el de 1 hora no', $q$select count(*)::text from public.intento_ingreso where ip = '203.0.113.9'$q$, '1');
select pg_temp.eq('deja constancia con conteos', $q$select detalle->>'sesiones_sin_ip' from public.registro_auditoria where accion = 'depurar_ips_ingreso'$q$, '1');
select pg_temp.eq('repetir no cambia nada', $q$select (public.depurar_ips_ingreso() = '{"fallos_borrados": 0, "intentos_borrados": 0, "sesiones_sin_ip": 0}'::jsonb)::text$q$, 'true');
select pg_temp.eq('y no anota otra vez', $q$select count(*)::text from public.registro_auditoria where accion = 'depurar_ips_ingreso'$q$, '1');

-- anonimizar_ips_auditoria: sin anotación si no hizo nada
select pg_temp.eq('anonimizar sin filas viejas devuelve 0', $q$select public.anonimizar_ips_auditoria(90)::text$q$, '0');
select pg_temp.eq('anonimizar 0 no anota', $q$select count(*)::text from public.registro_auditoria where accion = 'anonimizar_ips'$q$, '0');
insert into public.registro_auditoria (actor_tipo, accion, ip, creado_en) values ('sistema', 'vieja_100d', '192.0.2.50', now() - interval '100 days');
select pg_temp.eq('anonimizar 1 fila devuelve 1', $q$select public.anonimizar_ips_auditoria(90)::text$q$, '1');
select pg_temp.eq('anonimizar 1 sí anota', $q$select count(*)::text from public.registro_auditoria where accion = 'anonimizar_ips'$q$, '1');

-- Permisos: solo service_role
select pg_temp.eq('anon no puede', $q$select has_function_privilege('anon', 'public.depurar_ips_ingreso(int)', 'execute')::text$q$, 'false');
select pg_temp.eq('authenticated no puede', $q$select has_function_privilege('authenticated', 'public.depurar_ips_ingreso(int)', 'execute')::text$q$, 'false');
select pg_temp.eq('service_role sí', $q$select has_function_privilege('service_role', 'public.depurar_ips_ingreso(int)', 'execute')::text$q$, 'true');
select pg_temp.eq('anonimizar sigue solo para service_role', $q$select has_function_privilege('authenticated', 'public.anonimizar_ips_auditoria(int)', 'execute')::text$q$, 'false');
rollback;
