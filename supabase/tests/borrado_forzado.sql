-- Pruebas del borrado forzado (migración 0029): notas publicadas se pueden borrar con p_forzar; los sellos nunca. Después de 0001 a 0029.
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
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Prueba', 'PRU', '2026-2'),
  ('ca000000-0000-0000-0000-00000000000b', 'aaaaaaaa-0000-0000-0000-000000000001', 'Con sello', 'SEL', '2026-2'),
  ('ca000000-0000-0000-0000-00000000000c', 'bbbbbbbb-0000-0000-0000-000000000002', 'Otra universidad', 'OTR', '2026-2');
-- X en PRU; Y en SEL (con reporte sellado); W en PRU y SEL
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'ALUMNO PRUEBA UNO', 'cif-x', 'bus-x', 'h', 'd1000000-0000-0000-0000-000000000001') as x \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000b', 'ALUMNO SELLADO', 'cif-y', 'bus-y', 'h', 'd1000000-0000-0000-0000-000000000001') as y \gset

insert into public.evaluacion (id, universidad_id, curso_id, titulo, nota_maxima, abre_en, cierra_en) values
  ('e9000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Examen PRU', 20, now() - interval '1 hour', now() + interval '2 hours'),
  ('e9000000-0000-0000-0000-00000000000b', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000b', 'Examen SEL', 20, now() - interval '1 hour', now() + interval '2 hours');
insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones)
select 'aaaaaaaa-0000-0000-0000-000000000001', e, 1, 'opcion_multiple', '¿Cierto?', 20, '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]'
  from unnest(array['e9000000-0000-0000-0000-00000000000a','e9000000-0000-0000-0000-00000000000b']::uuid[]) e;
update public.evaluacion set estado = 'publicada' where id in ('e9000000-0000-0000-0000-00000000000a','e9000000-0000-0000-0000-00000000000b');
select public.iniciar_intento(:'x', 'aaaaaaaa-0000-0000-0000-000000000001', 'e9000000-0000-0000-0000-00000000000a') as ix \gset
select public.iniciar_intento(:'y', 'aaaaaaaa-0000-0000-0000-000000000001', 'e9000000-0000-0000-0000-00000000000b') as iy \gset
select public.crear_sello_reporte('aaaaaaaa-0000-0000-0000-000000000001', 'e9000000-0000-0000-0000-00000000000b', 'R-1A2B-3C4D-5E6F', repeat('c', 64), 1, null, 'd1000000-0000-0000-0000-000000000001');
insert into public.evento_intento (universidad_id, intento_id, tipo) values ('aaaaaaaa-0000-0000-0000-000000000001', :'ix', 'salida');


-- Notas publicadas en el examen de PRU (con la misma bandera que usa publicar_notas)
select set_config('app.pub_notas', '1', true);
update public.evaluacion set notas_publicadas = true where id = 'e9000000-0000-0000-0000-00000000000a';
select set_config('app.pub_notas', '', true);

