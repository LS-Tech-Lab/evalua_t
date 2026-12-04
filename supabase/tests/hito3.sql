-- Pruebas del hito 3: avisos, publicación de notas, talleres con entregas, reportes y aislamiento.
-- Uso (después de las migraciones 0001 a 0005): psql -v ON_ERROR_STOP=1 -f supabase/tests/hito3.sql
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
  ('d2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A',  'SEG', '2026-2'),
  ('ca000000-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A2', 'SIS', '2026-2'),
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Curso B',  'SEG', '2026-2');

select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Ana A',   'cifrada-ana',  'busq-ana',   'h', 'd1000000-0000-0000-0000-000000000001') as ana_a \gset
select public.alta_membresia('bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'Ana B',   'cifrada-ana',  'busq-ana',   'h', 'd1000000-0000-0000-0000-000000000001') as ana_b \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Beto A',  'cifrada-beto', 'busq-beto',  'h', 'd1000000-0000-0000-0000-000000000001') as beto_a \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-0000000000a2', 'Carla A', 'cifrada-carla','busq-carla', 'h', 'd1000000-0000-0000-0000-000000000001') as carla_a \gset

-- =====================================================================
-- 1. Examen: avisos al publicar y publicación de notas
-- =====================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);

insert into public.evaluacion (id, universidad_id, curso_id, titulo, abre_en, cierra_en, tiempo_limite_min, intentos, nota_maxima) values
  ('e1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
   'Examen 1', now() - interval '1 hour', now() + interval '1 hour', 30, 1, 20),
  ('eb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b',
   'Examen B', now() - interval '1 hour', now() + interval '1 hour', 30, 1, 20);
insert into public.evaluacion_pregunta (id, universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones) values
  ('a2000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 1, 'opcion_multiple',
   '¿Qué es un hash?', 2, '[{"id":"a","texto":"Cifrado","correcta":false},{"id":"b","texto":"Huella","correcta":true}]'),
  ('a2000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 2, 'ensayo',
   'Explique cifrar vs firmar', 3, '[]'),
  ('b2000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'eb000000-0000-0000-0000-00000000000b', 1, 'ensayo',
   'Pregunta de B', 4, '[]');

select pg_temp.eq('aún no hay avisos (borrador)', $q$select count(*)::text from public.evaluacion where notas_publicadas$q$, '0');
select pg_temp.debe_fallar('publicar notas de un borrador', $q$select public.publicar_notas('e1000000-0000-0000-0000-000000000001', true)$q$, '%Publica primero%');

update public.evaluacion set estado = 'publicada' where id in ('e1000000-0000-0000-0000-000000000001', 'eb000000-0000-0000-0000-00000000000b');
reset role;

select pg_temp.eq('al publicar se avisa a Ana A y Beto A (no a Carla ni a Ana B)',
  $q$select string_agg(m.nombre, ',' order by m.nombre) from public.notificacion n join public.membresia m on m.id = n.membresia_id
      where n.evaluacion_id = 'e1000000-0000-0000-0000-000000000001' and n.tipo = 'evaluacion_nueva'$q$, 'Ana A,Beto A');
select pg_temp.eq('el aviso de Ana B es solo del examen de B',
  format($q$select string_agg(evaluacion_id::text, ',') from public.notificacion where membresia_id = %L$q$, :'ana_b'), 'eb000000-0000-0000-0000-00000000000b');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
update public.evaluacion set estado = 'borrador' where id = 'e1000000-0000-0000-0000-000000000001';
update public.evaluacion set estado = 'publicada' where id = 'e1000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.eq('despublicar y republicar no duplica avisos',
  $q$select count(*)::text from public.notificacion where evaluacion_id = 'e1000000-0000-0000-0000-000000000001' and tipo = 'evaluacion_nueva'$q$, '2');

