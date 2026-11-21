-- Pruebas de aislamiento (criterios A1, A2, A3, A7 del diseño).
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/tests/aislamiento.sql
-- Si algo falla, psql termina con error; si todo pasa, imprime NOTICE "OK ...".
begin;

-- Utilidad: comprueba que una sentencia FALLA (con cualquier error).
create function pg_temp.debe_fallar(p_nombre text, p_sql text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise notice 'OK  % (falló como debe: %)', p_nombre, sqlerrm;
    return;
  end;
  raise exception 'FALLO: "%" debía fallar y no falló', p_nombre;
end $$;

create function pg_temp.debe_ser(p_nombre text, p_real bigint, p_esperado bigint) returns void language plpgsql as $$
begin
  if p_real is distinct from p_esperado then
    raise exception 'FALLO: % (esperado %, real %)', p_nombre, p_esperado, p_real;
  end if;
  raise notice 'OK  % = %', p_nombre, p_real;
end $$;

-- Datos de prueba (como superusuario)
insert into public.universidad (id, nombre, sigla) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Universidad A', 'UA'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Universidad B', 'UB');

insert into auth.users (id) values
  ('d1000000-0000-0000-0000-000000000001'),   -- docente con A y B
  ('d2000000-0000-0000-0000-000000000002');   -- docente con solo A (para probar RLS)
insert into public.docente (id, nombre, correo) values
  ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com'),
  ('d2000000-0000-0000-0000-000000000002', 'Docente Dos', 'dos@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('d1000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002'),
  ('d2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001');

insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Seguridad A', 'SEG', '2026-2'),
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Seguridad B', 'SEG', '2026-2');

-- La misma cédula en A y en B (una sola identidad, dos membresías)
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
  'Ana Pérez', 'cifrado-1', 'busqueda-V12345678', 'hash-A', 'd1000000-0000-0000-0000-000000000001');
select public.alta_membresia('bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b',
  'Ana Pérez B', 'cifrado-1', 'busqueda-V12345678', 'hash-B', 'd1000000-0000-0000-0000-000000000001');

select pg_temp.debe_ser('misma cédula = 1 estudiante', (select count(*) from public.estudiante), 1);
select pg_temp.debe_ser('misma cédula = 2 membresías',  (select count(*) from public.membresia), 2);

-- A3: nada puede cruzar universidades (claves compuestas)
select pg_temp.debe_fallar('matrícula con curso de A y membresía de B', $q$
  insert into public.matricula (universidad_id, curso_id, membresia_id)
  select m.universidad_id, 'ca000000-0000-0000-0000-00000000000a', m.id
  from public.membresia m where m.universidad_id = 'bbbbbbbb-0000-0000-0000-000000000002' $q$);
select pg_temp.debe_fallar('código de B apuntando a membresía de A', $q$
  insert into public.codigo_acceso (universidad_id, membresia_id, hash, estado)
  select 'bbbbbbbb-0000-0000-0000-000000000002', m.id, 'x', 'revocado'
  from public.membresia m where m.universidad_id = 'aaaaaaaa-0000-0000-0000-000000000001' $q$);
select pg_temp.debe_fallar('alta con curso de otra universidad', $q$
  select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'cb000000-0000-0000-0000-00000000000b',
    'Intruso', 'c', 'busqueda-X', 'h', 'd1000000-0000-0000-0000-000000000001') $q$);
select pg_temp.debe_fallar('segunda membresía en la misma universidad', $q$
  select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
    'Ana otra vez', 'cifrado-1', 'busqueda-V12345678', 'h', 'd1000000-0000-0000-0000-000000000001') $q$);

-- Auditoría inmutable
select pg_temp.debe_fallar('editar auditoría', $q$ update public.registro_auditoria set accion = 'x' $q$);
select pg_temp.debe_fallar('borrar auditoría', $q$ delete from public.registro_auditoria $q$);

-- A1: RLS del docente --------------------------------------------------
-- Sin 2FA (aal1): no ve nada
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal1"}', true);
select pg_temp.debe_ser('docente sin 2FA ve 0 cursos',        (select count(*) from public.curso), 0);
select pg_temp.debe_ser('docente sin 2FA ve 0 universidades', (select count(*) from public.universidad), 0);

-- Con 2FA y solo universidad A
select set_config('request.jwt.claims', '{"sub":"d2000000-0000-0000-0000-000000000002","aal":"aal2"}', true);
select pg_temp.debe_ser('docente de A ve 1 universidad', (select count(*) from public.universidad), 1);
select pg_temp.debe_ser('docente de A ve solo cursos de A',
  (select count(*) from public.curso where universidad_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 1);
select pg_temp.debe_ser('docente de A no ve cursos de B',
  (select count(*) from public.curso where universidad_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0);
select pg_temp.debe_ser('docente de A no ve membresías de B',
  (select count(*) from public.membresia where universidad_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0);
select pg_temp.debe_ser('docente de A no ve matrículas de B',
  (select count(*) from public.matricula where universidad_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0);
select pg_temp.debe_ser('docente de A no ve auditoría de B',
  (select count(*) from public.registro_auditoria where universidad_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0);
select pg_temp.debe_fallar('docente de A crea curso en B', $q$
  insert into public.curso (universidad_id, nombre, codigo, periodo)
  values ('bbbbbbbb-0000-0000-0000-000000000002', 'Colado', 'X', '1') $q$);
-- UPDATE/DELETE sobre filas ajenas no afectan nada (RLS las oculta)
do $$ declare n int; begin
  update public.curso set nombre = 'Hackeado' where universidad_id = 'bbbbbbbb-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  perform pg_temp.debe_ser('docente de A no modifica cursos de B', n, 0);
end $$;

-- Con 2FA y ambas universidades
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.debe_ser('docente de A y B ve 2 universidades', (select count(*) from public.universidad), 2);
select pg_temp.debe_ser('docente de A y B ve 2 cursos', (select count(*) from public.curso), 2);

-- A7: el hash y la cédula no se pueden leer desde el navegador
select pg_temp.debe_fallar('leer hash del código', $q$ select hash from public.codigo_acceso $q$);
select pg_temp.debe_fallar('leer tabla estudiante', $q$ select * from public.estudiante $q$);
select pg_temp.debe_fallar('leer sesiones', $q$ select * from public.sesion_estudiante $q$);
select pg_temp.debe_fallar('insertar membresía directo', $q$
  insert into public.membresia (universidad_id, estudiante_id, nombre)
  select 'aaaaaaaa-0000-0000-0000-000000000001', id, 'Directo' from public.estudiante limit 1 $q$);
select pg_temp.debe_ser('el estado del código sí se ve (sin hash)', (select count(*) from public.codigo_acceso), 2);

-- Rol anónimo: nada
reset role;
set local role anon;
select pg_temp.debe_fallar('anon lee universidades', $q$ select * from public.universidad $q$);
select pg_temp.debe_fallar('anon lee cursos', $q$ select * from public.curso $q$);
reset role;

-- A2 (parte BD): una sola membresía activa por código, un solo código activo por membresía
select pg_temp.debe_fallar('dos códigos activos en una membresía', $q$
  insert into public.codigo_acceso (universidad_id, membresia_id, hash)
  select universidad_id, id, 'otro' from public.membresia where nombre = 'Ana Pérez' $q$);

do $$ begin raise notice 'TODAS LAS PRUEBAS DE AISLAMIENTO PASARON'; end $$;
rollback;
