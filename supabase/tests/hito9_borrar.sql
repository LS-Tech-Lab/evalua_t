-- Pruebas de borrar evaluaciones (migración 0014). Después de 0001 a 0014.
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
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'PEREZ GOMEZ ANA MARIA', 'cifrada-1', 'busq-1', 'h', 'd1000000-0000-0000-0000-000000000001') as alu \gset

-- Cuatro evaluaciones: borrador (1), publicada sin intentos (2), publicada con un intento (3), publicada con reporte sellado (4).
insert into public.evaluacion (id, universidad_id, curso_id, titulo, nota_maxima, abre_en, cierra_en) values
  ('e9000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Borrador', 20, null, null),
  ('e9000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Publicada sin intentos', 20, now() - interval '1 hour', now() + interval '2 hours'),
  ('e9000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Publicada con intento', 20, now() - interval '1 hour', now() + interval '2 hours'),
  ('e9000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Con sello', 20, now() - interval '1 hour', now() + interval '2 hours');
insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones)
select 'aaaaaaaa-0000-0000-0000-000000000001', e, 1, 'opcion_multiple', '¿Cierto?', 20, '[{"id":"a","texto":"Sí","correcta":true},{"id":"b","texto":"No","correcta":false}]'
  from unnest(array['e9000000-0000-0000-0000-000000000002','e9000000-0000-0000-0000-000000000003','e9000000-0000-0000-0000-000000000004']::uuid[]) e;
update public.evaluacion set estado = 'publicada' where id in ('e9000000-0000-0000-0000-000000000002','e9000000-0000-0000-0000-000000000003','e9000000-0000-0000-0000-000000000004');
select public.iniciar_intento(:'alu', 'aaaaaaaa-0000-0000-0000-000000000001', 'e9000000-0000-0000-0000-000000000003') as i3 \gset
select public.crear_sello_reporte('aaaaaaaa-0000-0000-0000-000000000001', 'e9000000-0000-0000-0000-000000000004', 'R-1A2B-3C4D-5E6F', repeat('c', 64), 1, null, 'd1000000-0000-0000-0000-000000000001');

select pg_temp.eq('borrador: se borra', $q$select public.borrar_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'e9000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001')$q$, 'borrada');
select pg_temp.eq('ya no existe', $q$select count(*)::text from public.evaluacion where id = 'e9000000-0000-0000-0000-000000000001'$q$, '0');
select pg_temp.eq('publicada sin intentos: se borra', $q$select public.borrar_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'e9000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000001')$q$, 'borrada');
select pg_temp.eq('sus preguntas también', $q$select count(*)::text from public.evaluacion_pregunta where evaluacion_id = 'e9000000-0000-0000-0000-000000000002'$q$, '0');
select pg_temp.eq('con intento: se archiva', $q$select public.borrar_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'e9000000-0000-0000-0000-000000000003', 'd1000000-0000-0000-0000-000000000001')$q$, 'archivada');
select pg_temp.eq('queda cerrada y marcada', $q$select estado || '/' || (borrada_en is not null)::text from public.evaluacion where id = 'e9000000-0000-0000-0000-000000000003'$q$, 'cerrada/true');
select pg_temp.eq('el intento sigue ahí', $q$select count(*)::text from public.intento_examen where evaluacion_id = 'e9000000-0000-0000-0000-000000000003'$q$, '1');
select pg_temp.debe_fallar('archivada no se borra otra vez', $q$select public.borrar_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'e9000000-0000-0000-0000-000000000003', 'd1000000-0000-0000-0000-000000000001')$q$, '%no_disponible%');
select pg_temp.debe_fallar('con reporte sellado: no', $q$select public.borrar_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'e9000000-0000-0000-0000-000000000004', 'd1000000-0000-0000-0000-000000000001')$q$, '%con_sello%');
select pg_temp.debe_fallar('otra universidad: no', $q$select public.borrar_evaluacion('bbbbbbbb-0000-0000-0000-000000000002', 'e9000000-0000-0000-0000-000000000004', 'd1000000-0000-0000-0000-000000000001')$q$, '%no_disponible%');
select pg_temp.eq('auditoría', $q$select count(*)::text from public.registro_auditoria where accion in ('borrar_evaluacion','archivar_evaluacion')$q$, '3');
select pg_temp.eq('el estudiante ya no la ve', format($q$select count(*)::text from public.listar_evaluaciones_estudiante(%L, 'aaaaaaaa-0000-0000-0000-000000000001') where evaluacion_id = 'e9000000-0000-0000-0000-000000000003'$q$, :'alu'), '0');
do $$ begin
  if has_function_privilege('anon', 'public.borrar_evaluacion(uuid,uuid,uuid)', 'execute') or has_function_privilege('authenticated', 'public.borrar_evaluacion(uuid,uuid,uuid)', 'execute') then
    raise exception 'FALLO: borrar_evaluacion ejecutable por anon o authenticated'; end if;
  raise notice 'OK  permisos';
end $$;
rollback;
