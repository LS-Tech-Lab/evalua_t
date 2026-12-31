-- Sorteo sin repetir (0044): 6 estudiantes y 5 casos; los 5 primeros reciben casos distintos.
-- Uso: psql -v ON_ERROR_STOP=1 -f supabase/tests/sorteo_unico.sql
begin;

insert into public.universidad (id, nombre, sigla) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Universidad A', 'UA');
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001');
insert into public.docente (id, nombre, correo) values ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A', 'SEG', '2026-2');
insert into public.evaluacion (id, universidad_id, curso_id, tipo, titulo, plantilla) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'examen', 'Casos',
   '{"grupos": {"caso": {"toma": 1, "unico": true}}}');
insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, grupo)
select 'aaaaaaaa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', n, 'ensayo', 'Caso ' || n, 6, 'caso' from generate_series(1, 5) n;
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Est ' || n, 'c', 'busq-' || n, 'h', 'd1000000-0000-0000-0000-000000000001')
  from generate_series(1, 6) n;
update public.evaluacion set abre_en = now() - interval '1 hour', cierra_en = now() + interval '1 hour', estado = 'publicada'
 where id = 'eeeeeeee-0000-0000-0000-000000000001';

do $$
declare
  m uuid[]; i int; distintos int; maximo int; libre text; nuevo uuid; recibido text;
begin
  select array_agg(id order by id) into m from public.membresia where universidad_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  for i in 1..5 loop
    perform public.iniciar_intento(m[i], 'aaaaaaaa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001');
  end loop;
  select count(distinct variables -> 'preguntas' ->> 0) into distintos from public.intento_examen where evaluacion_id = 'eeeeeeee-0000-0000-0000-000000000001';
  if distintos <> 5 then raise exception 'FALLO: casos repetidos (% distintos de 5)', distintos; end if;
  raise notice 'OK  5 estudiantes, 5 casos distintos';

  perform public.iniciar_intento(m[6], 'aaaaaaaa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001');
  select max(c) into maximo from (select count(*) c from public.intento_examen where evaluacion_id = 'eeeeeeee-0000-0000-0000-000000000001' group by variables -> 'preguntas' ->> 0) t;
  if maximo <> 2 then raise exception 'FALLO: el sexto debía repetir un solo caso (máximo %)', maximo; end if;
  raise notice 'OK  con más estudiantes que casos, el reparto es parejo';

  -- Al anular un intento, su caso vuelve a quedar libre (los demás tienen 1 o 2 usos).
  select variables -> 'preguntas' ->> 0 into libre from public.intento_examen i1
   where evaluacion_id = 'eeeeeeee-0000-0000-0000-000000000001'
     and (select count(*) from public.intento_examen i2 where i2.evaluacion_id = i1.evaluacion_id and i2.variables -> 'preguntas' = i1.variables -> 'preguntas') = 1
   limit 1;
  update public.intento_examen set estado = 'anulado'
   where evaluacion_id = 'eeeeeeee-0000-0000-0000-000000000001' and variables -> 'preguntas' ->> 0 = libre returning membresia_id into nuevo;
  recibido := public.generar_variantes('eeeeeeee-0000-0000-0000-000000000001', 123) -> 'preguntas' ->> 0;
  if recibido <> libre then raise exception 'FALLO: el caso anulado no quedó libre'; end if;
  raise notice 'OK  el caso de un intento anulado se vuelve a repartir';
end $$;

rollback;
