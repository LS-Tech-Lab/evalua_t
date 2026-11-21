-- Pruebas del hito 2: banco, exámenes, ventana/tiempo/intentos, autocorrección,
-- calificación manual y aislamiento. Criterios A2, A11-A13, A15, A16, A18 del diseño.
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/tests/examenes.sql
begin;

-- ---------- ayudas ----------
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
declare r text;
begin execute p_sql into r; return r; end $$;

create function pg_temp.eq(p_nombre text, p_sql text, p_esperado text) returns void language plpgsql as $$
declare r text := pg_temp.val(p_sql);
begin
  if r is distinct from p_esperado then
    raise exception 'FALLO: % (esperado %, real %)', p_nombre, p_esperado, r;
  end if;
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
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Universidad A', 'UA'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Universidad B', 'UB');
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001'), ('d2000000-0000-0000-0000-000000000002');
insert into public.docente (id, nombre, correo) values
  ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com'),
  ('d2000000-0000-0000-0000-000000000002', 'Docente Dos', 'dos@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('d1000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002'),
  ('d2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A',  'SEG', '2026-2'),
  ('ca000000-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A2', 'SIS', '2026-2'),
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Curso B',  'SEG', '2026-2');

select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Ana A',   'c', 'busq-ana',   'h', 'd1000000-0000-0000-0000-000000000001') as ana_a \gset
select public.alta_membresia('bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'Ana B',   'c', 'busq-ana',   'h', 'd1000000-0000-0000-0000-000000000001') as ana_b \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Beto A',  'c', 'busq-beto',  'h', 'd1000000-0000-0000-0000-000000000001') as beto_a \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-0000000000a2', 'Carla A', 'c', 'busq-carla', 'h', 'd1000000-0000-0000-0000-000000000001') as carla_a \gset
select set_config('t.ana_a', :'ana_a', false), set_config('t.ana_b', :'ana_b', false),
       set_config('t.beto_a', :'beto_a', false), set_config('t.carla_a', :'carla_a', false) \gset

-- =====================================================================
-- 1. Docente: banco de preguntas y validaciones
-- =====================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);

select pg_temp.ok('pregunta de opción múltiple válida', $q$
  insert into public.pregunta (id, universidad_id, curso_id, tipo, enunciado, puntaje, tema, dificultad, opciones)
  values ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
          'opcion_multiple', '¿Qué es un hash?', 2, 'criptografía', 'media',
          '[{"id":"a","texto":"Cifrado","correcta":false},{"id":"b","texto":"Huella","correcta":true},{"id":"c","texto":"Firma","correcta":false}]') $q$);

select pg_temp.debe_fallar('opción múltiple sin correcta', $q$
  insert into public.pregunta (universidad_id, curso_id, tipo, enunciado, opciones)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'opcion_multiple', 'x',
          '[{"id":"a","texto":"1","correcta":false},{"id":"b","texto":"2","correcta":false}]') $q$, '%exactamente una%');
select pg_temp.debe_fallar('opción múltiple con dos correctas', $q$
  insert into public.pregunta (universidad_id, curso_id, tipo, enunciado, opciones)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'opcion_multiple', 'x',
          '[{"id":"a","texto":"1","correcta":true},{"id":"b","texto":"2","correcta":true}]') $q$, '%exactamente una%');
select pg_temp.debe_fallar('opciones con id repetido', $q$
  insert into public.pregunta (universidad_id, curso_id, tipo, enunciado, opciones)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'opcion_multiple', 'x',
          '[{"id":"a","texto":"1","correcta":true},{"id":"a","texto":"2","correcta":false}]') $q$, '%repetidas%');
select pg_temp.debe_fallar('verdadero/falso con 3 opciones', $q$
  insert into public.pregunta (universidad_id, curso_id, tipo, enunciado, opciones)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'verdadero_falso', 'x',
          '[{"id":"v","texto":"V","correcta":true},{"id":"f","texto":"F","correcta":false},{"id":"n","texto":"N","correcta":false}]') $q$, '%exactamente 2%');
select pg_temp.debe_fallar('respuesta corta sin respuestas aceptadas', $q$
  insert into public.pregunta (universidad_id, curso_id, tipo, enunciado)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'respuesta_corta', 'x') $q$, '%respuestas aceptadas%');
