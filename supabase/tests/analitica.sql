-- Pruebas de la migración 0025: analítica del curso.
-- Uso (después de las migraciones 0001 a 0025, desde la raíz del proyecto): psql -v ON_ERROR_STOP=1 -f supabase/tests/analitica.sql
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

create temp table ids (k text primary key, v uuid);

-- ---------- datos base ----------
insert into public.universidad (id, nombre, sigla) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Universidad A', 'UA'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Universidad B', 'UB');
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001'), ('d2000000-0000-0000-0000-000000000002');
insert into public.docente (id, nombre, correo) values
  ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com'),
  ('d2000000-0000-0000-0000-000000000002', 'Docente Dos', 'dos@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('d1000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002'),
  ('d2000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A', 'BD', '2026-2'),
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Curso B', 'BD', '2026-2');
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Ana A',   'cifrada-ana',   'busq-ana',   'h', 'd1000000-0000-0000-0000-000000000001') as ana \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Beto A',  'cifrada-beto',  'busq-beto',  'h', 'd1000000-0000-0000-0000-000000000001') as beto \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Carla A', 'cifrada-carla', 'busq-carla', 'h', 'd1000000-0000-0000-0000-000000000001') as carla \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Dani A',  'cifrada-dani',  'busq-dani',  'h', 'd1000000-0000-0000-0000-000000000001') as dani \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Eli A',   'cifrada-eli',   'busq-eli',   'h', 'd1000000-0000-0000-0000-000000000001') as eli \gset

-- Banco con temas (para el tema de las preguntas de examen)
insert into public.pregunta (id, universidad_id, curso_id, tipo, enunciado, puntaje, tema, opciones, respuestas_aceptadas) values
 ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'opcion_multiple', 'P1', 5, 'Claves',
  '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]', '{}'),
 ('c1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'opcion_multiple', 'P2', 5, 'Claves',
  '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]', '{}'),
 ('c1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'opcion_multiple', 'P3', 5, 'SQL',
  '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]', '{}');

