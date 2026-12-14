-- Casos límite de la calificación y del cierre de exámenes (auditoría dic 2026).
-- Uso (después de 0001 a 0030, desde la raíz): psql -v ON_ERROR_STOP=1 -f supabase/tests/calificacion_limites.sql
begin;

create function pg_temp.debe_fallar(p_nombre text, p_sql text, p_patron text default '%') returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm ilike p_patron then raise notice 'OK  % (falló como debe: %)', p_nombre, left(sqlerrm, 60); return; end if;
    raise exception 'FALLO: "%" falló por otra razón: % (esperaba %)', p_nombre, sqlerrm, p_patron;
  end;
  raise exception 'FALLO: "%" debía fallar y no falló', p_nombre;
end $$;
create function pg_temp.ok(p_nombre text, p_sql text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise notice 'OK  %', p_nombre;
exception when others then
  raise exception 'FALLO: "%" no debía fallar: %', p_nombre, sqlerrm;
end $$;
create function pg_temp.val(p_sql text) returns text language plpgsql as $$
declare r text; begin execute p_sql into r; return r; end $$;
create function pg_temp.eq(p_nombre text, p_sql text, p_esperado text) returns void language plpgsql as $$
declare r text := pg_temp.val(p_sql);
begin
  if r is distinct from p_esperado then raise exception 'FALLO: % (esperado %, real %)', p_nombre, p_esperado, r; end if;
  raise notice 'OK  % = %', p_nombre, r;
end $$;

insert into public.universidad (id, nombre, sigla) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Universidad A', 'UA');
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001');
insert into public.docente (id, nombre, correo) values ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A', 'CAL', '2026-2');
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Ana',  'c', 'cal-ana',  'h', 'd1000000-0000-0000-0000-000000000001') as ana  \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Beto', 'c', 'cal-beto', 'h', 'd1000000-0000-0000-0000-000000000001') as beto \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Cora', 'c', 'cal-cora', 'h', 'd1000000-0000-0000-0000-000000000001') as cora \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Dani', 'c', 'cal-dani', 'h', 'd1000000-0000-0000-0000-000000000001') as dani \gset

-- Examen: 11 puntos posibles, nota máxima 20, 30 minutos, 1 intento
insert into public.evaluacion (id, universidad_id, curso_id, titulo, nota_maxima, intentos, abre_en, cierra_en, tiempo_limite_min, estado, tipo)
values ('e0000000-0000-0000-0000-0000000000e1', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Examen límite', 20, 1,
        now() - interval '1 hour', now() + interval '2 hours', 30, 'borrador', 'examen');
insert into public.evaluacion_pregunta (id, universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones, respuestas_aceptadas, calculo, clave) values
 ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000e1', 1, 'opcion_multiple', 'Q1', 2,
   '[{"id":"a","texto":"A","correcta":false},{"id":"b","texto":"B","correcta":true}]', '{}', null, null),
 ('f1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000e1', 2, 'respuesta_corta', 'Q2', 1,
   '[]', array['Cifrado'], null, null),
 ('f1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000e1', 3, 'numerica', 'Q3', 2,
   '[]', '{}', '{"expr":["*",2,3],"tolerancia":0.01}', 'n1'),
 ('f1000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000e1', 4, 'ensayo', 'Q4', 5,
   '[]', '{}', null, null),
 ('f1000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000e1', 5, 'opcion_multiple', 'Q5', 1,
   '[{"id":"a","texto":"A","correcta":true},{"id":"b","texto":"B","correcta":false}]', '{}', null, null);
update public.evaluacion set estado = 'publicada' where id = 'e0000000-0000-0000-0000-0000000000e1';

