-- Pruebas del hito 5: secciones, calculadora, resultado por partes, correctas y código de verificación.
-- Uso (después de las migraciones 0001 a 0009 y 0017, desde la raíz del proyecto): psql -v ON_ERROR_STOP=1 -f supabase/tests/hito5.sql
\set doc `cat plantillas/eval3.json`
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
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001');
insert into public.docente (id, nombre, correo) values ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('d1000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A', 'GER', '2026-2'),
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Curso B', 'GER', '2026-2');
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Ana A', 'cifrada-ana', 'busq-ana', 'h', 'd1000000-0000-0000-0000-000000000001') as ana \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Beto A', 'cifrada-beto', 'busq-beto', 'h', 'd1000000-0000-0000-0000-000000000001') as beto \gset
select public.alta_membresia('bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'Ana B', 'cifrada-ana', 'busq-ana', 'h', 'd1000000-0000-0000-0000-000000000001') as ana_b \gset

-- =====================================================================
-- 1. Examen con secciones, calculadora y preguntas de cada clase
-- =====================================================================
insert into public.evaluacion (id, universidad_id, curso_id, titulo, nota_maxima, abre_en, cierra_en, plantilla) values
 ('e5000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
  'Examen de prueba', 20, now() - interval '1 hour', now() + interval '2 hours',
  '{"caso":"Hay {n} servidores.","calculadora":true,"justificacion":{"titulo":"Tu razonamiento","texto":"Con {n} servidores elegiste {mc}.","requiere":["mc"]},"variables":{"n":{"entre":[2,2]}},
    "secciones":[{"id":"teo","titulo":"Teoría","instrucciones":"Elige una.","ejemplo":"Ej: con {n} servidores..."},
                 {"id":"calc","titulo":"Cálculos","instrucciones":"Usa la calculadora."}]}');

insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones, calculo, clave, seccion, dificultad, pide_justificacion) values
 ('aaaaaaaa-0000-0000-0000-000000000001', 'e5000000-0000-0000-0000-000000000001', 1, 'opcion_multiple', '¿Es cierto?', 5,
  '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]', null, 'mc', 'teo', 'facil', true),
 ('aaaaaaaa-0000-0000-0000-000000000001', 'e5000000-0000-0000-0000-000000000001', 2, 'numerica', '¿Cuánto es {n} por 10?', 10,
  '[]', '{"expr":["*","n",10]}', 'num', 'calc', 'dificil', false),
 ('aaaaaaaa-0000-0000-0000-000000000001', 'e5000000-0000-0000-0000-000000000001', 3, 'calculada_opcion', 'Elige el valor de {n} por 10', 5,
  '[{"id":"a","texto":"15","valor":15},{"id":"b","texto":"20","valor":20}]', '{"expr":["*","n",10]}', 'cal', 'calc', 'media', false);

select pg_temp.eq('se guardaron las 3 preguntas', $q$select count(*)::text from public.evaluacion_pregunta where evaluacion_id = 'e5000000-0000-0000-0000-000000000001'$q$, '3');

-- Validaciones de secciones y dificultad
select pg_temp.debe_fallar('sección sin id válido',
  $q$update public.evaluacion set plantilla = jsonb_set(plantilla, '{secciones,0,id}', '"Mal Id"') where id = 'e5000000-0000-0000-0000-000000000001'$q$, '%«id» en minúsculas%');
select pg_temp.debe_fallar('sección repetida',
  $q$update public.evaluacion set plantilla = jsonb_set(plantilla, '{secciones,1,id}', '"teo"') where id = 'e5000000-0000-0000-0000-000000000001'$q$, '%repetida%');
select pg_temp.debe_fallar('sección sin título',
  $q$update public.evaluacion set plantilla = jsonb_set(plantilla, '{secciones,0,titulo}', '""') where id = 'e5000000-0000-0000-0000-000000000001'$q$, '%título%');