-- Examen E1 (5 preguntas; ep4 viene de una pregunta que ya no existe; ep5 es ensayo) y taller T1
insert into public.evaluacion (id, universidad_id, curso_id, tipo, titulo, nota_maxima, abre_en, cierra_en, max_archivos, tam_max_mb) values
  ('e1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'examen', 'Examen 1', 20, now() + interval '1 hour', now() + interval '2 days', 1, 1),
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'taller', 'Taller 1', 20, now() - interval '1 hour', now() + interval '2 days', 1, 1);
insert into public.evaluacion_pregunta (id, universidad_id, evaluacion_id, orden, pregunta_origen_id, tipo, enunciado, puntaje, opciones) values
  ('ee000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 1, 'c1000000-0000-0000-0000-000000000001', 'opcion_multiple', 'P1', 5, '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]'),
  ('ee000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 2, 'c1000000-0000-0000-0000-000000000002', 'opcion_multiple', 'P2', 5, '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]'),
  ('ee000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 3, 'c1000000-0000-0000-0000-000000000003', 'opcion_multiple', 'P3', 5, '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]'),
  ('ee000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 4, 'c9999999-0000-0000-0000-000000000099', 'opcion_multiple', 'P4', 5, '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]'),
  ('ee000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 5, null, 'ensayo', 'P5', 5, '[]');
update public.evaluacion set estado = 'publicada' where id in ('e1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001');

-- Entregas del taller (Ana, Carla y Dani; Beto no entrega)
select archivo_id as a1 from public.preparar_archivo_entrega(:'ana',   'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'a.db', 1000) \gset
select public.confirmar_archivo_entrega(:'ana',   'aaaaaaaa-0000-0000-0000-000000000001', :'a1', 1000);
select archivo_id as a2 from public.preparar_archivo_entrega(:'carla', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c.db', 1000) \gset
select public.confirmar_archivo_entrega(:'carla', 'aaaaaaaa-0000-0000-0000-000000000001', :'a2', 1000);
select archivo_id as a3 from public.preparar_archivo_entrega(:'dani',  'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'd.db', 1000) \gset
select public.confirmar_archivo_entrega(:'dani',  'aaaaaaaa-0000-0000-0000-000000000001', :'a3', 1000);

-- Los datos del pasado se arman sin disparadores (la base real nunca deja publicar con fecha vencida).
set local session_replication_role = replica;
update public.evaluacion set abre_en = now() - interval '5 days', cierra_en = now() - interval '2 days' where id = 'e1000000-0000-0000-0000-000000000001';
update public.evaluacion set abre_en = now() - interval '5 days', cierra_en = now() - interval '1 day'  where id = 'f1000000-0000-0000-0000-000000000001';
update public.entrega set nota = case membresia_id when :'ana' then 17 when :'carla' then 5 when :'dani' then 10 end where evaluacion_id = 'f1000000-0000-0000-0000-000000000001';

create function pg_temp.intento(p_m uuid, p_num int, p_nota numeric, p_pend int default 0) returns uuid language plpgsql as $$
declare i uuid := gen_random_uuid();
begin
  insert into public.intento_examen (id, universidad_id, evaluacion_id, membresia_id, numero, iniciado_en, vence_en, enviado_en, estado, puntos_obtenidos, puntos_posibles, pendientes, nota)
  values (i, 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', p_m, p_num, now() - interval '3 days', now() - interval '3 days' + interval '1 hour',
          now() - interval '3 days', 'enviado', p_nota, 20, p_pend, case when p_pend = 0 then p_nota end);
  return i;
end $$;
create function pg_temp.resp(p_i uuid, p_ep int, p_ok boolean) returns void language sql as $$
  insert into public.respuesta (universidad_id, intento_id, evaluacion_pregunta_id, valor, es_correcta, puntaje)
  values ('aaaaaaaa-0000-0000-0000-000000000001', p_i, ('ee000000-0000-0000-0000-00000000000' || p_ep)::uuid,
          jsonb_build_object('opcion', case when p_ok then 'a' else 'b' end), p_ok, case when p_ok then 5 else 0 end) $$;

-- Ana: todo bien (18). Beto: #1 nota 8 (P1, P2 bien) y #2 nota 4 (solo P1 bien) → cuenta el mejor (#1); P3 mal, P4 sin responder.
-- Dani: todo bien (20). Carla: no hizo el examen. Eli está retirada pero tiene intento (no debe contar).
select pg_temp.intento(:'ana', 1, 18) as i_ana \gset
select pg_temp.resp(:'i_ana', 1, true), pg_temp.resp(:'i_ana', 2, true), pg_temp.resp(:'i_ana', 3, true), pg_temp.resp(:'i_ana', 4, true);
select pg_temp.intento(:'beto', 1, 8) as i_b1 \gset
select pg_temp.resp(:'i_b1', 1, true), pg_temp.resp(:'i_b1', 2, true), pg_temp.resp(:'i_b1', 3, false);
select pg_temp.intento(:'beto', 2, 4) as i_b2 \gset
select pg_temp.resp(:'i_b2', 1, true), pg_temp.resp(:'i_b2', 2, false), pg_temp.resp(:'i_b2', 3, false);
select pg_temp.intento(:'dani', 1, 20) as i_dani \gset
select pg_temp.resp(:'i_dani', 1, true), pg_temp.resp(:'i_dani', 2, true), pg_temp.resp(:'i_dani', 3, true), pg_temp.resp(:'i_dani', 4, true);
select pg_temp.intento(:'eli', 1, 20) as i_eli \gset
select pg_temp.resp(:'i_eli', 1, true), pg_temp.resp(:'i_eli', 3, true);

-- Práctica: Ana (2 de Claves: 1 bien y 1 mal; 1 de SQL bien). Eli (retirada) no debe contar.
insert into public.practica_sesion (id, universidad_id, curso_id, membresia_id, preguntas) values
  ('a5000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', :'ana', array[gen_random_uuid()]),
  ('a5000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', :'eli', array[gen_random_uuid()]);
insert into public.practica_respuesta (universidad_id, sesion_id, pregunta_id, tema, valor, es_correcta) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', gen_random_uuid(), 'Claves', '{"opcion":"a"}', true),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', gen_random_uuid(), 'Claves', '{"opcion":"b"}', false),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', gen_random_uuid(), 'SQL',    '{"opcion":"a"}', true),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000002', gen_random_uuid(), 'SQL',    '{"opcion":"a"}', true);
update public.matricula set estado = 'retirada' where membresia_id = :'eli';
set local session_replication_role = origin;

grant execute on all functions in schema pg_temp to public;

create function pg_temp.tema(p_tema text, p_fuente text, p_campo text) returns text language sql as $$
  select x ->> p_campo from jsonb_array_elements(public.analitica_temas('ca000000-0000-0000-0000-00000000000a')) x
   where x ->> 'tema' = p_tema and x ->> 'fuente' = p_fuente $$;
create function pg_temp.est(p_nombre text, p_campo text, p_umbral numeric default 50) returns text language sql as $$
  select x ->> p_campo from jsonb_array_elements(public.analitica_riesgo('ca000000-0000-0000-0000-00000000000a', p_umbral) -> 'estudiantes') x
   where x ->> 'nombre' = p_nombre $$;

-- =====================================================================
-- 1. Aciertos por tema
-- =====================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2","role":"authenticated"}', true);
select pg_temp.eq('Claves/examen: oportunidades (solo el mejor intento de cada estudiante)', $q$select pg_temp.tema('Claves', 'examen', 'total')$q$, '6');
select pg_temp.eq('Claves/examen: aciertos', $q$select pg_temp.tema('Claves', 'examen', 'aciertos')$q$, '6');
select pg_temp.eq('SQL/examen: oportunidades (Beto sin P3 correcta cuenta como fallo)', $q$select pg_temp.tema('SQL', 'examen', 'total')$q$, '3');
select pg_temp.eq('SQL/examen: aciertos', $q$select pg_temp.tema('SQL', 'examen', 'aciertos')$q$, '2');
select pg_temp.eq('Sin tema (pregunta del banco borrada): oportunidades', $q$select pg_temp.tema('Sin tema', 'examen', 'total')$q$, '3');
select pg_temp.eq('Sin tema: aciertos (P4 sin responder de Beto cuenta como fallo)', $q$select pg_temp.tema('Sin tema', 'examen', 'aciertos')$q$, '2');
select pg_temp.eq('el ensayo no cuenta', $q$select count(*)::text from jsonb_array_elements(public.analitica_temas('ca000000-0000-0000-0000-00000000000a')) x where x ->> 'fuente' = 'examen'$q$, '3');
select pg_temp.eq('Claves/práctica: total', $q$select pg_temp.tema('Claves', 'practica', 'total')$q$, '2');
select pg_temp.eq('Claves/práctica: aciertos', $q$select pg_temp.tema('Claves', 'practica', 'aciertos')$q$, '1');
select pg_temp.eq('SQL/práctica: solo Ana (Eli está retirada)', $q$select pg_temp.tema('SQL', 'practica', 'total')$q$, '1');
select pg_temp.eq('Eli retirada no cuenta en exámenes (Claves sigue en 6)', $q$select pg_temp.tema('Claves', 'examen', 'total')$q$, '6');

-- =====================================================================
-- 2. Estudiantes en riesgo (umbral 50)
-- =====================================================================
select pg_temp.eq('solo estudiantes activos (Eli retirada no aparece)', $q$select jsonb_array_length(public.analitica_riesgo('ca000000-0000-0000-0000-00000000000a') -> 'estudiantes')::text$q$, '4');
select pg_temp.eq('cuenta las evaluaciones consideradas', $q$select public.analitica_riesgo('ca000000-0000-0000-0000-00000000000a') ->> 'evaluaciones'$q$, '2');
select pg_temp.eq('Ana: sin riesgo', $q$select pg_temp.est('Ana A', 'nivel')$q$, 'ninguno');
select pg_temp.eq('Ana: promedio (90 y 85 → 87.5)', $q$select pg_temp.est('Ana A', 'promedio')$q$, '87.5');
select pg_temp.eq('Beto: riesgo alto', $q$select pg_temp.est('Beto A', 'nivel')$q$, 'alto');
select pg_temp.eq('Beto: razones', $q$select pg_temp.est('Beto A', 'razones')$q$, '["promedio_bajo", "sin_presentar"]');
select pg_temp.eq('Beto: promedio usa su mejor intento (8 de 20 = 40)', $q$select pg_temp.est('Beto A', 'promedio')$q$, '40.0');
select pg_temp.eq('Beto: no entregó el taller', $q$select pg_temp.est('Beto A', 'faltantes')$q$, '1');
select pg_temp.eq('Carla: riesgo alto', $q$select pg_temp.est('Carla A', 'nivel')$q$, 'alto');
select pg_temp.eq('Carla: no hizo el examen', $q$select pg_temp.est('Carla A', 'faltantes')$q$, '1');
select pg_temp.eq('Dani: riesgo medio por caída', $q$select pg_temp.est('Dani A', 'nivel') || ' ' || pg_temp.est('Dani A', 'razones')$q$, 'medio ["caida"]');
select pg_temp.eq('Dani: última y penúltima nota', $q$select pg_temp.est('Dani A', 'ultima') || '/' || pg_temp.est('Dani A', 'penultima')$q$, '50.0/100.0');
select pg_temp.eq('con umbral 30 Beto ya no tiene promedio bajo (queda medio)', $q$select pg_temp.est('Beto A', 'nivel', 30) || ' ' || pg_temp.est('Beto A', 'razones', 30)$q$, 'medio ["sin_presentar"]');
select pg_temp.debe_fallar('umbral fuera de rango', $q$select public.analitica_riesgo('ca000000-0000-0000-0000-00000000000a', 101)$q$, '%entre 0 y 100%');
select pg_temp.debe_fallar('umbral negativo', $q$select public.analitica_riesgo('ca000000-0000-0000-0000-00000000000a', -1)$q$, '%entre 0 y 100%');

-- Una evaluación todavía abierta no cuenta como «sin presentar»
reset role;
insert into public.evaluacion (id, universidad_id, curso_id, tipo, titulo, nota_maxima, abre_en, cierra_en, max_archivos, tam_max_mb) values
  ('f2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'taller', 'Taller abierto', 20, now() - interval '1 hour', now() + interval '3 days', 1, 1);
update public.evaluacion set estado = 'publicada' where id = 'f2000000-0000-0000-0000-000000000002';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2","role":"authenticated"}', true);
select pg_temp.eq('taller abierto: nadie suma faltantes por él (Beto sigue en 1)', $q$select pg_temp.est('Beto A', 'faltantes')$q$, '1');
select pg_temp.eq('pero sí cuenta como evaluación', $q$select public.analitica_riesgo('ca000000-0000-0000-0000-00000000000a') ->> 'evaluaciones'$q$, '3');
reset role;
set local session_replication_role = replica;
delete from public.evaluacion where id = 'f2000000-0000-0000-0000-000000000002';
set local session_replication_role = origin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2","role":"authenticated"}', true);

-- =====================================================================
-- 3. Permisos y aislamiento
-- =====================================================================
select pg_temp.eq('el docente de A también puede pedir el curso B (es suyo)', $q$select public.analitica_riesgo('cb000000-0000-0000-0000-00000000000b') ->> 'evaluaciones'$q$, '0');
select set_config('request.jwt.claims', '{"sub":"d2000000-0000-0000-0000-000000000002","aal":"aal2","role":"authenticated"}', true);
select pg_temp.debe_fallar('docente de B no ve los temas de A', $q$select public.analitica_temas('ca000000-0000-0000-0000-00000000000a')$q$, '%No autorizado%');
select pg_temp.debe_fallar('docente de B no ve el riesgo de A', $q$select public.analitica_riesgo('ca000000-0000-0000-0000-00000000000a')$q$, '%No autorizado%');
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal1","role":"authenticated"}', true);
select pg_temp.debe_fallar('sin segundo factor no ve los temas', $q$select public.analitica_temas('ca000000-0000-0000-0000-00000000000a')$q$, '%No autorizado%');
select pg_temp.debe_fallar('sin segundo factor no ve el riesgo', $q$select public.analitica_riesgo('ca000000-0000-0000-0000-00000000000a')$q$, '%No autorizado%');
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2","role":"authenticated"}', true);
select pg_temp.debe_fallar('curso inexistente', $q$select public.analitica_temas(gen_random_uuid())$q$, '%No autorizado%');
reset role;
set local role anon;
select pg_temp.debe_fallar('anon no llama analitica_temas', $q$select public.analitica_temas(gen_random_uuid())$q$, '%permission denied%');
select pg_temp.debe_fallar('anon no llama analitica_riesgo', $q$select public.analitica_riesgo(gen_random_uuid())$q$, '%permission denied%');
reset role;

-- Solo lectura: nada de lo anterior cambió notas ni intentos
select pg_temp.eq('las notas siguen intactas', $q$select string_agg(nota::text, ',' order by nota) from public.intento_examen where universidad_id = 'aaaaaaaa-0000-0000-0000-000000000001'$q$, '4.00,8.00,18.00,20.00,20.00');

do $$ begin raise notice 'TODAS LAS PRUEBAS DE LA MIGRACIÓN 0025 PASARON'; end $$;
rollback;
