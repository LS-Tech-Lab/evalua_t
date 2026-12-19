-- Pruebas de la migración 0040: bloqueo opcional de copiar/pegar. Después de las migraciones 0001 a 0040.
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/tests/copia_pega.sql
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
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A', 'BD', '2026-2'),
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Curso B', 'BD', '2026-2');
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Ana A',  'cifrada-ana',  'busq-ana',  'h', null) as ana \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Beto A', 'cifrada-beto', 'busq-beto', 'h', null) as beto \gset
select public.alta_membresia('bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'Zoe B',  'cifrada-zoe',  'busq-zoe',  'h', null) as zoe \gset

-- Dos exámenes: E1 sin bloqueo (por defecto) y E2 con bloqueo
insert into public.evaluacion (id, universidad_id, curso_id, tipo, titulo, nota_maxima, abre_en, cierra_en, max_archivos, tam_max_mb) values
  ('e1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'examen', 'E1', 20, now() - interval '1 hour', now() + interval '2 days', 1, 1),
  ('e2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'examen', 'E2', 20, now() - interval '1 hour', now() + interval '2 days', 1, 1);
insert into public.evaluacion_pregunta (id, universidad_id, evaluacion_id, orden, pregunta_origen_id, tipo, enunciado, puntaje, opciones)
select gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000001', e, 1, null, 'ensayo', 'P1', 5, '[]'::jsonb
  from (values ('e1000000-0000-0000-0000-000000000001'::uuid), ('e2000000-0000-0000-0000-000000000002'::uuid)) v(e);

select pg_temp.eq('apagado por defecto', $q$select bloquear_copia_pega::text from public.evaluacion where id = 'e1000000-0000-0000-0000-000000000001'$q$, 'false');
update public.evaluacion set bloquear_copia_pega = true where id = 'e2000000-0000-0000-0000-000000000002';

update public.evaluacion set estado = 'publicada' where id in ('e1000000-0000-0000-0000-000000000001', 'e2000000-0000-0000-0000-000000000002');
select pg_temp.debe_fallar('ya publicado: no se cambia el bloqueo',
  $q$update public.evaluacion set bloquear_copia_pega = false where id = 'e2000000-0000-0000-0000-000000000002'$q$, '%ya está publicada%');

select public.iniciar_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001') as i1 \gset
select public.iniciar_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'e2000000-0000-0000-0000-000000000002') as i2 \gset

select pg_temp.eq('E1: no bloquea', format($q$select public.integridad_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)->>'bloquear_copia_pega'$q$, :'ana', :'i1'), 'false');
select pg_temp.eq('E2: bloquea', format($q$select public.integridad_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)->>'bloquear_copia_pega'$q$, :'ana', :'i2'), 'true');
select pg_temp.debe_fallar('otro estudiante no ve el intento', format($q$select public.integridad_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L)$q$, :'beto', :'i2'), '%intento_invalido%');
select pg_temp.debe_fallar('otra universidad no ve el intento', format($q$select public.integridad_intento(%L, 'bbbbbbbb-0000-0000-0000-000000000002', %L)$q$, :'zoe', :'i2'), '%intento_invalido%');

-- Eventos
select pg_temp.eq('E2: anota pegado', format($q$select public.registrar_evento_integridad(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, 'pegado')->>'estado'$q$, :'ana', :'i2'), 'anotado');
select pg_temp.eq('E1: ignora (no bloquea)', format($q$select public.registrar_evento_integridad(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, 'copia')->>'estado'$q$, :'ana', :'i1'), 'ignorada');
select pg_temp.eq('E1 no guarda eventos', format($q$select count(*)::text from public.evento_intento where intento_id = %L and tipo in ('copia','pegado','corte')$q$, :'i1'), '0');
select pg_temp.debe_fallar('tipo inválido', format($q$select public.registrar_evento_integridad(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, 'salida')$q$, :'ana', :'i2'), '%evento_invalido%');
select pg_temp.debe_fallar('intento ajeno', format($q$select public.registrar_evento_integridad(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, 'copia')$q$, :'beto', :'i2'), '%intento_invalido%');

-- Tope de 200 por intento
select public.registrar_evento_integridad(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'i2', 'copia') from generate_series(1, 210);
select pg_temp.eq('tope de 200 eventos', format($q$select count(*)::text from public.evento_intento where intento_id = %L and tipo in ('copia','pegado','corte')$q$, :'i2'), '200');
select pg_temp.eq('pasado el tope responde tope', format($q$select public.registrar_evento_integridad(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, 'corte')->>'estado'$q$, :'ana', :'i2'), 'tope');

-- Permisos: solo service_role
select pg_temp.eq('anon no ejecuta integridad_intento', $q$select has_function_privilege('anon', 'public.integridad_intento(uuid,uuid,uuid)', 'execute')::text$q$, 'false');
select pg_temp.eq('authenticated no ejecuta registrar_evento_integridad', $q$select has_function_privilege('authenticated', 'public.registrar_evento_integridad(uuid,uuid,uuid,text)', 'execute')::text$q$, 'false');
select pg_temp.eq('service_role sí ejecuta', $q$select has_function_privilege('service_role', 'public.registrar_evento_integridad(uuid,uuid,uuid,text)', 'execute')::text$q$, 'true');

-- Un intento cerrado ya no anota
update public.intento_examen set estado = 'enviado', enviado_en = now() where id = :'i2';
select pg_temp.eq('cerrado: ignora', format($q$select public.registrar_evento_integridad(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, 'copia')->>'estado'$q$, :'ana', :'i2'), 'ignorada');
rollback;