select pg_temp.debe_fallar('calculadora no booleana',
  $q$update public.evaluacion set plantilla = jsonb_set(plantilla, '{calculadora}', '"si"') where id = 'e5000000-0000-0000-0000-000000000001'$q$, '%verdadero o falso%');
select pg_temp.debe_fallar('dificultad inválida',
  $q$update public.evaluacion_pregunta set dificultad = 'imposible' where clave = 'mc'$q$, '%violates check%');
select pg_temp.debe_fallar('modo de correctas inválido',
  $q$update public.evaluacion set mostrar_correctas = 'siempre' where id = 'e5000000-0000-0000-0000-000000000001'$q$, '%violates check%');

select pg_temp.debe_fallar('justificación sin texto',
  $q$update public.evaluacion set plantilla = jsonb_set(plantilla, '{justificacion}', '{"texto":""}') where id = 'e5000000-0000-0000-0000-000000000001'$q$, '%texto de hasta 1000%');
select pg_temp.debe_fallar('justificación pide demasiadas respuestas',
  $q$update public.evaluacion set plantilla = jsonb_set(plantilla, '{justificacion}', '{"texto":"x","requiere":["a","b","c","d","e","f","g","h","i","j","k"]}') where id = 'e5000000-0000-0000-0000-000000000001'$q$, '%máximo 10%');

update public.evaluacion set estado = 'publicada' where id = 'e5000000-0000-0000-0000-000000000001';

-- =====================================================================
-- 2. Lo que recibe el estudiante mientras rinde
-- =====================================================================
select public.iniciar_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'e5000000-0000-0000-0000-000000000001') as i_ana \gset
create temp table dd as select public.datos_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'i_ana') as d;
select pg_temp.eq('trae 2 secciones en orden', $q$select (select string_agg(s ->> 'id', ',') from jsonb_array_elements((select d from dd) -> 'secciones') s)$q$, 'teo,calc');
select pg_temp.eq('el ejemplo de la sección lleva los números del estudiante', $q$select (select d from dd) -> 'secciones' -> 0 ->> 'ejemplo'$q$, 'Ej: con 2 servidores...');
select pg_temp.eq('la justificación llega con los números puestos y las claves por rellenar',
  $q$select (select d from dd) -> 'justificacion' ->> 'texto'$q$, 'Con 2 servidores elegiste {mc}.');
select pg_temp.eq('la justificación pide la clave mc', $q$select (select d from dd) -> 'justificacion' -> 'requiere' ->> 0$q$, 'mc');
select pg_temp.eq('las preguntas traen su clave (para la justificación)', $q$select (select string_agg(p ->> 'clave', ',' order by p ->> 'clave') from jsonb_array_elements((select d from dd) -> 'preguntas') p)$q$, 'cal,mc,num');
select pg_temp.eq('la calculadora está activada', $q$select (select d from dd) ->> 'calculadora'$q$, 'true');
select pg_temp.eq('cada pregunta trae sección y dificultad',
  $q$select (select string_agg(p ->> 'seccion' || ':' || (p ->> 'dificultad'), ',' order by p ->> 'seccion', p ->> 'dificultad') from jsonb_array_elements((select d from dd) -> 'preguntas') p)$q$,
  'calc:dificil,calc:media,teo:facil');
select pg_temp.eq('la pregunta con justificación lo avisa',
  $q$select (select count(*) from jsonb_array_elements((select d from dd) -> 'preguntas') p where (p ->> 'pide_justificacion')::boolean)::text$q$, '1');
select pg_temp.eq('el estudiante no recibe fórmulas ni respuestas correctas',
  $q$select ((select d from dd)::text !~ '"correcta"|"calculo"|"expr"|"valor"')::text$q$, 'true');
select pg_temp.debe_fallar('no hay resultado mientras el intento sigue en curso',
  format($q$select public.resultado_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)$q$, :'ana', :'i_ana'), '%intento_en_curso%');

