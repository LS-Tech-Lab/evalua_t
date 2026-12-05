-- Pruebas de la 0021: elegir qué estudiantes presentan cada evaluación o taller.
-- Uso (después de las migraciones 0001 a 0021): psql -v ON_ERROR_STOP=1 -f supabase/tests/habilitados.sql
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
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A',  'GEC', '2026-2'),
  ('ca000000-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A2', 'SIS', '2026-2'),
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Curso B',  'GEC', '2026-2');

select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Ana A',   'c-ana',   'b-ana',   'h', 'd1000000-0000-0000-0000-000000000001') as ana \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Beto A',  'c-beto',  'b-beto',  'h', 'd1000000-0000-0000-0000-000000000001') as beto \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Dora A',  'c-dora',  'b-dora',  'h', 'd1000000-0000-0000-0000-000000000001') as dora \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-0000000000a2', 'Carla A', 'c-carla', 'b-carla', 'h', 'd1000000-0000-0000-0000-000000000001') as carla \gset
select public.alta_membresia('bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'Ana B',   'c-anab',  'b-anab',  'h', 'd1000000-0000-0000-0000-000000000001') as ana_b \gset

\set UA '''aaaaaaaa-0000-0000-0000-000000000001'''
\set UB '''bbbbbbbb-0000-0000-0000-000000000002'''
\set D1 '''d1000000-0000-0000-0000-000000000001'''
\set EX '''e1000000-0000-0000-0000-000000000001'''
\set EX2 '''e2000000-0000-0000-0000-000000000002'''
\set TA '''e3000000-0000-0000-0000-000000000003'''

-- Dos exámenes y un taller del Curso A, todos en borrador y con la ventana abierta.
insert into public.evaluacion (id, universidad_id, curso_id, tipo, titulo, abre_en, cierra_en, tiempo_limite_min, intentos) values
  (:EX,  :UA, 'ca000000-0000-0000-0000-00000000000a', 'examen', 'Examen 1',   now() - interval '1 hour', now() + interval '2 hours', 30, 1),
  (:EX2, :UA, 'ca000000-0000-0000-0000-00000000000a', 'examen', 'Recuperativo', now() - interval '1 hour', now() + interval '2 hours', 30, 1);
insert into public.evaluacion (id, universidad_id, curso_id, tipo, titulo, abre_en, cierra_en, max_archivos, tam_max_mb) values
  (:TA, :UA, 'ca000000-0000-0000-0000-00000000000a', 'taller', 'Taller de BD', now() - interval '1 hour', now() + interval '2 hours', 1, 10);
insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones) values
  (:UA, :EX,  1, 'opcion_multiple', '¿Qué es un hash?', 2, '[{"id":"a","texto":"Cifrado","correcta":false},{"id":"b","texto":"Huella","correcta":true}]'),
  (:UA, :EX2, 1, 'opcion_multiple', '¿Qué es un hash?', 2, '[{"id":"a","texto":"Cifrado","correcta":false},{"id":"b","texto":"Huella","correcta":true}]');

-- =====================================================================
-- 1. Sin tocar nada, todo sigue igual que antes (la presentan todos los matriculados)
-- =====================================================================
update public.evaluacion set estado = 'publicada' where id in (:EX, :TA);
select pg_temp.eq('por defecto el interruptor está apagado', $q$select solo_elegidos::text from public.evaluacion where id = 'e1000000-0000-0000-0000-000000000001'$q$, 'false');
select pg_temp.eq('por defecto se avisa a los tres matriculados del examen',
  $q$select count(*)::text from public.notificacion where evaluacion_id = 'e1000000-0000-0000-0000-000000000001' and tipo = 'evaluacion_nueva'$q$, '3');