select pg_temp.eq('simulacro marca notas publicadas', format($q$select (public.borrar_estudiante_total('aaaaaaaa-0000-0000-0000-000000000001', %L, 'd1000000-0000-0000-0000-000000000001', '', false))->'bloqueos'->>0$q$, :'x'), 'notas_publicadas');
select pg_temp.eq('y es forzable', format($q$select (public.borrar_estudiante_total('aaaaaaaa-0000-0000-0000-000000000001', %L, 'd1000000-0000-0000-0000-000000000001', '', false))->>'forzable'$q$, :'x'), 'true');
select pg_temp.debe_fallar('sin forzar no borra', format($q$select public.borrar_estudiante_total('aaaaaaaa-0000-0000-0000-000000000001', %L, 'd1000000-0000-0000-0000-000000000001', 'ALUMNO PRUEBA UNO', true)$q$, :'x'), '%notas_publicadas%');
select pg_temp.debe_fallar('forzar sigue pidiendo confirmación', format($q$select public.borrar_estudiante_total('aaaaaaaa-0000-0000-0000-000000000001', %L, 'd1000000-0000-0000-0000-000000000001', 'otro', true, true)$q$, :'x'), '%confirmacion%');
select pg_temp.eq('forzado borra al estudiante', format($q$select (public.borrar_estudiante_total('aaaaaaaa-0000-0000-0000-000000000001', %L, 'd1000000-0000-0000-0000-000000000001', 'ALUMNO PRUEBA UNO', true, true))->>'borrado'$q$, :'x'), 'true');
select pg_temp.eq('su intento ya no existe', format($q$select count(*)::text from public.intento_examen where id = %L$q$, :'ix'), '0');
select pg_temp.eq('la evaluación sigue publicada', $q$select notas_publicadas::text from public.evaluacion where id = 'e9000000-0000-0000-0000-00000000000a'$q$, 'true');
select pg_temp.eq('auditoría dice forzado', $q$select count(*)::text from public.registro_auditoria where accion = 'borrar_estudiante_total' and (detalle->>'forzado')::boolean$q$, '1');

-- Curso con notas publicadas: otro alumno e intento
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'ALUMNO DOS', 'cif-z', 'bus-z', 'h', 'd1000000-0000-0000-0000-000000000001') as z \gset
select public.iniciar_intento(:'z', 'aaaaaaaa-0000-0000-0000-000000000001', 'e9000000-0000-0000-0000-00000000000a');
select pg_temp.debe_fallar('curso con notas: no sin forzar', $q$select public.borrar_curso_total('aaaaaaaa-0000-0000-0000-000000000001','ca000000-0000-0000-0000-00000000000a','d1000000-0000-0000-0000-000000000001','PRU',true)$q$, '%notas_publicadas%');
select pg_temp.eq('curso forzado borra', $q$select (public.borrar_curso_total('aaaaaaaa-0000-0000-0000-000000000001','ca000000-0000-0000-0000-00000000000a','d1000000-0000-0000-0000-000000000001','PRU',true,true))->>'borrado'$q$, 'true');
select pg_temp.eq('curso ya no existe', $q$select count(*)::text from public.curso where id = 'ca000000-0000-0000-0000-00000000000a'$q$, '0');
select pg_temp.eq('sin evaluaciones', $q$select count(*)::text from public.evaluacion where curso_id = 'ca000000-0000-0000-0000-00000000000a'$q$, '0');

-- Los sellos nunca se pueden forzar
select pg_temp.eq('sello: no es forzable', $q$select (public.borrar_curso_total('aaaaaaaa-0000-0000-0000-000000000001','ca000000-0000-0000-0000-00000000000b','d1000000-0000-0000-0000-000000000001','SEL',false))->>'forzable'$q$, 'false');
select pg_temp.debe_fallar('curso con sello: ni forzando', $q$select public.borrar_curso_total('aaaaaaaa-0000-0000-0000-000000000001','ca000000-0000-0000-0000-00000000000b','d1000000-0000-0000-0000-000000000001','SEL',true,true)$q$, '%con_sello%');
select pg_temp.debe_fallar('estudiante con sello: ni forzando', format($q$select public.borrar_estudiante_total('aaaaaaaa-0000-0000-0000-000000000001', %L, 'd1000000-0000-0000-0000-000000000001', 'ALUMNO SELLADO', true, true)$q$, :'y'), '%con_sello%');

do $$ begin
  if has_function_privilege('anon', 'public.borrar_curso_total(uuid,uuid,uuid,text,boolean,boolean)', 'execute')
     or has_function_privilege('authenticated', 'public.borrar_estudiante_total(uuid,uuid,uuid,text,boolean,boolean)', 'execute') then
    raise exception 'FALLO: ejecutables por anon o authenticated'; end if;
  raise notice 'OK  permisos';
end $$;
rollback;