-- =====================================================================
-- 3. Ana entrega: opción correcta, numérica mal (19 en vez de 20), calculada bien
-- =====================================================================
select public.guardar_respuestas(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'i_ana', jsonb_build_array(
  jsonb_build_object('pregunta', (select id from public.evaluacion_pregunta where clave = 'mc'  and evaluacion_id = 'e5000000-0000-0000-0000-000000000001'), 'valor', '{"opcion":"a","justificacion":"porque sí"}'::jsonb),
  jsonb_build_object('pregunta', (select id from public.evaluacion_pregunta where clave = 'num' and evaluacion_id = 'e5000000-0000-0000-0000-000000000001'), 'valor', '{"texto":"19"}'::jsonb),
  jsonb_build_object('pregunta', (select id from public.evaluacion_pregunta where clave = 'cal' and evaluacion_id = 'e5000000-0000-0000-0000-000000000001'), 'valor', '{"opcion":"b"}'::jsonb))) is not null as guardado;
select pg_temp.eq('la justificación se guarda con la respuesta',
  $q$select r.valor ->> 'justificacion' from public.respuesta r join public.evaluacion_pregunta ep on ep.id = r.evaluacion_pregunta_id where ep.clave = 'mc'$q$, 'porque sí');
select public.enviar_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'i_ana');
select pg_temp.eq('el envío da un código de verificación con formato',
  format($q$select (codigo_verificacion ~ '^[0-9A-F]{5}-[0-9A-F]{5}$')::text from public.intento_examen where id = %L$q$, :'i_ana'), 'true');
select codigo_verificacion as cod from public.intento_examen where id = :'i_ana' \gset
select public.enviar_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'i_ana');
select pg_temp.eq('enviar otra vez no cambia el código',
  format($q$select (codigo_verificacion = %L)::text from public.intento_examen where id = %L$q$, :'cod', :'i_ana'), 'true');
select pg_temp.eq('nota 10 de 20 (5 + 0 + 5 de 20 puntos)',
  format($q$select nota::text from public.intento_examen where id = %L$q$, :'i_ana'), '10.00');

-- =====================================================================
-- 4. Resultado: la nota y las correctas salen solo cuando el docente lo permite
-- =====================================================================
create temp table ids as select :'ana'::uuid as ana, :'i_ana'::uuid as i;
create function pg_temp.res() returns jsonb language sql as
  $$select public.resultado_intento((select ana from pg_temp.ids), 'aaaaaaaa-0000-0000-0000-000000000001', (select i from pg_temp.ids))$$;

select pg_temp.eq('con la configuración por defecto trae el código', $q$select pg_temp.res() ->> 'codigo_verificacion'$q$, :'cod');
select pg_temp.eq('por defecto no muestra nota ni partes ni errores',
  $q$select (pg_temp.res() ->> 'nota' is null and pg_temp.res() -> 'partes' = '[]'::jsonb and pg_temp.res() -> 'errores' = '[]'::jsonb and not (pg_temp.res() ->> 'nota_visible')::boolean)::text$q$, 'true');

update public.evaluacion set nota_al_entregar = true where id = 'e5000000-0000-0000-0000-000000000001';
select pg_temp.eq('con nota al entregar: nota 10', $q$select pg_temp.res() ->> 'nota'$q$, '10.00');
select pg_temp.eq('resultado por partes: Teoría 5 de 5',
  $q$select (select format('%s/%s', trim_scale((p ->> 'obtenidos')::numeric), trim_scale((p ->> 'posibles')::numeric)) from jsonb_array_elements(pg_temp.res() -> 'partes') p where p ->> 'seccion' = 'teo')$q$, '5/5');
