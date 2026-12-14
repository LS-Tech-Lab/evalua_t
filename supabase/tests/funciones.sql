-- Pruebas de las funciones del servidor: sesiones, bloqueo, códigos y listados.
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/tests/funciones.sql
begin;

create function pg_temp.debe_ser(p_nombre text, p_real text, p_esperado text) returns void language plpgsql as $$
begin
  if p_real is distinct from p_esperado then
    raise exception 'FALLO: % (esperado %, real %)', p_nombre, p_esperado, p_real;
  end if;
  raise notice 'OK  % = %', p_nombre, p_real;
end $$;

insert into public.universidad (id, nombre, sigla) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Universidad A', 'UA'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Universidad B', 'UB');
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001');
insert into public.docente (id, nombre, correo) values ('d1000000-0000-0000-0000-000000000001', 'Docente', 'd@x.com');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A', 'SEG', '2026-2'),
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Curso B', 'SEG', '2026-2');

select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
  'Ana A', 'cif', 'busq-1', 'hashA1', 'd1000000-0000-0000-0000-000000000001');
select public.alta_membresia('bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b',
  'Ana B', 'cif', 'busq-1', 'hashB1', 'd1000000-0000-0000-0000-000000000001');
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
  'Beto A', 'cif2', 'busq-2', 'hashA2', 'd1000000-0000-0000-0000-000000000001');

-- Listado: solo la universidad pedida
select pg_temp.debe_ser('lista de A = 2 estudiantes',
  (select count(*)::text from public.admin_listar_estudiantes('aaaaaaaa-0000-0000-0000-000000000001')), '2');
select pg_temp.debe_ser('lista de B = 1 estudiante',
  (select count(*)::text from public.admin_listar_estudiantes('bbbbbbbb-0000-0000-0000-000000000002')), '1');
select pg_temp.debe_ser('lista de A por curso de B = 0',
  (select count(*)::text from public.admin_listar_estudiantes('aaaaaaaa-0000-0000-0000-000000000001', 'cb000000-0000-0000-0000-00000000000b')), '0');
select pg_temp.debe_ser('no aparece "Ana B" en la lista de A',
  (select count(*)::text from public.admin_listar_estudiantes('aaaaaaaa-0000-0000-0000-000000000001') where nombre = 'Ana B'), '0');

-- Bloqueo tras 5 fallos
do $$
declare
  est uuid := (select id from public.estudiante where cedula_busqueda = 'busq-1');
  b timestamptz;
begin
  for i in 1..4 loop
    b := public.registrar_fallo_ingreso(est, '10.0.0.1');
    if b is not null then raise exception 'FALLO: bloqueó antes del quinto intento'; end if;
  end loop;
  b := public.registrar_fallo_ingreso(est, '10.0.0.1');
  if b is null or b < now() + interval '14 minutes' then raise exception 'FALLO: no bloqueó al quinto intento'; end if;
  raise notice 'OK  bloqueo de 15 minutos al quinto fallo';
end $$;

-- Sesión: crear, validar, una sola activa, desbloqueo al ingresar
do $$
declare
  mem uuid := (select m.id from public.membresia m where m.nombre = 'Ana A');
  cod uuid := (select c.id from public.codigo_acceso c where c.membresia_id = (select id from public.membresia where nombre = 'Ana A'));
  n int;