-- Ana presenta: acierta la de opción y escribe el ensayo. Beto no presenta.
select public.iniciar_intento(:'ana_a', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001') as intento_ana \gset
select public.enviar_intento(:'ana_a', 'aaaaaaaa-0000-0000-0000-000000000001', :'intento_ana', jsonb_build_array(
  jsonb_build_object('pregunta', 'a2000000-0000-0000-0000-000000000001', 'valor', jsonb_build_object('opcion', 'b')),
  jsonb_build_object('pregunta', 'a2000000-0000-0000-0000-000000000004', 'valor', jsonb_build_object('texto', 'Cifrar oculta; firmar prueba autoría.'))));

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.debe_fallar('notas antes del cierre', $q$select public.publicar_notas('e1000000-0000-0000-0000-000000000001', true)$q$, '%después de su cierre%');
update public.evaluacion set cierra_en = now() - interval '1 minute' where id = 'e1000000-0000-0000-0000-000000000001';
select pg_temp.debe_fallar('notas con ensayos sin calificar', $q$select public.publicar_notas('e1000000-0000-0000-0000-000000000001', true)$q$, '%sin calificar%');
select pg_temp.debe_fallar('cambiar notas_publicadas a mano', $q$update public.evaluacion set notas_publicadas = true where id = 'e1000000-0000-0000-0000-000000000001'$q$, '%Publicar notas%');

select pg_temp.eq('estadística antes de calificar: opción múltiple 100% correcta',
  $q$select pct_correcto::text from public.estadisticas_evaluacion('e1000000-0000-0000-0000-000000000001') where orden = 1$q$, '100.0');

select public.calificar_respuesta(r.id, 3, 'Muy bien') from public.respuesta r
 where r.evaluacion_pregunta_id = 'a2000000-0000-0000-0000-000000000004' and r.intento_id = :'intento_ana';
select pg_temp.eq('publicar notas avisa solo a quien presentó', $q$select public.publicar_notas('e1000000-0000-0000-0000-000000000001', true)::text$q$, '1');
select pg_temp.eq('quedó publicada', $q$select notas_publicadas::text from public.evaluacion where id = 'e1000000-0000-0000-0000-000000000001'$q$, 'true');
select pg_temp.debe_fallar('volver a borrador con notas publicadas', $q$update public.evaluacion set estado = 'borrador' where id = 'e1000000-0000-0000-0000-000000000001'$q$, '%Oculta las notas%');
select pg_temp.debe_fallar('cambiar el tipo', $q$update public.evaluacion set tipo = 'taller' where id = 'e1000000-0000-0000-0000-000000000001'$q$, '%cambiar el tipo%');

-- Aislamiento del docente 2 (solo ve A) frente al examen de B
select set_config('request.jwt.claims', '{"sub":"d2000000-0000-0000-0000-000000000002","aal":"aal2"}', true);
select pg_temp.debe_fallar('docente 2 publica notas de B', $q$select public.publicar_notas('eb000000-0000-0000-0000-00000000000b', true)$q$, '%No autorizado%');
select pg_temp.debe_fallar('docente 2 pide estadísticas de B', $q$select * from public.estadisticas_evaluacion('eb000000-0000-0000-0000-00000000000b')$q$, '%No autorizado%');
select pg_temp.eq('docente 2 no ve entregas de B', $q$select count(*)::text from public.entrega$q$, '0');
-- Sin segundo factor
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal1"}', true);
select pg_temp.debe_fallar('publicar notas sin 2FA', $q$select public.publicar_notas('e1000000-0000-0000-0000-000000000001', false)$q$, '%No autorizado%');
-- El docente no puede llamar funciones del estudiante ni los reportes cifrados
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.debe_fallar('docente llama resultados_estudiante', format($q$select * from public.resultados_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'ana_a'), '%permission denied%');
select pg_temp.debe_fallar('docente llama reporte_evaluacion', $q$select * from public.reporte_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$, '%permission denied%');
select pg_temp.debe_fallar('docente lee notificaciones', $q$select * from public.notificacion$q$, '%permission denied%');
reset role;

-- Lo que ve el estudiante
select pg_temp.eq('Ana ve su nota publicada (20 de 20)', format($q$select nota || '/' || nota_maxima from public.resultados_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'ana_a'), '20.00/20.00');
select pg_temp.eq('Beto ve la evaluación como no presentada', format($q$select presentado::text || coalesce(nota::text, '-') from public.resultados_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'beto_a'), 'false-');
select pg_temp.eq('Carla (otro curso) no ve nada', format($q$select count(*)::text from public.resultados_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'carla_a'), '0');
select pg_temp.eq('Ana B no ve el examen de A', format($q$select count(*)::text from public.resultados_estudiante(%L, 'bbbbbbbb-0000-0000-0000-000000000002')$q$, :'ana_b'), '0');
select pg_temp.eq('Ana con la universidad equivocada no ve nada', format($q$select count(*)::text from public.resultados_estudiante(%L, 'bbbbbbbb-0000-0000-0000-000000000002')$q$, :'ana_a'), '0');
select pg_temp.debe_fallar('detalle no permitido por el docente', format($q$select public.detalle_resultado(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$, :'ana_a'), '%no_disponible%');
update public.evaluacion set mostrar_detalle = true where id = 'e1000000-0000-0000-0000-000000000001';
select pg_temp.eq('detalle con 2 preguntas', format($q$select jsonb_array_length(public.detalle_resultado(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001') -> 'preguntas')::text$q$, :'ana_a'), '2');
select pg_temp.eq('el detalle muestra la respuesta elegida', format($q$select public.detalle_resultado(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001') -> 'preguntas' -> 0 ->> 'respuesta'$q$, :'ana_a'), 'Huella');
select pg_temp.eq('el detalle no revela la respuesta correcta', format($q$select (public.detalle_resultado(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')::text like '%%correcta%%')::text$q$, :'ana_a'), 'false');
select pg_temp.debe_fallar('Beto no tiene intento: no hay detalle', format($q$select public.detalle_resultado(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$, :'beto_a'), '%no_disponible%');
select pg_temp.debe_fallar('Carla no puede pedir el detalle', format($q$select public.detalle_resultado(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$, :'carla_a'), '%no_disponible%');

-- Avisos de Ana: examen nuevo + notas publicadas
select pg_temp.eq('Ana tiene 2 avisos sin leer', format($q$select count(*) filter (where not leida)::text from public.listar_avisos(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'ana_a'), '2');
select public.marcar_avisos_leidos(:'ana_a', 'aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.eq('marcados como leídos', format($q$select count(*) filter (where not leida)::text from public.listar_avisos(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'ana_a'), '0');
select pg_temp.eq('Beto sigue con su aviso sin leer', format($q$select count(*) filter (where not leida)::text from public.listar_avisos(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'beto_a'), '1');
select pg_temp.eq('marcar los de Ana con la universidad equivocada no toca nada',
  format($q$select (select count(*) from public.notificacion where membresia_id = %L and leida_en is null)::text$q$, :'ana_b'), '1');
select public.marcar_avisos_leidos(:'ana_b', 'aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.eq('...ni los de Ana B quedaron leídos por A', format($q$select count(*)::text from public.notificacion where membresia_id = %L and leida_en is null$q$, :'ana_b'), '1');

-- Reportes (servidor)
select pg_temp.eq('reporte del examen: estados', format($q$select string_agg(nombre || ':' || estado || ':' || coalesce(nota::text, '-'), ' | ' order by nombre) from public.reporte_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$),
  'Ana A:calificado:20.00 | Beto A:no_presento:-');
select pg_temp.eq('reporte trae la cédula cifrada', $q$select cedula_cifrada from public.reporte_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001') where nombre = 'Ana A'$q$, 'cifrada-ana');
select pg_temp.debe_fallar('reporte con universidad equivocada', $q$select * from public.reporte_evaluacion('bbbbbbbb-0000-0000-0000-000000000002', 'e1000000-0000-0000-0000-000000000001')$q$, '%no_disponible%');

-- Ocultar las notas
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.eq('ocultar notas', $q$select public.publicar_notas('e1000000-0000-0000-0000-000000000001', false)::text$q$, '0');
reset role;
select pg_temp.eq('Ana ya no ve la nota', format($q$select count(*)::text from public.resultados_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'ana_a'), '0');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.ok('republicar notas', $q$select public.publicar_notas('e1000000-0000-0000-0000-000000000001', true)$q$);
reset role;
select pg_temp.eq('republicar no duplica el aviso de notas', $q$select count(*)::text from public.notificacion where evaluacion_id = 'e1000000-0000-0000-0000-000000000001' and tipo = 'notas_publicadas'$q$, '1');

-- =====================================================================
-- 2. Taller: entrega de archivos
-- =====================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
insert into public.evaluacion (id, universidad_id, curso_id, tipo, titulo, instrucciones, abre_en, cierra_en, nota_maxima, max_archivos, tam_max_mb) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'taller',
   'Taller 1', 'Entrega un informe', now() - interval '1 hour', now() + interval '1 day', 10, 2, 1),
  ('fb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'taller',
   'Taller B', '', now() - interval '1 hour', now() + interval '1 day', 10, 1, 1);

select pg_temp.debe_fallar('un taller no lleva preguntas', $q$
  insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, tipo, enunciado)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'ensayo', 'x') $q$, '%no lleva preguntas%');
select pg_temp.ok('publicar un taller sin preguntas', $q$
  update public.evaluacion set estado = 'publicada' where id in ('f1000000-0000-0000-0000-000000000001', 'fb000000-0000-0000-0000-00000000000b') $q$);
select pg_temp.debe_fallar('cambiar archivos máximos de un taller publicado', $q$
  update public.evaluacion set max_archivos = 5 where id = 'f1000000-0000-0000-0000-000000000001' $q$, '%configuración%');
reset role;

select pg_temp.eq('se avisó del taller a Ana A y Beto A',
  $q$select string_agg(m.nombre, ',' order by m.nombre) from public.notificacion n join public.membresia m on m.id = n.membresia_id
      where n.evaluacion_id = 'f1000000-0000-0000-0000-000000000001'$q$, 'Ana A,Beto A');
select pg_temp.eq('el aviso dice "Nuevo taller"', $q$select titulo from public.notificacion where evaluacion_id = 'f1000000-0000-0000-0000-000000000001' limit 1$q$, 'Nuevo taller: Taller 1');
select pg_temp.eq('Ana A ve el taller', format($q$select string_agg(titulo, ',') from public.listar_talleres_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'ana_a'), 'Taller 1');
select pg_temp.eq('el examen no aparece como taller', format($q$select count(*)::text from public.listar_talleres_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001') where titulo = 'Examen 1'$q$, :'ana_a'), '0');
select pg_temp.eq('Carla no ve el taller (otro curso)', format($q$select count(*)::text from public.listar_talleres_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'carla_a'), '0');
select pg_temp.eq('Ana B no ve el taller de A', format($q$select string_agg(titulo, ',') from public.listar_talleres_estudiante(%L, 'bbbbbbbb-0000-0000-0000-000000000002')$q$, :'ana_b'), 'Taller B');

-- Extensiones
select pg_temp.eq('pdf permitido (mayúsculas)', $q$select public.extension_permitida('Informe.PDF')$q$, 'pdf');
select pg_temp.eq('exe no permitido', $q$select coalesce(public.extension_permitida('virus.exe'), 'NO')$q$, 'NO');
select pg_temp.eq('sin extensión no permitido', $q$select coalesce(public.extension_permitida('archivo'), 'NO')$q$, 'NO');
select pg_temp.eq('doble extensión engañosa no permitida', $q$select coalesce(public.extension_permitida('foto.jpg.exe'), 'NO')$q$, 'NO');
-- Bases de datos (migración 0019)
select pg_temp.eq('.db permitido', $q$select public.extension_permitida('taller.db')$q$, 'db');
select pg_temp.eq('.sqlite permitido', $q$select public.extension_permitida('taller.sqlite')$q$, 'sqlite');
select pg_temp.eq('.sqlite3 permitido (mayúsculas)', $q$select public.extension_permitida('Taller.SQLITE3')$q$, 'sqlite3');
select pg_temp.eq('.db3 permitido', $q$select public.extension_permitida('taller.db3')$q$, 'db3');
select pg_temp.eq('.db.exe no permitido', $q$select coalesce(public.extension_permitida('taller.db.exe'), 'NO')$q$, 'NO');

-- Reservas y límites
select pg_temp.debe_fallar('Carla no puede subir al taller de A', format($q$select * from public.preparar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'a.pdf', 1000)$q$, :'carla_a'), '%no_disponible%');
select pg_temp.debe_fallar('Ana B no puede subir al taller de A', format($q$select * from public.preparar_archivo_entrega(%L, 'bbbbbbbb-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', 'a.pdf', 1000)$q$, :'ana_b'), '%no_disponible%');
select pg_temp.debe_fallar('Ana A con universidad B tampoco', format($q$select * from public.preparar_archivo_entrega(%L, 'bbbbbbbb-0000-0000-0000-000000000002', 'fb000000-0000-0000-0000-00000000000b', 'a.pdf', 1000)$q$, :'ana_a'), '%no_disponible%');
select pg_temp.debe_fallar('archivo .exe', format($q$select * from public.preparar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'virus.exe', 1000)$q$, :'ana_a'), '%tipo_no_permitido%');
select pg_temp.debe_fallar('archivo de 2 MB con tope de 1 MB', format($q$select * from public.preparar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'grande.pdf', 2097152)$q$, :'ana_a'), '%archivo_grande%');
select pg_temp.debe_fallar('archivo vacío', format($q$select * from public.preparar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'vacio.pdf', 0)$q$, :'ana_a'), '%archivo_grande%');
select pg_temp.debe_fallar('un examen no admite archivos', format($q$select * from public.preparar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 'a.pdf', 1000)$q$, :'ana_a'), '%no_disponible%');

select archivo_id as arch1, ruta as ruta1 from public.preparar_archivo_entrega(:'ana_a', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'C:\Users\ana\informe final.pdf', 500000) \gset
select pg_temp.eq('la ruta lleva universidad/evaluación/estudiante', format($q$select (%L like 'aaaaaaaa-0000-0000-0000-000000000001/f1000000-0000-0000-0000-000000000001/' || %L || '/%%.pdf')::text$q$, :'ruta1', :'ana_a'), 'true');
select pg_temp.eq('el nombre se limpia (sin carpetas)', format($q$select nombre from public.entrega_archivo where id = %L$q$, :'arch1'), 'informe final.pdf');
select pg_temp.eq('pendiente no se muestra al estudiante', format($q$select jsonb_array_length(archivos)::text from public.listar_talleres_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'ana_a'), '0');

select pg_temp.debe_fallar('Beto no puede confirmar el archivo de Ana', format($q$select public.confirmar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, 500000)$q$, :'beto_a', :'arch1'), '%archivo_invalido%');
select pg_temp.debe_fallar('confirmar con tamaño real excedido', format($q$select public.confirmar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, 5000000)$q$, :'ana_a', :'arch1'), '%archivo_grande%');
select public.confirmar_archivo_entrega(:'ana_a', 'aaaaaaaa-0000-0000-0000-000000000001', :'arch1', 600000);
select pg_temp.eq('archivo confirmado con su tamaño real', format($q$select estado || ':' || tam_bytes from public.entrega_archivo where id = %L$q$, :'arch1'), 'subido:600000');
select pg_temp.debe_fallar('confirmar dos veces', format($q$select public.confirmar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, 600000)$q$, :'ana_a', :'arch1'), '%archivo_invalido%');
select pg_temp.eq('Ana ve su archivo subido', format($q$select archivos -> 0 ->> 'nombre' from public.listar_talleres_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'ana_a'), 'informe final.pdf');
select pg_temp.eq('Beto no ve archivos de Ana', format($q$select jsonb_array_length(archivos)::text from public.listar_talleres_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'beto_a'), '0');

select archivo_id as arch2 from public.preparar_archivo_entrega(:'ana_a', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'datos.xlsx', 1000) \gset
select pg_temp.debe_fallar('tercer archivo con máximo 2', format($q$select * from public.preparar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'otro.pdf', 1000)$q$, :'ana_a'), '%demasiados_archivos%');
select pg_temp.debe_fallar('Beto no puede quitar el archivo de Ana', format($q$select public.quitar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)$q$, :'beto_a', :'arch2'), '%archivo_invalido%');
select public.quitar_archivo_entrega(:'ana_a', 'aaaaaaaa-0000-0000-0000-000000000001', :'arch2') as ruta_borrada \gset
select pg_temp.eq('quitar devuelve la ruta para borrar del almacenamiento', format($q$select (%L like '%%.xlsx')::text$q$, :'ruta_borrada'), 'true');
select pg_temp.eq('queda 1 archivo', format($q$select count(*)::text from public.entrega_archivo where entrega_id in (select id from public.entrega where membresia_id = %L)$q$, :'ana_a'), '1');

-- Cierre de la ventana
update public.evaluacion set cierra_en = now() - interval '5 minutes' where id = 'f1000000-0000-0000-0000-000000000001';
select pg_temp.debe_fallar('subir después del cierre', format($q$select * from public.preparar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'tarde.pdf', 1000)$q$, :'ana_a'), '%fuera_de_ventana%');
select pg_temp.debe_fallar('quitar después del cierre', format($q$select public.quitar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)$q$, :'ana_a', :'arch1'), '%fuera_de_ventana%');
update public.evaluacion set cierra_en = now() + interval '1 day' where id = 'f1000000-0000-0000-0000-000000000001';

-- Docente: entregas y calificación
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d2000000-0000-0000-0000-000000000002","aal":"aal2"}', true);
select pg_temp.eq('el docente ve a los 2 matriculados', $q$select count(*)::text from public.entregas_taller('f1000000-0000-0000-0000-000000000001')$q$, '2');
select pg_temp.eq('Ana con 1 archivo, Beto con 0', $q$select string_agg(nombre || ':' || jsonb_array_length(archivos), ',' order by nombre) from public.entregas_taller('f1000000-0000-0000-0000-000000000001')$q$, 'Ana A:1,Beto A:0');
select pg_temp.debe_fallar('docente 2 pide entregas de un taller de B', $q$select * from public.entregas_taller('fb000000-0000-0000-0000-00000000000b')$q$, '%No autorizado%');
select pg_temp.debe_fallar('entregas_taller con un examen', $q$select * from public.entregas_taller('e1000000-0000-0000-0000-000000000001')$q$, '%No autorizado%');
select pg_temp.eq('el docente ve las entregas de su universidad', $q$select count(*)::text from public.entrega_archivo$q$, '1');

select pg_temp.debe_fallar('nota mayor que el máximo', format($q$select public.calificar_entrega(id, 11, 'x') from public.entrega where membresia_id = %L$q$, :'ana_a'), '%entre 0 y 10%');
select pg_temp.debe_fallar('nota negativa', format($q$select public.calificar_entrega(id, -1, 'x') from public.entrega where membresia_id = %L$q$, :'ana_a'), '%entre 0 y 10%');
select pg_temp.debe_fallar('nota nula', format($q$select public.calificar_entrega(id, null, 'x') from public.entrega where membresia_id = %L$q$, :'ana_a'), '%entre 0 y 10%');
select pg_temp.debe_fallar('publicar notas con entregas sin calificar', $q$select public.publicar_notas('f1000000-0000-0000-0000-000000000001', true)$q$, '%sin calificar%');
select public.calificar_entrega(id, 8.5, 'Buen informe') from public.entrega where membresia_id = :'ana_a';
select pg_temp.eq('la entrega quedó calificada', format($q$select nota || ':' || comentario from public.entrega where membresia_id = %L$q$, :'ana_a'), '8.50:Buen informe');
select pg_temp.eq('el taller aún no publica notas', $q$select notas_publicadas::text from public.evaluacion where id = 'f1000000-0000-0000-0000-000000000001'$q$, 'false');
reset role;

select pg_temp.eq('Ana aún no ve la nota (no publicada)', format($q$select count(*)::text from public.resultados_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001') where tipo = 'taller'$q$, :'ana_a'), '0');
select pg_temp.eq('Ana ve que su entrega fue calificada', format($q$select calificada::text from public.listar_talleres_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'ana_a'), 'true');
select pg_temp.debe_fallar('no se puede subir a una entrega calificada', format($q$select * from public.preparar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'nuevo.pdf', 1000)$q$, :'ana_a'), '%entrega_calificada%');
select pg_temp.debe_fallar('no se puede quitar de una entrega calificada', format($q$select public.quitar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)$q$, :'ana_a', :'arch1'), '%entrega_calificada%');

-- Descarga del docente: la ruta solo sale para la universidad correcta
select pg_temp.eq('ruta del archivo para la universidad A', format($q$select nombre from public.ruta_archivo_entrega('aaaaaaaa-0000-0000-0000-000000000001', %L)$q$, :'arch1'), 'informe final.pdf');
select pg_temp.eq('ruta del archivo pedida como universidad B: nada', format($q$select count(*)::text from public.ruta_archivo_entrega('bbbbbbbb-0000-0000-0000-000000000002', %L)$q$, :'arch1'), '0');

-- Publicar notas del taller
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.eq('publicar notas del taller avisa a Ana', $q$select public.publicar_notas('f1000000-0000-0000-0000-000000000001', true)::text$q$, '1');
reset role;
select pg_temp.eq('Ana ve la nota del taller y el comentario', format($q$select nota || ':' || comentario from public.resultados_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001') where tipo = 'taller'$q$, :'ana_a'), '8.50:Buen informe');
select pg_temp.eq('Beto lo ve como no presentado', format($q$select presentado::text from public.resultados_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001') where tipo = 'taller'$q$, :'beto_a'), 'false');

-- Beto entrega tarde (taller aún abierto) y lo califican después de publicar: recibe aviso propio
select archivo_id as arch3 from public.preparar_archivo_entrega(:'beto_a', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'beto.zip', 1000) \gset
select public.confirmar_archivo_entrega(:'beto_a', 'aaaaaaaa-0000-0000-0000-000000000001', :'arch3', 1000);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select public.calificar_entrega(id, 7, null) from public.entrega where membresia_id = :'beto_a';
reset role;
select pg_temp.eq('calificación tardía avisa a Beto', format($q$select count(*)::text from public.notificacion where membresia_id = %L and tipo = 'entrega_calificada'$q$, :'beto_a'), '1');

-- Reporte del taller
select pg_temp.eq('reporte del taller', $q$select string_agg(nombre || ':' || estado || ':' || coalesce(nota::text, '-'), ' | ' order by nombre) from public.reporte_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001')$q$,
  'Ana A:calificado:8.50 | Beto A:calificado:7.00');

-- Aislamiento: Ana B entrega en B, y A no se entera
select archivo_id as arch_b from public.preparar_archivo_entrega(:'ana_b', 'bbbbbbbb-0000-0000-0000-000000000002', 'fb000000-0000-0000-0000-00000000000b', 'tarea.pdf', 1000) \gset
select public.confirmar_archivo_entrega(:'ana_b', 'bbbbbbbb-0000-0000-0000-000000000002', :'arch_b', 1000);
select pg_temp.debe_fallar('Ana A no puede confirmar un archivo de B', format($q$select public.confirmar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, 1000)$q$, :'ana_a', :'arch_b'), '%archivo_invalido%');
select id as entrega_b from public.entrega where membresia_id = :'ana_b' \gset
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d2000000-0000-0000-0000-000000000002","aal":"aal2"}', true);
select pg_temp.eq('docente 2 sigue sin ver nada de B', $q$select count(*)::text from public.entrega where universidad_id = 'bbbbbbbb-0000-0000-0000-000000000002'$q$, '0');
select pg_temp.debe_fallar('docente 2 califica la entrega de B', format($q$select public.calificar_entrega(%L, 5, null)$q$, :'entrega_b'), '%No autorizado%');
reset role;
select pg_temp.debe_fallar('entrega con membresía de B y universidad A (clave compuesta)', format($q$
  insert into public.entrega (universidad_id, evaluacion_id, membresia_id)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', %L)$q$, :'ana_b'), '%foreign key%');
select pg_temp.debe_fallar('aviso con membresía de B y universidad A (clave compuesta)', format($q$
  insert into public.notificacion (universidad_id, membresia_id, tipo, titulo)
  values ('aaaaaaaa-0000-0000-0000-000000000001', %L, 'notas_publicadas', 'x')$q$, :'ana_b'), '%foreign key%');

-- =====================================================================
-- 3. Auditoría
-- =====================================================================
select pg_temp.eq('se auditó publicar y ocultar notas', $q$select (count(*) filter (where accion = 'publicar_notas') >= 3 and count(*) filter (where accion = 'ocultar_notas') = 1)::text from public.registro_auditoria$q$, 'true');
select pg_temp.eq('se auditó la entrega y la calificación', $q$select (count(*) filter (where accion = 'entregar_archivo') >= 3 and count(*) filter (where accion = 'calificar_entrega') = 2 and count(*) filter (where accion = 'quitar_archivo_entrega') = 1)::text from public.registro_auditoria$q$, 'true');
select pg_temp.eq('la auditoría de B no mezcla datos de A', $q$select count(*)::text from public.registro_auditoria where universidad_id = 'bbbbbbbb-0000-0000-0000-000000000002' and detalle::text like '%Taller 1%'$q$, '0');

do $$ begin raise notice 'TODAS LAS PRUEBAS DEL HITO 3 PASARON'; end $$;
rollback;
