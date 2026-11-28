-- Pruebas del hito 6: salidas, bloqueo, eventos, panel en vivo, desbloqueo, reinicio y abrir/cerrar a mano.
-- Uso (después de las migraciones 0001 a 0011, desde la raíz del proyecto): psql -v ON_ERROR_STOP=1 -f supabase/tests/hito6.sql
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

select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Carla A', 'cifrada-carla', 'busq-carla', 'h', 'd1000000-0000-0000-0000-000000000001') as carla \gset
select 'd1000000-0000-0000-0000-000000000001'::uuid as doc \gset

-- =====================================================================
-- 1. Examen simple publicado
-- =====================================================================
insert into public.evaluacion (id, universidad_id, curso_id, titulo, nota_maxima, abre_en, cierra_en, intentos)
values ('e6000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Examen Hito 6', 20, now() - interval '1 hour', now() + interval '2 hours', 1);
insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000001', 1, 'opcion_multiple', '¿Cierto?', 20,
        '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]');
select id as q1 from public.evaluacion_pregunta where evaluacion_id = 'e6000000-0000-0000-0000-000000000001' \gset
update public.evaluacion set estado = 'publicada' where id = 'e6000000-0000-0000-0000-000000000001';

select public.iniciar_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000001') as i_ana \gset
select pg_temp.eq('al iniciar: 0 salidas, sin bloqueo',
  format($q$select (public.estado_bloqueo(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L))::text$q$, :'ana', :'i_ana'),
  '{"salidas": 0, "bloqueado": false, "maximo_salidas": 1, "pendiente_justificacion": false}');

-- =====================================================================
-- 2. Primera salida: permitida con justificación
-- =====================================================================
select pg_temp.eq('primera salida: pide justificar',
  format($q$select public.registrar_salida(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L) ->> 'estado'$q$, :'ana', :'i_ana'), 'justificar');
select pg_temp.eq('queda pendiente la justificación y 1 salida',
  format($q$select (salidas::text || ' ' || pendiente_justificacion::text || ' ' || bloqueado::text) from public.intento_examen where id = %L$q$, :'i_ana'), '1 true false');
select pg_temp.debe_fallar('con la justificación pendiente no se guarda',
  format($q$select public.guardar_respuestas(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, jsonb_build_array(jsonb_build_object('pregunta', %L, 'valor', '{"opcion":"a"}'::jsonb)))$q$, :'ana', :'i_ana', :'q1'),
  '%justificacion_pendiente%');
select pg_temp.debe_fallar('con la justificación pendiente no se envía',
  format($q$select public.enviar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)$q$, :'ana', :'i_ana'), '%justificacion_pendiente%');
select pg_temp.debe_fallar('justificación muy corta',
  format($q$select public.justificar_salida(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, 'ups')$q$, :'ana', :'i_ana'), '%justificacion_invalida%');
select pg_temp.debe_fallar('justificación vacía',
  format($q$select public.justificar_salida(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, '          ')$q$, :'ana', :'i_ana'), '%justificacion_invalida%');
select pg_temp.debe_fallar('otro estudiante no puede justificar el intento ajeno',
  format($q$select public.justificar_salida(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, 'Se me cayó la conexión del internet')$q$, :'beto', :'i_ana'), '%intento_invalido%');
select pg_temp.ok('justificación válida',
  format($q$select public.justificar_salida(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, 'Se me cayó la conexión del internet')$q$, :'ana', :'i_ana'));
select pg_temp.eq('ya no está pendiente',
  format($q$select pendiente_justificacion::text from public.intento_examen where id = %L$q$, :'i_ana'), 'false');
select pg_temp.ok('ya puede guardar',
  format($q$select public.guardar_respuestas(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, jsonb_build_array(jsonb_build_object('pregunta', %L, 'valor', '{"opcion":"a"}'::jsonb)))$q$, :'ana', :'i_ana', :'q1'));
select pg_temp.eq('quedó registrada la actividad',
  format($q$select (ultima_actividad is not null)::text from public.intento_examen where id = %L$q$, :'i_ana'), 'true');

-- Un mismo cambio de pestaña que avisa dos veces cuenta una sola
select pg_temp.eq('aviso repetido en 3 s no cuenta como otra salida',
  format($q$select public.registrar_salida(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L) ->> 'estado'$q$, :'ana', :'i_ana'), 'ignorada');
select pg_temp.eq('sigue con 1 salida', format($q$select salidas::text from public.intento_examen where id = %L$q$, :'i_ana'), '1');

-- Se separa el tiempo de los eventos (en la prueba todo ocurre en una transacción)
alter table public.evento_intento disable trigger evento_sin_update;
update public.evento_intento set creado_en = creado_en - interval '1 minute';
alter table public.evento_intento enable trigger evento_sin_update;