select pg_temp.eq('resultado por partes: Cálculos 5 de 15, con su título',
  $q$select (select format('%s/%s %s', trim_scale((p ->> 'obtenidos')::numeric), trim_scale((p ->> 'posibles')::numeric), p ->> 'titulo') from jsonb_array_elements(pg_temp.res() -> 'partes') p where p ->> 'seccion' = 'calc')$q$, '5/15 Cálculos');
select pg_temp.eq('las partes salen en el orden de las secciones',
  $q$select (select string_agg(p ->> 'seccion', ',') from jsonb_array_elements(pg_temp.res() -> 'partes') p)$q$, 'teo,calc');
select pg_temp.eq('sin permiso de correctas, los errores siguen ocultos', $q$select (pg_temp.res() -> 'errores')::text$q$, '[]');

update public.evaluacion set mostrar_correctas = 'al_entregar' where id = 'e5000000-0000-0000-0000-000000000001';
select pg_temp.eq('al entregar: 1 error', $q$select jsonb_array_length(pg_temp.res() -> 'errores')::text$q$, '1');
select pg_temp.eq('el error trae su respuesta y la correcta',
  $q$select (pg_temp.res() -> 'errores' -> 0 ->> 'tu_respuesta') || ' / ' || (pg_temp.res() -> 'errores' -> 0 ->> 'correcta')$q$, '19 / 20');
select pg_temp.eq('el enunciado del error lleva los números',  $q$select pg_temp.res() -> 'errores' -> 0 ->> 'enunciado'$q$, '¿Cuánto es 2 por 10?');

update public.evaluacion set mostrar_correctas = 'al_cerrar' where id = 'e5000000-0000-0000-0000-000000000001';
select pg_temp.eq('al cerrar, antes del cierre: no hay errores y dice desde cuándo',
  $q$select (pg_temp.res() -> 'errores' = '[]'::jsonb and pg_temp.res() ->> 'correctas_desde' is not null and not (pg_temp.res() ->> 'correctas_visibles')::boolean)::text$q$, 'true');
update public.evaluacion set abre_en = now() - interval '3 hours', cierra_en = now() - interval '1 hour' where id = 'e5000000-0000-0000-0000-000000000001';
select pg_temp.eq('al cerrar, ya cerrada: aparecen los errores', $q$select jsonb_array_length(pg_temp.res() -> 'errores')::text$q$, '1');

