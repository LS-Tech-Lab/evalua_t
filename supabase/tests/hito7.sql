-- Pruebas del hito 7: sello de reportes y verificación pública (migración 0012).
-- Uso (después de 0001 a 0012, desde la raíz del proyecto): psql -v ON_ERROR_STOP=1 -f supabase/tests/hito7.sql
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

-- ---------- examen enviado con código de verificación ----------
insert into public.evaluacion (id, universidad_id, curso_id, titulo, nota_maxima, abre_en, cierra_en, intentos)
values ('e7000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Examen Hito 7', 20, now() - interval '1 hour', now() + interval '2 hours', 1);
insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'e7000000-0000-0000-0000-000000000001', 1, 'opcion_multiple', '¿Cierto?', 20,
        '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]');
select id as q1 from public.evaluacion_pregunta where evaluacion_id = 'e7000000-0000-0000-0000-000000000001' \gset
update public.evaluacion set estado = 'publicada' where id = 'e7000000-0000-0000-0000-000000000001';
select public.iniciar_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'e7000000-0000-0000-0000-000000000001') as i_ana \gset
select public.guardar_respuestas(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'i_ana', jsonb_build_array(jsonb_build_object('pregunta', :'q1', 'valor', '{"opcion":"a"}'::jsonb)));
select public.enviar_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'i_ana');
select codigo_verificacion as cod from public.intento_examen where id = :'i_ana' \gset

-- ---------- 1. verificación de intentos ----------
select pg_temp.eq('el código de intento existe', format($q$select (public.verificar_codigo_publico(%L) ->> 'valido')$q$, :'cod'), 'true');
select pg_temp.eq('acepta minúsculas y espacios', format($q$select (public.verificar_codigo_publico(lower(replace(%L, '-', ' - '))) ->> 'valido')$q$, :'cod'), 'true');
select pg_temp.eq('acepta el código sin guion', format($q$select (public.verificar_codigo_publico(replace(%L, '-', '')) ->> 'valido')$q$, :'cod'), 'true');
select pg_temp.eq('nombre abreviado, sin cédula', format($q$select (public.verificar_codigo_publico(%L) ->> 'estudiante')$q$, :'cod'), 'Ana A.');
select pg_temp.eq('universidad y evaluación', format($q$select (public.verificar_codigo_publico(%L) ->> 'universidad') || ' / ' || (public.verificar_codigo_publico(%L) ->> 'evaluacion')$q$, :'cod', :'cod'), 'Universidad A / Examen Hito 7');
select pg_temp.eq('sin notas publicadas NO muestra la nota', format($q$select coalesce(public.verificar_codigo_publico(%L) ->> 'nota', 'oculta')$q$, :'cod'), 'oculta');
select set_config('app.pub_notas', '1', true);
update public.evaluacion set notas_publicadas = true where id = 'e7000000-0000-0000-0000-000000000001';
select set_config('app.pub_notas', '', true);
select pg_temp.eq('con notas publicadas muestra la nota', format($q$select (public.verificar_codigo_publico(%L) ->> 'nota') || '/' || (public.verificar_codigo_publico(%L) ->> 'nota_maxima')$q$, :'cod', :'cod'), '20.00/20.00');
select pg_temp.eq('código inexistente', $q$select (public.verificar_codigo_publico('AAAAA-BBBBB') ->> 'valido')$q$, 'false');
select pg_temp.eq('basura no valida', $q$select (public.verificar_codigo_publico('hola; drop table x') ->> 'valido')$q$, 'false');
select pg_temp.eq('nulo no valida', $q$select (public.verificar_codigo_publico(null) ->> 'valido')$q$, 'false');
select pg_temp.eq('nombre abreviado de un nombre solo', $q$select public.nombre_abreviado('Madonna')$q$, 'Madonna');
select pg_temp.eq('nombre abreviado de cuatro palabras', $q$select public.nombre_abreviado('  ana maría pérez rojas ')$q$, 'ana R.');