begin
  perform public.crear_sesion_estudiante(mem, 'aaaaaaaa-0000-0000-0000-000000000001', 'tok1', '1.1.1.1', 'test', cod);
  select count(*) into n from public.validar_sesion_estudiante('tok1');
  if n <> 1 then raise exception 'FALLO: sesión válida no validó'; end if;
  perform public.crear_sesion_estudiante(mem, 'aaaaaaaa-0000-0000-0000-000000000001', 'tok2', '1.1.1.1', 'test', cod);
  select count(*) into n from public.validar_sesion_estudiante('tok1');
  if n <> 0 then raise exception 'FALLO: la sesión anterior seguía activa'; end if;
  select count(*) into n from public.validar_sesion_estudiante('tok2');
  if n <> 1 then raise exception 'FALLO: la sesión nueva no valida'; end if;
  raise notice 'OK  una sola sesión activa por membresía';

  update public.sesion_estudiante set ultima_actividad = now() - interval '31 minutes' where token_hash = 'tok2';
  select count(*) into n from public.validar_sesion_estudiante('tok2');
  if n <> 0 then raise exception 'FALLO: sesión con 31 min de inactividad seguía válida'; end if;
  raise notice 'OK  la sesión expira a los 30 minutos sin actividad';

  select count(*) into n from public.validar_sesion_estudiante('no-existe');
  if n <> 0 then raise exception 'FALLO: token inexistente validó'; end if;
  raise notice 'OK  un token inexistente no valida';
end $$;

select pg_temp.debe_ser('el ingreso limpió el bloqueo',
  (select (bloqueado_hasta is null)::text from public.estudiante where cedula_busqueda = 'busq-1'), 'true');

-- Revocar / regenerar
do $$
declare
  mem uuid := (select id from public.membresia where nombre = 'Ana A');
  cod uuid := (select id from public.codigo_acceso where membresia_id = (select id from public.membresia where nombre = 'Ana A') and estado = 'activo');
  n int;
begin
  perform public.crear_sesion_estudiante(mem, 'aaaaaaaa-0000-0000-0000-000000000001', 'tok3', 'ip', 'ua', cod);
  perform public.revocar_codigo('aaaaaaaa-0000-0000-0000-000000000001', mem, 'd1000000-0000-0000-0000-000000000001');
  select count(*) into n from public.codigo_acceso where membresia_id = mem and estado = 'activo';
  if n <> 0 then raise exception 'FALLO: quedó un código activo tras revocar'; end if;
  select count(*) into n from public.validar_sesion_estudiante('tok3');
  if n <> 0 then raise exception 'FALLO: la sesión sobrevivió a la revocación'; end if;
  raise notice 'OK  revocar corta el código y las sesiones';

  perform public.regenerar_codigo('aaaaaaaa-0000-0000-0000-000000000001', mem, 'hashNUEVO', 'd1000000-0000-0000-0000-000000000001');
  select count(*) into n from public.codigo_acceso where membresia_id = mem and estado = 'activo' and hash = 'hashNUEVO';
  if n <> 1 then raise exception 'FALLO: no quedó el código nuevo activo'; end if;
  raise notice 'OK  regenerar deja un único código activo';

  begin
    perform public.regenerar_codigo('bbbbbbbb-0000-0000-0000-000000000002', mem, 'x', 'd1000000-0000-0000-0000-000000000001');
    raise exception 'FALLO: regeneró un código de A usando la universidad B';
  exception when others then
    if sqlerrm like 'FALLO%' then raise; end if;
    raise notice 'OK  no se puede operar una membresía de A con la universidad B (%)', sqlerrm;
  end;
end $$;

-- Auditoría registró lo importante
select pg_temp.debe_ser('auditoría tiene alta, código e ingreso',
  (select (count(*) filter (where accion = 'alta_estudiante') >= 3
       and count(*) filter (where accion = 'generar_codigo') >= 3
       and count(*) filter (where accion = 'ingreso_estudiante') >= 3
       and count(*) filter (where accion = 'revocar_codigo') = 1
       and count(*) filter (where accion = 'regenerar_codigo') = 1)::text
   from public.registro_auditoria), 'true');

-- Las funciones del servidor no son llamables desde el navegador
set local role authenticated;
do $$ begin
  begin
    perform public.admin_listar_estudiantes('aaaaaaaa-0000-0000-0000-000000000001');
    raise exception 'FALLO: authenticated pudo llamar admin_listar_estudiantes';
  exception when insufficient_privilege then
    raise notice 'OK  authenticated no puede llamar funciones del servidor';
  end;
end $$;
reset role;

do $$ begin raise notice 'TODAS LAS PRUEBAS DE FUNCIONES PASARON'; end $$;
rollback;