-- «Ver mis respuestas» (detalle) también respeta el permiso
select set_config('app.pub_notas', '1', true);
update public.evaluacion set notas_publicadas = true, mostrar_detalle = true where id = 'e5000000-0000-0000-0000-000000000001';
select set_config('app.pub_notas', '', true);
select pg_temp.eq('el detalle trae la correcta cuando se permite',
  format($q$select public.detalle_resultado(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e5000000-0000-0000-0000-000000000001') -> 'preguntas' -> 1 ->> 'correcta'$q$, :'ana'), '20');
update public.evaluacion set mostrar_correctas = 'nunca' where id = 'e5000000-0000-0000-0000-000000000001';
select pg_temp.eq('el detalle no trae la clave «correcta» si no se permite',
  format($q$select (public.detalle_resultado(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e5000000-0000-0000-0000-000000000001')::text like '%%"correcta"%%')::text$q$, :'ana'), 'false');

-- =====================================================================
-- 5. Aislamiento y permisos
-- =====================================================================
select pg_temp.debe_fallar('Beto no ve el resultado de Ana',
  format($q$select public.resultado_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)$q$, :'beto', :'i_ana'), '%intento_invalido%');
select pg_temp.debe_fallar('Ana de la otra universidad no ve el resultado',
  format($q$select public.resultado_intento(%L, 'bbbbbbbb-0000-0000-0000-000000000002', %L)$q$, :'ana_b', :'i_ana'), '%intento_invalido%');
select pg_temp.debe_fallar('universidad equivocada con la membresía correcta',
  format($q$select public.resultado_intento(%L, 'bbbbbbbb-0000-0000-0000-000000000002', %L)$q$, :'ana', :'i_ana'), '%intento_invalido%');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.debe_fallar('el docente no llama resultado_intento', format($q$select public.resultado_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)$q$, :'ana', :'i_ana'), '%permission denied%');
select pg_temp.debe_fallar('el docente no llama respuesta_correcta_texto', format($q$select public.respuesta_correcta_texto(%L, gen_random_uuid())$q$, :'i_ana'), '%permission denied%');
select pg_temp.debe_fallar('el docente no llama esperado_calculada', format($q$select public.esperado_calculada(%L, gen_random_uuid())$q$, :'i_ana'), '%permission denied%');
reset role;
set local role anon;
select pg_temp.debe_fallar('anon no llama resultado_intento', format($q$select public.resultado_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)$q$, :'ana', :'i_ana'), '%permission denied%');
reset role;

-- =====================================================================
-- 6. La plantilla real (plantillas/eval3.json) con secciones, dificultades y justificación
-- =====================================================================
insert into public.evaluacion (id, universidad_id, curso_id, titulo, nota_maxima, abre_en, cierra_en, plantilla, nota_al_entregar, mostrar_correctas)
select 'e5000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
       d ->> 'titulo', (d ->> 'nota_maxima')::numeric, now() - interval '1 hour', now() + interval '2 hours', d -> 'plantilla',
       (d ->> 'nota_al_entregar')::boolean, d ->> 'mostrar_correctas'
  from (select :'doc'::jsonb as d) x;
insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones, calculo, clave, grupo, seccion, dificultad)
select 'aaaaaaaa-0000-0000-0000-000000000001', 'e5000000-0000-0000-0000-000000000002', p.n, p.v ->> 'tipo', p.v ->> 'enunciado',
       (p.v ->> 'puntaje')::numeric, coalesce(p.v -> 'opciones', '[]'::jsonb), p.v -> 'calculo', p.v ->> 'clave', p.v ->> 'grupo', p.v ->> 'seccion', p.v ->> 'dificultad'
  from jsonb_array_elements(:'doc'::jsonb -> 'preguntas') with ordinality p(v, n);
update public.evaluacion set estado = 'publicada' where id = 'e5000000-0000-0000-0000-000000000002';

select public.iniciar_intento(:'beto', 'aaaaaaaa-0000-0000-0000-000000000001', 'e5000000-0000-0000-0000-000000000002') as i_beto \gset
create temp table db as select public.datos_intento(:'beto', 'aaaaaaaa-0000-0000-0000-000000000001', :'i_beto') as d;
select pg_temp.eq('eval3: 5 secciones y calculadora', $q$select (jsonb_array_length((select d from db) -> 'secciones')::text || ' ' || ((select d from db) ->> 'calculadora'))$q$, '5 true');
select pg_temp.eq('eval3: 22 preguntas y todas con sección',
  $q$select (jsonb_array_length((select d from db) -> 'preguntas')::text || ' ' || (select count(*) from jsonb_array_elements((select d from db) -> 'preguntas') p where p ->> 'seccion' is not null)::text)$q$, '22 22');
select pg_temp.eq('eval3: secciones de las preguntas, 6 V/F, 5 selección, 3 rack, 4 tel, 4 niv',
  $q$select (select string_agg(s || '=' || n, ',' order by s) from (select p ->> 'seccion' s, count(*) n from jsonb_array_elements((select d from db) -> 'preguntas') p group by 1) t)$q$, 'mc=5,niv=4,rack=3,tel=4,vf=6');
select pg_temp.eq('eval3: la justificación lleva la disponibilidad pedida y deja las respuestas por rellenar',
  $q$select ((select d from db) -> 'justificacion' ->> 'texto' ~ '^Elegimos \{nv\} porque su disponibilidad \(\{nv_disp\}\) supera el requisito de 99,[0-9]+ %; nivel anterior: \{nv_prev\}\.$')::text$q$, 'true');
select pg_temp.eq('eval3: no sale ninguna respuesta correcta ni fórmula',
  $q$select ((select d from db)::text !~ '"correcta"|"calculo"|"expr"|"valor"')::text$q$, 'true');

-- 7. Modo «min» (migración 0009): vale la respuesta igual o mayor al valor esperado
insert into public.evaluacion (id, universidad_id, curso_id, titulo, nota_maxima, abre_en, cierra_en, plantilla)
values ('e5000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Prueba modo min', 20,
        now() - interval '1 hour', now() + interval '2 hours', '{"variables":{"x":{"entre":[2,2]}}}');
select pg_temp.debe_fallar('modo desconocido',
  $q$insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, calculo, clave) values ('aaaaaaaa-0000-0000-0000-000000000001', 'e5000000-0000-0000-0000-000000000003', 1, 'numerica', 'x', 1, '{"expr":2,"modo":"raro"}', 'z')$q$, '%modo%');
insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, calculo, clave) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'e5000000-0000-0000-0000-000000000003', 1, 'numerica', 'Como mínimo', 1, '{"expr":2,"modo":"min","tolerancia":0.01}', 'minimo_t'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'e5000000-0000-0000-0000-000000000003', 2, 'numerica', 'Exacta', 1, '{"expr":2,"tolerancia":0.01}', 'exacto_t');
update public.evaluacion set estado = 'publicada' where id = 'e5000000-0000-0000-0000-000000000003';
select public.iniciar_intento(:'beto', 'aaaaaaaa-0000-0000-0000-000000000001', 'e5000000-0000-0000-0000-000000000003') as i_min \gset
select id as q_min from public.evaluacion_pregunta where clave = 'minimo_t' \gset
select id as q_exa from public.evaluacion_pregunta where clave = 'exacto_t' \gset
select pg_temp.eq('min: 2 vale', format($q$select public.es_correcta_calculada(%L, %L, '{"texto":"2"}')::text$q$, :'i_min', :'q_min'), 'true');
select pg_temp.eq('min: 5 vale (mayor)', format($q$select public.es_correcta_calculada(%L, %L, '{"texto":"5"}')::text$q$, :'i_min', :'q_min'), 'true');
select pg_temp.eq('min: 1 no vale (menor)', format($q$select public.es_correcta_calculada(%L, %L, '{"texto":"1"}')::text$q$, :'i_min', :'q_min'), 'false');
select pg_temp.eq('sin modo sigue exacto: 5 no vale', format($q$select public.es_correcta_calculada(%L, %L, '{"texto":"5"}')::text$q$, :'i_min', :'q_exa'), 'false');
select pg_temp.eq('sin modo sigue exacto: 2 vale', format($q$select public.es_correcta_calculada(%L, %L, '{"texto":"2"}')::text$q$, :'i_min', :'q_exa'), 'true');
select pg_temp.eq('el texto de la correcta dice «o más» en modo min', format($q$select public.respuesta_correcta_texto(%L, %L)$q$, :'i_min', :'q_min'), '2 o más');

