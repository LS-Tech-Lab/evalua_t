-- Pruebas de reemplazar_clase (migración 0039). Después de 0001 a 0039.
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/tests/clases_reemplazar.sql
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

select public.registrar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'clase-uno-a1b2c3', 'Clase uno', 'Resumen viejo', 10, '#c4ee2e') as c1 \gset
select public.registrar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'clase-dos-d4e5f6', 'Clase dos', null, 12, '#c4ee2e') as c2 \gset
update public.clase set publicada = true where id = :'c1';
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'ANA', 'c1', 'b1', 'h1', 'd1000000-0000-0000-0000-000000000001') as ana \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'JUAN', 'c2', 'b2', 'h2', 'd1000000-0000-0000-0000-000000000001') as juan \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'LUIS', 'c3', 'b3', 'h3', 'd1000000-0000-0000-0000-000000000001') as luis \gset
-- Ana va por la 4, Juan llegó al final (10 de 10) y Luis va por la 8.
select public.guardar_avance_clase(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'c1', 4);
select public.guardar_avance_clase(:'juan', 'aaaaaaaa-0000-0000-0000-000000000001', :'c1', 10);
select public.guardar_avance_clase(:'luis', 'aaaaaaaa-0000-0000-0000-000000000001', :'c1', 8);
select pg_temp.eq('Juan la completó', format($q$select completada::text from public.clase_avance where clase_id = %L and membresia_id = %L$q$, :'c1', :'juan'), 'true');

-- 1. Otra universidad no puede reemplazarla ni sabiendo el id.
select pg_temp.debe_fallar('otra universidad',
  format($q$select public.reemplazar_clase('bbbbbbbb-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', %L, 'nuevo-1', 'Titulo', null, 6)$q$, :'c1'), '%clase_no_disponible%');