select pg_temp.debe_fallar('ensayo con opciones', $q$
  insert into public.pregunta (universidad_id, curso_id, tipo, enunciado, opciones)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'ensayo', 'x',
          '[{"id":"a","texto":"1","correcta":true},{"id":"b","texto":"2","correcta":false}]') $q$, '%ensayo%');
select pg_temp.debe_fallar('tipo desconocido', $q$
  insert into public.pregunta (universidad_id, curso_id, tipo, enunciado)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'magia', 'x') $q$, '%desconocido%');
select pg_temp.debe_fallar('puntaje cero', $q$
  insert into public.pregunta (universidad_id, curso_id, tipo, enunciado, puntaje)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'ensayo', 'x', 0) $q$, '%check%');

-- Aislamiento: pregunta de A con curso de B, y a la inversa
select pg_temp.debe_fallar('pregunta en universidad B con curso de A', $q$
  insert into public.pregunta (universidad_id, curso_id, tipo, enunciado)
  values ('bbbbbbbb-0000-0000-0000-000000000002', 'ca000000-0000-0000-0000-00000000000a', 'ensayo', 'x') $q$, '%foreign key%');
select pg_temp.debe_fallar('evaluación en universidad A con curso de B', $q$
  insert into public.evaluacion (universidad_id, curso_id, titulo)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'cb000000-0000-0000-0000-00000000000b', 'x') $q$, '%foreign key%');

-- =====================================================================
-- 2. Docente: arma el examen e1 (en A), un borrador vacío e2, uno futuro e3 y uno en B
-- =====================================================================
insert into public.evaluacion (id, universidad_id, curso_id, titulo, instrucciones, abre_en, cierra_en, tiempo_limite_min, intentos, nota_maxima)
values ('e1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
        'Examen 1', 'Sin apuntes', now() - interval '1 hour', now() + interval '1 hour', 30, 2, 20),
       ('e2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
        'Examen vacío', '', now() - interval '1 hour', now() + interval '1 hour', null, 1, 20),
       ('e3000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
        'Examen futuro', '', now() + interval '1 day', now() + interval '2 days', 10, 1, 20),
       ('eb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b',
        'Examen B', '', now() - interval '1 hour', now() + interval '1 hour', null, 1, 20);

-- Copia desde el banco (como hace la app) + preguntas nuevas
insert into public.evaluacion_pregunta (id, universidad_id, evaluacion_id, orden, pregunta_origen_id, tipo, enunciado, puntaje, opciones)
select 'a2000000-0000-0000-0000-000000000001', universidad_id, 'e1000000-0000-0000-0000-000000000001', 1, id, tipo, enunciado, puntaje, opciones
  from public.pregunta where id = 'a1000000-0000-0000-0000-000000000001';
insert into public.evaluacion_pregunta (id, universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones, respuestas_aceptadas) values
  ('a2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 2, 'verdadero_falso',
   'SHA-256 es reversible', 1, '[{"id":"v","texto":"Verdadero","correcta":false},{"id":"f","texto":"Falso","correcta":true}]', '{}'),
  ('a2000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 3, 'respuesta_corta',
   'Estructura jerárquica con raíz', 2, '[]', '{arbol,tree}'),
  ('a2000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 4, 'ensayo',
   'Explique la diferencia entre cifrar y firmar', 5, '[]', '{}'),
  ('b2000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'eb000000-0000-0000-0000-00000000000b', 1, 'ensayo',
   'Pregunta de B', 4, '[]', '{}'),
  ('a2000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'e3000000-0000-0000-0000-000000000003', 1, 'ensayo',
   'Pregunta futura', 1, '[]', '{}');

-- La edición posterior del banco NO cambia la copia del examen
update public.pregunta set enunciado = 'ENUNCIADO EDITADO EN EL BANCO' where id = 'a1000000-0000-0000-0000-000000000001';
select pg_temp.eq('editar el banco no cambia el examen',
  $q$select enunciado from public.evaluacion_pregunta where id = 'a2000000-0000-0000-0000-000000000001'$q$, '¿Qué es un hash?');