-- 8. ["resp","clave"] también lee respuestas numéricas (migración 0017)
insert into public.evaluacion (id, universidad_id, curso_id, titulo, nota_maxima, abre_en, cierra_en, plantilla)
values ('e5000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Prueba resp numérica', 20,
        now() - interval '1 hour', now() + interval '2 hours', '{"variables":{"x":{"entre":[5,5]}}}');
insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, calculo, clave) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'e5000000-0000-0000-0000-000000000004', 1, 'numerica', 'Base', 1, '{"expr":["*",2,"x"],"tolerancia":0.01}', 'b1'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'e5000000-0000-0000-0000-000000000004', 2, 'numerica', 'Depende de la base', 1, '{"expr":["-",42,["resp","b1"]],"tolerancia":0.01}', 'b2');
update public.evaluacion set estado = 'publicada' where id = 'e5000000-0000-0000-0000-000000000004';
select public.iniciar_intento(:'beto', 'aaaaaaaa-0000-0000-0000-000000000001', 'e5000000-0000-0000-0000-000000000004') as i_rn \gset
select id as q_b1 from public.evaluacion_pregunta where clave = 'b1' and evaluacion_id = 'e5000000-0000-0000-0000-000000000004' \gset
select id as q_b2 from public.evaluacion_pregunta where clave = 'b2' and evaluacion_id = 'e5000000-0000-0000-0000-000000000004' \gset
select pg_temp.eq('resp numérica: sin responder la base, la dependiente es incorrecta',
  format($q$select public.es_correcta_calculada(%L, %L, '{"texto":"32"}')::text$q$, :'i_rn', :'q_b2'), 'false');
