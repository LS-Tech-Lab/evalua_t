-- Pruebas de la migración 0020: anular la calificación de un taller y reabrir la entrega.
-- Uso (después de las migraciones 0001 a 0020): psql -v ON_ERROR_STOP=1 -f supabase/tests/anular_calificacion.sql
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
create function pg_temp.vals(p_sql text) returns text language plpgsql security definer as $$
declare r text; begin execute p_sql into r; return r; end $$;
-- Igual que eq, pero con los permisos de quien creó la prueba (notificacion no es legible por authenticated).
create function pg_temp.eqs(p_nombre text, p_sql text, p_esperado text) returns void language plpgsql as $$
declare r text := pg_temp.vals(p_sql);
begin
  if r is distinct from p_esperado then raise exception 'FALLO: % (esperado %, real %)', p_nombre, p_esperado, r; end if;
  raise notice 'OK  % = %', p_nombre, r;
end $$;
-- Cada acción real es su propia transacción (now() distinto); aquí todo es una sola, así que se adelanta el reloj de los avisos.
create function pg_temp.pasa_un_minuto() returns void language plpgsql security definer as $$
begin update public.notificacion set creada_en = creada_en - interval '1 minute'; end $$;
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
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A', 'MOD', '2026-3'),
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Curso B', 'MOD', '2026-3');

select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Ana A',  'cifrada-ana',  'busq-ana',  'h', 'd1000000-0000-0000-0000-000000000001') as ana \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Beto A', 'cifrada-beto', 'busq-beto', 'h', 'd1000000-0000-0000-0000-000000000001') as beto \gset
select public.alta_membresia('bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'Ana B',  'cifrada-anab', 'busq-anab', 'h', 'd1000000-0000-0000-0000-000000000001') as ana_b \gset

insert into public.evaluacion (id, universidad_id, curso_id, tipo, titulo, instrucciones, abre_en, cierra_en, nota_maxima, max_archivos, tam_max_mb) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'taller',
   'Actividad de Cierre', 'Entrega tu base de datos', now() - interval '1 hour', now() + interval '1 day', 20, 2, 1),
  ('fb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'taller',
   'Taller B', '', now() - interval '1 hour', now() + interval '1 day', 20, 1, 1);
update public.evaluacion set estado = 'publicada';
insert into public.entrega (id, universidad_id, evaluacion_id, membresia_id, nota)
values ('eb111111-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'fb000000-0000-0000-0000-00000000000b', :'ana_b', 5);

-- Ana entrega un archivo
select archivo_id as arch1 from public.preparar_archivo_entrega(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'Perez_Ana.db', 40000) \gset
select public.confirmar_archivo_entrega(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'arch1', 40960);

-- =====================================================================
-- 1. Calificar y comprobar que el estudiante ya no puede cambiar nada
-- =====================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select public.calificar_entrega(id, 8, 'Falta la tabla compra') from public.entrega where membresia_id = :'ana';
select pg_temp.eq('Ana quedó calificada', format($q$select nota::text from public.entrega where membresia_id = %L$q$, :'ana'), '8.00');
reset role;
select id as ent_ana from public.entrega where membresia_id = :'ana' \gset
select pg_temp.debe_fallar('calificada: no puede subir otro archivo', format($q$select * from public.preparar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'otra.db', 1000)$q$, :'ana'), '%entrega_calificada%');
select pg_temp.eq('listar: calificada = true', format($q$select calificada::text from public.listar_talleres_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'ana'), 'true');

-- =====================================================================
-- 2. Validaciones y permisos de anular_calificacion
-- =====================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d2000000-0000-0000-0000-000000000002","aal":"aal2"}', true);
select pg_temp.debe_fallar('docente de otra universidad no puede anular', $q$select public.anular_calificacion('eb111111-0000-0000-0000-000000000001')$q$, '%No autorizado%');
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal1"}', true);
select pg_temp.debe_fallar('sin segundo factor no puede anular', format($q$select public.anular_calificacion(%L)$q$, :'ent_ana'), '%No autorizado%');
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.debe_fallar('fecha límite en el pasado', format($q$select public.anular_calificacion(id, now() - interval '1 hour') from public.entrega where membresia_id = %L$q$, :'ana'), '%debe ser futura%');
select pg_temp.eq('la nota sigue intacta tras los intentos fallidos', format($q$select nota::text from public.entrega where membresia_id = %L$q$, :'ana'), '8.00');
select pg_temp.debe_fallar('entrega inexistente', $q$select public.anular_calificacion('00000000-0000-0000-0000-00000000dead')$q$, '%No autorizado%');

