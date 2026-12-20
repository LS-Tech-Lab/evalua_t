-- Pruebas de la migración 0041: clonar un examen. Después de las migraciones 0001 a 0041.
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/tests/clonar_evaluacion.sql
begin;
create function pg_temp.val(p_sql text) returns text language plpgsql as $$ declare r text; begin execute p_sql into r; return r; end $$;
create function pg_temp.eq(p_nombre text, p_sql text, p_esperado text) returns void language plpgsql as $$
declare r text := pg_temp.val(p_sql);
begin
  if r is distinct from p_esperado then raise exception 'FALLO: % (esperado %, real %)', p_nombre, p_esperado, r; end if;
  raise notice 'OK  % = %', p_nombre, r;
end $$;
create function pg_temp.debe_fallar(p_nombre text, p_sql text, p_patron text default '%') returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm ilike p_patron then raise notice 'OK  % (falló como debe: %)', p_nombre, left(sqlerrm, 70); return; end if;
    raise exception 'FALLO: "%" falló por otra razón: % (esperaba %)', p_nombre, sqlerrm, p_patron;
  end;
  raise exception 'FALLO: "%" debía fallar y no falló', p_nombre;
end $$;

insert into public.universidad (id, nombre, sigla) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Universidad A', 'UA'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Universidad B', 'UB');
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001'), ('d2000000-0000-0000-0000-000000000002');
insert into public.docente (id, nombre, correo) values
  ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com'),
  ('d2000000-0000-0000-0000-000000000002', 'Docente Dos', 'dos@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('d2000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A', 'BD', '2026-2');
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Ana A', 'cifrada-ana', 'busq-ana', 'h', 'd1000000-0000-0000-0000-000000000001') as ana \gset

insert into public.evaluacion (id, universidad_id, curso_id, tipo, titulo, instrucciones, nota_maxima, tiempo_limite_min, intentos, aleatorio_preguntas, aleatorio_opciones,
                               mostrar_detalle, nota_al_entregar, mostrar_correctas, bloquear_copia_pega, abre_en, cierra_en, max_archivos, tam_max_mb) values
  ('e1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'examen', 'Parcial 1', 'Lee bien', 20, 45, 2, true, true,
   true, true, 'al_entregar', true, now() - interval '1 hour', now() + interval '2 days', 1, 1),
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'taller', 'Taller 1', '', 20, null, 1, false, false,
   false, false, 'nunca', false, now() - interval '1 hour', now() + interval '2 days', 1, 1);
insert into public.evaluacion_pregunta (id, universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones, seccion, dificultad, pide_justificacion) values
  ('ee000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 1, 'opcion_multiple', 'P1', 5,
   '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]', 'parte_1', 'facil', true),
  ('ee000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 2, 'ensayo', 'P2', 15, '[]', null, null, false);
update public.evaluacion set estado = 'publicada' where id = 'e1000000-0000-0000-0000-000000000001';
-- un estudiante ya empezó el original (la copia no debe heredar nada de esto)
select public.iniciar_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001') as i1 \gset

select public.clonar_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001') as c \gset

select pg_temp.eq('la copia es borrador', format($q$select estado from public.evaluacion where id = %L$q$, :'c'), 'borrador');
select pg_temp.eq('título con (copia)', format($q$select titulo from public.evaluacion where id = %L$q$, :'c'), 'Parcial 1 (copia)');
select pg_temp.eq('sin fechas', format($q$select (abre_en is null and cierra_en is null)::text from public.evaluacion where id = %L$q$, :'c'), 'true');
select pg_temp.eq('sin notas publicadas ni elegidos', format($q$select (not notas_publicadas and not solo_elegidos)::text from public.evaluacion where id = %L$q$, :'c'), 'true');
select pg_temp.eq('conserva configuración', format($q$select concat_ws('|', tiempo_limite_min, intentos, aleatorio_preguntas, aleatorio_opciones, mostrar_detalle, nota_al_entregar, mostrar_correctas, bloquear_copia_pega, nota_maxima, instrucciones) from public.evaluacion where id = %L$q$, :'c'),
  '45|2|t|t|t|t|al_entregar|t|20.00|Lee bien');
select pg_temp.eq('copia las 2 preguntas con ids nuevos', format($q$select count(*)::text from public.evaluacion_pregunta where evaluacion_id = %L and id not in ('ee000000-0000-0000-0000-000000000001','ee000000-0000-0000-0000-000000000002')$q$, :'c'), '2');
select pg_temp.eq('conserva sección, dificultad y justificación', format($q$select concat_ws('|', seccion, dificultad, pide_justificacion, puntaje) from public.evaluacion_pregunta where evaluacion_id = %L and orden = 1$q$, :'c'), 'parte_1|facil|t|5.00');
select pg_temp.eq('el original no cambia', $q$select count(*)::text from public.evaluacion_pregunta where evaluacion_id = 'e1000000-0000-0000-0000-000000000001'$q$, '2');
select pg_temp.eq('no copia intentos', format($q$select count(*)::text from public.intento_examen where evaluacion_id = %L$q$, :'c'), '0');
select pg_temp.eq('deja auditoría', format($q$select count(*)::text from public.registro_auditoria where accion = 'clonar_evaluacion' and entidad_id = %L$q$, :'c'), '1');
select pg_temp.eq('la copia se puede borrar (es borrador)', format($q$select count(*)::text from public.evaluacion where id = %L$q$, :'c'), '1');

select pg_temp.debe_fallar('un taller no se clona', $q$select public.clonar_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001')$q$, '%solo_examen%');
select pg_temp.debe_fallar('otra universidad no puede clonar', $q$select public.clonar_evaluacion('bbbbbbbb-0000-0000-0000-000000000002', 'e1000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000002')$q$, '%no_disponible%');
select pg_temp.debe_fallar('un docente ajeno a la universidad no puede', $q$select public.clonar_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000002')$q$, '%no_disponible%');
select pg_temp.eq('anon no ejecuta', $q$select has_function_privilege('anon', 'public.clonar_evaluacion(uuid,uuid,uuid)', 'execute')::text$q$, 'false');
select pg_temp.eq('authenticated no ejecuta', $q$select has_function_privilege('authenticated', 'public.clonar_evaluacion(uuid,uuid,uuid)', 'execute')::text$q$, 'false');
select pg_temp.eq('service_role sí', $q$select has_function_privilege('service_role', 'public.clonar_evaluacion(uuid,uuid,uuid)', 'execute')::text$q$, 'true');
rollback;