insert into public.respuesta (universidad_id, intento_id, evaluacion_pregunta_id, valor) values ('aaaaaaaa-0000-0000-0000-000000000001', :'i_rn', :'q_b1', '{"texto":"12"}')
  on conflict (intento_id, evaluacion_pregunta_id) do update set valor = excluded.valor;
select pg_temp.eq('resp numérica: la base equivocada (12) no vale', format($q$select public.es_correcta_calculada(%L, %L, '{"texto":"12"}')::text$q$, :'i_rn', :'q_b1'), 'false');
select pg_temp.eq('resp numérica: 42 − 12 = 30 vale (coherente con su propia base)', format($q$select public.es_correcta_calculada(%L, %L, '{"texto":"30"}')::text$q$, :'i_rn', :'q_b2'), 'true');
select pg_temp.eq('resp numérica: 32 ya no vale con esa base', format($q$select public.es_correcta_calculada(%L, %L, '{"texto":"32"}')::text$q$, :'i_rn', :'q_b2'), 'false');
insert into public.respuesta (universidad_id, intento_id, evaluacion_pregunta_id, valor) values ('aaaaaaaa-0000-0000-0000-000000000001', :'i_rn', :'q_b1', '{"texto":"10,5"}')
  on conflict (intento_id, evaluacion_pregunta_id) do update set valor = excluded.valor;
select pg_temp.eq('resp numérica: acepta coma decimal (42 − 10,5 = 31,5)', format($q$select public.es_correcta_calculada(%L, %L, '{"texto":"31,5"}')::text$q$, :'i_rn', :'q_b2'), 'true');
insert into public.respuesta (universidad_id, intento_id, evaluacion_pregunta_id, valor) values ('aaaaaaaa-0000-0000-0000-000000000001', :'i_rn', :'q_b1', '{"texto":"abc"}')
  on conflict (intento_id, evaluacion_pregunta_id) do update set valor = excluded.valor;
select pg_temp.eq('resp numérica: base que no es número deja la dependiente incorrecta', format($q$select public.es_correcta_calculada(%L, %L, '{"texto":"30"}')::text$q$, :'i_rn', :'q_b2'), 'false');
insert into public.respuesta (universidad_id, intento_id, evaluacion_pregunta_id, valor) values ('aaaaaaaa-0000-0000-0000-000000000001', :'i_rn', :'q_b1', '{"texto":"10"}')
  on conflict (intento_id, evaluacion_pregunta_id) do update set valor = excluded.valor;
select pg_temp.eq('resp numérica: la base correcta (10) vale', format($q$select public.es_correcta_calculada(%L, %L, '{"texto":"10"}')::text$q$, :'i_rn', :'q_b1'), 'true');
select pg_temp.eq('resp numérica: con la base correcta, 32 vale', format($q$select public.es_correcta_calculada(%L, %L, '{"texto":"32"}')::text$q$, :'i_rn', :'q_b2'), 'true');

do $$ begin raise notice 'TODAS LAS PRUEBAS DEL HITO 5 PASARON'; end $$;
rollback;