-- =====================================================================
-- A. Camino normal: tildes/mayúsculas/espacios, coma decimal, sin responder, ensayo pendiente
-- =====================================================================
select public.iniciar_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000e1') as ia \gset
select public.guardar_respuestas(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'ia', '[
  {"pregunta":"f1000000-0000-0000-0000-000000000001","valor":{"opcion":"b"}},
  {"pregunta":"f1000000-0000-0000-0000-000000000002","valor":{"texto":"  CIFRADO "}},
  {"pregunta":"f1000000-0000-0000-0000-000000000003","valor":{"texto":"6,0"}},
  {"pregunta":"f1000000-0000-0000-0000-000000000004","valor":{"texto":"mi ensayo"}}]'::jsonb);
select public.enviar_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'ia');

select pg_temp.eq('opción correcta suma 2', format($q$select trim_scale(puntaje)::text from public.respuesta where intento_id = %L and evaluacion_pregunta_id = 'f1000000-0000-0000-0000-000000000001'$q$, :'ia'), '2');
select pg_temp.eq('respuesta corta ignora mayúsculas y espacios', format($q$select es_correcta::text from public.respuesta where intento_id = %L and evaluacion_pregunta_id = 'f1000000-0000-0000-0000-000000000002'$q$, :'ia'), 'true');
select pg_temp.eq('numérica con coma decimal', format($q$select es_correcta::text from public.respuesta where intento_id = %L and evaluacion_pregunta_id = 'f1000000-0000-0000-0000-000000000003'$q$, :'ia'), 'true');
select pg_temp.eq('pregunta sin responder queda en falso (no nulo) y con 0', format($q$select es_correcta::text || '/' || trim_scale(puntaje)::text from public.respuesta where intento_id = %L and evaluacion_pregunta_id = 'f1000000-0000-0000-0000-000000000005'$q$, :'ia'), 'false/0');
select pg_temp.eq('ensayo con texto queda pendiente', format($q$select (puntaje is null)::text from public.respuesta where intento_id = %L and evaluacion_pregunta_id = 'f1000000-0000-0000-0000-000000000004'$q$, :'ia'), 'true');
select pg_temp.eq('sin nota mientras haya pendientes', format($q$select pendientes::text || '/' || coalesce(nota::text, 'sin nota') || '/' || trim_scale(puntos_posibles)::text || '/' || trim_scale(puntos_obtenidos)::text from public.intento_examen where id = %L$q$, :'ia'), '1/sin nota/11/5');

-- El docente califica el ensayo con 4 de 5: nota = 9/11*20
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select public.calificar_respuesta(r.id, 4, 'bien') from public.respuesta r where r.intento_id = :'ia' and r.evaluacion_pregunta_id = 'f1000000-0000-0000-0000-000000000004';
select pg_temp.eq('nota final tras calificar el ensayo', format($q$select pendientes::text || '/' || trim_scale(nota)::text from public.intento_examen where id = %L$q$, :'ia'), '0/16.36');
select pg_temp.debe_fallar('no se puede calificar por encima del puntaje', format($q$select public.calificar_respuesta(r.id, 6, null) from public.respuesta r where r.intento_id = %L and r.evaluacion_pregunta_id = 'f1000000-0000-0000-0000-000000000004'$q$, :'ia'), '%');
select set_config('request.jwt.claims', '', true);

-- Reenviar no cambia nada; no se puede guardar ni iniciar otro intento
select public.enviar_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'ia');
select pg_temp.eq('reenviar no altera la nota', format($q$select trim_scale(nota)::text from public.intento_examen where id = %L$q$, :'ia'), '16.36');
select pg_temp.debe_fallar('no se guarda en un intento enviado', format($q$select public.guardar_respuestas(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, '[]'::jsonb)$q$, :'ana', :'ia'), '%intento_cerrado%');
select pg_temp.debe_fallar('no hay segundo intento', $q$select public.iniciar_intento((select id from public.membresia where nombre = 'Ana'), 'aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000e1')$q$, '%sin_intentos%');

