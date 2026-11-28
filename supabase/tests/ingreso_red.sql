-- Pruebas del bloqueo de ingreso por estudiante + red (migración 0011).
-- Uso (después de 0001 a 0011): psql -v ON_ERROR_STOP=1 -f supabase/tests/ingreso_red.sql
begin;

create function pg_temp.chk(p_nombre text, p_ok boolean) returns void language plpgsql as $$
begin
  if p_ok is not true then raise exception 'FALLO: %', p_nombre; end if;
  raise notice 'OK  %', p_nombre;
end $$;

insert into public.universidad (id, nombre, sigla) values ('aaaaaaaa-0000-0000-0000-0000000000a1', 'U Red', 'UR');
insert into auth.users (id) values ('d1000000-0000-0000-0000-0000000000d1');
insert into public.docente (id, nombre, correo) values ('d1000000-0000-0000-0000-0000000000d1', 'Docente', 'd@x.com');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-0000000000ca', 'aaaaaaaa-0000-0000-0000-0000000000a1', 'Curso', 'RED', '2026-2');
select public.alta_membresia('aaaaaaaa-0000-0000-0000-0000000000a1', 'ca000000-0000-0000-0000-0000000000ca', 'Rita', 'c1', 'red-1', 'h1', 'd1000000-0000-0000-0000-0000000000d1');
select public.alta_membresia('aaaaaaaa-0000-0000-0000-0000000000a1', 'ca000000-0000-0000-0000-0000000000ca', 'Raul', 'c2', 'red-2', 'h2', 'd1000000-0000-0000-0000-0000000000d1');

do $$
declare
  e1 uuid := (select id from public.estudiante where cedula_busqueda = 'red-1');
  m1 uuid := (select id from public.membresia where nombre = 'Rita');
  e2 uuid := (select id from public.estudiante where cedula_busqueda = 'red-2');
  b timestamptz;
begin
  -- 4 fallos desde la red A: aún no bloquea
  for i in 1..4 loop b := public.registrar_fallo_ingreso(e1, '10.0.0.1'); end loop;
  perform pg_temp.chk('4 fallos en una red no bloquean', b is null and not public.ingreso_bloqueado(e1, '10.0.0.1'));
  -- 5.º fallo: bloquea solo esa red
  b := public.registrar_fallo_ingreso(e1, '10.0.0.1');
  perform pg_temp.chk('5.º fallo bloquea 15 min', b > now() + interval '14 minutes');
  perform pg_temp.chk('la red A queda bloqueada', public.ingreso_bloqueado(e1, '10.0.0.1'));
  perform pg_temp.chk('otra red NO queda bloqueada (el estudiante entra desde su casa)', not public.ingreso_bloqueado(e1, '10.0.0.2'));
  perform pg_temp.chk('otro estudiante en la red A NO queda bloqueado', not public.ingreso_bloqueado(e2, '10.0.0.1'));

  -- Los fallos de una red no suman con los de otra
  for i in 1..4 loop perform public.registrar_fallo_ingreso(e2, '10.0.0.1'); end loop;
  for i in 1..4 loop perform public.registrar_fallo_ingreso(e2, '10.0.0.2'); end loop;
  perform pg_temp.chk('4+4 fallos en dos redes distintas no bloquean', not public.ingreso_bloqueado(e2, '10.0.0.1') and not public.ingreso_bloqueado(e2, '10.0.0.2'));

  -- La lista del docente ve el bloqueo
  perform pg_temp.chk('el docente ve el bloqueo en la lista',
    (select bloqueado_hasta from public.admin_listar_estudiantes('aaaaaaaa-0000-0000-0000-0000000000a1') where nombre = 'Rita') > now());

  -- Pasados 15 minutos sin fallos, la cuenta de la red se reinicia
  update public.ingreso_fallo set ultimo_en = now() - interval '16 minutes', bloqueado_hasta = null where estudiante_id = e2;
  b := public.registrar_fallo_ingreso(e2, '10.0.0.1');
  perform pg_temp.chk('tras una pausa la cuenta empieza de nuevo', b is null and (select fallos from public.ingreso_fallo where estudiante_id = e2 and ip = '10.0.0.1') = 1);

  -- Ingreso correcto limpia solo esa red
  perform public.crear_sesion_estudiante(m1, 'aaaaaaaa-0000-0000-0000-0000000000a1', 'tokred', '10.0.0.1', 't', (select id from public.codigo_acceso where membresia_id = m1));
  perform pg_temp.chk('ingreso correcto limpia la red A', not public.ingreso_bloqueado(e1, '10.0.0.1')
    and not exists (select 1 from public.ingreso_fallo where estudiante_id = e1 and ip = '10.0.0.1'));

  -- Tope general: muchas redes distintas (IP cambiante o llamada directa)
  delete from public.ingreso_fallo where estudiante_id = e1;
  for i in 1..24 loop b := public.registrar_fallo_ingreso(e1, '20.0.0.' || i); end loop;
  perform pg_temp.chk('24 fallos en redes distintas aún no bloquean', not public.ingreso_bloqueado(e1, '30.0.0.1'));
  b := public.registrar_fallo_ingreso(e1, '20.0.1.1');
  perform pg_temp.chk('25 fallos en 15 min bloquean al estudiante en toda red', b is not null and public.ingreso_bloqueado(e1, '30.0.0.1'));

  -- El docente desbloquea en todas las redes
  perform public.registrar_fallo_ingreso(e1, '10.0.0.9');
  perform public.desbloquear_estudiante('aaaaaaaa-0000-0000-0000-0000000000a1', m1, 'd1000000-0000-0000-0000-0000000000d1');
  perform pg_temp.chk('desbloqueo del docente limpia todas las redes',
    not public.ingreso_bloqueado(e1, '30.0.0.1') and not exists (select 1 from public.ingreso_fallo where estudiante_id = e1));
end $$;

-- Permisos: solo service_role
do $$
declare f text;
begin
  foreach f in array array['registrar_fallo_ingreso(uuid,text)', 'ingreso_bloqueado(uuid,text)'] loop
    if has_function_privilege('anon', 'public.' || f, 'execute') or has_function_privilege('authenticated', 'public.' || f, 'execute') then
      raise exception 'FALLO: % es ejecutable por anon/authenticated', f;
    end if;
  end loop;
  if has_table_privilege('anon', 'public.ingreso_fallo', 'select') or has_table_privilege('authenticated', 'public.ingreso_fallo', 'select') then
    raise exception 'FALLO: ingreso_fallo es legible por anon/authenticated';
  end if;
  raise notice 'OK  permisos de las funciones y la tabla nuevas';
end $$;

rollback;
