-- Pruebas del edición de cursos y nombres de estudiantes (migración 0016). Después de 0001 a 0016.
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
insert into public.docente_universidad (docente_id, universidad_id) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('d1000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A', 'GER', '2026-2');
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'PEREZ GOMEZ ANA MARIA', 'cifrada-1', 'busq-1', 'hash-1', 'd1000000-0000-0000-0000-000000000001') as mem \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'LOPEZ RUIZ JUAN', 'cifrada-2', 'busq-2', 'hash-2', 'd1000000-0000-0000-0000-000000000001') as mem2 \gset
-- La misma persona en la otra universidad (otra membresía)
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Curso B', 'GER', '2026-2');
select public.alta_membresia('bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'PEREZ GOMEZ ANA MARIA', 'cifrada-1', 'busq-1', 'hash-3', 'd1000000-0000-0000-0000-000000000001') as memb \gset

-- 1. Renombrar estudiante
select public.renombrar_membresia('aaaaaaaa-0000-0000-0000-000000000001', :'mem', '  PÉREZ   GÓMEZ ANA   MARÍA ', 'd1000000-0000-0000-0000-000000000001');
select pg_temp.eq('el nombre queda limpio (sin espacios de más)', format($q$select nombre from public.membresia where id = %L$q$, :'mem'), 'PÉREZ GÓMEZ ANA MARÍA');
select pg_temp.eq('queda una fila de auditoría con el antes y el después',
  format($q$select (detalle ->> 'antes') || ' > ' || (detalle ->> 'despues') from public.registro_auditoria where accion = 'renombrar_estudiante' and entidad_id = %L$q$, :'mem'),
  'PEREZ GOMEZ ANA MARIA > PÉREZ GÓMEZ ANA MARÍA');
select pg_temp.eq('la auditoría guarda quién lo hizo', format($q$select actor_id::text from public.registro_auditoria where accion = 'renombrar_estudiante' and entidad_id = %L$q$, :'mem'), 'd1000000-0000-0000-0000-000000000001');

-- 2. Sin cambios no audita
select public.renombrar_membresia('aaaaaaaa-0000-0000-0000-000000000001', :'mem', 'PÉREZ GÓMEZ ANA MARÍA', 'd1000000-0000-0000-0000-000000000001');
select pg_temp.eq('repetir el mismo nombre no genera otra fila', $q$select count(*)::text from public.registro_auditoria where accion = 'renombrar_estudiante'$q$, '1');

-- 3. Validaciones y aislamiento
select pg_temp.debe_fallar('nombre de una letra', format($q$select public.renombrar_membresia('aaaaaaaa-0000-0000-0000-000000000001', %L, 'X', null)$q$, :'mem'), '%nombre_invalido%');
select pg_temp.debe_fallar('nombre vacío', format($q$select public.renombrar_membresia('aaaaaaaa-0000-0000-0000-000000000001', %L, '   ', null)$q$, :'mem'), '%nombre_invalido%');
select pg_temp.debe_fallar('nombre de 161 caracteres', format($q$select public.renombrar_membresia('aaaaaaaa-0000-0000-0000-000000000001', %L, repeat('A', 161), null)$q$, :'mem'), '%nombre_invalido%');
select pg_temp.debe_fallar('estudiante de otra universidad', format($q$select public.renombrar_membresia('bbbbbbbb-0000-0000-0000-000000000002', %L, 'OTRO NOMBRE', null)$q$, :'mem'), '%membresia_invalida%');
select pg_temp.eq('el nombre del estudiante no cambió por el intento cruzado', format($q$select nombre from public.membresia where id = %L$q$, :'mem'), 'PÉREZ GÓMEZ ANA MARÍA');
select pg_temp.eq('el otro estudiante del curso no se tocó', format($q$select nombre from public.membresia where id = %L$q$, :'mem2'), 'LOPEZ RUIZ JUAN');
select pg_temp.eq('la misma persona en la otra universidad conserva su nombre', format($q$select nombre from public.membresia where id = %L$q$, :'memb'), 'PEREZ GOMEZ ANA MARIA');

-- 4. Permisos: solo service_role
select pg_temp.eq('authenticated no puede ejecutar renombrar_membresia', $q$select has_function_privilege('authenticated', 'public.renombrar_membresia(uuid,uuid,text,uuid)', 'execute')::text$q$, 'false');
select pg_temp.eq('anon no puede ejecutar renombrar_membresia', $q$select has_function_privilege('anon', 'public.renombrar_membresia(uuid,uuid,text,uuid)', 'execute')::text$q$, 'false');
select pg_temp.eq('service_role sí puede', $q$select has_function_privilege('service_role', 'public.renombrar_membresia(uuid,uuid,text,uuid)', 'execute')::text$q$, 'true');

-- 5. Cursos: la auditoría guarda el antes y el después
update public.curso set nombre = 'Gerencia de Cómputo', codigo = 'GEC' where id = 'ca000000-0000-0000-0000-00000000000a';
select pg_temp.eq('auditoría del curso: nombre anterior', $q$select detalle -> 'antes' ->> 'nombre' from public.registro_auditoria where accion = 'update_curso'$q$, 'Curso A');
select pg_temp.eq('auditoría del curso: código nuevo', $q$select detalle -> 'despues' ->> 'codigo' from public.registro_auditoria where accion = 'update_curso'$q$, 'GEC');
select pg_temp.eq('auditoría del curso: código anterior', $q$select detalle -> 'antes' ->> 'codigo' from public.registro_auditoria where accion = 'update_curso'$q$, 'GER');

-- 6. Cursos: reglas
select pg_temp.debe_fallar('un curso no cambia de universidad', $q$update public.curso set universidad_id = 'bbbbbbbb-0000-0000-0000-000000000002' where id = 'ca000000-0000-0000-0000-00000000000a'$q$, '%universidad_fija%');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values ('ca000000-0000-0000-0000-00000000000c', 'aaaaaaaa-0000-0000-0000-000000000001', 'Otro curso', 'OTR', '2026-2');
select pg_temp.debe_fallar('código repetido en la misma universidad y período', $q$update public.curso set codigo = 'GEC' where id = 'ca000000-0000-0000-0000-00000000000c'$q$, '%duplicate key%');
select pg_temp.eq('el mismo código sí sirve en otro período', $q$with u as (update public.curso set codigo = 'GEC', periodo = '2027-1' where id = 'ca000000-0000-0000-0000-00000000000c' returning 1) select count(*)::text from u$q$, '1');
select pg_temp.eq('el mismo código sí sirve en la otra universidad', $q$with u as (update public.curso set codigo = 'GEC' where id = 'cb000000-0000-0000-0000-00000000000b' returning 1) select count(*)::text from u$q$, '1');

do $$ begin raise notice 'TODAS LAS PRUEBAS DE EDICIÓN PASARON'; end $$;
rollback;