-- =====================================================================
-- B. Respuestas inválidas: todo cuenta como incorrecto, nunca como nulo ni como error
-- =====================================================================
select public.iniciar_intento(:'beto', 'aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000e1') as ib \gset
select public.guardar_respuestas(:'beto', 'aaaaaaaa-0000-0000-0000-000000000001', :'ib', '[
  {"pregunta":"f1000000-0000-0000-0000-000000000001","valor":{"opcion":"zzz"}},
  {"pregunta":"f1000000-0000-0000-0000-000000000002","valor":{}},
  {"pregunta":"f1000000-0000-0000-0000-000000000003","valor":{"texto":"6.02"}},
  {"pregunta":"f1000000-0000-0000-0000-000000000004","valor":{"texto":"   "}}]'::jsonb);
select public.enviar_intento(:'beto', 'aaaaaaaa-0000-0000-0000-000000000001', :'ib');
select pg_temp.eq('opción inexistente = incorrecta', format($q$select es_correcta::text from public.respuesta where intento_id = %L and evaluacion_pregunta_id = 'f1000000-0000-0000-0000-000000000001'$q$, :'ib'), 'false');
select pg_temp.eq('respuesta corta con valor vacío = falso, no nulo', format($q$select coalesce(es_correcta::text, 'NULO') from public.respuesta where intento_id = %L and evaluacion_pregunta_id = 'f1000000-0000-0000-0000-000000000002'$q$, :'ib'), 'false');
select pg_temp.eq('numérica fuera de tolerancia = incorrecta', format($q$select es_correcta::text from public.respuesta where intento_id = %L and evaluacion_pregunta_id = 'f1000000-0000-0000-0000-000000000003'$q$, :'ib'), 'false');
select pg_temp.eq('ensayo en blanco = 0 y sin pendientes', format($q$select trim_scale(puntaje)::text || '/' || pendientes::text || '/' || trim_scale(nota)::text from public.intento_examen i join public.respuesta r on r.intento_id = i.id and r.evaluacion_pregunta_id = 'f1000000-0000-0000-0000-000000000004' where i.id = %L$q$, :'ib'), '0/0/0');

-- Tolerancia y formatos numéricos
create function pg_temp.num(p_texto text) returns text language plpgsql as $$
declare r text; i uuid;
begin
  select public.es_correcta_calculada(
           (select id from public.intento_examen where membresia_id = (select id from public.membresia where nombre = 'Beto')),
           'f1000000-0000-0000-0000-000000000003', jsonb_build_object('texto', p_texto))::text into r;
  return r;
end $$;
select pg_temp.eq('6.005 dentro de la tolerancia', $q$select pg_temp.num('6.005')$q$, 'true');
select pg_temp.eq('6,01 con coma dentro de la tolerancia', $q$select pg_temp.num('6,01')$q$, 'true');
select pg_temp.eq('texto no numérico', $q$select pg_temp.num('seis')$q$, 'false');
select pg_temp.eq('notación científica no se acepta', $q$select pg_temp.num('6e0')$q$, 'false');
select pg_temp.eq('cadena vacía', $q$select pg_temp.num('')$q$, 'false');
select pg_temp.eq('inyección de texto', $q$select pg_temp.num('6; drop table x')$q$, 'false');