-- Reglas de publicación
select pg_temp.debe_fallar('publicar sin preguntas', $q$
  update public.evaluacion set estado = 'publicada' where id = 'e2000000-0000-0000-0000-000000000002' $q$, '%al menos una pregunta%');
select pg_temp.debe_fallar('publicar con cierre en el pasado', $q$
  update public.evaluacion set estado = 'publicada', abre_en = now() - interval '2 days', cierra_en = now() - interval '1 day'
   where id = 'e1000000-0000-0000-0000-000000000001' $q$, '%ya pasó%');
select pg_temp.debe_fallar('cierre anterior a la apertura', $q$
  update public.evaluacion set abre_en = now() + interval '3 days', cierra_en = now() + interval '1 day'
   where id = 'e1000000-0000-0000-0000-000000000001' $q$, '%check%');

update public.evaluacion set estado = 'publicada' where id in
  ('e1000000-0000-0000-0000-000000000001', 'eb000000-0000-0000-0000-00000000000b', 'e3000000-0000-0000-0000-000000000003');
select pg_temp.eq('3 evaluaciones publicadas', $q$select count(*)::text from public.evaluacion where estado = 'publicada'$q$, '3');

-- Una vez publicado, no se tocan preguntas ni configuración
select pg_temp.debe_fallar('agregar pregunta a examen publicado', $q$
  insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, tipo, enunciado)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 'ensayo', 'colada') $q$, '%ya está publicado%');
select pg_temp.debe_fallar('editar pregunta de examen publicado', $q$
  update public.evaluacion_pregunta set puntaje = 9 where id = 'a2000000-0000-0000-0000-000000000004' $q$, '%ya está publicado%');
select pg_temp.debe_fallar('borrar pregunta de examen publicado', $q$
  delete from public.evaluacion_pregunta where id = 'a2000000-0000-0000-0000-000000000004' $q$, '%ya está publicado%');
select pg_temp.debe_fallar('cambiar el tiempo de un examen publicado', $q$
  update public.evaluacion set tiempo_limite_min = 5 where id = 'e1000000-0000-0000-0000-000000000001' $q$, '%configuración%');
select pg_temp.debe_fallar('borrar un examen publicado', $q$
  delete from public.evaluacion where id = 'e1000000-0000-0000-0000-000000000001' $q$, '%en borrador%');
select pg_temp.ok('cambiar título y cierre de un examen publicado', $q$
  update public.evaluacion set titulo = 'Examen 1 (parcial)' where id = 'e1000000-0000-0000-0000-000000000001' $q$);

-- Despublicar y volver a publicar (aún sin intentos)
select pg_temp.ok('despublicar sin intentos', $q$update public.evaluacion set estado = 'borrador' where id = 'e1000000-0000-0000-0000-000000000001'$q$);
select pg_temp.ok('republicar', $q$update public.evaluacion set estado = 'publicada' where id = 'e1000000-0000-0000-0000-000000000001'$q$);

-- Sin segundo factor no se puede nada
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal1"}', true);
select pg_temp.debe_fallar('docente sin 2FA crea pregunta', $q$
  insert into public.pregunta (universidad_id, curso_id, tipo, enunciado)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'ensayo', 'x') $q$, '%row-level security%');
reset role;

-- =====================================================================
-- 3. Estudiante: ventana, matrícula, intentos y aislamiento
-- =====================================================================
select pg_temp.debe_fallar('Carla (no matriculada en el curso) no puede iniciar', format(
  $q$select public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$, :'carla_a'), '%no_disponible%');