select pg_temp.eq('por defecto Dora lo ve',
  format($q$select count(*)::text from public.listar_evaluaciones_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001') where evaluacion_id = 'e1000000-0000-0000-0000-000000000001'$q$, :'dora'), '1');
select pg_temp.eq('por defecto el reporte lista a los tres',
  $q$select count(*)::text from public.reporte_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$, '3');

-- =====================================================================
-- 2. Solo estudiantes elegidos: examen
-- =====================================================================
select public.fijar_habilitados(:UA, :EX, true, array[:'ana'::uuid, :'beto'::uuid], :D1);
select pg_temp.eq('el interruptor quedó encendido', $q$select solo_elegidos::text from public.evaluacion where id = 'e1000000-0000-0000-0000-000000000001'$q$, 'true');
select pg_temp.eq('Ana lo ve',
  format($q$select count(*)::text from public.listar_evaluaciones_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001') where evaluacion_id = 'e1000000-0000-0000-0000-000000000001'$q$, :'ana'), '1');
select pg_temp.eq('Dora ya no lo ve',
  format($q$select count(*)::text from public.listar_evaluaciones_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001') where evaluacion_id = 'e1000000-0000-0000-0000-000000000001'$q$, :'dora'), '0');
select pg_temp.debe_fallar('Dora no puede iniciarlo',
  format($q$select public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$, :'dora'), '%no_disponible%');
select public.iniciar_intento(:'ana', :UA, :EX) as intento_ana \gset
select pg_temp.eq('Ana sí lo inicia', format($q$select estado from public.intento_examen where id = %L$q$, :'intento_ana'), 'en_curso');
select pg_temp.eq('el reporte lista a Ana y Beto, no a Dora',
  $q$select string_agg(nombre, ',' order by nombre) from public.reporte_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$, 'Ana A,Beto A');
select pg_temp.eq('el panel en vivo lista a Ana y Beto',
  $q$select string_agg(nombre, ',' order by nombre) from public.panel_en_vivo('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$, 'Ana A,Beto A');

-- =====================================================================
-- 3. Desactivar: no se borra nada y a quien ya empezó no se le esconde
-- =====================================================================
select public.fijar_habilitados(:UA, :EX, true, array[:'beto'::uuid], :D1);
select pg_temp.eq('desactivar a Ana no borra su fila (queda desactivada)',
  format($q$select habilitado::text from public.evaluacion_habilitado where evaluacion_id = 'e1000000-0000-0000-0000-000000000001' and membresia_id = %L$q$, :'ana'), 'false');
select pg_temp.eq('siguen existiendo las dos filas', $q$select count(*)::text from public.evaluacion_habilitado where evaluacion_id = 'e1000000-0000-0000-0000-000000000001'$q$, '2');
select pg_temp.debe_fallar('Ana desactivada no puede volver a iniciarlo',
  format($q$select public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$, :'ana'), '%no_disponible%');
select pg_temp.eq('Ana, que ya empezó, sigue en el reporte',
  $q$select string_agg(nombre, ',' order by nombre) from public.reporte_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$, 'Ana A,Beto A');
select pg_temp.eq('y en el panel en vivo',
  $q$select count(*)::text from public.panel_en_vivo('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$, '2');
select pg_temp.eq('volver a activar a Ana es posible',
  format($q$select (public.fijar_habilitados('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', true, array[%L::uuid, %L::uuid], 'd1000000-0000-0000-0000-000000000001') ->> 'habilitados')$q$, :'ana', :'beto'), '2');

-- Resultados del estudiante: Dora no ve una evaluación que no era suya.
select set_config('app.pub_notas', '1', true);
update public.evaluacion set notas_publicadas = true where id = :EX;
select pg_temp.eq('Ana ve el examen en sus resultados',
  format($q$select count(*)::text from public.resultados_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001') where evaluacion_id = 'e1000000-0000-0000-0000-000000000001'$q$, :'ana'), '1');
select pg_temp.eq('Dora no lo ve en sus resultados',
  format($q$select count(*)::text from public.resultados_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001') where evaluacion_id = 'e1000000-0000-0000-0000-000000000001'$q$, :'dora'), '0');

-- =====================================================================
-- 4. Apagar el interruptor: vuelve a presentarla todo el curso
-- =====================================================================
select public.fijar_habilitados(:UA, :EX, false, null, :D1);
select pg_temp.eq('con el interruptor apagado Dora lo vuelve a ver',
  format($q$select count(*)::text from public.listar_evaluaciones_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001') where evaluacion_id = 'e1000000-0000-0000-0000-000000000001'$q$, :'dora'), '1');
select pg_temp.eq('las filas de la lista se conservan', $q$select count(*)::text from public.evaluacion_habilitado where evaluacion_id = 'e1000000-0000-0000-0000-000000000001'$q$, '2');
select pg_temp.eq('el reporte vuelve a listar a los tres',
  $q$select count(*)::text from public.reporte_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$, '3');

-- =====================================================================
-- 5. Avisos: solo a quienes pueden presentarla, sin duplicados
-- =====================================================================
select public.fijar_habilitados(:UA, :EX2, true, array[:'ana'::uuid], :D1);   -- aún en borrador
update public.evaluacion set estado = 'publicada' where id = :EX2;
select pg_temp.eq('al publicar el recuperativo solo se avisa a Ana',
  $q$select string_agg(m.nombre, ',') from public.notificacion n join public.membresia m on m.id = n.membresia_id where n.evaluacion_id = 'e2000000-0000-0000-0000-000000000002' and n.tipo = 'evaluacion_nueva'$q$, 'Ana A');
select pg_temp.eq('al activar a Beto después, se le avisa a él',
  format($q$select (public.fijar_habilitados('aaaaaaaa-0000-0000-0000-000000000001', 'e2000000-0000-0000-0000-000000000002', true, array[%L::uuid, %L::uuid], 'd1000000-0000-0000-0000-000000000001') ->> 'avisados')$q$, :'ana', :'beto'), '1');
select pg_temp.eq('repetir lo mismo no duplica avisos',
  format($q$select (public.fijar_habilitados('aaaaaaaa-0000-0000-0000-000000000001', 'e2000000-0000-0000-0000-000000000002', true, array[%L::uuid, %L::uuid], 'd1000000-0000-0000-0000-000000000001') ->> 'avisados')$q$, :'ana', :'beto'), '0');
select pg_temp.eq('hay exactamente dos avisos (Ana y Beto), Dora no',
  $q$select string_agg(m.nombre, ',' order by m.nombre) from public.notificacion n join public.membresia m on m.id = n.membresia_id where n.evaluacion_id = 'e2000000-0000-0000-0000-000000000002' and n.tipo = 'evaluacion_nueva'$q$, 'Ana A,Beto A');

-- =====================================================================
-- 6. Taller
-- =====================================================================
select public.fijar_habilitados(:UA, :TA, true, array[:'ana'::uuid], :D1);
select pg_temp.eq('Ana ve el taller',
  format($q$select count(*)::text from public.listar_talleres_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001') where evaluacion_id = 'e3000000-0000-0000-0000-000000000003'$q$, :'ana'), '1');
select pg_temp.eq('Beto no ve el taller',
  format($q$select count(*)::text from public.listar_talleres_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001') where evaluacion_id = 'e3000000-0000-0000-0000-000000000003'$q$, :'beto'), '0');
select pg_temp.debe_fallar('Beto no puede subir un archivo al taller',
  format($q$select * from public.preparar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e3000000-0000-0000-0000-000000000003', 'taller.db', 1000)$q$, :'beto'), '%no_disponible%');
select pg_temp.eq('Ana sí sube su .db',
  format($q$select count(*)::text from public.preparar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e3000000-0000-0000-0000-000000000003', 'taller.db', 1000)$q$, :'ana'), '1');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.eq('la lista de entregas del taller muestra solo a Ana',
  $q$select string_agg(nombre, ',') from public.entregas_taller('e3000000-0000-0000-0000-000000000003')$q$, 'Ana A');
reset role;

-- =====================================================================
-- 7. Datos inválidos y aislamiento entre universidades
-- =====================================================================
select pg_temp.debe_fallar('un estudiante de otro curso no se puede activar',
  format($q$select public.fijar_habilitados('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', true, array[%L::uuid], 'd1000000-0000-0000-0000-000000000001')$q$, :'carla'), '%estudiante_invalido%');
select pg_temp.debe_fallar('un estudiante de otra universidad no se puede activar',
  format($q$select public.fijar_habilitados('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', true, array[%L::uuid], 'd1000000-0000-0000-0000-000000000001')$q$, :'ana_b'), '%estudiante_invalido%');
select pg_temp.debe_fallar('no se toca la evaluación de otra universidad',
  $q$select public.fijar_habilitados('bbbbbbbb-0000-0000-0000-000000000002', 'e1000000-0000-0000-0000-000000000001', false, null, 'd1000000-0000-0000-0000-000000000001')$q$, '%no_disponible%');
select pg_temp.debe_fallar('el interruptor no puede ser nulo',
  $q$select public.fijar_habilitados('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', null, null, 'd1000000-0000-0000-0000-000000000001')$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('no se lista una evaluación de otra universidad',
  $q$select public.listar_habilitados('bbbbbbbb-0000-0000-0000-000000000002', 'e1000000-0000-0000-0000-000000000001')$q$, '%no_disponible%');
select pg_temp.eq('un intento fallido no cambió nada (sigue apagado)', $q$select solo_elegidos::text from public.evaluacion where id = 'e1000000-0000-0000-0000-000000000001'$q$, 'false');

-- Lo que ve el docente al abrir la lista
select pg_temp.eq('la lista trae a los tres matriculados', $q$select jsonb_array_length(public.listar_habilitados('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001') -> 'estudiantes')::text$q$, '3');
select pg_temp.eq('Ana figura con actividad (ya empezó)',
  $q$select jsonb_path_query_first(public.listar_habilitados('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001'), '$.estudiantes[*] ? (@.nombre == "Ana A").con_actividad')::text$q$, 'true');
select pg_temp.eq('Dora figura sin actividad',
  $q$select jsonb_path_query_first(public.listar_habilitados('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001'), '$.estudiantes[*] ? (@.nombre == "Dora A").con_actividad')::text$q$, 'false');

-- =====================================================================
-- 8. Permisos: el navegador no puede cambiar la lista, y el docente solo ve la de sus universidades
-- =====================================================================
insert into public.evaluacion (id, universidad_id, curso_id, tipo, titulo, abre_en, cierra_en, max_archivos, tam_max_mb) values
  ('eb000000-0000-0000-0000-00000000000b', :UB, 'cb000000-0000-0000-0000-00000000000b', 'taller', 'Taller B', now(), now() + interval '1 day', 1, 10);
select public.fijar_habilitados(:UB, 'eb000000-0000-0000-0000-00000000000b', true, array[:'ana_b'::uuid], :D1);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.debe_fallar('el docente no puede llamar fijar_habilitados desde el navegador',
  $q$select public.fijar_habilitados('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', false, null, 'd1000000-0000-0000-0000-000000000001')$q$, '%permission denied%');
select pg_temp.debe_fallar('ni escribir directo en la tabla',
  $q$update public.evaluacion_habilitado set habilitado = true$q$, '%permission denied%');
select pg_temp.eq('el docente 1 ve las listas de A y de B', $q$select count(distinct universidad_id)::text from public.evaluacion_habilitado$q$, '2');
select set_config('request.jwt.claims', '{"sub":"d2000000-0000-0000-0000-000000000002","aal":"aal2"}', true);
select pg_temp.eq('el docente 2 solo ve la de B', $q$select string_agg(distinct universidad_id::text, ',') from public.evaluacion_habilitado$q$, 'bbbbbbbb-0000-0000-0000-000000000002');
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal1"}', true);
select pg_temp.eq('sin 2FA no ve nada', $q$select count(*)::text from public.evaluacion_habilitado$q$, '0');
reset role;
select pg_temp.eq('anon no puede ejecutar las funciones nuevas',
  $q$select count(*)::text from pg_proc p where p.proname in ('puede_presentar','participa_en_evaluacion','notificar_evaluacion','listar_habilitados','fijar_habilitados')
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))$q$, '0');

-- =====================================================================
-- 9. Auditoría
-- =====================================================================
select pg_temp.eq('cada cambio del examen 1 quedó auditado (4 llamadas válidas)',
  $q$select count(*)::text from public.registro_auditoria where accion = 'fijar_habilitados' and entidad_id = 'e1000000-0000-0000-0000-000000000001'$q$, '4');
select pg_temp.eq('la auditoría guarda quién y qué',
  $q$select (detalle ->> 'solo_elegidos') || '/' || (actor_id = 'd1000000-0000-0000-0000-000000000001')::text from public.registro_auditoria
      where accion = 'fijar_habilitados' and entidad_id = 'e1000000-0000-0000-0000-000000000001' order by id desc limit 1$q$, 'false/true');

rollback;
\echo 'Pruebas de habilitados: TODAS OK'
