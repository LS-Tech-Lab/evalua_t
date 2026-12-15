-- Pruebas de borrar_clase (migración 0032). Después de 0001 a 0032.
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/tests/clases_borrar.sql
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
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001'), ('d2000000-0000-0000-0000-000000000002');
insert into public.docente (id, nombre, correo) values
  ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com'), ('d2000000-0000-0000-0000-000000000002', 'Docente Dos', 'dos@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('d2000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A1', 'GER', '2026-2'),
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Curso B',  'GER', '2026-2');

select public.registrar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
  'clase-uno-a1b2c3', 'Clase uno', null, 10, '#c4ee2e') as c1 \gset
select public.registrar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
  'clase-dos-d4e5f6', 'Clase dos', null, 12, '#c4ee2e') as c2 \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'ANA', 'c1', 'b1', 'h1', 'd1000000-0000-0000-0000-000000000001') as ana \gset
update public.clase set publicada = true where id = :'c1';
select public.guardar_avance_clase(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'c1', 4);
select pg_temp.eq('hay avance guardado', $q$select count(*)::text from public.clase_avance$q$, '1');

-- 1. Otra universidad no puede borrarla ni siquiera sabiendo el id.
select pg_temp.debe_fallar('otra universidad',
  format($q$select public.borrar_clase('bbbbbbbb-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', %L)$q$, :'c1'), '%clase_no_disponible%');
-- 2. Un docente que no pertenece a la universidad no puede.
select pg_temp.debe_fallar('docente ajeno',
  format($q$select public.borrar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000002', %L)$q$, :'c1'), '%datos_invalidos%');
select pg_temp.eq('sigue habiendo 2 clases', $q$select count(*)::text from public.clase$q$, '2');
-- 3. Una clase que no existe.
select pg_temp.debe_fallar('no existe',
  $q$select public.borrar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-000000000000')$q$, '%clase_no_disponible%');

-- 4. Camino normal: borra la clase y su avance, devuelve el archivo y deja auditoría.
select pg_temp.eq('devuelve el archivo',
  format($q$select public.borrar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', %L)$q$, :'c1'), 'clase-uno-a1b2c3');
select pg_temp.eq('queda 1 clase', $q$select count(*)::text from public.clase$q$, '1');
select pg_temp.eq('la otra clase sigue', $q$select archivo from public.clase$q$, 'clase-dos-d4e5f6');
select pg_temp.eq('el avance se fue', $q$select count(*)::text from public.clase_avance$q$, '0');
select pg_temp.eq('auditoría con conteo', $q$select detalle->>'estudiantes_con_avance' || '/' || (detalle->>'publicada') || '/' || (detalle->>'titulo') from public.registro_auditoria where accion = 'borrar_clase'$q$, '1/true/Clase uno');
select pg_temp.eq('no se borra dos veces', $q$select count(*)::text from public.registro_auditoria where accion = 'borrar_clase'$q$, '1');
select pg_temp.debe_fallar('ya no existe',
  format($q$select public.borrar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', %L)$q$, :'c1'), '%clase_no_disponible%');

-- 5. Permisos: solo service_role
select pg_temp.eq('anon no puede', $q$select has_function_privilege('anon', 'public.borrar_clase(uuid,uuid,uuid)', 'execute')::text$q$, 'false');
select pg_temp.eq('authenticated no puede', $q$select has_function_privilege('authenticated', 'public.borrar_clase(uuid,uuid,uuid)', 'execute')::text$q$, 'false');
select pg_temp.eq('service_role sí', $q$select has_function_privilege('service_role', 'public.borrar_clase(uuid,uuid,uuid)', 'execute')::text$q$, 'true');
rollback;
