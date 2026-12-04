-- Pruebas de las clases interactivas (migración 0018). Después de 0001 a 0018.
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/tests/clases.sql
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
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001');   -- solo la A
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A1', 'GER', '2026-2'),
  ('ca000000-0000-0000-0000-00000000000c', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A2', 'BDD', '2026-2'),
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Curso B',  'GER', '2026-2');
-- Ana y Juan en el curso A1; Luis solo en el A2; Eva en la universidad B.
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'ANA', 'c1', 'b1', 'h1', 'd1000000-0000-0000-0000-000000000001') as ana \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'JUAN', 'c2', 'b2', 'h2', 'd1000000-0000-0000-0000-000000000001') as juan \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000c', 'LUIS', 'c3', 'b3', 'h3', 'd1000000-0000-0000-0000-000000000001') as luis \gset
select public.alta_membresia('bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'EVA', 'c4', 'b4', 'h4', 'd1000000-0000-0000-0000-000000000001') as eva \gset

insert into public.clase (id, universidad_id, curso_id, titulo, archivo, total_diapositivas, publicada, orden) values
  ('c1a00000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Clase publicada', 'clase-uno', 10, true, 1),
  ('c1a00000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Clase en borrador', 'clase-dos', 5, false, 2),
  ('c1a00000-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'Clase de B', 'clase-b', 8, true, 1);

-- 1. Quién ve qué
select pg_temp.eq('Ana ve solo la clase publicada de su curso',
  format($q$select count(*)::text from public.listar_clases_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a')$q$, :'ana'), '1');
select pg_temp.eq('el avance inicial es la diapositiva 1, sin completar',
  format($q$select diapositiva || '/' || maxima || '/' || completada from public.listar_clases_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a')$q$, :'ana'), '1/0/false');
select pg_temp.eq('Luis (otro curso) no ve nada del curso A1',
  format($q$select count(*)::text from public.listar_clases_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a')$q$, :'luis'), '0');
select pg_temp.eq('Eva (otra universidad) no ve nada aunque pida el curso A1',
  format($q$select count(*)::text from public.listar_clases_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a')$q$, :'eva'), '0');
select pg_temp.eq('Eva sí ve la clase de su universidad',
  format($q$select count(*)::text from public.listar_clases_estudiante(%L, 'bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b')$q$, :'eva'), '1');

-- 2. Acceso a una clase
select pg_temp.eq('Ana accede a la clase publicada',
  format($q$select archivo from public.acceso_clase_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1a00000-0000-0000-0000-000000000001')$q$, :'ana'), 'clase-uno');
select pg_temp.debe_fallar('Ana no accede a la clase en borrador',
  format($q$select * from public.acceso_clase_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1a00000-0000-0000-0000-000000000002')$q$, :'ana'), '%clase_no_disponible%');
select pg_temp.debe_fallar('Luis (sin matrícula en ese curso) no accede',
  format($q$select * from public.acceso_clase_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1a00000-0000-0000-0000-000000000001')$q$, :'luis'), '%clase_no_disponible%');
select pg_temp.debe_fallar('Eva no accede a una clase de otra universidad',
  format($q$select * from public.acceso_clase_estudiante(%L, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1a00000-0000-0000-0000-000000000001')$q$, :'eva'), '%clase_no_disponible%');
select pg_temp.debe_fallar('Eva no accede diciendo que es de la universidad A',
  format($q$select * from public.acceso_clase_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1a00000-0000-0000-0000-000000000001')$q$, :'eva'), '%clase_no_disponible%');

-- 3. Avance
select public.guardar_avance_clase(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1a00000-0000-0000-0000-000000000001', 6);
select pg_temp.eq('guardó la diapositiva 6',
  format($q$select diapositiva || '/' || maxima || '/' || completada from public.clase_avance where membresia_id = %L$q$, :'ana'), '6/6/false');
select public.guardar_avance_clase(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1a00000-0000-0000-0000-000000000001', 3);
select pg_temp.eq('volver atrás cambia dónde se quedó pero no la más lejana',
  format($q$select diapositiva || '/' || maxima || '/' || completada from public.clase_avance where membresia_id = %L$q$, :'ana'), '3/6/false');
select public.guardar_avance_clase(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1a00000-0000-0000-0000-000000000001', 99);
select pg_temp.eq('pasarse del final se recorta y completa la clase',
  format($q$select diapositiva || '/' || maxima || '/' || completada from public.clase_avance where membresia_id = %L$q$, :'ana'), '10/10/true');
select public.guardar_avance_clase(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1a00000-0000-0000-0000-000000000001', -5);
select pg_temp.eq('un número negativo se lleva a 1 y la clase sigue completada',
  format($q$select diapositiva || '/' || maxima || '/' || completada from public.clase_avance where membresia_id = %L$q$, :'ana'), '1/10/true');
select pg_temp.eq('el avance de Juan no se tocó',
  format($q$select count(*)::text from public.clase_avance where membresia_id = %L$q$, :'juan'), '0');
select pg_temp.debe_fallar('Luis no puede guardar avance en una clase que no es de su curso',
  format($q$select public.guardar_avance_clase(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1a00000-0000-0000-0000-000000000001', 2)$q$, :'luis'), '%clase_no_disponible%');
select pg_temp.debe_fallar('no se guarda avance en una clase en borrador',
  format($q$select public.guardar_avance_clase(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1a00000-0000-0000-0000-000000000002', 2)$q$, :'ana'), '%clase_no_disponible%');

-- 4. Matrícula retirada: pierde el acceso
update public.matricula set estado = 'retirada' where membresia_id = :'juan' and curso_id = 'ca000000-0000-0000-0000-00000000000a';
select pg_temp.debe_fallar('un estudiante retirado del curso ya no accede',
  format($q$select * from public.acceso_clase_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1a00000-0000-0000-0000-000000000001')$q$, :'juan'), '%clase_no_disponible%');

-- 5. Reglas de la tabla
select pg_temp.debe_fallar('una clase no puede cambiar de curso',
  $q$update public.clase set curso_id = 'ca000000-0000-0000-0000-00000000000c' where id = 'c1a00000-0000-0000-0000-000000000001'$q$, '%curso_fijo%');
select pg_temp.debe_fallar('una clase no puede pasar a otra universidad',
  $q$update public.clase set universidad_id = 'bbbbbbbb-0000-0000-0000-000000000002' where id = 'c1a00000-0000-0000-0000-000000000001'$q$, '%');
select pg_temp.debe_fallar('el curso y la clase deben ser de la misma universidad (clave compuesta)',
  $q$insert into public.clase (universidad_id, curso_id, titulo, archivo, total_diapositivas) values ('bbbbbbbb-0000-0000-0000-000000000002', 'ca000000-0000-0000-0000-00000000000a', 'Cruzada', 'cruzada', 3)$q$, '%foreign key%');
select pg_temp.debe_fallar('archivo con barras o puntos (no puede apuntar a otra ruta)',
  $q$insert into public.clase (universidad_id, curso_id, titulo, archivo, total_diapositivas) values ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Mala', '../secreto', 3)$q$, '%check%');
select pg_temp.debe_fallar('color inválido',
  $q$insert into public.clase (universidad_id, curso_id, titulo, archivo, total_diapositivas, color) values ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Mala', 'mala', 3, 'red')$q$, '%check%');
select pg_temp.debe_fallar('no se repite el archivo en el mismo curso',
  $q$insert into public.clase (universidad_id, curso_id, titulo, archivo, total_diapositivas) values ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Otra', 'clase-uno', 3)$q$, '%unique%');

-- 6. Auditoría de cambios del docente (antes y después)
update public.clase set publicada = true where id = 'c1a00000-0000-0000-0000-000000000002';
select pg_temp.eq('publicar una clase queda en la auditoría',
  $q$select count(*)::text from public.registro_auditoria where accion = 'update_clase' and entidad_id = 'c1a00000-0000-0000-0000-000000000002'$q$, '1');
select pg_temp.eq('la auditoría guarda el antes (borrador)',
  $q$select (detalle -> 'antes' ->> 'publicada') from public.registro_auditoria where accion = 'update_clase' and entidad_id = 'c1a00000-0000-0000-0000-000000000002'$q$, 'false');

-- 7. Permisos: el estudiante (anon/authenticated) no llama a las funciones; las tablas no se borran
select pg_temp.eq('authenticated no ejecuta acceso_clase_estudiante', $q$select has_function_privilege('authenticated', 'public.acceso_clase_estudiante(uuid,uuid,uuid)', 'execute')::text$q$, 'false');
select pg_temp.eq('anon no ejecuta guardar_avance_clase', $q$select has_function_privilege('anon', 'public.guardar_avance_clase(uuid,uuid,uuid,integer)', 'execute')::text$q$, 'false');
select pg_temp.eq('anon no ejecuta listar_clases_estudiante', $q$select has_function_privilege('anon', 'public.listar_clases_estudiante(uuid,uuid,uuid)', 'execute')::text$q$, 'false');
select pg_temp.eq('service_role sí ejecuta guardar_avance_clase', $q$select has_function_privilege('service_role', 'public.guardar_avance_clase(uuid,uuid,uuid,integer)', 'execute')::text$q$, 'true');
select pg_temp.eq('authenticated no puede borrar clases', $q$select has_table_privilege('authenticated', 'public.clase', 'delete')::text$q$, 'false');
select pg_temp.eq('authenticated no puede escribir avance', $q$select has_table_privilege('authenticated', 'public.clase_avance', 'insert')::text$q$, 'false');
select pg_temp.eq('anon no lee clases', $q$select has_table_privilege('anon', 'public.clase', 'select')::text$q$, 'false');

-- 8. RLS del docente (solo la universidad A)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2","role":"authenticated"}', true);
select pg_temp.eq('el docente ve las 2 clases de la universidad A (publicada y borrador)', $q$select count(*)::text from public.clase$q$, '2');
select pg_temp.eq('el docente no ve la clase de la universidad B', $q$select count(*)::text from public.clase where universidad_id = 'bbbbbbbb-0000-0000-0000-000000000002'$q$, '0');
select pg_temp.eq('el docente ve el avance de los estudiantes de A', $q$select count(*)::text from public.clase_avance$q$, '1');
select pg_temp.debe_fallar('el docente no crea clases en la universidad B',
  $q$insert into public.clase (universidad_id, curso_id, titulo, archivo, total_diapositivas) values ('bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'Intrusa', 'intrusa', 3)$q$, '%row-level security%');
select pg_temp.eq('el docente puede despublicar una clase de A', $q$with u as (update public.clase set publicada = false where id = 'c1a00000-0000-0000-0000-000000000001' returning 1) select count(*)::text from u$q$, '1');
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal1","role":"authenticated"}', true);
select pg_temp.eq('sin segundo factor (aal1) el docente no ve nada', $q$select count(*)::text from public.clase$q$, '0');
reset role;

rollback;
do $$ begin raise notice 'OK  todas las pruebas de clases (0018) pasaron'; end $$;
