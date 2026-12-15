-- Pruebas de registrar_clase (migración 0031). Después de 0001 a 0031.
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/tests/clases_subida.sql
begin;
create function pg_temp.debe_fallar(p_nombre text, p_sql text, p_patron text default '%') returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm ilike p_patron then raise notice 'OK  % (falló como debe: %)', p_nombre, left(sqlerrm, 60); return; end if;
    raise exception 'FALLO: "%" falló por otra razón: %', p_nombre, sqlerrm;
  end;
  raise exception 'FALLO: "%" debía fallar y no falló', p_nombre;
end $$;
create function pg_temp.eq(p_nombre text, p_sql text, p_esperado text) returns void language plpgsql as $$
declare r text;
begin execute p_sql into r;
  if r is distinct from p_esperado then raise exception 'FALLO: % (esperado %, real %)', p_nombre, p_esperado, r; end if;
  raise notice 'OK  % = %', p_nombre, r;
end $$;

insert into public.universidad (id, nombre, sigla) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Universidad A', 'UA'), ('bbbbbbbb-0000-0000-0000-000000000002', 'Universidad B', 'UB');
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001');
insert into public.docente (id, nombre, correo) values ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A1', 'GER', '2026-2'),
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Curso B',  'GER', '2026-2');

-- 1. Camino normal: nace oculta, con orden 1 y queda auditada.
select public.registrar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
  'ingenieria-social-a1b2c3', '  Ingeniería social ', 'Fraude y vulnerabilidades.', 41, '#c4ee2e') as c1 \gset
select pg_temp.eq('la clase nace oculta', format($q$select publicada::text from public.clase where id = %L$q$, :'c1'), 'false');
select pg_temp.eq('el título se limpia', format($q$select titulo from public.clase where id = %L$q$, :'c1'), 'Ingeniería social');
select pg_temp.eq('orden 1', format($q$select orden::text from public.clase where id = %L$q$, :'c1'), '1');
select pg_temp.eq('queda en la auditoría', $q$select count(*)::text from public.registro_auditoria where accion = 'crear_clase'$q$, '1');
select public.registrar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
  'otra-clase-d4e5f6', 'Otra clase', null, 10, '#112233') as c2 \gset
select pg_temp.eq('la segunda es orden 2', format($q$select orden::text from public.clase where id = %L$q$, :'c2'), '2');
select pg_temp.eq('sin resumen queda null', format($q$select (resumen is null)::text from public.clase where id = %L$q$, :'c2'), 'true');

-- 2. Rechazos
select pg_temp.debe_fallar('curso de otra universidad',
  $q$select public.registrar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'cb000000-0000-0000-0000-00000000000b', 'x-clase-aaaaaa', 'Clase X', null, 5, '#112233')$q$, '%curso_no_disponible%');
select pg_temp.debe_fallar('docente sin acceso a esa universidad',
  $q$select public.registrar_clase('bbbbbbbb-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000001', 'cb000000-0000-0000-0000-00000000000b', 'x-clase-aaaaaa', 'Clase X', null, 5, '#112233')$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('archivo repetido en el mismo curso',
  $q$select public.registrar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'otra-clase-d4e5f6', 'Otra', null, 5, '#112233')$q$, '%clase_ya_existe%');
select pg_temp.debe_fallar('nombre de archivo con ruta',
  $q$select public.registrar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', '../secreto', 'Clase', null, 5, '#112233')$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('archivo en mayúsculas',
  $q$select public.registrar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Clase-X', 'Clase', null, 5, '#112233')$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('título demasiado corto',
  $q$select public.registrar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'clase-y-aaaaaa', ' a ', null, 5, '#112233')$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('cero diapositivas',
  $q$select public.registrar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'clase-y-aaaaaa', 'Clase Y', null, 0, '#112233')$q$, '%datos_invalidos%');
select pg_temp.debe_fallar('color inválido',
  $q$select public.registrar_clase('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'clase-y-aaaaaa', 'Clase Y', null, 5, 'rojo')$q$, '%datos_invalidos%');
select pg_temp.eq('nada raro quedó registrado', $q$select count(*)::text from public.clase$q$, '2');

-- 3. Permisos: solo service_role
select pg_temp.eq('anon no puede ejecutarla', $q$select has_function_privilege('anon', 'public.registrar_clase(uuid,uuid,uuid,text,text,text,integer,text)', 'execute')::text$q$, 'false');
select pg_temp.eq('authenticated no puede ejecutarla', $q$select has_function_privilege('authenticated', 'public.registrar_clase(uuid,uuid,uuid,text,text,text,integer,text)', 'execute')::text$q$, 'false');
select pg_temp.eq('service_role sí', $q$select has_function_privilege('service_role', 'public.registrar_clase(uuid,uuid,uuid,text,text,text,integer,text)', 'execute')::text$q$, 'true');
rollback;
