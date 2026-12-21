-- Pruebas de la migración 0042: índice de discriminación. Después de las migraciones 0001 a 0042.
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/tests/discriminacion.sql
begin;
create function pg_temp.val(p_sql text) returns text language plpgsql as $$ declare r text; begin execute p_sql into r; return r; end $$;
create function pg_temp.eq(p_nombre text, p_sql text, p_esperado text) returns void language plpgsql as $$
declare r text := pg_temp.val(p_sql);
begin
  if r is distinct from p_esperado then raise exception 'FALLO: % (esperado %, real %)', p_nombre, p_esperado, r; end if;
  raise notice 'OK  % = %', p_nombre, r;
end $$;
create function pg_temp.debe_fallar(p_nombre text, p_sql text, p_patron text default '%') returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm ilike p_patron then raise notice 'OK  % (falló como debe: %)', p_nombre, left(sqlerrm, 70); return; end if;
    raise exception 'FALLO: "%" falló por otra razón: % (esperaba %)', p_nombre, sqlerrm, p_patron;
  end;
  raise exception 'FALLO: "%" debía fallar y no falló', p_nombre;
end $$;

insert into public.universidad (id, nombre, sigla) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Universidad A', 'UA'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Universidad B', 'UB');
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001'), ('d2000000-0000-0000-0000-000000000002');
insert into public.docente (id, nombre, correo) values
  ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com'),
  ('d2000000-0000-0000-0000-000000000002', 'Docente Dos', 'dos@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('d2000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A', 'BD', '2026-2');

insert into public.evaluacion (id, universidad_id, curso_id, tipo, titulo, instrucciones, nota_maxima, tiempo_limite_min, intentos, aleatorio_preguntas, aleatorio_opciones,
                               mostrar_detalle, nota_al_entregar, mostrar_correctas, abre_en, cierra_en) values
  ('e1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'examen', 'Parcial', '', 20, 45, 1, false, false,
   true, true, 'nunca', now() - interval '1 hour', now() + interval '2 days'),
  ('e2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'examen', 'Parcial corto', '', 20, 45, 1, false, false,
   true, true, 'nunca', now() - interval '1 hour', now() + interval '2 days');
insert into public.evaluacion_pregunta (id, universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones) values
  ('ee000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 1, 'opcion_multiple', 'Buena: acierta quien sabe', 5,
   '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]'),
  ('ee000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 2, 'opcion_multiple', 'Mala: acierta quien no sabe', 5,
   '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]'),
  ('ee000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 3, 'ensayo', 'Ensayo', 10, '[]'),
  ('ee000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'e2000000-0000-0000-0000-000000000002', 1, 'opcion_multiple', 'Corta', 5,
   '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]');
update public.evaluacion set estado = 'publicada' where id in ('e1000000-0000-0000-0000-000000000001', 'e2000000-0000-0000-0000-000000000002');

-- 12 intentos en el Parcial: el estudiante i saca i puntos de 20. La pregunta 1 la aciertan los 6 mejores;
-- la pregunta 2 la aciertan los 6 peores. Con 12 intentos el grupo es round(12·0,27) = 3.
do $$
declare m uuid; it uuid; i int;
begin
  for i in 1..12 loop
    m := public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Est ' || i, 'cif-' || i, 'bus-' || i, 'h', 'd1000000-0000-0000-0000-000000000001');
    insert into public.intento_examen (universidad_id, evaluacion_id, membresia_id, numero, vence_en, estado, enviado_en, puntos_obtenidos, puntos_posibles)
      values ('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', m, 1, now() + interval '1 hour', 'enviado', now(), i, 20)
      returning id into it;
    insert into public.respuesta (universidad_id, intento_id, evaluacion_pregunta_id, valor, es_correcta, puntaje) values
      ('aaaaaaaa-0000-0000-0000-000000000001', it, 'ee000000-0000-0000-0000-000000000001', '{"opcion":"a"}', i > 6, case when i > 6 then 5 else 0 end),
      ('aaaaaaaa-0000-0000-0000-000000000001', it, 'ee000000-0000-0000-0000-000000000002', '{"opcion":"a"}', i <= 6, case when i <= 6 then 5 else 0 end);
  end loop;
  -- Un intento todavía en curso no cuenta
  m := public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Est en curso', 'cif-x', 'bus-x', 'h', 'd1000000-0000-0000-0000-000000000001');
  insert into public.intento_examen (universidad_id, evaluacion_id, membresia_id, numero, vence_en, estado, puntos_obtenidos, puntos_posibles)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', m, 1, now() + interval '1 hour', 'en_curso', 0, 20);
end $$;

select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.eq('cuenta solo intentos enviados', $q$select intentos::text from public.discriminacion_evaluacion('e1000000-0000-0000-0000-000000000001') where orden = 1$q$, '12');
select pg_temp.eq('grupo = 27 % redondeado', $q$select grupo::text from public.discriminacion_evaluacion('e1000000-0000-0000-0000-000000000001') where orden = 1$q$, '3');
select pg_temp.eq('buena pregunta: índice 1', $q$select indice::text from public.discriminacion_evaluacion('e1000000-0000-0000-0000-000000000001') where orden = 1$q$, '1.00');
select pg_temp.eq('buena pregunta: 100 % alto, 0 % bajo', $q$select pct_alto || '/' || pct_bajo from public.discriminacion_evaluacion('e1000000-0000-0000-0000-000000000001') where orden = 1$q$, '100.0/0.0');
select pg_temp.eq('mala pregunta: índice -1', $q$select indice::text from public.discriminacion_evaluacion('e1000000-0000-0000-0000-000000000001') where orden = 2$q$, '-1.00');
select pg_temp.eq('ensayo: sin índice', $q$select (indice is null)::text from public.discriminacion_evaluacion('e1000000-0000-0000-0000-000000000001') where orden = 3$q$, 'true');
select pg_temp.eq('devuelve una fila por pregunta', $q$select count(*)::text from public.discriminacion_evaluacion('e1000000-0000-0000-0000-000000000001')$q$, '3');
-- Pocos intentos: no se calcula
select pg_temp.eq('con 0 intentos no hay índice', $q$select (indice is null)::text from public.discriminacion_evaluacion('e2000000-0000-0000-0000-000000000002')$q$, 'true');

-- Aislamiento y permisos
select set_config('request.jwt.claims', '{"sub":"d2000000-0000-0000-0000-000000000002","aal":"aal2"}', true);
select pg_temp.debe_fallar('docente de B pide el examen de A', $q$select * from public.discriminacion_evaluacion('e1000000-0000-0000-0000-000000000001')$q$, '%No autorizado%');
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal1"}', true);
select pg_temp.debe_fallar('sin segundo factor', $q$select * from public.discriminacion_evaluacion('e1000000-0000-0000-0000-000000000001')$q$, '%No autorizado%');
select pg_temp.eq('anon no puede ejecutarla', $q$select has_function_privilege('anon', 'public.discriminacion_evaluacion(uuid)', 'execute')::text$q$, 'false');
select pg_temp.eq('service_role sí', $q$select has_function_privilege('service_role', 'public.discriminacion_evaluacion(uuid)', 'execute')::text$q$, 'true');
rollback;
