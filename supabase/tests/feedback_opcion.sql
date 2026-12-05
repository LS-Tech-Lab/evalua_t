-- Pruebas de la migración 0022: explicación («feedback») por opción de respuesta.
-- Uso (después de las migraciones 0001 a 0022, desde la raíz del proyecto): psql -v ON_ERROR_STOP=1 -f supabase/tests/feedback_opcion.sql
begin;

create function pg_temp.debe_fallar(p_nombre text, p_sql text, p_patron text default '%') returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm ilike p_patron then
      raise notice 'OK  % (falló como debe: %)', p_nombre, left(sqlerrm, 70);
      return;
    end if;
    raise exception 'FALLO: "%" falló por otra razón: % (esperaba %)', p_nombre, sqlerrm, p_patron;
  end;
  raise exception 'FALLO: "%" debía fallar y no falló', p_nombre;
end $$;
create function pg_temp.val(p_sql text) returns text language plpgsql as $$
declare r text; begin execute p_sql into r; return r; end $$;
create function pg_temp.eq(p_nombre text, p_sql text, p_esperado text) returns void language plpgsql as $$
declare r text := pg_temp.val(p_sql);
begin
  if r is distinct from p_esperado then raise exception 'FALLO: % (esperado %, real %)', p_nombre, p_esperado, r; end if;
  raise notice 'OK  % = %', p_nombre, r;
end $$;
create function pg_temp.ok(p_nombre text, p_sql text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise notice 'OK  %', p_nombre;
exception when others then
  raise exception 'FALLO: "%" no debía fallar: %', p_nombre, sqlerrm;
end $$;

-- ---------- datos base ----------
insert into public.universidad (id, nombre, sigla) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Universidad A', 'UA');
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001');
insert into public.docente (id, nombre, correo) values ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A', 'BD', '2026-2');
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Ana A', 'cifrada-ana', 'busq-ana', 'h', 'd1000000-0000-0000-0000-000000000001') as ana \gset

-- =====================================================================
-- 1. Validación de la explicación en el banco y en los exámenes
-- =====================================================================
select pg_temp.ok('banco: opciones con explicación son válidas', $q$
  insert into public.pregunta (universidad_id, curso_id, tipo, enunciado, puntaje, opciones) values
   ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'opcion_multiple', '¿Qué es una clave primaria?', 1,
    '[{"id":"a","texto":"Identifica cada fila","correcta":true,"feedback":"Cada fila tiene un valor único."},{"id":"b","texto":"Un índice cualquiera","correcta":false,"feedback":"Un índice no obliga a que el valor sea único."}]')
$q$);
select pg_temp.ok('banco: una pregunta SIN explicación sigue siendo válida (compatibilidad)', $q$
  insert into public.pregunta (universidad_id, curso_id, tipo, enunciado, puntaje, opciones) values
   ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'opcion_multiple', 'Pregunta vieja', 1,
    '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]')
$q$);
select pg_temp.ok('banco: verdadero/falso con explicación solo en una opción', $q$
  insert into public.pregunta (universidad_id, curso_id, tipo, enunciado, puntaje, opciones) values
   ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'verdadero_falso', 'Una tabla puede no tener clave primaria.', 1,
    '[{"id":"v","texto":"Verdadero","correcta":true,"feedback":"Se puede crear, aunque no se recomienda."},{"id":"f","texto":"Falso","correcta":false}]')
$q$);
select pg_temp.eq('el banco guardó las 3 preguntas', $q$select count(*)::text from public.pregunta$q$, '3');

select pg_temp.debe_fallar('explicación de más de 500 caracteres',
  $q$insert into public.pregunta (universidad_id, curso_id, tipo, enunciado, puntaje, opciones) values
     ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'opcion_multiple', 'x', 1,
      jsonb_build_array(jsonb_build_object('id','a','texto','Sí','correcta',true,'feedback',repeat('x', 501)), jsonb_build_object('id','b','texto','No','correcta',false)))$q$,
  '%explicación de una opción%');
select pg_temp.ok('explicación de exactamente 500 caracteres',
  $q$insert into public.pregunta (universidad_id, curso_id, tipo, enunciado, puntaje, opciones) values
     ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'opcion_multiple', 'x500', 1,
      jsonb_build_array(jsonb_build_object('id','a','texto','Sí','correcta',true,'feedback',repeat('x', 500)), jsonb_build_object('id','b','texto','No','correcta',false)))$q$);
select pg_temp.debe_fallar('explicación solo con espacios',
  $q$insert into public.pregunta (universidad_id, curso_id, tipo, enunciado, puntaje, opciones) values
     ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'opcion_multiple', 'x', 1,
      '[{"id":"a","texto":"Sí","correcta":true,"feedback":"   "},{"id":"b","texto":"No","correcta":false}]')$q$,
  '%explicación de una opción%');
