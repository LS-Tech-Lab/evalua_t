-- Pruebas del hito 8: sello histórico de eval3 y verificación de sus códigos (migración 0013).
-- Uso (después de 0001 a 0013, desde la raíz del proyecto): psql -v ON_ERROR_STOP=1 -f supabase/tests/hito8.sql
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
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'PEREZ GOMEZ ANA MARIA (GOB)', 'cifrada-pgam', 'busq-pgam', 'h', 'd1000000-0000-0000-0000-000000000001') as alu \gset

insert into public.evaluacion (id, universidad_id, curso_id, titulo, nota_maxima, abre_en, cierra_en, intentos)
values ('e8000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Examen Hito 8', 20, now() - interval '1 hour', now() + interval '2 hours', 1);
insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'e8000000-0000-0000-0000-000000000001', 1, 'opcion_multiple', '¿Cierto?', 20,
        '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]');
select id as q1 from public.evaluacion_pregunta where evaluacion_id = 'e8000000-0000-0000-0000-000000000001' \gset
update public.evaluacion set estado = 'publicada' where id = 'e8000000-0000-0000-0000-000000000001';
select public.iniciar_intento(:'alu', 'aaaaaaaa-0000-0000-0000-000000000001', 'e8000000-0000-0000-0000-000000000001') as i_alu \gset
select public.guardar_respuestas(:'alu', 'aaaaaaaa-0000-0000-0000-000000000001', :'i_alu', jsonb_build_array(jsonb_build_object('pregunta', :'q1', 'valor', '{"opcion":"a"}'::jsonb)));
select public.enviar_intento(:'alu', 'aaaaaaaa-0000-0000-0000-000000000001', :'i_alu');

-- ---------- 1. eventos de eval3 ----------
select pg_temp.ok('evento inicio', format($q$insert into public.evento_intento (universidad_id, intento_id, tipo) values ('aaaaaaaa-0000-0000-0000-000000000001', %L, 'inicio')$q$, :'i_alu'));
select pg_temp.ok('evento entrega', format($q$insert into public.evento_intento (universidad_id, intento_id, tipo) values ('aaaaaaaa-0000-0000-0000-000000000001', %L, 'entrega')$q$, :'i_alu'));
select pg_temp.ok('evento reanudar', format($q$insert into public.evento_intento (universidad_id, intento_id, tipo) values ('aaaaaaaa-0000-0000-0000-000000000001', %L, 'reanudar')$q$, :'i_alu'));
select pg_temp.debe_fallar('evento inventado', format($q$insert into public.evento_intento (universidad_id, intento_id, tipo) values ('aaaaaaaa-0000-0000-0000-000000000001', %L, 'borrar_todo')$q$, :'i_alu'), '%evento_intento_tipo_check%');
select pg_temp.ok('los eventos viejos siguen valiendo', format($q$insert into public.evento_intento (universidad_id, intento_id, tipo) values ('aaaaaaaa-0000-0000-0000-000000000001', %L, 'bloqueo')$q$, :'i_alu'));
select pg_temp.debe_fallar('los eventos siguen siendo de solo inserción', $q$update public.evento_intento set tipo = 'salida'$q$, '%');

-- ---------- 2. sello histórico ----------
select pg_temp.ok('registra el sello de eval3', $q$select public.registrar_sello_historico('aaaaaaaa-0000-0000-0000-000000000001', 'e8000000-0000-0000-0000-000000000001', 'E326FB9E4A7AC0554F488E3E84A0BBD314745DCA343A4F8D058C4356AD11F896', 11, null, '2026-11-26T10:27:06Z', 'd1000000-0000-0000-0000-000000000001')$q$);
select pg_temp.eq('se guarda en minúsculas con origen eval3', $q$select codigo || '/' || origen || '/' || filas from public.sello_reporte where origen = 'eval3'$q$,
                  'e326fb9e4a7ac0554f488e3e84a0bbd314745dca343a4f8d058c4356ad11f896/eval3/11');
select pg_temp.eq('conserva la fecha original', $q$select (creado_en = '2026-11-26T10:27:06Z'::timestamptz)::text from public.sello_reporte where origen = 'eval3'$q$, 'true');
select pg_temp.debe_fallar('el mismo sello no se registra dos veces', $q$select public.registrar_sello_historico('aaaaaaaa-0000-0000-0000-000000000001', 'e8000000-0000-0000-0000-000000000001', 'e326fb9e4a7ac0554f488e3e84a0bbd314745dca343a4f8d058c4356ad11f896', 11, null, now())$q$, '%duplicate%');
select pg_temp.debe_fallar('huella con formato malo', $q$select public.registrar_sello_historico('aaaaaaaa-0000-0000-0000-000000000001', 'e8000000-0000-0000-0000-000000000001', 'abc', 11, null, now())$q$, '%huella_invalida%');
select pg_temp.debe_fallar('evaluación de otra universidad', $q$select public.registrar_sello_historico('bbbbbbbb-0000-0000-0000-000000000002', 'e8000000-0000-0000-0000-000000000001', repeat('a', 64), 1, null, now())$q$, '%no_disponible%');
select pg_temp.debe_fallar('el sello no se puede cambiar', $q$update public.sello_reporte set huella = repeat('b', 64) where origen = 'eval3'$q$, '%');
select pg_temp.eq('queda en la auditoría', $q$select count(*)::text from public.registro_auditoria where accion = 'sello_historico_eval3'$q$, '1');