-- =====================================================================
-- 3. Segunda salida: bloqueo
-- =====================================================================
select pg_temp.eq('segunda salida: bloquea',
  format($q$select public.registrar_salida(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L) ->> 'estado'$q$, :'ana', :'i_ana'), 'bloqueado');
select pg_temp.eq('quedó bloqueado con 2 salidas',
  format($q$select (salidas::text || ' ' || bloqueado::text || ' ' || (bloqueado_en is not null)::text) from public.intento_examen where id = %L$q$, :'i_ana'), '2 true true');
select pg_temp.debe_fallar('bloqueado no guarda', format($q$select public.guardar_respuestas(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, '[]'::jsonb)$q$, :'ana', :'i_ana'), '%intento_bloqueado%');
select pg_temp.debe_fallar('bloqueado no envía', format($q$select public.enviar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)$q$, :'ana', :'i_ana'), '%intento_bloqueado%');
select pg_temp.eq('volver a entrar sigue bloqueado (lo decide el servidor)',
  format($q$select (public.estado_bloqueo(%L, 'aaaaaaaa-0000-0000-0000-000000000001', public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000001')) ->> 'bloqueado')$q$, :'ana', :'ana'), 'true');
select pg_temp.eq('otra salida estando bloqueado no suma',
  format($q$select public.registrar_salida(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L) ->> 'salidas'$q$, :'ana', :'i_ana'), '2');
select pg_temp.eq('eventos: salida, justificación, salida, bloqueo',
  format($q$select string_agg(tipo, ',' order by id) from public.evento_intento where intento_id = %L$q$, :'i_ana'), 'salida,justificacion,salida,bloqueo');
select pg_temp.eq('eventos_intento devuelve lo mismo en orden',
  format($q$select string_agg(tipo, ',') from public.eventos_intento('aaaaaaaa-0000-0000-0000-000000000001', %L)$q$, :'i_ana'), 'salida,justificacion,salida,bloqueo');
select pg_temp.eq('la justificación quedó escrita',
  format($q$select detalle ->> 'texto' from public.evento_intento where intento_id = %L and tipo = 'justificacion'$q$, :'i_ana'), 'Se me cayó la conexión del internet');
select pg_temp.debe_fallar('los eventos no se editan', $q$update public.evento_intento set tipo = 'salida'$q$, '%no se puede modificar%');
select pg_temp.debe_fallar('los eventos no se borran', $q$delete from public.evento_intento$q$, '%no se puede modificar%');
select pg_temp.eq('bloqueo auditado', $q$select count(*)::text from public.registro_auditoria where accion = 'intento_bloqueado'$q$, '1');

-- =====================================================================
-- 4. Panel en vivo
-- =====================================================================
select public.iniciar_intento(:'beto', 'aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000001') as i_beto \gset
select pg_temp.eq('panel: bloqueados primero, luego en curso, luego sin iniciar',
  $q$select string_agg(nombre || ':' || estado, ',') from public.panel_en_vivo('aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000001')$q$,
  'Ana A:bloqueado,Beto A:en_curso,Carla A:sin_iniciar');
select pg_temp.eq('panel: avance y salidas de Ana',
  $q$select (respondidas::text || '/' || total::text || ' salidas ' || salidas::text) from public.panel_en_vivo('aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000001') where nombre = 'Ana A'$q$, '1/1 salidas 2');
select pg_temp.debe_fallar('panel de otra universidad no ve este examen',
  $q$select * from public.panel_en_vivo('bbbbbbbb-0000-0000-0000-000000000002', 'e6000000-0000-0000-0000-000000000001')$q$, '%no_disponible%');

-- Justificando
select pg_temp.eq('Beto sale una vez', format($q$select public.registrar_salida(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L) ->> 'estado'$q$, :'beto', :'i_beto'), 'justificar');
select pg_temp.eq('panel: Beto aparece justificando',
  $q$select estado from public.panel_en_vivo('aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000001') where nombre = 'Beto A'$q$, 'justificando');

-- =====================================================================
-- 5. Desbloquear
-- =====================================================================
select pg_temp.debe_fallar('desbloquear en otra universidad',
  format($q$select public.desbloquear_intento('bbbbbbbb-0000-0000-0000-000000000002', %L, %L)$q$, :'i_ana', :'doc'), '%intento_invalido%');
select pg_temp.debe_fallar('desbloquear a quien no está bloqueado',
  format($q$select public.desbloquear_intento('aaaaaaaa-0000-0000-0000-000000000001', %L, %L)$q$, :'i_beto', :'doc'), '%sin_bloqueo%');
select pg_temp.ok('el docente desbloquea a Ana',
  format($q$select public.desbloquear_intento('aaaaaaaa-0000-0000-0000-000000000001', %L, %L)$q$, :'i_ana', :'doc'));
select pg_temp.eq('Ana vuelve a poder trabajar',
  format($q$select (bloqueado::text || ' ' || salidas::text || ' ' || pendiente_justificacion::text) from public.intento_examen where id = %L$q$, :'i_ana'), 'false 2 false');
select pg_temp.ok('Ana guarda de nuevo',
  format($q$select public.guardar_respuestas(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, '[]'::jsonb)$q$, :'ana', :'i_ana'));
alter table public.evento_intento disable trigger evento_sin_update;
update public.evento_intento set creado_en = creado_en - interval '1 minute';
alter table public.evento_intento enable trigger evento_sin_update;
select pg_temp.eq('otra salida tras el desbloqueo la bloquea de inmediato (sin segunda justificada)',
  format($q$select public.registrar_salida(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L) ->> 'estado'$q$, :'ana', :'i_ana'), 'bloqueado');
select pg_temp.eq('queda con 3 salidas y bloqueada',
  format($q$select (salidas::text || ' ' || bloqueado::text) from public.intento_examen where id = %L$q$, :'i_ana'), '3 true');
select pg_temp.ok('el docente la desbloquea otra vez',
  format($q$select public.desbloquear_intento('aaaaaaaa-0000-0000-0000-000000000001', %L, %L)$q$, :'i_ana', :'doc'));
select pg_temp.eq('desbloqueo registrado en eventos y auditoría',
  format($q$select ((select count(*) from public.evento_intento where intento_id = %L and tipo = 'desbloqueo') || '/' || (select count(*) from public.registro_auditoria where accion = 'desbloquear_intento'))$q$, :'i_ana'), '2/2');

-- =====================================================================
-- 6. Reinicio: anular y empezar de nuevo
-- =====================================================================
select pg_temp.debe_fallar('anular sin motivo', format($q$select public.anular_intento('aaaaaaaa-0000-0000-0000-000000000001', %L, %L, 'x')$q$, :'i_ana', :'doc'), '%motivo_invalido%');
select pg_temp.debe_fallar('anular desde otra universidad', format($q$select public.anular_intento('bbbbbbbb-0000-0000-0000-000000000002', %L, %L, 'Falla de conexión')$q$, :'i_ana', :'doc'), '%intento_invalido%');
select pg_temp.eq('sin anular: con 1 intento usado no puede iniciar otro',
  format($q$select intentos_usados::text from public.listar_evaluaciones_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001') where evaluacion_id = 'e6000000-0000-0000-0000-000000000001'$q$, :'ana'), '1');
select pg_temp.ok('el docente anula el intento de Ana',
  format($q$select public.anular_intento('aaaaaaaa-0000-0000-0000-000000000001', %L, %L, 'Falla de conexión en el laboratorio')$q$, :'i_ana', :'doc'));
select pg_temp.eq('el intento queda anulado, no borrado',
  format($q$select (estado || ' ' || anulado_motivo) from public.intento_examen where id = %L$q$, :'i_ana'), 'anulado Falla de conexión en el laboratorio');
select pg_temp.debe_fallar('no se anula dos veces', format($q$select public.anular_intento('aaaaaaaa-0000-0000-0000-000000000001', %L, %L, 'Otra vez')$q$, :'i_ana', :'doc'), '%ya_anulado%');
select pg_temp.eq('el anulado ya no cuenta como intento usado',
  format($q$select intentos_usados::text from public.listar_evaluaciones_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001') where evaluacion_id = 'e6000000-0000-0000-0000-000000000001'$q$, :'ana'), '0');
select public.iniciar_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000001') as i_ana2 \gset
select pg_temp.eq('Ana empieza uno nuevo, número 2, limpio',
  format($q$select (numero::text || ' ' || salidas::text || ' ' || bloqueado::text || ' ' || (id <> %L)::text) from public.intento_examen where id = %L$q$, :'i_ana', :'i_ana2'), '2 0 false true');
select pg_temp.eq('el intento anulado conserva sus eventos',
  format($q$select count(*)::text from public.evento_intento where intento_id = %L$q$, :'i_ana'), '9');
select pg_temp.eq('panel: muestra el intento nuevo y cuenta 1 anulado',
  $q$select (numero::text || ' ' || anulados::text) from public.panel_en_vivo('aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000001') where nombre = 'Ana A'$q$, '2 1');
select pg_temp.eq('anulación auditada', $q$select count(*)::text from public.registro_auditoria where accion = 'anular_intento'$q$, '1');

-- Un intento enviado no se anula si las notas ya están publicadas
select public.iniciar_intento(:'carla', 'aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000001') as i_carla \gset
select public.enviar_intento(:'carla', 'aaaaaaaa-0000-0000-0000-000000000001', :'i_carla', jsonb_build_array(jsonb_build_object('pregunta', :'q1', 'valor', '{"opcion":"a"}'::jsonb)));
select pg_temp.eq('Carla sacó 20', format($q$select nota::text from public.intento_examen where id = %L$q$, :'i_carla'), '20.00');
select set_config('app.pub_notas', '1', true);
update public.evaluacion set notas_publicadas = true where id = 'e6000000-0000-0000-0000-000000000001';
select set_config('app.pub_notas', '', true);
select pg_temp.debe_fallar('con notas publicadas no se anula un enviado',
  format($q$select public.anular_intento('aaaaaaaa-0000-0000-0000-000000000001', %L, %L, 'Error mío')$q$, :'i_carla', :'doc'), '%notas_publicadas%');
select set_config('app.pub_notas', '1', true);
update public.evaluacion set notas_publicadas = false where id = 'e6000000-0000-0000-0000-000000000001';
select set_config('app.pub_notas', '', true);
select pg_temp.ok('ocultas las notas, sí se puede',
  format($q$select public.anular_intento('aaaaaaaa-0000-0000-0000-000000000001', %L, %L, 'Error mío al calificar')$q$, :'i_carla', :'doc'));
select pg_temp.eq('el reporte no cuenta el intento anulado de Carla',
  $q$select (intentos::text || ' ' || estado) from public.reporte_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000001') where nombre = 'Carla A'$q$, '0 no_presento');

-- =====================================================================
-- 7. Abrir y cerrar a mano
-- =====================================================================
insert into public.evaluacion (id, universidad_id, curso_id, titulo, nota_maxima, abre_en, cierra_en)
values ('e6000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Examen futuro', 20, now() + interval '1 day', now() + interval '2 days');
insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000002', 1, 'verdadero_falso', 'x', 5, '[{"id":"v","texto":"Verdadero","correcta":true},{"id":"f","texto":"Falso","correcta":false}]');
select pg_temp.debe_fallar('abrir un borrador', $q$select public.abrir_evaluacion_ahora('aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000001')$q$, '%no_disponible%');
update public.evaluacion set estado = 'publicada' where id = 'e6000000-0000-0000-0000-000000000002';
select pg_temp.debe_fallar('aún no abre: iniciar falla', format($q$select public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000002')$q$, :'ana'), '%fuera_de_ventana%');
select pg_temp.ok('el docente abre ahora', $q$select public.abrir_evaluacion_ahora('aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000001')$q$);
select pg_temp.ok('ahora sí puede iniciar', format($q$select public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000002')$q$, :'ana'));
select pg_temp.eq('cerrar ahora envía los intentos en curso (1)',
  $q$select public.cerrar_evaluacion_ahora('aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000001')::text$q$, '1');
select pg_temp.eq('el intento quedó enviado',
  $q$select estado from public.intento_examen where evaluacion_id = 'e6000000-0000-0000-0000-000000000002'$q$, 'enviado');
select pg_temp.eq('la ventana ya cerró',
  $q$select (cierra_en <= now())::text from public.evaluacion where id = 'e6000000-0000-0000-0000-000000000002'$q$, 'true');
select pg_temp.debe_fallar('no se puede abrir una ventana pasada',
  $q$select public.abrir_evaluacion_ahora('aaaaaaaa-0000-0000-0000-000000000001', 'e6000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000001')$q$, '%ventana_pasada%');
select pg_temp.debe_fallar('abrir desde otra universidad', $q$select public.abrir_evaluacion_ahora('bbbbbbbb-0000-0000-0000-000000000002', 'e6000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001')$q$, '%no_disponible%');
select pg_temp.eq('abrir y cerrar quedaron auditados', $q$select count(*)::text from public.registro_auditoria where accion in ('abrir_ahora', 'cerrar_ahora')$q$, '2');

-- =====================================================================
-- 8. Permisos: solo el servidor
-- =====================================================================
select pg_temp.eq('ninguna función nueva es llamable por anon ni authenticated',
  $q$select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('estado_bloqueo','registrar_salida','justificar_salida','desbloquear_intento','anular_intento','abrir_evaluacion_ahora','cerrar_evaluacion_ahora','panel_en_vivo','eventos_intento')
        and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))$q$, '0');
select pg_temp.eq('service_role sí puede llamarlas',
  $q$select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('estado_bloqueo','registrar_salida','justificar_salida','desbloquear_intento','anular_intento','abrir_evaluacion_ahora','cerrar_evaluacion_ahora','panel_en_vivo','eventos_intento')
        and has_function_privilege('service_role', p.oid, 'execute')$q$, '9');
select pg_temp.eq('el docente ve los eventos solo de sus universidades (RLS activa)',
  $q$select relrowsecurity::text from pg_class where oid = 'public.evento_intento'::regclass$q$, 'true');

do $$ begin raise notice 'TODAS LAS PRUEBAS DEL HITO 6 PASARON'; end $$;
rollback;
