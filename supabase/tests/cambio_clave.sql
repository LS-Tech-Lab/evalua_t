-- Pruebas del cambio obligatorio de clave (migración 0015). Después de 0001 a 0015.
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

insert into public.universidad (id, nombre, sigla) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Universidad A', 'UA'), ('bbbbbbbb-0000-0000-0000-000000000002', 'Universidad B', 'UB');
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001');
insert into public.docente (id, nombre, correo) values ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('d1000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A', 'GER', '2026-2');
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'PEREZ GOMEZ ANA MARIA', 'cifrada-1', 'busq-1', 'hash-temporal', 'd1000000-0000-0000-0000-000000000001') as mem \gset
select id as cod from public.codigo_acceso where membresia_id = :'mem' and estado = 'activo' \gset

-- 1. Sesión normal: no queda restringida.
select public.crear_sesion_estudiante(:'mem', 'aaaaaaaa-0000-0000-0000-000000000001', 'tok-normal', '1.1.1.1', 'test', :'cod');
select pg_temp.eq('sesión normal no es restringida', $q$select debe_cambiar_clave::text from public.validar_sesion_estudiante('tok-normal')$q$, 'false');

-- 2. Sesión con clave temporal: queda restringida y la validación lo dice.
select public.crear_sesion_estudiante(:'mem', 'aaaaaaaa-0000-0000-0000-000000000001', 'tok-temp', '1.1.1.1', 'test', :'cod', 8, true);
select pg_temp.eq('sesión con clave temporal es restringida', $q$select debe_cambiar_clave::text from public.validar_sesion_estudiante('tok-temp')$q$, 'true');
select pg_temp.eq('la sesión anterior se cerró', $q$select count(*)::text from public.validar_sesion_estudiante('tok-normal')$q$, '0');

-- 3. Cambiar la clave con un token que no es de la membresía o inventado: falla.
select pg_temp.debe_fallar('token inventado', format($q$select public.cambiar_clave_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'no-existe', 'hash-nuevo')$q$, :'mem'), '%cambio_no_permitido%');
select pg_temp.debe_fallar('universidad equivocada', format($q$select public.cambiar_clave_estudiante(%L, 'bbbbbbbb-0000-0000-0000-000000000002', 'tok-temp', 'hash-nuevo')$q$, :'mem'), '%cambio_no_permitido%');

-- 4. Cambio correcto.
select public.cambiar_clave_estudiante(:'mem', 'aaaaaaaa-0000-0000-0000-000000000001', 'tok-temp', 'hash-nuevo');
select pg_temp.eq('la sesión ya no está restringida', $q$select debe_cambiar_clave::text from public.validar_sesion_estudiante('tok-temp')$q$, 'false');
select pg_temp.eq('un solo código activo', format($q$select count(*)::text from public.codigo_acceso where membresia_id = %L and estado = 'activo'$q$, :'mem'), '1');
select pg_temp.eq('el activo es el nuevo', format($q$select hash from public.codigo_acceso where membresia_id = %L and estado = 'activo'$q$, :'mem'), 'hash-nuevo');
select pg_temp.eq('el temporal quedó reemplazado', format($q$select estado from public.codigo_acceso where id = %L$q$, :'cod'), 'reemplazado');
select pg_temp.eq('quedó en la auditoría', $q$select count(*)::text from public.registro_auditoria where accion = 'cambiar_clave_estudiante'$q$, '1');
select pg_temp.eq('el ingreso temporal quedó marcado', $q$select (detalle->>'clave_temporal') from public.registro_auditoria where accion = 'ingreso_estudiante' order by id desc limit 1$q$, 'true');

-- 5. No se puede cambiar otra vez desde la misma sesión (ya no es restringida).
select pg_temp.debe_fallar('segundo cambio con la misma sesión', format($q$select public.cambiar_clave_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'tok-temp', 'otro-hash')$q$, :'mem'), '%cambio_no_permitido%');

-- 6. Las demás sesiones se cierran al cambiar la clave.
select public.crear_sesion_estudiante(:'mem', 'aaaaaaaa-0000-0000-0000-000000000001', 'tok-b', '2.2.2.2', 'test', (select id from public.codigo_acceso where membresia_id = :'mem' and estado = 'activo'), 8, true);
select public.cambiar_clave_estudiante(:'mem', 'aaaaaaaa-0000-0000-0000-000000000001', 'tok-b', 'hash-3');
select pg_temp.eq('solo queda una sesión activa', format($q$select count(*)::text from public.sesion_estudiante where membresia_id = %L and revocada_en is null$q$, :'mem'), '1');

-- 7. Permisos: solo service_role.
select pg_temp.eq('cambiar_clave no es ejecutable por authenticated', $q$select has_function_privilege('authenticated', 'public.cambiar_clave_estudiante(uuid, uuid, text, text)', 'execute')::text$q$, 'false');
select pg_temp.eq('cambiar_clave no es ejecutable por anon', $q$select has_function_privilege('anon', 'public.cambiar_clave_estudiante(uuid, uuid, text, text)', 'execute')::text$q$, 'false');
select pg_temp.eq('cambiar_clave sí lo ejecuta service_role', $q$select has_function_privilege('service_role', 'public.cambiar_clave_estudiante(uuid, uuid, text, text)', 'execute')::text$q$, 'true');
select pg_temp.eq('crear_sesion no es ejecutable por authenticated', $q$select has_function_privilege('authenticated', 'public.crear_sesion_estudiante(uuid, uuid, text, text, text, uuid, integer, boolean)', 'execute')::text$q$, 'false');
select pg_temp.eq('validar_sesion no es ejecutable por anon', $q$select has_function_privilege('anon', 'public.validar_sesion_estudiante(text)', 'execute')::text$q$, 'false');

rollback;
\echo 'cambio_clave.sql: todo bien'