select pg_temp.debe_fallar('explicación que no es texto',
  $q$insert into public.pregunta (universidad_id, curso_id, tipo, enunciado, puntaje, opciones) values
     ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'opcion_multiple', 'x', 1,
      '[{"id":"a","texto":"Sí","correcta":true,"feedback":5},{"id":"b","texto":"No","correcta":false}]')$q$,
  '%explicación de una opción%');
select pg_temp.debe_fallar('las reglas de antes siguen: dos correctas',
  $q$insert into public.pregunta (universidad_id, curso_id, tipo, enunciado, puntaje, opciones) values
     ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'opcion_multiple', 'x', 1,
      '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":true}]')$q$,
  '%exactamente una%');
select pg_temp.debe_fallar('actualizar el banco con una explicación inválida',
  $q$update public.pregunta set opciones = '[{"id":"a","texto":"Sí","correcta":true,"feedback":""},{"id":"b","texto":"No","correcta":false}]' where enunciado = 'Pregunta vieja'$q$,
  '%explicación de una opción%');

-- =====================================================================
-- 2. Examen con tres preguntas (dos con explicación, una sin ella)
-- =====================================================================
insert into public.evaluacion (id, universidad_id, curso_id, titulo, nota_maxima, abre_en, cierra_en) values
 ('e2200000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
  'Examen con explicaciones', 20, now() - interval '1 hour', now() + interval '2 hours');

insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones) values
 ('aaaaaaaa-0000-0000-0000-000000000001', 'e2200000-0000-0000-0000-000000000001', 1, 'opcion_multiple', '¿Qué es una clave primaria?', 10,
  '[{"id":"a","texto":"Identifica cada fila","correcta":true,"feedback":"Cada fila tiene un valor único."},{"id":"b","texto":"Un índice cualquiera","correcta":false,"feedback":"Un índice no obliga a que el valor sea único."}]'),
 ('aaaaaaaa-0000-0000-0000-000000000001', 'e2200000-0000-0000-0000-000000000001', 2, 'verdadero_falso', 'Una tabla puede no tener clave primaria.', 5,
  '[{"id":"v","texto":"Verdadero","correcta":true,"feedback":"Se puede crear, aunque no se recomienda."},{"id":"f","texto":"Falso","correcta":false}]'),
 ('aaaaaaaa-0000-0000-0000-000000000001', 'e2200000-0000-0000-0000-000000000001', 3, 'opcion_multiple', 'Pregunta sin explicaciones', 5,
  '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]');

select pg_temp.debe_fallar('en un examen también se valida la explicación',
  $q$insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones) values
     ('aaaaaaaa-0000-0000-0000-000000000001', 'e2200000-0000-0000-0000-000000000001', 9, 'opcion_multiple', 'x', 1,
      jsonb_build_array(jsonb_build_object('id','a','texto','Sí','correcta',true,'feedback',repeat('x', 501)), jsonb_build_object('id','b','texto','No','correcta',false)))$q$,
  '%explicación de una opción%');

update public.evaluacion set estado = 'publicada' where id = 'e2200000-0000-0000-0000-000000000001';

-- =====================================================================
-- 3. Durante el examen el estudiante NO recibe ninguna explicación
-- =====================================================================
select public.iniciar_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'e2200000-0000-0000-0000-000000000001') as i_ana \gset
create temp table dd as select public.datos_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'i_ana') as d;
select pg_temp.eq('el estudiante recibe las 3 preguntas', $q$select jsonb_array_length((select d from dd) -> 'preguntas')::text$q$, '3');
select pg_temp.eq('mientras rinde no llega ninguna explicación ni la marca «correcta»',
  $q$select ((select d from dd)::text !~ 'feedback|Cada fila tiene|no obliga|aunque no se recomienda|"correcta"')::text$q$, 'true');

-- Ana se equivoca en las tres: a la 1 contesta «b», a la 2 «f», a la 3 «b».
select public.guardar_respuestas(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'i_ana', jsonb_build_array(
  jsonb_build_object('pregunta', (select id from public.evaluacion_pregunta where orden = 1 and evaluacion_id = 'e2200000-0000-0000-0000-000000000001'), 'valor', '{"opcion":"b"}'::jsonb),
  jsonb_build_object('pregunta', (select id from public.evaluacion_pregunta where orden = 2 and evaluacion_id = 'e2200000-0000-0000-0000-000000000001'), 'valor', '{"opcion":"f"}'::jsonb),
  jsonb_build_object('pregunta', (select id from public.evaluacion_pregunta where orden = 3 and evaluacion_id = 'e2200000-0000-0000-0000-000000000001'), 'valor', '{"opcion":"b"}'::jsonb))) is not null as guardado;
select public.enviar_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'i_ana');
select pg_temp.eq('la nota sigue calculándose igual (0 de 20)',
  format($q$select nota::text from public.intento_examen where id = %L$q$, :'i_ana'), '0.00');

