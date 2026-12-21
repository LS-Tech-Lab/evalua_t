-- Pruebas de la migración 0043: exportar la ficha de un estudiante. Después de las migraciones 0001 a 0043.
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/tests/exportar_ficha.sql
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
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A', 'BD', '2026-2'),
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Curso B', 'RE', '2026-2');
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Ana A', 'cifrada-ana', 'busq-ana', 'hash-secreto-ana', 'd1000000-0000-0000-0000-000000000001') as ana \gset

insert into public.evaluacion (id, universidad_id, curso_id, tipo, titulo, instrucciones, nota_maxima, tiempo_limite_min, intentos, aleatorio_preguntas, aleatorio_opciones,
                               mostrar_detalle, nota_al_entregar, mostrar_correctas, abre_en, cierra_en, max_archivos, tam_max_mb) values
  ('e1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'examen', 'Parcial 1', '', 20, 45, 1, false, false,
   true, true, 'nunca', now() - interval '1 hour', now() + interval '2 days', 1, 1),
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'taller', 'Taller 1', '', 20, null, 1, false, false,
   false, false, 'nunca', now() - interval '1 hour', now() + interval '2 days', 1, 1);
insert into public.evaluacion_pregunta (id, universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones) values
  ('ee000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 1, 'opcion_multiple', 'ENUNCIADO-SECRETO', 20,
   '[{"id":"a","texto":"CLAVE-SECRETA","correcta":true},{"id":"b","texto":"No","correcta":false}]');
update public.evaluacion set estado = 'publicada' where id in ('e1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001');
insert into public.intento_examen (universidad_id, evaluacion_id, membresia_id, numero, vence_en, estado, enviado_en, puntos_obtenidos, puntos_posibles, nota)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', :'ana', 1, now() + interval '1 hour', 'enviado', now(), 15, 20, 15);
insert into public.entrega (id, universidad_id, evaluacion_id, membresia_id, nota, comentario)
  values ('e0000000-0000-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', :'ana', 18, 'Buen trabajo');
insert into public.entrega_archivo (universidad_id, entrega_id, ruta, nombre, tam_bytes, estado)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000009', 'ruta/privada/1.pdf', 'informe.pdf', 1234, 'subido'),
         ('aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000009', 'ruta/privada/2.pdf', 'pendiente.pdf', 10, 'pendiente');

select public.exportar_ficha_estudiante('aaaaaaaa-0000-0000-0000-000000000001', :'ana', 'd1000000-0000-0000-0000-000000000001')::text as f \gset
select pg_temp.eq('nombre', format($q$select (%L::jsonb -> 'estudiante' ->> 'nombre')$q$, :'f'), 'Ana A');
select pg_temp.eq('una matrícula con su curso', format($q$select (%L::jsonb -> 'matriculas' -> 0 ->> 'curso')$q$, :'f'), 'Curso A');
select pg_temp.eq('un intento con su nota', format($q$select (%L::jsonb -> 'intentos' -> 0 ->> 'nota') || '/' || (%L::jsonb -> 'intentos' -> 0 ->> 'evaluacion')$q$, :'f', :'f'), '15.00/Parcial 1');
select pg_temp.eq('una entrega con nota y comentario', format($q$select (%L::jsonb -> 'entregas' -> 0 ->> 'nota') || '/' || (%L::jsonb -> 'entregas' -> 0 ->> 'comentario')$q$, :'f', :'f'), '18.00/Buen trabajo');
select pg_temp.eq('solo archivos subidos (no pendientes)', format($q$select jsonb_array_length(%L::jsonb -> 'entregas' -> 0 -> 'archivos')::text$q$, :'f'), '1');
select pg_temp.eq('sin rutas internas', format($q$select (position('ruta/privada' in %L) = 0)::text$q$, :'f'), 'true');
select pg_temp.eq('sin código ni hash', format($q$select (position('hash-secreto' in %L) = 0 and position('cifrada-ana' in %L) = 0 and position('busq-ana' in %L) = 0)::text$q$, :'f', :'f', :'f'), 'true');
select pg_temp.eq('sin enunciado ni clave del examen', format($q$select (position('SECRETO' in %L) = 0)::text$q$, :'f'), 'true');
select pg_temp.eq('queda en la auditoría', $q$select count(*)::text from public.registro_auditoria where accion = 'exportar_ficha_estudiante'$q$, '1');
select pg_temp.eq('la auditoría no guarda contenido', $q$select detalle::text from public.registro_auditoria where accion = 'exportar_ficha_estudiante'$q$, '{"entregas": 1, "intentos": 1}');

select pg_temp.debe_fallar('docente de B exporta a un estudiante de A', format($q$select public.exportar_ficha_estudiante('aaaaaaaa-0000-0000-0000-000000000001', %L, 'd2000000-0000-0000-0000-000000000002')$q$, :'ana'), '%No autorizado%');
select pg_temp.debe_fallar('estudiante de A pedido con universidad B', format($q$select public.exportar_ficha_estudiante('bbbbbbbb-0000-0000-0000-000000000002', %L, 'd2000000-0000-0000-0000-000000000002')$q$, :'ana'), '%no_disponible%');
select pg_temp.eq('anon no puede ejecutarla', $q$select has_function_privilege('anon', 'public.exportar_ficha_estudiante(uuid,uuid,uuid)', 'execute')::text$q$, 'false');
select pg_temp.eq('authenticated tampoco', $q$select has_function_privilege('authenticated', 'public.exportar_ficha_estudiante(uuid,uuid,uuid)', 'execute')::text$q$, 'false');
select pg_temp.eq('service_role sí', $q$select has_function_privilege('service_role', 'public.exportar_ficha_estudiante(uuid,uuid,uuid)', 'execute')::text$q$, 'true');
rollback;