-- =====================================================================
-- 3. Anular con el taller abierto y sin reabrir plazo (notas aún ocultas)
-- =====================================================================
select public.anular_calificacion(id, null, 'Subió el archivo equivocado') from public.entrega where membresia_id = :'ana';
select pg_temp.eq('nota, comentario y calificador quedan vacíos', format($q$select concat_ws('|', nota::text, comentario, calificado_por::text, calificado_en::text, 'fin') from public.entrega where membresia_id = %L$q$, :'ana'), 'fin');
select pg_temp.eq('los archivos se conservan', format($q$select count(*)::text from public.entrega_archivo where entrega_id in (select id from public.entrega where membresia_id = %L) and estado = 'subido'$q$, :'ana'), '1');
select pg_temp.eq('la auditoría guarda la nota anterior', $q$select detalle ->> 'nota_anterior' || '|' || (detalle ->> 'comentario_anterior') || '|' || (detalle ->> 'motivo') from public.registro_auditoria where accion = 'anular_calificacion' order by creado_en desc limit 1$q$, '8.00|Falta la tabla compra|Subió el archivo equivocado');
select pg_temp.eqs('sin notas publicadas ni reapertura: no hay aviso', $q$select count(*)::text from public.notificacion where tipo = 'entrega_reabierta'$q$, '0');
select pg_temp.debe_fallar('anular dos veces', format($q$select public.anular_calificacion(id) from public.entrega where membresia_id = %L$q$, :'ana'), '%no está calificada%');
select pg_temp.eq('el docente ve la nota vacía', format($q$select coalesce(nota::text, 'vacía') from public.entregas_taller('f1000000-0000-0000-0000-000000000001') where membresia_id = %L$q$, :'ana'), 'vacía');
reset role;
select pg_temp.eq('listar: calificada = false', format($q$select calificada::text from public.listar_talleres_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'ana'), 'false');

-- Ana vuelve a enviar: reemplaza el archivo
select archivo_id as arch2 from public.preparar_archivo_entrega(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'Perez_Ana_v2.db', 30000) \gset
select public.confirmar_archivo_entrega(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'arch2', 30720);
select public.quitar_archivo_entrega(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'arch1') as ruta_vieja \gset
select pg_temp.eq('queda solo el archivo nuevo', format($q$select string_agg(nombre, ',') from public.entrega_archivo where entrega_id in (select id from public.entrega where membresia_id = %L)$q$, :'ana'), 'Perez_Ana_v2.db');

-- =====================================================================
-- 4. Con las notas publicadas: se avisa de la anulación y de la nueva nota
-- =====================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select public.calificar_entrega(id, 15, 'Mejor') from public.entrega where membresia_id = :'ana';
select public.publicar_notas('f1000000-0000-0000-0000-000000000001', true);
select pg_temp.eqs('se avisó de las notas publicadas a Ana', format($q$select count(*)::text from public.notificacion where membresia_id = %L and tipo = 'notas_publicadas'$q$, :'ana'), '1');
select pg_temp.pasa_un_minuto();
select public.anular_calificacion(id, null, 'Revisión') from public.entrega where membresia_id = :'ana';
select pg_temp.eqs('con notas publicadas, la anulación se avisa', format($q$select count(*)::text from public.notificacion where membresia_id = %L and tipo = 'entrega_reabierta'$q$, :'ana'), '1');
select pg_temp.eqs('el aviso sin reapertura no menciona fecha', format($q$select cuerpo from public.notificacion where membresia_id = %L and tipo = 'entrega_reabierta'$q$, :'ana'), 'Tu entrega será revisada de nuevo.');
select pg_temp.pasa_un_minuto();
select public.calificar_entrega(id, 17, 'Ahora sí') from public.entrega where membresia_id = :'ana';
select pg_temp.eqs('al recalificar se vuelve a avisar', format($q$select count(*)::text from public.notificacion where membresia_id = %L and tipo = 'entrega_calificada'$q$, :'ana'), '1');
select pg_temp.pasa_un_minuto();
select public.calificar_entrega(id, 18, 'Corrección menor') from public.entrega where membresia_id = :'ana';
select pg_temp.eqs('recalificar dos veces seguidas no duplica el aviso', format($q$select count(*)::text from public.notificacion where membresia_id = %L and tipo = 'entrega_calificada'$q$, :'ana'), '1');
reset role;