create temp table ids as select :'ana'::uuid as ana, :'i_ana'::uuid as i;
create function pg_temp.res() returns jsonb language sql as
  $$select public.resultado_intento((select ana from pg_temp.ids), 'aaaaaaaa-0000-0000-0000-000000000001', (select i from pg_temp.ids))$$;
create function pg_temp.det() returns jsonb language sql as
  $$select public.detalle_resultado((select ana from pg_temp.ids), 'aaaaaaaa-0000-0000-0000-000000000001', 'e2200000-0000-0000-0000-000000000001')$$;

-- =====================================================================
-- 4. Resultado: la explicación sigue la misma regla que las respuestas correctas
-- =====================================================================
select pg_temp.eq('por defecto (nunca): no hay errores ni explicaciones',
  $q$select (pg_temp.res() -> 'errores' = '[]'::jsonb and pg_temp.res()::text not like '%feedback%')::text$q$, 'true');

update public.evaluacion set mostrar_correctas = 'al_entregar' where id = 'e2200000-0000-0000-0000-000000000001';
select pg_temp.eq('al entregar: salen los 3 errores', $q$select jsonb_array_length(pg_temp.res() -> 'errores')::text$q$, '3');
select pg_temp.eq('error 1: explicación de lo que marcó', $q$select pg_temp.res() -> 'errores' -> 0 ->> 'feedback_tu_respuesta'$q$, 'Un índice no obliga a que el valor sea único.');
select pg_temp.eq('error 1: explicación de la correcta', $q$select pg_temp.res() -> 'errores' -> 0 ->> 'feedback_correcta'$q$, 'Cada fila tiene un valor único.');
select pg_temp.eq('error 2 (verdadero/falso): lo marcado no tiene explicación', $q$select coalesce(pg_temp.res() -> 'errores' -> 1 ->> 'feedback_tu_respuesta', 'NULO')$q$, 'NULO');
select pg_temp.eq('error 2 (verdadero/falso): la correcta sí', $q$select pg_temp.res() -> 'errores' -> 1 ->> 'feedback_correcta'$q$, 'Se puede crear, aunque no se recomienda.');
select pg_temp.eq('error 3 (sin explicaciones): ambas vienen vacías',
  $q$select (pg_temp.res() -> 'errores' -> 2 ->> 'feedback_tu_respuesta' is null and pg_temp.res() -> 'errores' -> 2 ->> 'feedback_correcta' is null)::text$q$, 'true');
select pg_temp.eq('lo de antes no cambió: sigue trayendo la respuesta correcta',
  $q$select pg_temp.res() -> 'errores' -> 0 ->> 'correcta'$q$, 'Identifica cada fila');

update public.evaluacion set mostrar_correctas = 'al_cerrar' where id = 'e2200000-0000-0000-0000-000000000001';
select pg_temp.eq('al cerrar, antes del cierre: ninguna explicación',
  $q$select (pg_temp.res() -> 'errores' = '[]'::jsonb and pg_temp.res()::text not like '%feedback%')::text$q$, 'true');
update public.evaluacion set abre_en = now() - interval '3 hours', cierra_en = now() - interval '1 hour' where id = 'e2200000-0000-0000-0000-000000000001';
select pg_temp.eq('al cerrar, ya cerrada: aparece la explicación',
  $q$select pg_temp.res() -> 'errores' -> 0 ->> 'feedback_correcta'$q$, 'Cada fila tiene un valor único.');

-- =====================================================================
-- 5. «Ver mis respuestas» (detalle) con la misma regla
-- =====================================================================
select set_config('app.pub_notas', '1', true);
update public.evaluacion set notas_publicadas = true, mostrar_detalle = true where id = 'e2200000-0000-0000-0000-000000000001';
select set_config('app.pub_notas', '', true);

select pg_temp.eq('detalle (al cerrar, ya cerrada): explicación de lo marcado', $q$select pg_temp.det() -> 'preguntas' -> 0 ->> 'feedback_tu_respuesta'$q$, 'Un índice no obliga a que el valor sea único.');
select pg_temp.eq('detalle: explicación de la correcta', $q$select pg_temp.det() -> 'preguntas' -> 0 ->> 'feedback_correcta'$q$, 'Cada fila tiene un valor único.');
select pg_temp.eq('detalle: la pregunta sin explicaciones trae nulos',
  $q$select (pg_temp.det() -> 'preguntas' -> 2 ->> 'feedback_tu_respuesta' is null and pg_temp.det() -> 'preguntas' -> 2 ->> 'feedback_correcta' is null)::text$q$, 'true');

update public.evaluacion set mostrar_correctas = 'nunca' where id = 'e2200000-0000-0000-0000-000000000001';
select pg_temp.eq('detalle con «nunca»: no sale ninguna explicación ni la correcta',
  $q$select (pg_temp.det()::text !~ 'feedback|"correcta"')::text$q$, 'true');

do $$ begin raise notice 'TODAS LAS PRUEBAS DE LA MIGRACIÓN 0022 PASARON'; end $$;
rollback;