-- =====================================================================
-- C. Tiempo: margen de 15 s, cierre por vencimiento y respuestas tardías
-- =====================================================================
select public.iniciar_intento(:'cora', 'aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000e1') as ic \gset
update public.intento_examen set vence_en = now() - interval '5 seconds' where id = :'ic';
select pg_temp.ok('dentro del margen de 15 s todavía se guarda', format($q$select public.guardar_respuestas(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, '[{"pregunta":"f1000000-0000-0000-0000-000000000001","valor":{"opcion":"b"}}]'::jsonb)$q$, :'cora', :'ic'));
update public.intento_examen set vence_en = now() - interval '1 minute' where id = :'ic';
select pg_temp.eq('pasado el margen, guardar devuelve nulo', format($q$select coalesce(public.guardar_respuestas(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, '[{"pregunta":"f1000000-0000-0000-0000-000000000005","valor":{"opcion":"a"}}]'::jsonb)::text, 'nulo')$q$, :'cora', :'ic'), 'nulo');
select pg_temp.eq('...y el intento queda enviado', format($q$select estado from public.intento_examen where id = %L$q$, :'ic'), 'enviado');
select pg_temp.eq('...con la hora de envío en el vencimiento, no en "ahora"', format($q$select (enviado_en <= now() - interval '55 seconds')::text from public.intento_examen where id = %L$q$, :'ic'), 'true');
select pg_temp.eq('la respuesta tardía NO se guardó', format($q$select count(*)::text from public.respuesta where intento_id = %L and evaluacion_pregunta_id = 'f1000000-0000-0000-0000-000000000005' and valor ->> 'opcion' = 'a'$q$, :'ic'), '0');
select pg_temp.eq('la respuesta a tiempo sí se calificó', format($q$select trim_scale(puntos_obtenidos)::text from public.intento_examen where id = %L$q$, :'ic'), '2');

-- Cierre automático (pg_cron) de un intento abandonado
select public.iniciar_intento(:'dani', 'aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000e1') as id_ \gset
update public.intento_examen set vence_en = now() - interval '1 minute' where id = :'id_';
select pg_temp.eq('cerrar_intentos_vencidos cierra solo el vencido', $q$select public.cerrar_intentos_vencidos()::text$q$, '1');
select pg_temp.eq('...y queda enviado', format($q$select estado from public.intento_examen where id = %L$q$, :'id_'), 'enviado');

-- =====================================================================
-- D. Quién puede qué
-- =====================================================================
select pg_temp.debe_fallar('otro estudiante no puede guardar en un intento ajeno', format($q$select public.guardar_respuestas(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, '[]'::jsonb)$q$, :'beto', :'ia'), '%intento_invalido%');
select pg_temp.debe_fallar('otro estudiante no puede enviar un intento ajeno', format($q$select public.enviar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)$q$, :'beto', :'ia'), '%intento_invalido%');

insert into public.evaluacion (id, universidad_id, curso_id, titulo, nota_maxima, intentos, abre_en, cierra_en, estado, tipo, solo_elegidos)
values ('e0000000-0000-0000-0000-0000000000e2', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Solo elegidos', 20, 1,
        now() - interval '1 hour', now() + interval '2 hours', 'borrador', 'examen', true);
insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000e2', 1, 'opcion_multiple', 'Q', 1,
        '[{"id":"a","texto":"A","correcta":true},{"id":"b","texto":"B","correcta":false}]');
update public.evaluacion set estado = 'publicada' where id = 'e0000000-0000-0000-0000-0000000000e2';
select pg_temp.debe_fallar('estudiante no habilitado no puede iniciar', format($q$select public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000e2')$q$, :'ana'), '%no_disponible%');
update public.evaluacion set estado = 'borrador' where id = 'e0000000-0000-0000-0000-0000000000e2';
select pg_temp.debe_fallar('examen en borrador no se puede iniciar', format($q$select public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000e2')$q$, :'ana'), '%no_disponible%');
update public.evaluacion set estado = 'publicada', solo_elegidos = false, abre_en = now() + interval '1 hour' where id = 'e0000000-0000-0000-0000-0000000000e2';
select pg_temp.debe_fallar('antes de la hora de apertura', format($q$select public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000e2')$q$, :'ana'), '%fuera_de_ventana%');
update public.evaluacion set abre_en = now() - interval '3 hours', cierra_en = now() - interval '1 hour' where id = 'e0000000-0000-0000-0000-0000000000e2';
select pg_temp.debe_fallar('después de la hora de cierre', format($q$select public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000e2')$q$, :'ana'), '%fuera_de_ventana%');

rollback;
