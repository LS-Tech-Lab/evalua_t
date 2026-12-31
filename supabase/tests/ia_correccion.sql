-- Pruebas de la migración 0045: sugerencia de nota con IA.
-- Uso (después de las migraciones 0001 a 0045, desde la raíz del proyecto): psql -v ON_ERROR_STOP=1 -f supabase/tests/ia_correccion.sql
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

create temp table ids (k text primary key, v uuid);

-- ---------- datos base ----------
insert into public.universidad (id, nombre, sigla) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Universidad A', 'UA'), ('bbbbbbbb-0000-0000-0000-000000000002', 'Universidad B', 'UB');
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001'), ('d2000000-0000-0000-0000-000000000002');
insert into public.docente (id, nombre, correo) values ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com'), ('d2000000-0000-0000-0000-000000000002', 'Docente Dos', 'dos@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'), ('d2000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A', 'SEG', '2026-2');
insert into public.evaluacion (id, universidad_id, curso_id, tipo, titulo, plantilla) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'examen', 'Desarrollo', null);
insert into public.evaluacion_pregunta (id, universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', 1, 'ensayo', 'Compara', 6);
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Est 1', 'c', 'busq-1', 'h', 'd1000000-0000-0000-0000-000000000001');
update public.evaluacion set abre_en = now() - interval '1 hour', cierra_en = now() + interval '1 hour', estado = 'publicada' where id = 'eeeeeeee-0000-0000-0000-000000000001';
select public.iniciar_intento((select id from public.membresia where universidad_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'aaaaaaaa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001');
insert into public.respuesta (universidad_id, intento_id, evaluacion_pregunta_id, valor)
select universidad_id, id, 'f1000000-0000-0000-0000-000000000001', '{"texto": "Mi respuesta"}' from public.intento_examen
 where universidad_id = 'aaaaaaaa-0000-0000-0000-000000000001'
on conflict (intento_id, evaluacion_pregunta_id) do update set valor = excluded.valor;
update public.intento_examen set estado = 'enviado', enviado_en = now() where universidad_id = 'aaaaaaaa-0000-0000-0000-000000000001';

create function pg_temp.pedir(p_tope numeric default 5, p_max int default 100) returns jsonb language sql as $$
  select public.ia_iniciar_sugerencia('aaaaaaaa-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001',
    (select id from public.respuesta where universidad_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'simulado', 'simulado', p_tope, p_max) $$;

select pg_temp.debe_fallar('sin criterios', 'select pg_temp.pedir()', '%ia_sin_criterios%');
insert into public.criterio_correccion values ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Describe: 6 puntos');

create temp table pedido as select pg_temp.pedir() as d;
select pg_temp.eq('no viaja el nombre', 'select (d ? ''nombre'')::text from pedido', 'false');
select pg_temp.debe_fallar('doble clic', 'select pg_temp.pedir()', '%ia_en_curso%');
select public.ia_terminar_sugerencia('aaaaaaaa-0000-0000-0000-000000000001', (select (d ->> 'id')::uuid from pedido), '{"puntaje": 3}', null, 10, 10, 1.5);
select pg_temp.eq('sugerencia lista', 'select estado from public.ia_sugerencia', 'listo');
select pg_temp.eq('la nota no se toca', 'select coalesce(puntaje::text, ''sin nota'') from public.respuesta where universidad_id = ''aaaaaaaa-0000-0000-0000-000000000001''', 'sin nota');
select pg_temp.eq('gasto compartido', 'select public.ia_gasto_mes(''d1000000-0000-0000-0000-000000000001'')::text', '1.5000');
select pg_temp.debe_fallar('tope mensual', 'select pg_temp.pedir(1)', '%ia_tope_mensual%');
select pg_temp.debe_fallar('tope diario', 'select pg_temp.pedir(5, 1)', '%ia_limite_diario%');
select pg_temp.debe_fallar('docente de otra universidad',
  'select public.ia_iniciar_sugerencia(''bbbbbbbb-0000-0000-0000-000000000002'', ''d2000000-0000-0000-0000-000000000002'', (select id from public.respuesta limit 1), ''simulado'', ''simulado'', 5, 100)', '%datos_invalidos%');

-- clonar copia los criterios
select public.clonar_evaluacion('aaaaaaaa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001');
select pg_temp.eq('criterios clonados', 'select count(*)::text from public.criterio_correccion', '2');

-- permisos
select pg_temp.eq('funciones solo del servidor',
  'select bool_or(has_function_privilege(''authenticated'', oid, ''execute''))::text from pg_proc where proname in (''ia_iniciar_sugerencia'', ''ia_terminar_sugerencia'', ''ia_gasto_mes'', ''clonar_evaluacion'')', 'false');
select pg_temp.eq('anónimo sin acceso', 'select has_table_privilege(''anon'', ''public.criterio_correccion'', ''select'')::text', 'false');

-- el docente, con su sesión: ve y edita solo lo suyo
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2","role":"authenticated"}', true);
select pg_temp.eq('docente propio ve criterios', 'select count(*)::text from public.criterio_correccion', '2');
select pg_temp.ok('docente edita criterios', 'update public.criterio_correccion set texto = ''Nuevo: 6 puntos''');
select set_config('request.jwt.claims', '{"sub":"d2000000-0000-0000-0000-000000000002","aal":"aal2","role":"authenticated"}', true);
select pg_temp.eq('otra universidad no ve', 'select ((select count(*) from public.criterio_correccion) + (select count(*) from public.ia_sugerencia))::text', '0');
select pg_temp.debe_fallar('otra universidad no escribe', 'insert into public.criterio_correccion values (''f1000000-0000-0000-0000-000000000001'', ''aaaaaaaa-0000-0000-0000-000000000001'', ''x'')', '%row-level security%');
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal1","role":"authenticated"}', true);
select pg_temp.eq('sin segundo factor no ve', 'select count(*)::text from public.criterio_correccion', '0');
reset role;
rollback;
