-- Pruebas de la migración 0023: Modo Práctica.
-- Uso (después de las migraciones 0001 a 0023, desde la raíz del proyecto): psql -v ON_ERROR_STOP=1 -f supabase/tests/practica.sql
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
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Ana A', 'cifrada-ana', 'busq-ana', 'h', 'd1000000-0000-0000-0000-000000000001') as ana \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Beto A', 'cifrada-beto', 'busq-beto', 'h', 'd1000000-0000-0000-0000-000000000001') as beto \gset
select public.alta_membresia('bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'Ana B', 'cifrada-ana', 'busq-ana', 'h', 'd1000000-0000-0000-0000-000000000001') as ana_b \gset

-- Memoria de la prueba: nombre -> id (dentro de $q$ no se pueden usar las variables de psql).
create temp table ids (k text primary key, v uuid);
insert into ids values ('ana', :'ana'), ('beto', :'beto'), ('ana_b', :'ana_b');
create function pg_temp.id(p_k text) returns uuid language sql as $$ select v from pg_temp.ids where k = p_k $$;

-- Atajos: curso A de la universidad A y curso B de la universidad B.
create function pg_temp.opc(m uuid) returns jsonb language sql as
  $$ select public.practica_opciones(m, 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a') $$;
create function pg_temp.ini(m uuid, tema text, dif text, n integer, rep uuid default null) returns uuid language sql as
  $$ select public.practica_iniciar(m, 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', tema, dif, n, rep) $$;
create function pg_temp.ver(m uuid, s uuid) returns jsonb language sql as
  $$ select public.practica_ver(m, 'aaaaaaaa-0000-0000-0000-000000000001', s) $$;
create function pg_temp.resp(m uuid, s uuid, p uuid, v jsonb) returns jsonb language sql as
  $$ select public.practica_responder(m, 'aaaaaaaa-0000-0000-0000-000000000001', s, p, v) $$;
create function pg_temp.resu(m uuid, s uuid) returns jsonb language sql as
  $$ select public.practica_resumen(m, 'aaaaaaaa-0000-0000-0000-000000000001', s) $$;

-- Banco: 3 preguntas practicables (+ 1 de examen sin marcar, 1 ensayo marcado, 1 sin marcar por defecto, 1 de la otra universidad)
insert into public.pregunta (id, universidad_id, curso_id, tipo, enunciado, puntaje, tema, dificultad, opciones, respuestas_aceptadas, para_practica) values
 ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'opcion_multiple',
  '¿Qué es una clave primaria?', 1, 'Claves', 'facil',
  '[{"id":"a","texto":"Identifica cada fila","correcta":true,"feedback":"Cada fila tiene un valor único."},{"id":"b","texto":"Un índice cualquiera","correcta":false,"feedback":"Un índice no obliga a que el valor sea único."}]', '{}', true),
 ('c1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'verdadero_falso',
  'Una tabla puede no tener clave primaria.', 1, 'Claves', 'media',
  '[{"id":"v","texto":"Verdadero","correcta":true,"feedback":"Se puede crear, aunque no se recomienda."},{"id":"f","texto":"Falso","correcta":false}]', '{}', true),
 ('c1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'respuesta_corta',
  '¿Qué palabra de SQL consulta filas?', 1, 'SQL', 'facil', '[]', array['select'], true),
 ('c1000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'opcion_multiple',
  'Pregunta reservada para el examen', 1, 'Examen', 'dificil',
  '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]', '{}', false),
 ('c1000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'ensayo',
  'Explica la normalización', 1, 'Claves', 'media', '[]', '{}', true),
 ('c1000000-0000-0000-0000-000000000006', 'bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'opcion_multiple',
  'Pregunta de la otra universidad', 1, 'Otra', 'facil',
  '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]', '{}', true);
insert into public.pregunta (id, universidad_id, curso_id, tipo, enunciado, puntaje, opciones) values
 ('c1000000-0000-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'opcion_multiple',
  'Pregunta creada sin marcar', 1, '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]');

-- =====================================================================
-- 1. Valores por defecto: nada se abre solo
-- =====================================================================
select pg_temp.eq('una pregunta nueva NO queda disponible para practicar', $q$select para_practica::text from public.pregunta where id = 'c1000000-0000-0000-0000-000000000007'$q$, 'false');
select pg_temp.eq('un curso nuevo tiene la práctica abierta', $q$select practica_abierta::text from public.curso where id = 'ca000000-0000-0000-0000-00000000000a'$q$, 'true');

-- =====================================================================
-- 2. Qué se puede practicar
-- =====================================================================
select pg_temp.eq('solo cuentan las 3 preguntas marcadas y corregibles (no el examen, no el ensayo, no la de otra universidad)',
  $q$select pg_temp.opc(pg_temp.id('ana')) ->> 'total'$q$, '3');
select pg_temp.eq('temas: 2 preguntas de Claves', $q$select (select t ->> 'total' from jsonb_array_elements(pg_temp.opc(pg_temp.id('ana')) -> 'temas') t where t ->> 'tema' = 'Claves')$q$, '2');
select pg_temp.eq('temas: 1 pregunta de SQL', $q$select (select t ->> 'total' from jsonb_array_elements(pg_temp.opc(pg_temp.id('ana')) -> 'temas') t where t ->> 'tema' = 'SQL')$q$, '1');
select pg_temp.eq('el tema del examen no aparece', $q$select (select count(*) from jsonb_array_elements(pg_temp.opc(pg_temp.id('ana')) -> 'temas') t where t ->> 'tema' = 'Examen')::text$q$, '0');
select pg_temp.eq('dificultad fácil: 2', $q$select pg_temp.opc(pg_temp.id('ana')) -> 'dificultades' ->> 'facil'$q$, '2');
select pg_temp.eq('dificultad media: 1', $q$select pg_temp.opc(pg_temp.id('ana')) -> 'dificultades' ->> 'media'$q$, '1');
select pg_temp.eq('dificultad difícil: ninguna disponible', $q$select coalesce(pg_temp.opc(pg_temp.id('ana')) -> 'dificultades' ->> 'dificil', 'ninguna')$q$, 'ninguna');

-- =====================================================================
-- 3. Empezar una sesión: sin respuestas ni explicaciones a la vista
-- =====================================================================
insert into ids values ('s1', pg_temp.ini(pg_temp.id('ana'), null, null, 10));
select pg_temp.eq('la sesión trae las 3 preguntas practicables', $q$select jsonb_array_length(pg_temp.ver(pg_temp.id('ana'), pg_temp.id('s1')) -> 'preguntas')::text$q$, '3');
select pg_temp.eq('el estudiante no recibe marcas de correcta, explicaciones ni respuestas aceptadas',
  $q$select (pg_temp.ver(pg_temp.id('ana'), pg_temp.id('s1'))::text !~ 'correcta|feedback|Cada fila|no obliga|aunque no se recomienda|aceptadas|"select"')::text$q$, 'true');
select pg_temp.eq('la pregunta del examen no sale', $q$select (pg_temp.ver(pg_temp.id('ana'), pg_temp.id('s1'))::text like '%reservada para el examen%')::text$q$, 'false');
select pg_temp.eq('el ensayo no sale', $q$select (pg_temp.ver(pg_temp.id('ana'), pg_temp.id('s1'))::text like '%normalización%')::text$q$, 'false');
select pg_temp.eq('la de la otra universidad no sale', $q$select (pg_temp.ver(pg_temp.id('ana'), pg_temp.id('s1'))::text like '%otra universidad%')::text$q$, 'false');
select pg_temp.eq('al empezar no hay respuestas', $q$select jsonb_array_length(pg_temp.ver(pg_temp.id('ana'), pg_temp.id('s1')) -> 'respondidas')::text$q$, '0');
select pg_temp.eq('la sesión queda abierta', $q$select (terminada_en is null)::text from public.practica_sesion where id = pg_temp.id('s1')$q$, 'true');

insert into ids values ('s_sql', pg_temp.ini(pg_temp.id('ana'), 'SQL', null, 5));
select pg_temp.eq('filtro por tema: solo la de SQL', $q$select jsonb_array_length(pg_temp.ver(pg_temp.id('ana'), pg_temp.id('s_sql')) -> 'preguntas')::text$q$, '1');
insert into ids values ('s_media', pg_temp.ini(pg_temp.id('ana'), null, 'media', 5));
select pg_temp.eq('filtro por dificultad media: solo verdadero/falso (el ensayo no cuenta)', $q$select pg_temp.ver(pg_temp.id('ana'), pg_temp.id('s_media')) -> 'preguntas' -> 0 ->> 'tipo'$q$, 'verdadero_falso');
insert into ids values ('s_dos', pg_temp.ini(pg_temp.id('ana'), null, null, 2));
select pg_temp.eq('la cantidad se respeta (2 de 3)', $q$select jsonb_array_length(pg_temp.ver(pg_temp.id('ana'), pg_temp.id('s_dos')) -> 'preguntas')::text$q$, '2');

select pg_temp.debe_fallar('tema sin preguntas', $q$select pg_temp.ini(pg_temp.id('ana'), 'Inexistente', null, 5)$q$, '%practica_sin_preguntas%');
select pg_temp.debe_fallar('cantidad 0', $q$select pg_temp.ini(pg_temp.id('ana'), null, null, 0)$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('cantidad 31', $q$select pg_temp.ini(pg_temp.id('ana'), null, null, 31)$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('cantidad nula', $q$select pg_temp.ini(pg_temp.id('ana'), null, null, null)$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('dificultad inválida', $q$select pg_temp.ini(pg_temp.id('ana'), null, 'imposible', 5)$q$, '%datos_invalidos%');

-- =====================================================================
-- 4. Responder: corrección inmediata con explicaciones
-- =====================================================================
create temp table r1 as select pg_temp.resp(pg_temp.id('ana'), pg_temp.id('s1'), 'c1000000-0000-0000-0000-000000000001', '{"opcion":"b"}') as r;
select pg_temp.eq('opción equivocada: no es correcta', $q$select r ->> 'correcta' from r1$q$, 'false');
select pg_temp.eq('opción equivocada: dice cuál era la correcta', $q$select r ->> 'respuesta_correcta' from r1$q$, 'Identifica cada fila');
select pg_temp.eq('opción equivocada: explica lo que marcó', $q$select r ->> 'feedback_tu_respuesta' from r1$q$, 'Un índice no obliga a que el valor sea único.');
select pg_temp.eq('opción equivocada: explica la correcta', $q$select r ->> 'feedback_correcta' from r1$q$, 'Cada fila tiene un valor único.');
select pg_temp.eq('lleva la cuenta (1 de 3)', $q$select (r ->> 'respondidas') || '/' || (r ->> 'total') || '/' || (r ->> 'terminada') from r1$q$, '1/3/false');

select pg_temp.eq('verdadero/falso acertado', $q$select pg_temp.resp(pg_temp.id('ana'), pg_temp.id('s1'), 'c1000000-0000-0000-0000-000000000002', '{"opcion":"v"}') ->> 'correcta'$q$, 'true');
select pg_temp.eq('respuesta corta: acepta mayúsculas y espacios de más',
  $q$select pg_temp.resp(pg_temp.id('ana'), pg_temp.id('s1'), 'c1000000-0000-0000-0000-000000000003', '{"texto":"  SELECT "}') ->> 'correcta'$q$, 'true');
select pg_temp.eq('al contestar la última la sesión termina', $q$select (terminada_en is not null)::text from public.practica_sesion where id = pg_temp.id('s1')$q$, 'true');
select pg_temp.eq('respuesta corta equivocada (otra sesión): no es correcta y muestra la aceptada',
  $q$select (r ->> 'correcta') || '|' || (r ->> 'respuesta_correcta') from (select pg_temp.resp(pg_temp.id('ana'), pg_temp.id('s_sql'), 'c1000000-0000-0000-0000-000000000003', '{"texto":"insert"}') as r) x$q$, 'false|select');

select pg_temp.debe_fallar('no se puede responder dos veces la misma pregunta',
  $q$select pg_temp.resp(pg_temp.id('ana'), pg_temp.id('s1'), 'c1000000-0000-0000-0000-000000000001', '{"opcion":"a"}')$q$, '%practica_ya_respondida%');

insert into ids values ('s2', pg_temp.ini(pg_temp.id('ana'), null, null, 3));
select pg_temp.debe_fallar('opción que no existe', $q$select pg_temp.resp(pg_temp.id('ana'), pg_temp.id('s2'), 'c1000000-0000-0000-0000-000000000001', '{"opcion":"zzz"}')$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('respuesta corta vacía', $q$select pg_temp.resp(pg_temp.id('ana'), pg_temp.id('s2'), 'c1000000-0000-0000-0000-000000000003', '{"texto":"   "}')$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('respuesta corta de más de 500 caracteres', $q$select pg_temp.resp(pg_temp.id('ana'), pg_temp.id('s2'), 'c1000000-0000-0000-0000-000000000003', jsonb_build_object('texto', repeat('x', 501)))$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('el valor no es un objeto', $q$select pg_temp.resp(pg_temp.id('ana'), pg_temp.id('s2'), 'c1000000-0000-0000-0000-000000000001', '"hola"'::jsonb)$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('valor nulo', $q$select pg_temp.resp(pg_temp.id('ana'), pg_temp.id('s2'), 'c1000000-0000-0000-0000-000000000001', null)$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('pregunta que no es de la sesión (la de un solo tema)', $q$select pg_temp.resp(pg_temp.id('ana'), pg_temp.id('s_sql'), 'c1000000-0000-0000-0000-000000000001', '{"opcion":"a"}')$q$, '%practica_sesion_invalida%');
select pg_temp.debe_fallar('pregunta reservada para el examen', $q$select pg_temp.resp(pg_temp.id('ana'), pg_temp.id('s2'), 'c1000000-0000-0000-0000-000000000004', '{"opcion":"a"}')$q$, '%practica_sesion_invalida%');
select pg_temp.eq('solo se guarda lo que importa (sin datos extra)',
  $q$select (pg_temp.resp(pg_temp.id('ana'), pg_temp.id('s2'), 'c1000000-0000-0000-0000-000000000002', '{"opcion":"v","basura":"x"}') is not null)::text$q$, 'true');
select pg_temp.eq('el valor guardado quedó limpio', $q$select valor::text from public.practica_respuesta where sesion_id = pg_temp.id('s2') and pregunta_id = 'c1000000-0000-0000-0000-000000000002'$q$, '{"opcion": "v"}');

select pg_temp.eq('al recargar se ve lo ya respondido (3 respuestas)', $q$select jsonb_array_length(pg_temp.ver(pg_temp.id('ana'), pg_temp.id('s1')) -> 'respondidas')::text$q$, '3');
select pg_temp.eq('al recargar, 1 fue fallo',
  $q$select (select count(*) from jsonb_array_elements(pg_temp.ver(pg_temp.id('ana'), pg_temp.id('s1')) -> 'respondidas') r where r ->> 'correcta' = 'false')::text$q$, '1');

-- =====================================================================
-- 5. Resumen y repaso de fallos
-- =====================================================================
select pg_temp.eq('resumen: 3 respondidas, 2 aciertos, 1 fallo',
  $q$select (x ->> 'respondidas') || '/' || (x ->> 'aciertos') || '/' || (x ->> 'fallos') from (select pg_temp.resu(pg_temp.id('ana'), pg_temp.id('s1')) as x) t$q$, '3/2/1');
select pg_temp.eq('resumen por tema: Claves 1 acierto de 2',
  $q$select (select (t ->> 'aciertos') || '/' || (t ->> 'respondidas') from jsonb_array_elements(pg_temp.resu(pg_temp.id('ana'), pg_temp.id('s1')) -> 'por_tema') t where t ->> 'tema' = 'Claves')$q$, '1/2');
select pg_temp.eq('resumen por tema: SQL 1 acierto de 1',
  $q$select (select (t ->> 'aciertos') || '/' || (t ->> 'respondidas') from jsonb_array_elements(pg_temp.resu(pg_temp.id('ana'), pg_temp.id('s1')) -> 'por_tema') t where t ->> 'tema' = 'SQL')$q$, '1/1');

insert into ids values ('s_rep', pg_temp.ini(pg_temp.id('ana'), null, null, 10, pg_temp.id('s1')));
select pg_temp.eq('repasar: solo la pregunta que falló', $q$select jsonb_array_length(pg_temp.ver(pg_temp.id('ana'), pg_temp.id('s_rep')) -> 'preguntas')::text$q$, '1');
select pg_temp.eq('repasar: es la clave primaria', $q$select pg_temp.ver(pg_temp.id('ana'), pg_temp.id('s_rep')) -> 'preguntas' -> 0 ->> 'id'$q$, 'c1000000-0000-0000-0000-000000000001');
select pg_temp.debe_fallar('no se puede repasar la sesión de otro estudiante', $q$select pg_temp.ini(pg_temp.id('beto'), null, null, 10, pg_temp.id('s1'))$q$, '%practica_sin_preguntas%');
select pg_temp.debe_fallar('repasar una sesión que no existe', $q$select pg_temp.ini(pg_temp.id('ana'), null, null, 10, gen_random_uuid())$q$, '%practica_sin_preguntas%');
select pg_temp.debe_fallar('sin fallos no hay nada que repasar', $q$select pg_temp.ini(pg_temp.id('ana'), null, null, 10, pg_temp.id('s_rep'))$q$, '%practica_sin_preguntas%');

-- =====================================================================
-- 6. Aislamiento entre estudiantes y universidades
-- =====================================================================
select pg_temp.debe_fallar('otro estudiante no ve la sesión', $q$select pg_temp.ver(pg_temp.id('beto'), pg_temp.id('s1'))$q$, '%practica_sesion_invalida%');
select pg_temp.debe_fallar('otro estudiante no responde en la sesión', $q$select pg_temp.resp(pg_temp.id('beto'), pg_temp.id('s2'), 'c1000000-0000-0000-0000-000000000001', '{"opcion":"a"}')$q$, '%practica_sesion_invalida%');
select pg_temp.debe_fallar('otro estudiante no ve el resumen', $q$select pg_temp.resu(pg_temp.id('beto'), pg_temp.id('s1'))$q$, '%practica_sesion_invalida%');
select pg_temp.debe_fallar('un estudiante de la otra universidad no ve la sesión (su universidad)',
  $q$select public.practica_ver(pg_temp.id('ana_b'), 'bbbbbbbb-0000-0000-0000-000000000002', pg_temp.id('s1'))$q$, '%practica_sesion_invalida%');
select pg_temp.debe_fallar('un estudiante de la otra universidad no ve la sesión (aunque pida la universidad A)',
  $q$select public.practica_ver(pg_temp.id('ana_b'), 'aaaaaaaa-0000-0000-0000-000000000001', pg_temp.id('s1'))$q$, '%practica_sesion_invalida%');
select pg_temp.debe_fallar('un estudiante de la otra universidad no practica en el curso A',
  $q$select public.practica_opciones(pg_temp.id('ana_b'), 'bbbbbbbb-0000-0000-0000-000000000002', 'ca000000-0000-0000-0000-00000000000a')$q$, '%practica_cerrada%');
select pg_temp.debe_fallar('ni pidiendo la universidad A',
  $q$select public.practica_opciones(pg_temp.id('ana_b'), 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a')$q$, '%practica_cerrada%');
select pg_temp.debe_fallar('un estudiante de A no practica en el curso de B',
  $q$select public.practica_opciones(pg_temp.id('ana'), 'aaaaaaaa-0000-0000-0000-000000000001', 'cb000000-0000-0000-0000-00000000000b')$q$, '%practica_cerrada%');
select pg_temp.eq('en su propia universidad ve solo lo suyo (1 pregunta en B)',
  $q$select public.practica_opciones(pg_temp.id('ana_b'), 'bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b') ->> 'total'$q$, '1');

-- =====================================================================
-- 7. Controles del docente
-- =====================================================================
update public.curso set practica_abierta = false where id = 'ca000000-0000-0000-0000-00000000000a';
select pg_temp.debe_fallar('curso cerrado: no se ve qué practicar', $q$select pg_temp.opc(pg_temp.id('ana'))$q$, '%practica_cerrada%');
select pg_temp.debe_fallar('curso cerrado: no se empieza', $q$select pg_temp.ini(pg_temp.id('ana'), null, null, 5)$q$, '%practica_cerrada%');
select pg_temp.debe_fallar('curso cerrado: no se retoma', $q$select pg_temp.ver(pg_temp.id('ana'), pg_temp.id('s_rep'))$q$, '%practica_cerrada%');
select pg_temp.debe_fallar('curso cerrado: no se responde', $q$select pg_temp.resp(pg_temp.id('ana'), pg_temp.id('s_rep'), 'c1000000-0000-0000-0000-000000000001', '{"opcion":"a"}')$q$, '%practica_cerrada%');
update public.curso set practica_abierta = true where id = 'ca000000-0000-0000-0000-00000000000a';
select pg_temp.eq('curso reabierto: vuelve a funcionar', $q$select pg_temp.opc(pg_temp.id('ana')) ->> 'total'$q$, '3');

update public.pregunta set para_practica = false where id = 'c1000000-0000-0000-0000-000000000001';
select pg_temp.eq('desmarcar una pregunta la saca de la lista (quedan 2)', $q$select pg_temp.opc(pg_temp.id('ana')) ->> 'total'$q$, '2');
select pg_temp.debe_fallar('desmarcada a mitad de sesión: ya no se puede responder', $q$select pg_temp.resp(pg_temp.id('ana'), pg_temp.id('s_rep'), 'c1000000-0000-0000-0000-000000000001', '{"opcion":"a"}')$q$, '%practica_cerrada%');
update public.pregunta set para_practica = true where id = 'c1000000-0000-0000-0000-000000000001';

update public.matricula set estado = 'retirada' where membresia_id = pg_temp.id('beto');
select pg_temp.debe_fallar('matrícula retirada: no practica', $q$select pg_temp.opc(pg_temp.id('beto'))$q$, '%practica_cerrada%');
update public.matricula set estado = 'activa' where membresia_id = pg_temp.id('beto');
select pg_temp.eq('matrícula restituida: practica', $q$select pg_temp.opc(pg_temp.id('beto')) ->> 'total'$q$, '3');

update public.curso set estado = 'archivado' where id = 'ca000000-0000-0000-0000-00000000000a';
select pg_temp.debe_fallar('curso archivado: no se practica', $q$select pg_temp.opc(pg_temp.id('ana'))$q$, '%practica_cerrada%');
update public.curso set estado = 'activo' where id = 'ca000000-0000-0000-0000-00000000000a';

-- =====================================================================
-- 8. La práctica no toca exámenes, respuestas ni notas
-- =====================================================================
select pg_temp.eq('no hay intentos de examen', $q$select count(*)::text from public.intento_examen$q$, '0');
select pg_temp.eq('no hay respuestas de examen', $q$select count(*)::text from public.respuesta$q$, '0');
select pg_temp.eq('no se creó ninguna evaluación', $q$select count(*)::text from public.evaluacion$q$, '0');

-- =====================================================================
-- 9. Permisos: el estudiante y el docente no llaman a las funciones; el docente solo lee
-- =====================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2","role":"authenticated"}', true);
select pg_temp.debe_fallar('el docente no llama practica_iniciar', $q$select public.practica_iniciar(gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), null, null, 5, null)$q$, '%permission denied%');
select pg_temp.debe_fallar('el docente no llama practica_responder', $q$select public.practica_responder(gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), '{}')$q$, '%permission denied%');
select pg_temp.debe_fallar('el docente no llama practica_ver', $q$select public.practica_ver(gen_random_uuid(), gen_random_uuid(), gen_random_uuid())$q$, '%permission denied%');
select pg_temp.debe_fallar('el docente no llama practica_corregir', $q$select public.practica_corregir(gen_random_uuid(), gen_random_uuid(), '{}')$q$, '%permission denied%');
select pg_temp.debe_fallar('el docente no llama acceso_practica', $q$select public.acceso_practica(gen_random_uuid(), gen_random_uuid(), gen_random_uuid())$q$, '%permission denied%');
select pg_temp.eq('el docente (aal2) lee las sesiones de práctica de sus universidades', $q$select (count(*) > 0)::text from public.practica_sesion$q$, 'true');
select pg_temp.eq('el docente (aal2) lee las respuestas de práctica', $q$select (count(*) > 0)::text from public.practica_respuesta$q$, 'true');
select pg_temp.debe_fallar('el docente no escribe sesiones', $q$insert into public.practica_sesion (universidad_id, curso_id, membresia_id, preguntas) values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), array[gen_random_uuid()])$q$, '%permission denied%');
select pg_temp.debe_fallar('el docente no cambia respuestas', $q$update public.practica_respuesta set es_correcta = true$q$, '%permission denied%');
select pg_temp.debe_fallar('el docente no borra respuestas', $q$delete from public.practica_respuesta$q$, '%permission denied%');
select pg_temp.ok('el docente marca una pregunta para practicar', $q$update public.pregunta set para_practica = true where id = 'c1000000-0000-0000-0000-000000000004'$q$);
select pg_temp.ok('el docente cierra la práctica del curso', $q$update public.curso set practica_abierta = false where id = 'ca000000-0000-0000-0000-00000000000a'$q$);
select pg_temp.eq('el cambio del curso quedó en la auditoría', $q$select (count(*) > 0)::text from public.registro_auditoria where accion = 'update_curso' and detalle -> 'despues' ->> 'practica_abierta' = 'false'$q$, 'true');
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal1","role":"authenticated"}', true);
select pg_temp.eq('sin segundo factor (aal1) el docente no ve la práctica', $q$select count(*)::text from public.practica_sesion$q$, '0');
select set_config('request.jwt.claims', '{"sub":"d2000000-0000-0000-0000-000000000002","aal":"aal2","role":"authenticated"}', true);
select pg_temp.eq('un docente solo de la universidad B no ve la práctica de la A', $q$select count(*)::text from public.practica_sesion where universidad_id = 'aaaaaaaa-0000-0000-0000-000000000001'$q$, '0');
reset role;
set local role anon;
select pg_temp.debe_fallar('anon no llama practica_iniciar', $q$select public.practica_iniciar(gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), null, null, 5, null)$q$, '%permission denied%');
select pg_temp.debe_fallar('anon no lee las sesiones', $q$select count(*) from public.practica_sesion$q$, '%permission denied%');
reset role;
update public.curso set practica_abierta = true where id = 'ca000000-0000-0000-0000-00000000000a';

-- =====================================================================
-- 10. El docente puede borrar preguntas del banco sin perder el historial
-- =====================================================================
select pg_temp.ok('borrar una pregunta practicada', $q$delete from public.pregunta where id = 'c1000000-0000-0000-0000-000000000003'$q$);
select pg_temp.eq('las respuestas de práctica siguen guardadas', $q$select (count(*) > 0)::text from public.practica_respuesta where pregunta_id = 'c1000000-0000-0000-0000-000000000003'$q$, 'true');
select pg_temp.eq('la sesión sigue abriendo (sin la pregunta borrada)', $q$select jsonb_array_length(pg_temp.ver(pg_temp.id('ana'), pg_temp.id('s1')) -> 'respondidas')::text$q$, '2');

do $$ begin raise notice 'TODAS LAS PRUEBAS DE LA MIGRACIÓN 0023 PASARON'; end $$;
rollback;