-- ---------- 2. sellos de reportes ----------
select pg_temp.ok('sellar un reporte',
  $q$select public.crear_sello_reporte('aaaaaaaa-0000-0000-0000-000000000001', 'e7000000-0000-0000-0000-000000000001', 'R-1A2B-3C4D-5E6F', repeat('ab', 32), 3, 15.5, 'd1000000-0000-0000-0000-000000000001')$q$);
select pg_temp.debe_fallar('sellar la evaluación de otra universidad',
  $q$select public.crear_sello_reporte('bbbbbbbb-0000-0000-0000-000000000002', 'e7000000-0000-0000-0000-000000000001', 'R-1111-2222-3333', repeat('ab', 32), 3, 15.5, 'd1000000-0000-0000-0000-000000000001')$q$, '%no_disponible%');
select pg_temp.debe_fallar('código repetido', $q$select public.crear_sello_reporte('aaaaaaaa-0000-0000-0000-000000000001', 'e7000000-0000-0000-0000-000000000001', 'R-1A2B-3C4D-5E6F', repeat('cd', 32), 3, 15.5, 'd1000000-0000-0000-0000-000000000001')$q$, '%duplicate%');
select pg_temp.debe_fallar('código con mal formato', $q$select public.crear_sello_reporte('aaaaaaaa-0000-0000-0000-000000000001', 'e7000000-0000-0000-0000-000000000001', 'XYZ', repeat('ab', 32), 3, 15.5, 'd1000000-0000-0000-0000-000000000001')$q$, '%check%');
select pg_temp.eq('verifica el sello (sin archivo)', $q$select (public.verificar_codigo_publico('R-1A2B-3C4D-5E6F') ->> 'valido') || ' ' || coalesce(public.verificar_codigo_publico('R-1A2B-3C4D-5E6F') ->> 'coincide', 'sin_comparar')$q$, 'true sin_comparar');
select pg_temp.eq('acepta el sello en minúsculas y sin guiones', $q$select (public.verificar_codigo_publico('r1a2b3c4d5e6f') ->> 'valido')$q$, 'true');
select pg_temp.eq('el archivo coincide con la huella', format($q$select (public.verificar_codigo_publico('R-1A2B-3C4D-5E6F', %L) ->> 'coincide')$q$, repeat('AB', 32)), 'true');
select pg_temp.eq('un archivo modificado NO coincide', format($q$select (public.verificar_codigo_publico('R-1A2B-3C4D-5E6F', %L) ->> 'coincide')$q$, repeat('cd', 32)), 'false');
select pg_temp.eq('el sello muestra evaluación y total, no nombres', $q$select (public.verificar_codigo_publico('R-1A2B-3C4D-5E6F') ->> 'evaluacion') || ' ' || (public.verificar_codigo_publico('R-1A2B-3C4D-5E6F') ->> 'estudiantes')$q$, 'Examen Hito 7 3');
select pg_temp.eq('sello inexistente', $q$select (public.verificar_codigo_publico('R-0000-0000-0000') ->> 'valido')$q$, 'false');
select pg_temp.eq('la auditoría registró el sello', $q$select count(*)::text from public.registro_auditoria where accion = 'sellar_reporte'$q$, '1');
select pg_temp.debe_fallar('un sello no se puede editar', $q$update public.sello_reporte set huella = repeat('00', 32)$q$, '%');
select pg_temp.debe_fallar('un sello no se puede borrar', $q$delete from public.sello_reporte$q$, '%');

-- ---------- 3. permisos ----------
do $$
declare f text;
begin
  foreach f in array array['crear_sello_reporte(uuid,uuid,text,text,integer,numeric,uuid)', 'verificar_codigo_publico(text,text)', 'nombre_abreviado(text)'] loop
    if has_function_privilege('anon', 'public.' || f, 'execute') or has_function_privilege('authenticated', 'public.' || f, 'execute') then
      raise exception 'FALLO: % es ejecutable por anon/authenticated', f;
    end if;
  end loop;
  if has_table_privilege('anon', 'public.sello_reporte', 'select') or has_table_privilege('authenticated', 'public.sello_reporte', 'select') then
    raise exception 'FALLO: sello_reporte es legible por anon/authenticated';
  end if;
  raise notice 'OK  permisos de las funciones y la tabla nuevas';
end $$;

rollback;