-- =====================================================================
-- 5. Taller cerrado: reabrir la entrega de un solo estudiante
-- =====================================================================
update public.evaluacion set cierra_en = now() - interval '5 minutes' where id = 'f1000000-0000-0000-0000-000000000001';
select pg_temp.eq('listar: el taller figura cerrado', format($q$select ventana from public.listar_talleres_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'ana'), 'cerrada');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.pasa_un_minuto();
select public.anular_calificacion(id, now() + interval '2 days', 'Falló la conexión') from public.entrega where membresia_id = :'ana';
select pg_temp.eq('el docente ve el plazo propio', format($q$select (reabierta_hasta > now() + interval '1 day')::text from public.entregas_taller('f1000000-0000-0000-0000-000000000001') where membresia_id = %L$q$, :'ana'), 'true');
reset role;
select pg_temp.eqs('el aviso trae la fecha límite', format($q$select (cuerpo like 'Puedes volver a enviar tu trabajo hasta el %%')::text from public.notificacion where membresia_id = %L and tipo = 'entrega_reabierta' order by creada_en desc, id limit 1$q$, :'ana'), 'true');
select pg_temp.eq('listar: Ana ve el taller abierto', format($q$select ventana from public.listar_talleres_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'ana'), 'abierta');
select pg_temp.eq('listar: el cierre mostrado es el reabierto', format($q$select (cierra_en > now() + interval '1 day')::text from public.listar_talleres_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'ana'), 'true');
select pg_temp.eq('el cierre del taller no cambió', $q$select (cierra_en < now())::text from public.evaluacion where id = 'f1000000-0000-0000-0000-000000000001'$q$, 'true');
select pg_temp.debe_fallar('Beto sigue sin poder subir (taller cerrado)', format($q$select * from public.preparar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'tarde.db', 1000)$q$, :'beto'), '%fuera_de_ventana%');

select archivo_id as arch3 from public.preparar_archivo_entrega(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'Perez_Ana_v3.db', 31000) \gset
select public.confirmar_archivo_entrega(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'arch3', 31744);
select pg_temp.eq('Ana pudo reenviar con el taller cerrado', format($q$select estado from public.entrega_archivo where id = %L$q$, :'arch3'), 'subido');
select public.quitar_archivo_entrega(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'arch2') as ruta_v2 \gset
select pg_temp.eq('y puede quitar su archivo anterior', format($q$select string_agg(nombre, ',') from public.entrega_archivo where entrega_id in (select id from public.entrega where membresia_id = %L)$q$, :'ana'), 'Perez_Ana_v3.db');

-- vence el plazo propio
update public.entrega set reabierta_hasta = now() - interval '1 minute' where membresia_id = :'ana';
select pg_temp.debe_fallar('vencido el plazo propio, ya no sube', format($q$select * from public.preparar_archivo_entrega(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'tarde.db', 1000)$q$, :'ana'), '%fuera_de_ventana%');
select pg_temp.eq('vencido el plazo propio, el taller figura cerrado', format($q$select ventana from public.listar_talleres_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'ana'), 'cerrada');

-- =====================================================================
-- 6. Un plazo propio anterior al cierre del taller no lo acorta
-- =====================================================================
update public.evaluacion set cierra_en = now() + interval '3 hours' where id = 'f1000000-0000-0000-0000-000000000001';
select pg_temp.eq('el cierre efectivo es el más tardío', format($q$select ventana from public.listar_talleres_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001')$q$, :'ana'), 'abierta');

-- =====================================================================
-- 7. Permisos de ejecución
-- =====================================================================
select pg_temp.eq('anular_calificacion no es ejecutable por anon', $q$select has_function_privilege('anon', 'public.anular_calificacion(uuid, timestamptz, text)', 'execute')::text$q$, 'false');
select pg_temp.eq('anular_calificacion es ejecutable por authenticated', $q$select has_function_privilege('authenticated', 'public.anular_calificacion(uuid, timestamptz, text)', 'execute')::text$q$, 'true');
select pg_temp.eq('entregas_taller no es ejecutable por anon', $q$select has_function_privilege('anon', 'public.entregas_taller(uuid)', 'execute')::text$q$, 'false');
select pg_temp.eq('entregas_taller es ejecutable por authenticated', $q$select has_function_privilege('authenticated', 'public.entregas_taller(uuid)', 'execute')::text$q$, 'true');

do $$ begin raise notice 'TODAS LAS PRUEBAS DE ANULAR CALIFICACIÓN PASARON'; end $$;
rollback;
