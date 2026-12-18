-- Pruebas de la migración 0035 (vista de auditoría sin IP). Después de 0001 a 0035.
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/tests/auditoria_vista.sql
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
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001'), ('d2000000-0000-0000-0000-000000000002'), ('d3000000-0000-0000-0000-000000000003');
insert into public.docente (id, nombre, correo) values
  ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com'), ('d2000000-0000-0000-0000-000000000002', 'Docente Dos', 'dos@x.com'),
  ('d3000000-0000-0000-0000-000000000003', 'Sin vinculo', 'tres@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('d2000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002');
insert into public.registro_auditoria (universidad_id, actor_tipo, accion, entidad, ip) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'sistema', 'prueba_a', 'x', '203.0.113.9'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'sistema', 'prueba_b', 'x', '203.0.113.10');

-- Docente 1 (solo Universidad A)
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
set local role authenticated;
select pg_temp.eq('la vista solo muestra su universidad', $q$select string_agg(accion, ',') from public.auditoria_docente_v where accion like 'prueba_%'$q$, 'prueba_a');
select pg_temp.eq('la tabla directa también solo la suya', $q$select count(*)::text from public.registro_auditoria where accion like 'prueba_%'$q$, '1');
select pg_temp.eq('puede leer las columnas permitidas', $q$select accion from public.registro_auditoria where accion = 'prueba_a'$q$, 'prueba_a');
select pg_temp.debe_fallar('no puede leer la IP en la tabla', $q$select ip from public.registro_auditoria$q$, '%permission denied%');
select pg_temp.debe_fallar('no puede leer * de la tabla (incluye ip)', $q$select * from public.registro_auditoria$q$, '%permission denied%');
select pg_temp.debe_fallar('la vista no tiene columna ip', $q$select ip from public.auditoria_docente_v$q$, '%ip%');
select pg_temp.debe_fallar('no puede insertar', $q$insert into public.registro_auditoria (actor_tipo, accion) values ('docente','x')$q$, '%permission denied%');
select pg_temp.debe_fallar('no puede modificar', $q$update public.registro_auditoria set accion = 'z'$q$, '%permission denied%');
select pg_temp.debe_fallar('no puede borrar', $q$delete from public.registro_auditoria$q$, '%permission denied%');
reset role;

-- Docente sin vínculo: 0 filas
select set_config('request.jwt.claims', '{"sub":"d3000000-0000-0000-0000-000000000003","aal":"aal2"}', true);
set local role authenticated;
select pg_temp.eq('sin vínculo ve 0 filas', $q$select count(*)::text from public.auditoria_docente_v$q$, '0');
reset role;

-- Anónimo: nada
set local role anon;
select pg_temp.debe_fallar('anon no lee la vista', $q$select count(*) from public.auditoria_docente_v$q$, '%permission denied%');
select pg_temp.debe_fallar('anon no lee la tabla', $q$select count(*) from public.registro_auditoria$q$, '%permission denied%');
reset role;

-- La tabla sigue siendo solo de inserción, incluso para el dueño
select pg_temp.debe_fallar('trigger: no se actualiza', $q$update public.registro_auditoria set accion = 'z'$q$, '%no se puede modificar%');
select pg_temp.debe_fallar('trigger: no se borra', $q$delete from public.registro_auditoria$q$, '%no se puede modificar%');

-- El servidor (service_role) sigue viendo la IP
set local role service_role;
select pg_temp.eq('service_role ve la IP recortada (0036)', $q$select ip from public.registro_auditoria where accion = 'prueba_a'$q$, '203.0.113.0');
reset role;

rollback;
