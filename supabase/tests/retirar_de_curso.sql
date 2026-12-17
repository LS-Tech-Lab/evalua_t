-- Pruebas de retirar_de_curso (migración 0033). Después de 0001 a 0033.
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/tests/retirar_de_curso.sql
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
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001'), ('d2000000-0000-0000-0000-000000000002');
insert into public.docente (id, nombre, correo) values
  ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com'), ('d2000000-0000-0000-0000-000000000002', 'Docente Dos', 'dos@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('d2000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A1', 'GER', '2026-2'),
  ('ca000000-0000-0000-0000-00000000000c', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A2', 'SEG', '2026-2'),
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Curso B',  'GER', '2026-2');
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'ANA', 'c1', 'b1', 'h1', 'd1000000-0000-0000-0000-000000000001') as ana \gset
select public.matricular_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000c', :'ana', 'd1000000-0000-0000-0000-000000000001');
select pg_temp.eq('matriculada en 2 unidades', format($q$select count(*)::text from public.matricula where membresia_id = %L and estado = 'activa'$q$, :'ana'), '2');

-- 1. Otra universidad / docente ajeno no pueden (la función exige que la matrícula sea de la universidad dada).
select pg_temp.debe_fallar('otra universidad',
  format($q$select public.retirar_de_curso('bbbbbbbb-0000-0000-0000-000000000002', 'ca000000-0000-0000-0000-00000000000a', %L, 'd2000000-0000-0000-0000-000000000002')$q$, :'ana'), '%no_disponible%');
select pg_temp.eq('sigue activa en 2', format($q$select count(*)::text from public.matricula where membresia_id = %L and estado = 'activa'$q$, :'ana'), '2');

-- 2. Camino normal: solo cambia la matrícula de ESA unidad; la persona y la otra unidad quedan.
select public.retirar_de_curso('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', :'ana', 'd1000000-0000-0000-0000-000000000001');
select pg_temp.eq('retirada de la unidad 1', format($q$select estado from public.matricula where membresia_id = %L and curso_id = 'ca000000-0000-0000-0000-00000000000a'$q$, :'ana'), 'retirada');
select pg_temp.eq('activa en la unidad 2', format($q$select estado from public.matricula where membresia_id = %L and curso_id = 'ca000000-0000-0000-0000-00000000000c'$q$, :'ana'), 'activa');
select pg_temp.eq('la membresía sigue', format($q$select count(*)::text from public.membresia where id = %L$q$, :'ana'), '1');
select pg_temp.eq('la persona sigue', $q$select count(*)::text from public.estudiante$q$, '1');
select pg_temp.eq('su código sigue', format($q$select count(*)::text from public.codigo_acceso where membresia_id = %L$q$, :'ana'), '1');
select pg_temp.eq('ya no sale en la lista de la unidad 1', $q$select count(*)::text from public.admin_listar_estudiantes('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a')$q$, '0');
select pg_temp.eq('sí sale en la unidad 2', $q$select count(*)::text from public.admin_listar_estudiantes('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000c')$q$, '1');
select pg_temp.eq('auditoría', $q$select count(*)::text from public.registro_auditoria where accion = 'retirar_matricula'$q$, '1');

-- 3. No se retira dos veces.
select pg_temp.debe_fallar('ya retirada',
  format($q$select public.retirar_de_curso('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', %L, 'd1000000-0000-0000-0000-000000000001')$q$, :'ana'), '%no_disponible%');

-- 4. Reversible: al matricularla de nuevo vuelve a estar activa.
select public.matricular_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', :'ana', 'd1000000-0000-0000-0000-000000000001');
select pg_temp.eq('vuelve a estar activa', format($q$select estado from public.matricula where membresia_id = %L and curso_id = 'ca000000-0000-0000-0000-00000000000a'$q$, :'ana'), 'activa');

-- 5. Permisos: solo service_role
select pg_temp.eq('anon no puede', $q$select has_function_privilege('anon', 'public.retirar_de_curso(uuid,uuid,uuid,uuid)', 'execute')::text$q$, 'false');
select pg_temp.eq('authenticated no puede', $q$select has_function_privilege('authenticated', 'public.retirar_de_curso(uuid,uuid,uuid,uuid)', 'execute')::text$q$, 'false');
select pg_temp.eq('service_role sí', $q$select has_function_privilege('service_role', 'public.retirar_de_curso(uuid,uuid,uuid,uuid)', 'execute')::text$q$, 'true');
rollback;
