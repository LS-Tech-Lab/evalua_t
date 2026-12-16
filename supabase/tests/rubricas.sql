-- Pruebas de la migración 0024: rúbricas para talleres.
-- Uso (después de las migraciones 0001 a 0024, desde la raíz del proyecto): psql -v ON_ERROR_STOP=1 -f supabase/tests/rubricas.sql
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
select public.alta_membresia('bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'Ana B', 'cifrada-anab', 'busq-anab', 'h', 'd1000000-0000-0000-0000-000000000001') as ana_b \gset

-- Taller T1 (nota 20) y T2 (nota 10) en A; T3 en B; E1 es un examen (sin rúbrica posible).
insert into public.evaluacion (id, universidad_id, curso_id, tipo, titulo, instrucciones, abre_en, cierra_en, nota_maxima, max_archivos, tam_max_mb) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'taller', 'Taller 1', '', now() - interval '1 hour', now() + interval '1 day', 20, 1, 1),
  ('f2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'taller', 'Taller 2', '', now() - interval '1 hour', now() + interval '1 day', 10, 1, 1),
  ('f3000000-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'taller', 'Taller 3', '', now() - interval '1 hour', now() + interval '1 day', 20, 1, 1);
insert into public.evaluacion (id, universidad_id, curso_id, tipo, titulo, nota_maxima, abre_en, cierra_en) values
  ('e1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'examen', 'Examen', 20, now() - interval '1 hour', now() + interval '2 hours');
update public.evaluacion set estado = 'publicada' where tipo = 'taller';

create temp table ids (k text primary key, v uuid);
insert into ids values ('ana', :'ana'), ('beto', :'beto'), ('ana_b', :'ana_b');
grant select on ids to public;
create function pg_temp.id(p_k text) returns uuid language sql as $$ select v from pg_temp.ids where k = p_k $$;

-- Ana y Beto entregan un archivo en T1; Ana también en T2.
select archivo_id as a1 from public.preparar_archivo_entrega(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'ana1.db', 1000) \gset
select public.confirmar_archivo_entrega(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'a1', 1000);
select archivo_id as a2 from public.preparar_archivo_entrega(:'beto', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'beto1.db', 1000) \gset
select public.confirmar_archivo_entrega(:'beto', 'aaaaaaaa-0000-0000-0000-000000000001', :'a2', 1000);
select archivo_id as a3 from public.preparar_archivo_entrega(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000002', 'ana2.db', 1000) \gset
select public.confirmar_archivo_entrega(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'a3', 1000);
select id as ent_ana from public.entrega where membresia_id = :'ana' and evaluacion_id = 'f1000000-0000-0000-0000-000000000001' \gset
select id as ent_beto from public.entrega where membresia_id = :'beto' \gset
select id as ent_ana2 from public.entrega where membresia_id = :'ana' and evaluacion_id = 'f2000000-0000-0000-0000-000000000002' \gset
insert into ids values ('ent_ana', :'ent_ana'), ('ent_beto', :'ent_beto'), ('ent_ana2', :'ent_ana2');

-- La rúbrica: 3 criterios que suman 20 puntos.
create function pg_temp.rub() returns jsonb language sql as $$ select '[
  {"nombre":"Modelo","descripcion":"Diseño de tablas","puntos_max":10,"niveles":[
     {"nombre":"Excelente","descripcion":"Todo correcto","puntos":10},{"nombre":"Regular","puntos":5},{"nombre":"Insuficiente","puntos":0}]},
  {"nombre":"Normalización","puntos_max":6,"niveles":[{"nombre":"Completa","puntos":6},{"nombre":"Parcial","puntos":3}]},
  {"nombre":"Documentación","puntos_max":4}
]'::jsonb $$;

-- =====================================================================
-- 1. Guardar la rúbrica (docente con 2FA)
-- =====================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2","role":"authenticated"}', true);
select pg_temp.eq('sin rúbrica: lista vacía', $q$select (public.rubrica_docente('f1000000-0000-0000-0000-000000000001') -> 'criterios')::text$q$, '[]');
select pg_temp.ok('guardar rúbrica de 3 criterios', $q$select public.guardar_rubrica('f1000000-0000-0000-0000-000000000001', pg_temp.rub())$q$);
select pg_temp.eq('quedan 3 criterios', $q$select count(*)::text from public.rubrica_criterio where evaluacion_id = 'f1000000-0000-0000-0000-000000000001'$q$, '3');
select pg_temp.eq('quedan 5 niveles', $q$select count(*)::text from public.rubrica_nivel$q$, '5');
select pg_temp.eq('el orden se numera solo', $q$select string_agg(orden::text, ',' order by orden) from public.rubrica_criterio where evaluacion_id = 'f1000000-0000-0000-0000-000000000001'$q$, '1,2,3');
select pg_temp.eq('rubrica_docente: suma de máximos', $q$select (select sum((c ->> 'puntos_max')::numeric)::text from jsonb_array_elements(public.rubrica_docente('f1000000-0000-0000-0000-000000000001') -> 'criterios') c)$q$, '20.00');
select pg_temp.eq('rubrica_docente: aún no usada', $q$select (public.rubrica_docente('f1000000-0000-0000-0000-000000000001') ->> 'usada')$q$, 'false');
select pg_temp.eq('la auditoría registra guardar_rubrica', $q$select count(*)::text from public.registro_auditoria where accion = 'guardar_rubrica'$q$, '1');
-- reemplazar mientras no se use
select pg_temp.ok('se puede reemplazar si nadie fue calificado', $q$select public.guardar_rubrica('f1000000-0000-0000-0000-000000000001', pg_temp.rub())$q$);
select pg_temp.eq('sigue habiendo 3 criterios (no se duplicó)', $q$select count(*)::text from public.rubrica_criterio where evaluacion_id = 'f1000000-0000-0000-0000-000000000001'$q$, '3');
select pg_temp.eq('la auditoría guarda la rúbrica anterior', $q$select jsonb_array_length(detalle -> 'anterior')::text from public.registro_auditoria where accion = 'guardar_rubrica' order by creado_en desc, id desc limit 1$q$, '3');
select pg_temp.ok('otra rúbrica para el taller 2 (nota máxima 10)', $q$select public.guardar_rubrica('f2000000-0000-0000-0000-000000000002', pg_temp.rub())$q$);

-- Validaciones
select pg_temp.debe_fallar('no es una lista', $q$select public.guardar_rubrica('f1000000-0000-0000-0000-000000000001', '{"a":1}')$q$, '%lista de criterios%');
select pg_temp.debe_fallar('más de 12 criterios', $q$select public.guardar_rubrica('f1000000-0000-0000-0000-000000000001', (select jsonb_agg(jsonb_build_object('nombre', 'c' || g, 'puntos_max', 1)) from generate_series(1, 13) g))$q$, '%hasta 12 criterios%');
select pg_temp.debe_fallar('criterio sin nombre', $q$select public.guardar_rubrica('f1000000-0000-0000-0000-000000000001', '[{"nombre":"  ","puntos_max":5}]')$q$, '%nombre%');
select pg_temp.debe_fallar('criterio sin puntos', $q$select public.guardar_rubrica('f1000000-0000-0000-0000-000000000001', '[{"nombre":"A"}]')$q$, '%puntos máximos%');
select pg_temp.debe_fallar('puntos en cero', $q$select public.guardar_rubrica('f1000000-0000-0000-0000-000000000001', '[{"nombre":"A","puntos_max":0}]')$q$, '%mayores que 0%');
select pg_temp.debe_fallar('puntos como texto', $q$select public.guardar_rubrica('f1000000-0000-0000-0000-000000000001', '[{"nombre":"A","puntos_max":"5"}]')$q$, '%puntos máximos%');
select pg_temp.debe_fallar('más de 6 niveles', $q$select public.guardar_rubrica('f1000000-0000-0000-0000-000000000001', jsonb_build_array(jsonb_build_object('nombre','A','puntos_max',5,'niveles',(select jsonb_agg(jsonb_build_object('nombre','n'||g,'puntos',1)) from generate_series(1,7) g))))$q$, '%hasta 6 niveles%');
select pg_temp.debe_fallar('nivel con más puntos que el criterio', $q$select public.guardar_rubrica('f1000000-0000-0000-0000-000000000001', '[{"nombre":"A","puntos_max":5,"niveles":[{"nombre":"x","puntos":6}]}]')$q$, '%puntos de un nivel%');
select pg_temp.debe_fallar('nivel sin nombre', $q$select public.guardar_rubrica('f1000000-0000-0000-0000-000000000001', '[{"nombre":"A","puntos_max":5,"niveles":[{"puntos":1}]}]')$q$, '%nombre de 1 a 80%');
select pg_temp.debe_fallar('descripción de criterio muy larga', format($q$select public.guardar_rubrica('f1000000-0000-0000-0000-000000000001', '[{"nombre":"A","puntos_max":5,"descripcion":"%s"}]')$q$, repeat('x', 501)), '%500 caracteres%');
select pg_temp.eq('una validación fallida no tocó la rúbrica', $q$select count(*)::text from public.rubrica_criterio where evaluacion_id = 'f1000000-0000-0000-0000-000000000001'$q$, '3');
select pg_temp.debe_fallar('no se puede poner rúbrica a un examen', $q$select public.guardar_rubrica('e1000000-0000-0000-0000-000000000001', pg_temp.rub())$q$, '%No autorizado%');

-- =====================================================================
-- 2. Calificar con la rúbrica
-- =====================================================================
create function pg_temp.crit(p_eval uuid, p_nombre text) returns uuid language sql as
  $$ select id from public.rubrica_criterio where evaluacion_id = p_eval and nombre = p_nombre $$;
create function pg_temp.punt(p_eval uuid, a numeric, b numeric, c numeric) returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('criterio_id', pg_temp.crit(p_eval, 'Modelo'), 'puntos', a, 'comentario', 'Revisa la tabla compra'),
    jsonb_build_object('criterio_id', pg_temp.crit(p_eval, 'Normalización'), 'puntos', b,
                       'nivel_id', (select n.id from public.rubrica_nivel n where n.criterio_id = pg_temp.crit(p_eval, 'Normalización') and n.nombre = 'Parcial')),
    jsonb_build_object('criterio_id', pg_temp.crit(p_eval, 'Documentación'), 'puntos', c)) $$;
grant execute on all functions in schema pg_temp to public;

select pg_temp.eq('calificar T1: 10 + 3 + 1.5 = 14.5 sobre 20, redondeada a 15', $q$select public.calificar_entrega_rubrica(pg_temp.id('ent_ana'), pg_temp.punt('f1000000-0000-0000-0000-000000000001', 10, 3, 1.5), 'Buen trabajo')::text$q$, '15');
select pg_temp.eq('la nota quedó en entrega.nota', $q$select nota::text from public.entrega where id = pg_temp.id('ent_ana')$q$, '15.00');
select pg_temp.eq('el comentario general quedó', $q$select comentario from public.entrega where id = pg_temp.id('ent_ana')$q$, 'Buen trabajo');
select pg_temp.eq('se guardaron 3 puntajes', $q$select count(*)::text from public.entrega_criterio where entrega_id = pg_temp.id('ent_ana')$q$, '3');
select pg_temp.eq('el comentario por criterio quedó', $q$select comentario from public.entrega_criterio where entrega_id = pg_temp.id('ent_ana') and criterio_id = pg_temp.crit('f1000000-0000-0000-0000-000000000001', 'Modelo')$q$, 'Revisa la tabla compra');
select pg_temp.eq('auditoría calificar_rubrica', $q$select (detalle ->> 'nota') from public.registro_auditoria where accion = 'calificar_rubrica' order by creado_en desc, id desc limit 1$q$, '15');
select pg_temp.eq('auditoría de la nota (calificar_entrega) también', $q$select count(*)::text from public.registro_auditoria where accion = 'calificar_entrega' and entidad_id = pg_temp.id('ent_ana')$q$, '1');
select pg_temp.eq('la rúbrica ya cuenta como usada', $q$select public.rubrica_docente('f1000000-0000-0000-0000-000000000001') ->> 'usada'$q$, 'true');
select pg_temp.eq('rubrica_docente devuelve los 3 puntajes', $q$select jsonb_array_length(public.rubrica_docente('f1000000-0000-0000-0000-000000000001') -> 'puntajes')::text$q$, '3');
select pg_temp.eq('escala a otra nota máxima: 7.25 sobre 10, redondeada a 7 (T2)', $q$select public.calificar_entrega_rubrica(pg_temp.id('ent_ana2'), pg_temp.punt('f2000000-0000-0000-0000-000000000002', 10, 3, 1.5), null)::text$q$, '7');
select pg_temp.eq('máximo en todo = nota máxima', $q$select public.calificar_entrega_rubrica(pg_temp.id('ent_beto'), pg_temp.punt('f1000000-0000-0000-0000-000000000001', 10, 6, 4), null)::text$q$, '20');
select pg_temp.eq('ceros = 0', $q$select public.calificar_entrega_rubrica(pg_temp.id('ent_beto'), pg_temp.punt('f1000000-0000-0000-0000-000000000001', 0, 0, 0), null)::text$q$, '0');
select pg_temp.eq('recalificar reemplaza el desglose (sigue habiendo 3 filas)', $q$select count(*)::text from public.entrega_criterio where entrega_id = pg_temp.id('ent_beto')$q$, '3');
select pg_temp.eq('el desglose anterior queda en la auditoría', $q$select jsonb_array_length(detalle -> 'desglose_anterior')::text from public.registro_auditoria where accion = 'calificar_rubrica' and entidad_id = pg_temp.id('ent_beto') order by creado_en desc, id desc limit 1$q$, '3');

-- Validaciones de calificar
select pg_temp.debe_fallar('rúbrica ya usada: no se puede cambiar', $q$select public.guardar_rubrica('f1000000-0000-0000-0000-000000000001', pg_temp.rub())$q$, '%rubrica_en_uso%');
select pg_temp.debe_fallar('puntaje sobre el máximo del criterio', $q$select public.calificar_entrega_rubrica(pg_temp.id('ent_ana'), pg_temp.punt('f1000000-0000-0000-0000-000000000001', 10.5, 3, 1), null)$q$, '%debe estar entre 0 y 10%');
select pg_temp.debe_fallar('puntaje negativo', $q$select public.calificar_entrega_rubrica(pg_temp.id('ent_ana'), pg_temp.punt('f1000000-0000-0000-0000-000000000001', -1, 3, 1), null)$q$, '%debe estar entre%');
select pg_temp.debe_fallar('faltan criterios', $q$select public.calificar_entrega_rubrica(pg_temp.id('ent_ana'), (pg_temp.punt('f1000000-0000-0000-0000-000000000001', 1, 1, 1) - 2), null)$q$, '%todos los criterios%');
select pg_temp.debe_fallar('criterio repetido', $q$select public.calificar_entrega_rubrica(pg_temp.id('ent_ana'), pg_temp.punt('f1000000-0000-0000-0000-000000000001', 1, 1, 1) || jsonb_build_array(pg_temp.punt('f1000000-0000-0000-0000-000000000001', 1, 1, 1) -> 0), null)$q$, '%repetido%');
select pg_temp.debe_fallar('criterio de otro taller', $q$select public.calificar_entrega_rubrica(pg_temp.id('ent_ana'), pg_temp.punt('f2000000-0000-0000-0000-000000000002', 1, 1, 1), null)$q$, '%no pertenece a este taller%');
select pg_temp.debe_fallar('nivel de otro criterio', $q$select public.calificar_entrega_rubrica(pg_temp.id('ent_ana'),
  jsonb_set(pg_temp.punt('f1000000-0000-0000-0000-000000000001', 1, 1, 1), '{0,nivel_id}', to_jsonb((select n.id::text from public.rubrica_nivel n where n.nombre = 'Parcial' limit 1))), null)$q$, '%nivel no pertenece%');
select pg_temp.debe_fallar('sin puntaje numérico', $q$select public.calificar_entrega_rubrica(pg_temp.id('ent_ana'), jsonb_set(pg_temp.punt('f1000000-0000-0000-0000-000000000001', 1, 1, 1), '{0,puntos}', '"diez"'), null)$q$, '%Falta el puntaje%');
select pg_temp.debe_fallar('taller sin rúbrica', format($q$select public.calificar_entrega_rubrica(%L, '[]', null)$q$, (select id from public.entrega where false union all select gen_random_uuid() limit 1)), '%No autorizado%');
select pg_temp.eq('los intentos fallidos no cambiaron la nota de Ana', $q$select nota::text from public.entrega where id = pg_temp.id('ent_ana')$q$, '15.00');

-- =====================================================================
-- 3. Nota directa y anulación limpian el desglose
-- =====================================================================
select pg_temp.ok('nota directa con calificar_entrega', $q$select public.calificar_entrega(pg_temp.id('ent_beto'), 12, 'Ajuste manual')$q$);
select pg_temp.eq('la nota directa borra el desglose', $q$select count(*)::text from public.entrega_criterio where entrega_id = pg_temp.id('ent_beto')$q$, '0');
select pg_temp.eq('y la nota quedó', $q$select nota::text from public.entrega where id = pg_temp.id('ent_beto')$q$, '12.00');
select pg_temp.ok('anular la calificación de Ana', $q$select public.anular_calificacion(pg_temp.id('ent_ana'), null, 'prueba')$q$);
select pg_temp.eq('anular borra el desglose', $q$select count(*)::text from public.entrega_criterio where entrega_id = pg_temp.id('ent_ana')$q$, '0');
select pg_temp.eq('la auditoría de anular guarda el desglose', $q$select jsonb_array_length(detalle -> 'desglose_anterior')::text from public.registro_auditoria where accion = 'anular_calificacion' and entidad_id = pg_temp.id('ent_ana')$q$, '3');
select pg_temp.eq('Ana sigue con su archivo', $q$select count(*)::text from public.entrega_archivo where entrega_id = pg_temp.id('ent_ana') and estado = 'subido'$q$, '1');

-- =====================================================================
-- 4. Aislamiento y permisos del docente
-- =====================================================================
select set_config('request.jwt.claims', '{"sub":"d2000000-0000-0000-0000-000000000002","aal":"aal2","role":"authenticated"}', true);
select pg_temp.debe_fallar('docente de B no guarda rúbrica en A', $q$select public.guardar_rubrica('f2000000-0000-0000-0000-000000000002', '[]')$q$, '%No autorizado%');
select pg_temp.debe_fallar('docente de B no ve la rúbrica de A', $q$select public.rubrica_docente('f1000000-0000-0000-0000-000000000001')$q$, '%No autorizado%');
select pg_temp.debe_fallar('docente de B no califica en A', $q$select public.calificar_entrega_rubrica(pg_temp.id('ent_ana'), '[]', null)$q$, '%No autorizado%');
select pg_temp.eq('RLS: docente de B no lee criterios de A', $q$select count(*)::text from public.rubrica_criterio where universidad_id = 'aaaaaaaa-0000-0000-0000-000000000001'$q$, '0');
select pg_temp.eq('RLS: docente de B no lee puntajes de A', $q$select count(*)::text from public.entrega_criterio$q$, '0');
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal1","role":"authenticated"}', true);
select pg_temp.debe_fallar('sin segundo factor no guarda rúbrica', $q$select public.guardar_rubrica('f2000000-0000-0000-0000-000000000002', '[]')$q$, '%No autorizado%');
select pg_temp.debe_fallar('sin segundo factor no califica', $q$select public.calificar_entrega_rubrica(pg_temp.id('ent_ana'), '[]', null)$q$, '%No autorizado%');
select pg_temp.eq('sin segundo factor no lee criterios', $q$select count(*)::text from public.rubrica_criterio$q$, '0');
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2","role":"authenticated"}', true);
select pg_temp.debe_fallar('el docente no escribe criterios directo', $q$insert into public.rubrica_criterio (universidad_id, evaluacion_id, orden, nombre, puntos_max) values (gen_random_uuid(), gen_random_uuid(), 1, 'x', 1)$q$, '%permission denied%');
select pg_temp.debe_fallar('el docente no escribe puntajes directo', $q$update public.entrega_criterio set puntos = 0$q$, '%permission denied%');
select pg_temp.debe_fallar('el docente no llama rubrica_estudiante', $q$select public.rubrica_estudiante(gen_random_uuid(), gen_random_uuid(), gen_random_uuid())$q$, '%permission denied%');
select pg_temp.debe_fallar('el docente no llama rubrica_json', $q$select public.rubrica_json(gen_random_uuid(), gen_random_uuid())$q$, '%permission denied%');
reset role;
set local role anon;
select pg_temp.debe_fallar('anon no guarda rúbricas', $q$select public.guardar_rubrica(gen_random_uuid(), '[]')$q$, '%permission denied%');
select pg_temp.debe_fallar('anon no lee criterios', $q$select count(*) from public.rubrica_criterio$q$, '%permission denied%');
reset role;

-- =====================================================================
-- 5. Lo que ve el estudiante
-- =====================================================================
select pg_temp.eq('Ana ve la estructura de la rúbrica del T1', $q$select jsonb_array_length(public.rubrica_estudiante(pg_temp.id('ana'), 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001') -> 'criterios')::text$q$, '3');
select pg_temp.eq('la estructura trae los niveles', $q$select jsonb_array_length(public.rubrica_estudiante(pg_temp.id('ana'), 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001') -> 'criterios' -> 0 -> 'niveles')::text$q$, '3');
select pg_temp.eq('sin publicar: sin puntajes', $q$select coalesce(public.rubrica_estudiante(pg_temp.id('beto'), 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001') ->> 'puntajes', 'nulo')$q$, 'nulo');
-- Recalificar a Ana con rúbrica y publicar las notas del T1
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2","role":"authenticated"}', true);
set local role authenticated;
select public.calificar_entrega_rubrica(pg_temp.id('ent_ana'), pg_temp.punt('f1000000-0000-0000-0000-000000000001', 5, 3, 2), 'Mejorable');
reset role;
select pg_temp.eq('sin publicar sigue oculto aunque esté calificada', $q$select coalesce(public.rubrica_estudiante(pg_temp.id('ana'), 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001') ->> 'puntajes', 'nulo')$q$, 'nulo');
set local role authenticated;
select public.publicar_notas('f1000000-0000-0000-0000-000000000001', true);
reset role;
select pg_temp.eq('publicadas: Ana ve su nota', $q$select public.rubrica_estudiante(pg_temp.id('ana'), 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001') ->> 'nota'$q$, '10.00');
select pg_temp.eq('publicadas: Ana ve sus 3 puntajes', $q$select jsonb_array_length(public.rubrica_estudiante(pg_temp.id('ana'), 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001') -> 'puntajes')::text$q$, '3');
select pg_temp.eq('Ana no ve los puntajes de Beto: Beto tiene nota directa y no tiene desglose', $q$select jsonb_array_length(public.rubrica_estudiante(pg_temp.id('beto'), 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001') -> 'puntajes')::text$q$, '0');
select pg_temp.debe_fallar('estudiante de otra universidad', $q$select public.rubrica_estudiante(pg_temp.id('ana_b'), 'bbbbbbbb-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001')$q$, '%no_disponible%');
select pg_temp.debe_fallar('estudiante de B con la universidad A', $q$select public.rubrica_estudiante(pg_temp.id('ana_b'), 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001')$q$, '%no_disponible%');
select pg_temp.debe_fallar('un examen no tiene rúbrica', $q$select public.rubrica_estudiante(pg_temp.id('ana'), 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$, '%no_disponible%');
select pg_temp.eq('taller 3 sin rúbrica → null', $q$select coalesce(public.rubrica_estudiante(pg_temp.id('ana_b'), 'bbbbbbbb-0000-0000-0000-000000000002', 'f3000000-0000-0000-0000-000000000003')::text, 'nulo')$q$, 'nulo');
select pg_temp.eq('resultados_estudiante sigue mostrando la nota calculada', $q$select nota::text from public.resultados_estudiante(pg_temp.id('ana'), 'aaaaaaaa-0000-0000-0000-000000000001') where evaluacion_id = 'f1000000-0000-0000-0000-000000000001'$q$, '10.00');

-- =====================================================================
-- 6. Borrar un taller sin entregas se lleva su rúbrica
-- =====================================================================
insert into public.evaluacion (id, universidad_id, curso_id, tipo, titulo, nota_maxima) values
  ('f4000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'taller', 'Borrador con rúbrica', 20);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2","role":"authenticated"}', true);
select pg_temp.ok('rúbrica en un borrador', $q$select public.guardar_rubrica('f4000000-0000-0000-0000-000000000004', pg_temp.rub())$q$);
select pg_temp.ok('quitar la rúbrica con []', $q$select public.guardar_rubrica('f4000000-0000-0000-0000-000000000004', '[]')$q$);
select pg_temp.eq('sin criterios', $q$select count(*)::text from public.rubrica_criterio where evaluacion_id = 'f4000000-0000-0000-0000-000000000004'$q$, '0');
select pg_temp.ok('rúbrica otra vez', $q$select public.guardar_rubrica('f4000000-0000-0000-0000-000000000004', pg_temp.rub())$q$);
reset role;
select pg_temp.eq('borrar_evaluacion borra también la rúbrica', $q$select public.borrar_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000004', 'd1000000-0000-0000-0000-000000000001')$q$, 'borrada');
select pg_temp.eq('no quedan criterios huérfanos', $q$select count(*)::text from public.rubrica_criterio where evaluacion_id = 'f4000000-0000-0000-0000-000000000004'$q$, '0');

do $$ begin raise notice 'TODAS LAS PRUEBAS DE LA MIGRACIÓN 0024 PASARON'; end $$;
rollback;
