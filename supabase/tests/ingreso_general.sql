-- Pruebas del bloqueo GENERAL del estudiante con la excepción por red conocida (migración 0030).
-- Uso (después de 0001 a 0030): psql -v ON_ERROR_STOP=1 -f supabase/tests/ingreso_general.sql
begin;

create function pg_temp.chk(p_nombre text, p_ok boolean) returns void language plpgsql as $$
begin
  if p_ok is not true then raise exception 'FALLO: %', p_nombre; end if;
  raise notice 'OK  %', p_nombre;
end $$;

insert into public.universidad (id, nombre, sigla) values ('aaaaaaaa-0000-0000-0000-0000000000b1', 'U General', 'UG');
insert into auth.users (id) values ('d2000000-0000-0000-0000-0000000000d2');
insert into public.docente (id, nombre, correo) values ('d2000000-0000-0000-0000-0000000000d2', 'Docente', 'd2@x.com');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('cb000000-0000-0000-0000-0000000000cb', 'aaaaaaaa-0000-0000-0000-0000000000b1', 'Curso', 'GEN', '2026-2');
select public.alta_membresia('aaaaaaaa-0000-0000-0000-0000000000b1', 'cb000000-0000-0000-0000-0000000000cb', 'Gina', 'g1', 'gen-1', 'h1', 'd2000000-0000-0000-0000-0000000000d2');

do $$
declare
  e1 uuid := (select id from public.estudiante where cedula_busqueda = 'gen-1');
  m1 uuid := (select id from public.membresia where nombre = 'Gina');
  u  uuid := 'aaaaaaaa-0000-0000-0000-0000000000b1';
begin
  -- Gina ya entró bien desde 10.0.0.9 (hace 2 días) y desde 10.0.0.8 (hace 60 días).
  insert into public.sesion_estudiante (universidad_id, membresia_id, token_hash, creada_en, expira_en, ip)
  values (u, m1, 'tok-reciente', now() - interval '2 days', now() + interval '1 day', '10.0.0.9'),
         (u, m1, 'tok-viejo',    now() - interval '60 days', now() - interval '59 days', '10.0.0.8');

  -- 25 fallos repartidos en 5 redes ajenas (5 por red) activan el tope general.
  for r in 1..5 loop
    for i in 1..5 loop perform public.registrar_fallo_ingreso(e1, '10.1.0.' || r); end loop;
  end loop;

  perform pg_temp.chk('el estudiante quedó bloqueado en general', (select bloqueado_hasta > now() from public.estudiante where id = e1));
  perform pg_temp.chk('una red desconocida queda bloqueada', public.ingreso_bloqueado(e1, '10.9.9.9'));
  perform pg_temp.chk('la red donde ya entró (hace 2 días) NO queda bloqueada', not public.ingreso_bloqueado(e1, '10.0.0.9'));
  perform pg_temp.chk('una red usada hace 60 días sí queda bloqueada', public.ingreso_bloqueado(e1, '10.0.0.8'));
  perform pg_temp.chk('las redes que fallaron siguen bloqueadas por su propio bloqueo', public.ingreso_bloqueado(e1, '10.1.0.1'));

  -- Si además falla 5 veces desde la red conocida, esa red sí se bloquea (bloqueo por red).
  for i in 1..5 loop perform public.registrar_fallo_ingreso(e1, '10.0.0.9'); end loop;
  perform pg_temp.chk('5 fallos desde la red conocida la bloquean igual', public.ingreso_bloqueado(e1, '10.0.0.9'));

  -- El docente desbloquea en todas las redes.
  perform public.desbloquear_estudiante(u, m1, 'd2000000-0000-0000-0000-0000000000d2');
  perform pg_temp.chk('el docente desbloquea en todas las redes', not public.ingreso_bloqueado(e1, '10.9.9.9') and not public.ingreso_bloqueado(e1, '10.0.0.9'));
end $$;

rollback;