-- 2. Un docente que no pertenece a la universidad no puede.
select pg_temp.debe_fallar('docente ajeno',
  format($q$select public.reemplazar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000002', %L, 'nuevo-1', 'Titulo', null, 6)$q$, :'c1'), '%datos_invalidos%');
-- 3. Datos inválidos: nombre de archivo, título, total y resumen.
select pg_temp.debe_fallar('archivo con mayúsculas',
  format($q$select public.reemplazar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', %L, 'Nuevo-1', 'Titulo', null, 6)$q$, :'c1'), '%datos_invalidos%');
select pg_temp.debe_fallar('título muy corto',
  format($q$select public.reemplazar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', %L, 'nuevo-1', 'X', null, 6)$q$, :'c1'), '%datos_invalidos%');
select pg_temp.debe_fallar('total cero',
  format($q$select public.reemplazar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', %L, 'nuevo-1', 'Titulo', null, 0)$q$, :'c1'), '%datos_invalidos%');
select pg_temp.debe_fallar('total mayor que 500',
  format($q$select public.reemplazar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', %L, 'nuevo-1', 'Titulo', null, 501)$q$, :'c1'), '%datos_invalidos%');
select pg_temp.debe_fallar('resumen largo',
  format($q$select public.reemplazar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', %L, 'nuevo-1', 'Titulo', repeat('x', 401), 6)$q$, :'c1'), '%datos_invalidos%');
-- 4. El archivo nuevo no puede ser el de otra clase del mismo curso.
select pg_temp.debe_fallar('archivo de otra clase',
  format($q$select public.reemplazar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', %L, 'clase-dos-d4e5f6', 'Titulo', null, 6)$q$, :'c1'), '%clase_ya_existe%');
-- 5. Una clase que no existe.
select pg_temp.debe_fallar('no existe',
  $q$select public.reemplazar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-000000000000', 'nuevo-1', 'Titulo', null, 6)$q$, '%clase_no_disponible%');
select pg_temp.eq('nada cambió', $q$select archivo || '/' || total_diapositivas from public.clase where titulo = 'Clase uno'$q$, 'clase-uno-a1b2c3/10');
select pg_temp.eq('sin auditoría todavía', $q$select count(*)::text from public.registro_auditoria where accion = 'reemplazar_clase'$q$, '0');

-- 6. Camino normal (la clase está publicada y el total baja de 10 a 6): devuelve el archivo anterior.
select pg_temp.eq('devuelve el archivo anterior',
  format($q$select public.reemplazar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', %L, 'clase-uno-v2-aaaaaa', 'Clase uno corregida', 'Resumen nuevo', 6)$q$, :'c1'), 'clase-uno-a1b2c3');
select pg_temp.eq('mismo id, archivo, título, resumen y total',
  format($q$select archivo || '|' || titulo || '|' || resumen || '|' || total_diapositivas from public.clase where id = %L$q$, :'c1'), 'clase-uno-v2-aaaaaa|Clase uno corregida|Resumen nuevo|6');
select pg_temp.eq('sigue publicada y en su lugar',
  format($q$select publicada::text || '|' || orden from public.clase where id = %L$q$, :'c1'), 'true|1');
select pg_temp.eq('Ana conserva su lugar',
  format($q$select diapositiva || '/' || maxima || '/' || completada from public.clase_avance where clase_id = %L and membresia_id = %L$q$, :'c1', :'ana'), '4/4/false');
select pg_temp.eq('Juan queda en el nuevo final y completada',
  format($q$select diapositiva || '/' || maxima || '/' || completada from public.clase_avance where clase_id = %L and membresia_id = %L$q$, :'c1', :'juan'), '6/6/true');
select pg_temp.eq('Luis llegó al nuevo final: completada',
  format($q$select diapositiva || '/' || maxima || '/' || completada from public.clase_avance where clase_id = %L and membresia_id = %L$q$, :'c1', :'luis'), '6/6/true');
select pg_temp.eq('la otra clase no se tocó', $q$select archivo || '/' || total_diapositivas from public.clase where titulo = 'Clase dos'$q$, 'clase-dos-d4e5f6/12');
select pg_temp.eq('auditoría con los dos archivos y totales',
  $q$select detalle->>'archivo_anterior' || '>' || (detalle->>'archivo_nuevo') || '|' || (detalle->>'total_anterior') || '>' || (detalle->>'total_nuevo') || '|' || (detalle->>'avances_ajustados') from public.registro_auditoria where accion = 'reemplazar_clase'$q$,
  'clase-uno-a1b2c3>clase-uno-v2-aaaaaa|10>6|2');

-- 7. Una segunda vez: el total sube, el resumen se vacía y quien completó la clase sigue con ella completada.
select pg_temp.eq('segunda vez devuelve el anterior',
  format($q$select public.reemplazar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', %L, 'clase-uno-v3-bbbbbb', 'Clase uno corregida', null, 12)$q$, :'c1'), 'clase-uno-v2-aaaaaa');
select pg_temp.eq('resumen vacío y total 12',
  format($q$select coalesce(resumen, 'sin resumen') || '|' || total_diapositivas from public.clase where id = %L$q$, :'c1'), 'sin resumen|12');
select pg_temp.eq('Juan sigue completada con el total mayor',
  format($q$select diapositiva || '/' || completada from public.clase_avance where clase_id = %L and membresia_id = %L$q$, :'c1', :'juan'), '6/true');
select pg_temp.eq('Ana sigue sin completar',
  format($q$select completada::text from public.clase_avance where clase_id = %L and membresia_id = %L$q$, :'c1', :'ana'), 'false');
-- Puede conservar el mismo archivo (solo corregir título o total).
select pg_temp.eq('mismo archivo permitido',
  format($q$select public.reemplazar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', %L, 'clase-uno-v3-bbbbbb', 'Otro título', null, 12)$q$, :'c1'), 'clase-uno-v3-bbbbbb');

-- 8. Permisos: solo service_role.
select pg_temp.eq('anon no puede', $q$select has_function_privilege('anon', 'public.reemplazar_clase(uuid,uuid,uuid,text,text,text,integer)', 'execute')::text$q$, 'false');
select pg_temp.eq('authenticated no puede', $q$select has_function_privilege('authenticated', 'public.reemplazar_clase(uuid,uuid,uuid,text,text,text,integer)', 'execute')::text$q$, 'false');
select pg_temp.eq('service_role sí', $q$select has_function_privilege('service_role', 'public.reemplazar_clase(uuid,uuid,uuid,text,text,text,integer)', 'execute')::text$q$, 'true');
rollback;