-- ---------- 3. verificación de sellos de eval3 ----------
select pg_temp.eq('sello de eval3 válido', $q$select public.verificar_codigo_publico('e326fb9e4a7ac0554f488e3e84a0bbd314745dca343a4f8d058c4356ad11f896') ->> 'valido'$q$, 'true');
select pg_temp.eq('dice que viene de eval3', $q$select public.verificar_codigo_publico('e326fb9e4a7ac0554f488e3e84a0bbd314745dca343a4f8d058c4356ad11f896') ->> 'origen'$q$, 'eval3');
select pg_temp.eq('muestra evaluación y cantidad', $q$select (public.verificar_codigo_publico('e326fb9e4a7ac0554f488e3e84a0bbd314745dca343a4f8d058c4356ad11f896') ->> 'evaluacion') || '/' || (public.verificar_codigo_publico('e326fb9e4a7ac0554f488e3e84a0bbd314745dca343a4f8d058c4356ad11f896') ->> 'estudiantes')$q$, 'Examen Hito 8/11');
select pg_temp.eq('acepta mayúsculas', $q$select public.verificar_codigo_publico(upper('e326fb9e4a7ac0554f488e3e84a0bbd314745dca343a4f8d058c4356ad11f896')) ->> 'valido'$q$, 'true');
select pg_temp.eq('archivo igual: coincide', $q$select public.verificar_codigo_publico('e326fb9e4a7ac0554f488e3e84a0bbd314745dca343a4f8d058c4356ad11f896', 'e326fb9e4a7ac0554f488e3e84a0bbd314745dca343a4f8d058c4356ad11f896') ->> 'coincide'$q$, 'true');
select pg_temp.eq('archivo distinto: no coincide', $q$select public.verificar_codigo_publico('e326fb9e4a7ac0554f488e3e84a0bbd314745dca343a4f8d058c4356ad11f896', repeat('0', 64)) ->> 'coincide'$q$, 'false');
select pg_temp.eq('sin archivo: coincide es nulo', $q$select coalesce(public.verificar_codigo_publico('e326fb9e4a7ac0554f488e3e84a0bbd314745dca343a4f8d058c4356ad11f896') ->> 'coincide', 'nulo')$q$, 'nulo');
select pg_temp.eq('sello de eval3 inexistente', $q$select public.verificar_codigo_publico(repeat('a', 64)) ->> 'valido'$q$, 'false');
select pg_temp.eq('no revela datos personales', $q$select (public.verificar_codigo_publico('e326fb9e4a7ac0554f488e3e84a0bbd314745dca343a4f8d058c4356ad11f896') - array['valido','tipo','codigo','origen','universidad','evaluacion','generado_en','estudiantes','promedio','coincide'])::text$q$, '{}');
-- Un código de 64 caracteres que no sea sello de eval3 (por ejemplo, uno de la plataforma) no se acepta por esta vía.
select pg_temp.ok('crea un sello normal de la plataforma', $q$select public.crear_sello_reporte('aaaaaaaa-0000-0000-0000-000000000001', 'e8000000-0000-0000-0000-000000000001', 'R-1A2B-3C4D-5E6F', repeat('c', 64), 1, null, 'd1000000-0000-0000-0000-000000000001')$q$);
select pg_temp.eq('el sello normal sigue funcionando', $q$select public.verificar_codigo_publico('R-1A2B-3C4D-5E6F', repeat('c', 64)) ->> 'coincide'$q$, 'true');
select pg_temp.eq('la huella de un sello normal no sirve como código', $q$select public.verificar_codigo_publico(repeat('c', 64)) ->> 'valido'$q$, 'false');

-- ---------- 4. códigos de entrega de eval3 (8 caracteres) ----------
update public.intento_examen set codigo_verificacion = 'AB12CD34' where id = :'i_alu';
select pg_temp.eq('código de entrega de eval3', $q$select public.verificar_codigo_publico('AB12CD34') ->> 'valido'$q$, 'true');
select pg_temp.eq('acepta minúsculas y espacios', $q$select public.verificar_codigo_publico(' ab12cd34 ') ->> 'valido'$q$, 'true');
select pg_temp.eq('nombre abreviado sin la marca (GOB)', $q$select public.verificar_codigo_publico('AB12CD34') ->> 'estudiante'$q$, 'PEREZ M.');
select pg_temp.eq('la nota no se muestra si no está publicada', $q$select coalesce(public.verificar_codigo_publico('AB12CD34') ->> 'nota', 'oculta')$q$, 'oculta');
select pg_temp.eq('código de 8 que no existe', $q$select public.verificar_codigo_publico('FFFFFFFF') ->> 'valido'$q$, 'false');
select pg_temp.eq('basura no pasa', $q$select public.verificar_codigo_publico('hola mundo') ->> 'valido'$q$, 'false');
select pg_temp.eq('nombre abreviado normal', $q$select public.nombre_abreviado('Ana María Pérez Rojas')$q$, 'Ana R.');
select pg_temp.eq('nombre de una sola palabra', $q$select public.nombre_abreviado('Ana')$q$, 'Ana');

-- ---------- 5. permisos ----------
do $$
declare f text;
begin
  foreach f in array array['registrar_sello_historico(uuid,uuid,text,int,numeric,timestamptz,uuid)', 'verificar_codigo_publico(text,text)', 'nombre_abreviado(text)'] loop
    if has_function_privilege('anon', 'public.' || f, 'execute') or has_function_privilege('authenticated', 'public.' || f, 'execute') then
      raise exception 'FALLO: % es ejecutable por anon o authenticated', f;
    end if;
    if not has_function_privilege('service_role', 'public.' || f, 'execute') then
      raise exception 'FALLO: service_role no puede ejecutar %', f;
    end if;
  end loop;
  raise notice 'OK  permisos de las funciones nuevas';
end $$;

rollback;