select pg_temp.debe_fallar('un examen en borrador no se puede iniciar', format(
  $q$select public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e2000000-0000-0000-0000-000000000002')$q$, :'ana_a'), '%no_disponible%');
select pg_temp.debe_fallar('fuera de la ventana (aún no abre)', format(
  $q$select public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e3000000-0000-0000-0000-000000000003')$q$, :'ana_a'), '%fuera_de_ventana%');
select pg_temp.debe_fallar('Ana de A no puede iniciar el examen de B', format(
  $q$select public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'eb000000-0000-0000-0000-00000000000b')$q$, :'ana_a'), '%no_disponible%');
select pg_temp.debe_fallar('Ana de A con universidad B tampoco', format(
  $q$select public.iniciar_intento(%L, 'bbbbbbbb-0000-0000-0000-000000000002', 'eb000000-0000-0000-0000-00000000000b')$q$, :'ana_a'), '%no_disponible%');
select pg_temp.debe_fallar('Ana de B no puede iniciar el examen de A', format(
  $q$select public.iniciar_intento(%L, 'bbbbbbbb-0000-0000-0000-000000000002', 'e1000000-0000-0000-0000-000000000001')$q$, :'ana_b'), '%no_disponible%');

-- Lista de pendientes: solo lo suyo, solo su universidad
select pg_temp.eq('Ana A ve 2 evaluaciones publicadas de su curso (e1 y e3)', format(
  $q$select count(*)::text from public.listar_evaluaciones_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'ana_a'), '2');
select pg_temp.eq('Ana B ve solo el examen de B', format(
  $q$select string_agg(titulo, ',') from public.listar_evaluaciones_estudiante(%L, 'bbbbbbbb-0000-0000-0000-000000000002')$q$, :'ana_b'), 'Examen B');
select pg_temp.eq('Carla no ve nada de Curso A', format(
  $q$select count(*)::text from public.listar_evaluaciones_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'carla_a'), '0');

-- Inicio y reanudación
select public.iniciar_intento(:'ana_a', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001') as intento1 \gset
select pg_temp.ok('Ana inicia el examen', 'select 1');
select set_config('t.intento1', :'intento1', false) \gset
select pg_temp.eq('retomar devuelve el mismo intento', format(
  $q$select (public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001') = %L::uuid)::text$q$, :'ana_a', :'intento1'), 'true');
select pg_temp.eq('el tiempo vence a los 30 minutos', format(
  $q$select (vence_en between now() + interval '29 minutes 50 seconds' and now() + interval '30 minutes 5 seconds')::text from public.intento_examen where id = %L$q$, :'intento1'), 'true');

-- A15: lo que recibe el estudiante NO contiene marcas de correcta ni respuestas aceptadas
select pg_temp.eq('datos del intento incluyen 4 preguntas', format(
  $q$select jsonb_array_length(public.datos_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L) -> 'preguntas')::text$q$, :'ana_a', :'intento1'), '4');
select pg_temp.eq('datos del intento NO exponen "correcta"', format(
  $q$select (public.datos_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)::text like '%%correcta%%')::text$q$, :'ana_a', :'intento1'), 'false');
select pg_temp.eq('datos del intento NO exponen las respuestas aceptadas', format(
  $q$select (public.datos_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)::text ilike '%%arbol%%')::text$q$, :'ana_a', :'intento1'), 'false');

-- Otro estudiante no puede ver ni tocar el intento de Ana
select pg_temp.debe_fallar('Beto no puede ver el intento de Ana', format(
  $q$select public.datos_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)$q$, :'beto_a', :'intento1'), '%intento_invalido%');
select pg_temp.debe_fallar('Beto no puede guardar en el intento de Ana', format(
  $q$select public.guardar_respuestas(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, '[]')$q$, :'beto_a', :'intento1'), '%intento_invalido%');
select pg_temp.debe_fallar('el intento de A no se ve usando la universidad B', format(
  $q$select public.datos_intento(%L, 'bbbbbbbb-0000-0000-0000-000000000002', %L)$q$, :'ana_a', :'intento1'), '%intento_invalido%');

-- Guardado de borrador y validaciones
select pg_temp.ok('guardar borrador', format(
  $q$select public.guardar_respuestas(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L,
     '[{"pregunta":"a2000000-0000-0000-0000-000000000001","valor":{"opcion":"a"}}]')$q$, :'ana_a', :'intento1'));
select pg_temp.eq('el borrador se recupera', format(
  $q$select (public.datos_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L) -> 'respuestas' -> 'a2000000-0000-0000-0000-000000000001' ->> 'opcion')$q$, :'ana_a', :'intento1'), 'a');
select pg_temp.debe_fallar('guardar una pregunta de otro examen', format(
  $q$select public.guardar_respuestas(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L,
     '[{"pregunta":"b2000000-0000-0000-0000-000000000001","valor":{"texto":"x"}}]')$q$, :'ana_a', :'intento1'), '%datos_invalidos%');
select pg_temp.debe_fallar('guardar con formato inválido', format(
  $q$select public.guardar_respuestas(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, '[{"pregunta":"no-es-uuid","valor":{}}]')$q$, :'ana_a', :'intento1'), '%datos_invalidos%');

-- Envío: Ana corrige su primera respuesta, contesta el resto y envía
select pg_temp.ok('enviar con respuestas finales', format(
  $q$select public.enviar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, '[
     {"pregunta":"a2000000-0000-0000-0000-000000000001","valor":{"opcion":"b"}},
     {"pregunta":"a2000000-0000-0000-0000-000000000002","valor":{"opcion":"v"}},
     {"pregunta":"a2000000-0000-0000-0000-000000000003","valor":{"texto":"  ÁRBOL "}},
     {"pregunta":"a2000000-0000-0000-0000-000000000004","valor":{"texto":"Cifrar oculta; firmar prueba autoría."}}]')$q$, :'ana_a', :'intento1'));

-- A16: autocorrección. MC correcta (2) + VF incorrecta (0) + corta correcta con tilde/mayúsculas (2) = 4 de 10; 1 ensayo pendiente
select pg_temp.eq('estado del intento', format($q$select estado from public.intento_examen where id = %L$q$, :'intento1'), 'enviado');
select pg_temp.eq('puntos autocorregidos', format($q$select puntos_obtenidos::text from public.intento_examen where id = %L$q$, :'intento1'), '4.00');
select pg_temp.eq('puntos posibles', format($q$select puntos_posibles::text from public.intento_examen where id = %L$q$, :'intento1'), '10.00');
select pg_temp.eq('1 respuesta pendiente de calificación manual', format($q$select pendientes::text from public.intento_examen where id = %L$q$, :'intento1'), '1');
select pg_temp.eq('sin nota mientras haya pendientes', format($q$select (nota is null)::text from public.intento_examen where id = %L$q$, :'intento1'), 'true');
select pg_temp.eq('la respuesta corta con tilde y mayúsculas es correcta', format(
  $q$select es_correcta::text from public.respuesta where intento_id = %L and evaluacion_pregunta_id = 'a2000000-0000-0000-0000-000000000003'$q$, :'intento1'), 'true');
select pg_temp.eq('el V/F incorrecto vale 0', format(
  $q$select puntaje::text from public.respuesta where intento_id = %L and evaluacion_pregunta_id = 'a2000000-0000-0000-0000-000000000002'$q$, :'intento1'), '0.00');
select pg_temp.ok('enviar dos veces es inofensivo', format(
  $q$select public.enviar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)$q$, :'ana_a', :'intento1'));
select pg_temp.debe_fallar('guardar en un intento ya enviado', format(
  $q$select public.guardar_respuestas(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, '[]')$q$, :'ana_a', :'intento1'), '%intento_cerrado%');
select pg_temp.eq('un intento enviado no devuelve preguntas', format(
  $q$select jsonb_array_length(public.datos_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L) -> 'preguntas')::text$q$, :'ana_a', :'intento1'), '0');

-- Ya no puede volver a borrador (hay intentos)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.debe_fallar('despublicar un examen ya empezado', $q$
  update public.evaluacion set estado = 'borrador' where id = 'e1000000-0000-0000-0000-000000000001' $q$, '%ya hay estudiantes%');

-- =====================================================================
-- 4. Calificación manual
-- =====================================================================
select val as resp from (select pg_temp.val(format(
  $q$select id::text from public.respuesta where intento_id = %L and evaluacion_pregunta_id = 'a2000000-0000-0000-0000-000000000004'$q$, :'intento1')) as val) s \gset
select pg_temp.eq('el docente ve las respuestas de su universidad', format($q$select count(*)::text from public.respuesta where intento_id = %L$q$, :'intento1'), '4');

select pg_temp.debe_fallar('puntaje mayor que el máximo de la pregunta', format($q$select public.calificar_respuesta(%L, 6, 'x')$q$, :'resp'), '%entre 0 y%');
select pg_temp.debe_fallar('puntaje negativo', format($q$select public.calificar_respuesta(%L, -1, 'x')$q$, :'resp'), '%entre 0 y%');
select pg_temp.ok('calificar el ensayo con 3 de 5', format($q$select public.calificar_respuesta(%L, 3, 'Falta citar la fuente')$q$, :'resp'));

reset role;
select pg_temp.eq('ya no quedan pendientes', format($q$select pendientes::text from public.intento_examen where id = %L$q$, :'intento1'), '0');
select pg_temp.eq('puntos finales 7 de 10', format($q$select puntos_obtenidos::text from public.intento_examen where id = %L$q$, :'intento1'), '7.00');
select pg_temp.eq('nota = 7/10 x 20 = 14', format($q$select nota::text from public.intento_examen where id = %L$q$, :'intento1'), '14.00');
select pg_temp.eq('quién calificó y cuándo quedan guardados', format(
  $q$select (calificado_por = 'd1000000-0000-0000-0000-000000000001' and calificado_en is not null and comentario = 'Falta citar la fuente')::text from public.respuesta where id = %L$q$, :'resp'), 'true');

-- =====================================================================
-- 5. Tiempo agotado, segundo intento y límite de intentos
-- =====================================================================
select public.iniciar_intento(:'ana_a', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001') as intento2 \gset
select pg_temp.eq('el segundo intento es el número 2', format($q$select numero::text from public.intento_examen where id = %L$q$, :'intento2'), '2');
-- Simula que se pasó del tiempo hace 1 minuto
update public.intento_examen set vence_en = now() - interval '1 minute' where id = :'intento2';
select pg_temp.eq('guardar tras el vencimiento devuelve null (tiempo agotado)', format(
  $q$select (public.guardar_respuestas(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L,
     '[{"pregunta":"a2000000-0000-0000-0000-000000000001","valor":{"opcion":"b"}}]') is null)::text$q$, :'ana_a', :'intento2'), 'true');
select pg_temp.eq('y el intento quedó cerrado y corregido', format($q$select estado || '/' || pendientes::text || '/' || nota::text from public.intento_examen where id = %L$q$, :'intento2'), 'enviado/0/0.00');
select pg_temp.eq('lo enviado tarde NO se guardó', format($q$select count(*) filter (where valor ? 'opcion')::text from public.respuesta where intento_id = %L$q$, :'intento2'), '0');
select pg_temp.eq('enviado_en = hora de vencimiento, no la hora actual', format(
  $q$select (enviado_en = vence_en)::text from public.intento_examen where id = %L$q$, :'intento2'), 'true');
select pg_temp.debe_fallar('tercer intento: sin intentos', format(
  $q$select public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$, :'ana_a'), '%sin_intentos%');

-- Cierre por tarea programada (el estudiante nunca volvió)
select public.iniciar_intento(:'beto_a', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001') as intento_beto \gset
select pg_temp.ok('Beto guarda algo', format(
  $q$select public.guardar_respuestas(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L,
     '[{"pregunta":"a2000000-0000-0000-0000-000000000001","valor":{"opcion":"b"}}]')$q$, :'beto_a', :'intento_beto'));
update public.intento_examen set vence_en = now() - interval '2 minutes' where id = :'intento_beto';
select pg_temp.eq('la tarea programada cierra 1 intento', 'select public.cerrar_intentos_vencidos()::text', '1');
select pg_temp.eq('Beto: lo guardado antes de vencer sí cuenta (2 puntos)', format(
  $q$select puntos_obtenidos::text || '/' || estado from public.intento_examen where id = %L$q$, :'intento_beto'), '2.00/enviado');

-- =====================================================================
-- 6. Aislamiento entre universidades (docente y estudiante)
-- =====================================================================
select public.iniciar_intento(:'ana_b', 'bbbbbbbb-0000-0000-0000-000000000002', 'eb000000-0000-0000-0000-00000000000b') as intento_b \gset
select pg_temp.ok('Ana B envía su ensayo', format(
  $q$select public.enviar_intento(%L, 'bbbbbbbb-0000-0000-0000-000000000002', %L,
     '[{"pregunta":"b2000000-0000-0000-0000-000000000001","valor":{"texto":"Respuesta de B"}}]')$q$, :'ana_b', :'intento_b'));
select id::text as resp_b from public.respuesta where intento_id = :'intento_b' \gset

-- Docente Dos: solo universidad A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d2000000-0000-0000-0000-000000000002","aal":"aal2"}', true);
select pg_temp.eq('docente de A ve 3 preguntas de examen... solo de A', $q$select count(*)::text from public.evaluacion_pregunta where universidad_id = 'bbbbbbbb-0000-0000-0000-000000000002'$q$, '0');
select pg_temp.eq('docente de A no ve evaluaciones de B', $q$select count(*)::text from public.evaluacion where universidad_id = 'bbbbbbbb-0000-0000-0000-000000000002'$q$, '0');
select pg_temp.eq('docente de A no ve preguntas del banco de B', $q$select count(*)::text from public.pregunta where universidad_id = 'bbbbbbbb-0000-0000-0000-000000000002'$q$, '0');
select pg_temp.eq('docente de A no ve intentos de B', $q$select count(*)::text from public.intento_examen where universidad_id = 'bbbbbbbb-0000-0000-0000-000000000002'$q$, '0');
select pg_temp.eq('docente de A no ve respuestas de B', $q$select count(*)::text from public.respuesta where universidad_id = 'bbbbbbbb-0000-0000-0000-000000000002'$q$, '0');
select pg_temp.eq('docente de A sí ve las respuestas de A', $q$select (count(*) > 0)::text from public.respuesta where universidad_id = 'aaaaaaaa-0000-0000-0000-000000000001'$q$, 'true');
select pg_temp.debe_fallar('docente de A califica una respuesta de B', format($q$select public.calificar_respuesta(%L, 1, 'x')$q$, :'resp_b'), '%No autorizado%');
select pg_temp.debe_fallar('docente de A crea evaluación en B', $q$
  insert into public.evaluacion (universidad_id, curso_id, titulo)
  values ('bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'colada') $q$, '%row-level security%');
select pg_temp.debe_fallar('el navegador no puede iniciar intentos', format(
  $q$select public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$, :'ana_a'), '%permission denied%');
select pg_temp.debe_fallar('el navegador no puede leer datos del intento', format(
  $q$select public.datos_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)$q$, :'ana_a', :'intento1'), '%permission denied%');

-- Docente Uno (A y B) sí puede calificar en B
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.ok('docente de A y B califica en B', format($q$select public.calificar_respuesta(%L, 4, 'Muy bien')$q$, :'resp_b'));
reset role;
select pg_temp.eq('nota de B = 4/4 x 20', format($q$select nota::text from public.intento_examen where id = %L$q$, :'intento_b'), '20.00');

-- =====================================================================
-- 7. Auditoría
-- =====================================================================
select pg_temp.eq('se auditó la publicación', $q$select (count(*) >= 3)::text from public.registro_auditoria where accion = 'publicar_evaluacion'$q$, 'true');
select pg_temp.eq('se auditó la despublicación', $q$select (count(*) >= 1)::text from public.registro_auditoria where accion = 'despublicar_evaluacion'$q$, 'true');
select pg_temp.eq('se auditó la calificación manual (A y B)', $q$select count(*)::text from public.registro_auditoria where accion = 'calificar_respuesta'$q$, '2');
select pg_temp.eq('se auditó el inicio y envío de intentos', $q$select (count(*) filter (where accion = 'iniciar_intento') >= 4 and count(*) filter (where accion = 'enviar_intento') >= 2)::text from public.registro_auditoria$q$, 'true');
select pg_temp.eq('la auditoría de B no mezcla datos de A', $q$select count(*)::text from public.registro_auditoria where universidad_id = 'bbbbbbbb-0000-0000-0000-000000000002' and detalle::text like '%Examen 1%'$q$, '0');

-- Normalización de texto
select pg_temp.eq('norm_texto quita tildes, mayúsculas y espacios', $q$select public.norm_texto('  ÁRBOL   Grande ')$q$, 'arbol grande');
select pg_temp.eq('norm_texto conserva la ñ', $q$select public.norm_texto('AÑO') $q$, 'año');
select pg_temp.eq('norm_texto de nulo', $q$select public.norm_texto(null)$q$, '');

do $$ begin raise notice 'TODAS LAS PRUEBAS DEL HITO 2 PASARON'; end $$;
rollback;
