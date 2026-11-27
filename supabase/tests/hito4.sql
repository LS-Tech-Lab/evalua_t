-- Pruebas del hito 4: plantillas calculadas (variables por estudiante, grupos, fórmulas, notas).
-- Uso (después de las migraciones 0001 a 0006, desde la raíz del proyecto): psql -v ON_ERROR_STOP=1 -f supabase/tests/hito4.sql
\set doc `cat plantillas/eval3.json`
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

-- ---------- datos base ----------
insert into public.universidad (id, nombre, sigla) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Universidad A', 'UA'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Universidad B', 'UB');
insert into auth.users (id) values ('d1000000-0000-0000-0000-000000000001');
insert into public.docente (id, nombre, correo) values ('d1000000-0000-0000-0000-000000000001', 'Docente Uno', 'uno@x.com');
insert into public.docente_universidad (docente_id, universidad_id) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('d1000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
insert into public.curso (id, universidad_id, nombre, codigo, periodo) values
  ('ca000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Curso A', 'GER', '2026-2'),
  ('cb000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Curso B', 'GER', '2026-2');
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Ana A', 'cifrada-ana', 'busq-ana', 'h', 'd1000000-0000-0000-0000-000000000001') as ana \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Beto A', 'cifrada-beto', 'busq-beto', 'h', 'd1000000-0000-0000-0000-000000000001') as beto \gset
select public.alta_membresia('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Carla A', 'cifrada-carla', 'busq-carla', 'h', 'd1000000-0000-0000-0000-000000000001') as carla \gset
select public.alta_membresia('bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000b', 'Ana B', 'cifrada-ana', 'busq-ana', 'h', 'd1000000-0000-0000-0000-000000000001') as ana_b \gset

-- =====================================================================
-- 1. Importar la plantilla como lo hace el docente (con RLS)
-- =====================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);

insert into public.evaluacion (id, universidad_id, curso_id, titulo, instrucciones, nota_maxima, intentos, aleatorio_opciones, abre_en, cierra_en, tiempo_limite_min, plantilla)
select 'e4000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a',
       d ->> 'titulo', d ->> 'instrucciones', (d ->> 'nota_maxima')::numeric, (d ->> 'intentos')::int, (d ->> 'aleatorio_opciones')::boolean,
       now() - interval '1 hour', now() + interval '2 hours', 40, d -> 'plantilla'
  from (select :'doc'::jsonb as d) x;
insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones, calculo, clave, grupo)
select 'aaaaaaaa-0000-0000-0000-000000000001', 'e4000000-0000-0000-0000-000000000001', p.n, p.v ->> 'tipo', p.v ->> 'enunciado',
       (p.v ->> 'puntaje')::numeric, coalesce(p.v -> 'opciones', '[]'::jsonb), p.v -> 'calculo', p.v ->> 'clave', p.v ->> 'grupo'
  from jsonb_array_elements(:'doc'::jsonb -> 'preguntas') with ordinality p(v, n);

select pg_temp.eq('se importaron las 35 preguntas', $q$select count(*)::text from public.evaluacion_pregunta where evaluacion_id = 'e4000000-0000-0000-0000-000000000001'$q$, '35');

-- Validaciones de la plantilla y de las fórmulas
select pg_temp.debe_fallar('variable con rango al revés',
  $q$update public.evaluacion set plantilla = jsonb_set(plantilla, '{variables,n_srv}', '{"entre":[9,3]}') where id = 'e4000000-0000-0000-0000-000000000001'$q$, '%de menor a mayor%');
select pg_temp.debe_fallar('variable sin forma válida',
  $q$update public.evaluacion set plantilla = jsonb_set(plantilla, '{variables,n_srv}', '"cinco"') where id = 'e4000000-0000-0000-0000-000000000001'$q$, '%debe ser%');
select pg_temp.debe_fallar('nombre de variable inválido',
  $q$update public.evaluacion set plantilla = jsonb_set(plantilla, '{variables,Mal Nombre}', '{"entre":[1,2]}') where id = 'e4000000-0000-0000-0000-000000000001'$q$, '%Nombre de variable%');
select pg_temp.debe_fallar('grupo sin cantidad',
  $q$update public.evaluacion set plantilla = jsonb_set(plantilla, '{grupos,vf}', '{"toma":0}') where id = 'e4000000-0000-0000-0000-000000000001'$q$, '%toma%');
select pg_temp.debe_fallar('pregunta numérica sin fórmula',
  $q$insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje) values ('aaaaaaaa-0000-0000-0000-000000000001', 'e4000000-0000-0000-0000-000000000001', 99, 'numerica', 'x', 1)$q$, '%fórmula%');
select pg_temp.debe_fallar('fórmula con variable inexistente',
  $q$insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, calculo) values ('aaaaaaaa-0000-0000-0000-000000000001', 'e4000000-0000-0000-0000-000000000001', 99, 'numerica', 'x', 1, '{"expr":["+","zzz",1]}')$q$, '%no está definida%');
select pg_temp.debe_fallar('fórmula con operación desconocida',
  $q$insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, calculo) values ('aaaaaaaa-0000-0000-0000-000000000001', 'e4000000-0000-0000-0000-000000000001', 99, 'numerica', 'x', 1, '{"expr":["sql","drop"]}')$q$, '%Fórmula inválida%');
select pg_temp.debe_fallar('opciones calculadas sin valor',
  $q$insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, opciones, calculo) values ('aaaaaaaa-0000-0000-0000-000000000001', 'e4000000-0000-0000-0000-000000000001', 99, 'calculada_opcion', 'x', 1, '[{"id":"a","texto":"A"},{"id":"b","texto":"B"}]', '{"expr":1}')$q$, '%valor numérico%');
select pg_temp.debe_fallar('plantilla en un taller',
  $q$insert into public.evaluacion (universidad_id, curso_id, titulo, tipo, plantilla) values ('aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'T', 'taller', '{}')$q$, '%Solo los exámenes%');
select pg_temp.debe_fallar('pregunta calculada en un examen sin plantilla',
  $q$insert into public.evaluacion (id, universidad_id, curso_id, titulo) values ('e4000000-0000-0000-0000-0000000000ff', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a', 'Normal');
     insert into public.evaluacion_pregunta (universidad_id, evaluacion_id, orden, tipo, enunciado, puntaje, calculo) values ('aaaaaaaa-0000-0000-0000-000000000001', 'e4000000-0000-0000-0000-0000000000ff', 1, 'numerica', 'x', 1, '{"expr":["+","n_srv",1]}')$q$, '%no está definida%');

update public.evaluacion set estado = 'publicada' where id = 'e4000000-0000-0000-0000-000000000001';
select pg_temp.debe_fallar('cambiar la plantilla ya publicada',
  $q$update public.evaluacion set plantilla = jsonb_set(plantilla, '{variables,n_srv}', '{"entre":[1,2]}') where id = 'e4000000-0000-0000-0000-000000000001'$q$, '%borrador%');
reset role;

-- =====================================================================
-- 2. Variantes: rangos, reparto y que 3 + 5 preguntas sean las elegidas
-- =====================================================================
select pg_temp.eq('en 300 semillas las variables respetan sus rangos',
  $q$select (bool_and((v -> 'vars' ->> 'n_srv')::int between 6 and 12 and (v -> 'vars' ->> 'n_sw')::int between 1 and 3
        and (v -> 'vars' ->> 'disp')::numeric in (99.5, 99.6, 99.7, 99.9, 99.95, 99.99)))::text
     from (select public.generar_variantes('e4000000-0000-0000-0000-000000000001', s) v from generate_series(1, 300) s) t$q$, 'true');
select pg_temp.eq('se alcanzan los 7 valores de n_srv y los 6 de disp',
  $q$select (count(distinct v -> 'vars' ->> 'n_srv') = 7 and count(distinct v -> 'vars' ->> 'disp') = 6)::text
     from (select public.generar_variantes('e4000000-0000-0000-0000-000000000001', s) v from generate_series(1, 300) s) t$q$, 'true');
select pg_temp.eq('cada variante lleva 22 preguntas (6 V/F + 5 selección + 11 con números)',
  $q$select (min(jsonb_array_length(v -> 'preguntas')) = 22 and max(jsonb_array_length(v -> 'preguntas')) = 22)::text
     from (select public.generar_variantes('e4000000-0000-0000-0000-000000000001', s) v from generate_series(1, 100) s) t$q$, 'true');
select pg_temp.eq('los grupos dan 6 V/F y 5 de selección',
  $q$select (count(*) filter (where ep.clave like 'vf\_%') = 6 and count(*) filter (where ep.clave like 'mc\_%') = 5)::text
     from public.evaluacion_pregunta ep
     where ep.id in (select (x #>> '{}')::uuid from jsonb_array_elements(public.generar_variantes('e4000000-0000-0000-0000-000000000001', 77) -> 'preguntas') x)$q$, 'true');
select pg_temp.eq('la misma semilla da siempre lo mismo',
  $q$select (public.generar_variantes('e4000000-0000-0000-0000-000000000001', 5) = public.generar_variantes('e4000000-0000-0000-0000-000000000001', 5))::text$q$, 'true');
select pg_temp.eq('semillas distintas dan preguntas distintas',
  $q$select (count(distinct v -> 'preguntas') > 50)::text
     from (select public.generar_variantes('e4000000-0000-0000-0000-000000000001', s) v from generate_series(1, 100) s) t$q$, 'true');

-- =====================================================================
-- 3. Ana rinde y contesta todo bien (la respuesta se calcula aquí a mano, sin usar el evaluador)
-- =====================================================================
select public.iniciar_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'e4000000-0000-0000-0000-000000000001') as i_ana \gset
select pg_temp.eq('iniciar de nuevo retoma el mismo intento y no cambia las variables',
  format($q$select (public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e4000000-0000-0000-0000-000000000001') = %L)::text$q$, :'ana', :'i_ana'), 'true');
select pg_temp.eq('el intento guardó variables y 22 preguntas',
  format($q$select (variables ? 'vars' and jsonb_array_length(variables -> 'preguntas') = 22)::text from public.intento_examen where id = %L$q$, :'i_ana'), 'true');

create temp table dd as select public.datos_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'i_ana') as d;
select pg_temp.eq('el estudiante recibe 22 preguntas', $q$select jsonb_array_length((select d from dd) -> 'preguntas')::text$q$, '22');
select pg_temp.eq('los {marcadores} salen reemplazados en caso y preguntas',
  $q$select ((select d from dd) ->> 'caso' !~ '[{}]' and ((select d from dd) -> 'preguntas')::text !~ '\{n_srv\}|\{n_sw\}|\{disp\}')::text$q$, 'true');
select pg_temp.eq('el caso nombra los servidores que le tocaron',
  format($q$select ((select d from dd) ->> 'caso' like %L)::text$q$, 'Centro de cómputo de una clínica: ' || (select variables -> 'vars' ->> 'n_srv' from public.intento_examen where id = :'i_ana') || ' servidores%'), 'true');
select pg_temp.eq('no se filtra ninguna respuesta correcta, fórmula ni valor',
  $q$select ((select d from dd)::text !~ '"correcta"|"calculo"|"expr"|"valor"|umbral|indice')::text$q$, 'true');

-- Respuestas perfectas: oráculo independiente
create temp table ans_ana as
with v as (select (variables -> 'vars' ->> 'n_srv')::int as ns, (variables -> 'vars' ->> 'n_sw')::int as nw, (variables -> 'vars' ->> 'disp')::numeric as d
             from public.intento_examen where id = :'i_ana'),
     nivel as (select case when d <= 99.671 then 1 when d <= 99.741 then 2 when d <= 99.982 then 3 else 4 end as n from v)
select ep.id as pid, ep.clave, ep.tipo,
  case
    when ep.tipo in ('verdadero_falso', 'opcion_multiple') then jsonb_build_object('opcion', (select o ->> 'id' from jsonb_array_elements(ep.opciones) o where (o ->> 'correcta')::boolean))
    when ep.clave = 'u1' then jsonb_build_object('texto', (2 * ns)::text)
    when ep.clave = 'u2' then jsonb_build_object('texto', (2 * ns + nw + 3)::text)
    when ep.clave = 'u3' then jsonb_build_object('texto', (42 - (2 * ns + nw + 3))::text)
    when ep.clave = 'sw' then jsonb_build_object('texto', nw::text)
    when ep.clave in ('rt', 'fw', 'pp') then jsonb_build_object('texto', '1')
    when ep.clave = 'nv' then jsonb_build_object('opcion', (select n::text from nivel))
    when ep.clave = 'nv_disp' then jsonb_build_object('opcion', 'd' || ((select n from nivel) - 1))
    when ep.clave = 'nv_prev' then jsonb_build_object('opcion', case when (select n from nivel) = 1 then 'pn' else 'p' || ((select n from nivel) - 2) end)
    when ep.clave = 'nv_h' then jsonb_build_object('opcion', 'h' || ((select n from nivel) - 1))
  end as valor
from public.evaluacion_pregunta ep, v
where ep.id in (select public.preguntas_intento(:'i_ana'));
select pg_temp.eq('el oráculo respondió las 22 preguntas', $q$select count(valor)::text from ans_ana$q$, '22');

-- Una pregunta que NO le tocó no se puede responder
select pg_temp.debe_fallar('responder una pregunta que no le tocó',
  format($q$select public.guardar_respuestas(%L, 'aaaaaaaa-0000-0000-0000-000000000001', %L, jsonb_build_array(jsonb_build_object('pregunta', %L, 'valor', '{"opcion":"v"}'::jsonb)))$q$,
    :'ana', :'i_ana', (select id from public.evaluacion_pregunta where evaluacion_id = 'e4000000-0000-0000-0000-000000000001' and clave like 'vf\_%' and id not in (select public.preguntas_intento(:'i_ana')) limit 1)),
  '%datos_invalidos%');

select public.enviar_intento(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', :'i_ana',
  (select jsonb_agg(jsonb_build_object('pregunta', pid, 'valor', valor)) from ans_ana));
select pg_temp.eq('Ana, todo bien: 20 de 20 y 0 pendientes',
  format($q$select nota::text || '/' || puntos_posibles::text || '/' || pendientes::text from public.intento_examen where id = %L$q$, :'i_ana'), '20.00/20.00/0');

-- =====================================================================
-- 4. Beto: se equivoca en el nivel, pero sus respuestas encadenadas son coherentes con su elección
-- =====================================================================
select public.iniciar_intento(:'beto', 'aaaaaaaa-0000-0000-0000-000000000001', 'e4000000-0000-0000-0000-000000000001') as i_beto \gset
create temp table ans_beto as
with v as (select (variables -> 'vars' ->> 'n_srv')::int as ns, (variables -> 'vars' ->> 'n_sw')::int as nw, (variables -> 'vars' ->> 'disp')::numeric as d
             from public.intento_examen where id = :'i_beto'),
     nivel as (select case when d <= 99.671 then 1 when d <= 99.741 then 2 when d <= 99.982 then 3 else 4 end as n from v),
     elegido as (select case when (select n from nivel) = 4 then 3 else 4 end as e)   -- siempre distinto del correcto
select ep.id as pid, ep.clave,
  case
    when ep.tipo in ('verdadero_falso', 'opcion_multiple') then null          -- sin responder
    when ep.clave = 'u1' then jsonb_build_object('texto', (2 * ns)::text)
    when ep.clave = 'u2' then jsonb_build_object('texto', (2 * ns + nw + 3)::text)
    when ep.clave = 'u3' then jsonb_build_object('texto', replace((42 - (2 * ns + nw + 3))::text || '.0', '.', ','))   -- 31,0 con coma
    when ep.clave = 'nv' then jsonb_build_object('opcion', (select e::text from elegido))
    when ep.clave = 'nv_disp' then jsonb_build_object('opcion', 'd' || ((select e from elegido) - 1))
    when ep.clave = 'nv_prev' then jsonb_build_object('opcion', case when (select e from elegido) = 1 then 'pn' else 'p' || ((select e from elegido) - 2) end)
    when ep.clave = 'nv_h' then jsonb_build_object('opcion', 'h' || ((select e from elegido) - 1))
    when ep.clave = 'sw' then jsonb_build_object('texto', (nw + 1)::text)       -- mal
    when ep.clave = 'rt' then jsonb_build_object('texto', '1abc')               -- texto no numérico
    when ep.clave = 'fw' then jsonb_build_object('texto', '')                   -- en blanco
  end as valor
from public.evaluacion_pregunta ep, v
where ep.id in (select public.preguntas_intento(:'i_beto'));
select public.enviar_intento(:'beto', 'aaaaaaaa-0000-0000-0000-000000000001', :'i_beto',
  (select jsonb_agg(jsonb_build_object('pregunta', pid, 'valor', valor)) from ans_beto where valor is not null));
-- Puntos: u1 1 + u2 1.5 + u3 1.5 (coma) + nv 0 + nv_disp 1 + nv_prev 1 + nv_h 1 = 7 de 20
select pg_temp.eq('Beto: 7 puntos (nivel mal, pero lo encadenado coherente vale; coma decimal aceptada)',
  format($q$select puntos_obtenidos::text from public.intento_examen where id = %L$q$, :'i_beto'), '7.00');
select pg_temp.eq('Beto: nota sobre 20 = 7',
  format($q$select nota::text from public.intento_examen where id = %L$q$, :'i_beto'), '7.00');
select pg_temp.eq('lo no respondido o no numérico vale cero',
  format($q$select (count(*) filter (where es_correcta) )::text from public.respuesta r join public.evaluacion_pregunta ep on ep.id = r.evaluacion_pregunta_id
            where r.intento_id = %L and ep.clave in ('rt', 'fw', 'sw', 'nv')$q$, :'i_beto'), '0');

-- =====================================================================
-- 5. Notas, detalle y aislamiento
-- =====================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
update public.evaluacion set cierra_en = now() - interval '1 minute', mostrar_detalle = true where id = 'e4000000-0000-0000-0000-000000000001';
select public.publicar_notas('e4000000-0000-0000-0000-000000000001', true);
reset role;

create temp table dt as select public.detalle_resultado(:'ana', 'aaaaaaaa-0000-0000-0000-000000000001', 'e4000000-0000-0000-0000-000000000001') as d;
select pg_temp.eq('el detalle de Ana trae 22 preguntas con los números ya puestos',
  $q$select (jsonb_array_length((select d from dt) -> 'preguntas') = 22 and ((select d from dt))::text !~ '[{][a-z_]+[}]')::text$q$, 'true');
select pg_temp.eq('el detalle no muestra fórmulas ni respuestas correctas',
  $q$select ((select d from dt)::text !~ '"correcta"|"calculo"|"expr"|umbral')::text$q$, 'true');
select pg_temp.debe_fallar('Carla no presentó: sin detalle',
  format($q$select public.detalle_resultado(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e4000000-0000-0000-0000-000000000001')$q$, :'carla'), '%no_disponible%');
select pg_temp.debe_fallar('Ana B (otra universidad) no puede iniciar este examen',
  format($q$select public.iniciar_intento(%L, 'bbbbbbbb-0000-0000-0000-000000000002', 'e4000000-0000-0000-0000-000000000001')$q$, :'ana_b'), '%no_disponible%');
select pg_temp.debe_fallar('Ana B no puede iniciarlo diciendo que es de la universidad A',
  format($q$select public.iniciar_intento(%L, 'aaaaaaaa-0000-0000-0000-000000000001', 'e4000000-0000-0000-0000-000000000001')$q$, :'ana_b'), '%no_disponible%');

-- Permisos: las auxiliares no se llaman desde fuera
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.debe_fallar('el docente no llama es_correcta_calculada', $q$select public.es_correcta_calculada(gen_random_uuid(), gen_random_uuid(), '{}')$q$, '%permission denied%');
select pg_temp.debe_fallar('el docente no llama generar_variantes', $q$select public.generar_variantes('e4000000-0000-0000-0000-000000000001', 1)$q$, '%permission denied%');
reset role;
set local role anon;
select pg_temp.debe_fallar('anon no llama eval_expr', $q$select public.eval_expr('1', '{}', '{}')$q$, '%permission denied%');
reset role;

-- Un examen normal (sin plantilla) sigue igual: variables nulas y todas sus preguntas
select pg_temp.eq('un examen sin plantilla no genera variables',
  $q$select count(*)::text from public.intento_examen i join public.evaluacion e on e.id = i.evaluacion_id where e.plantilla is null and i.variables is not null$q$, '0');

do $$ begin raise notice 'TODAS LAS PRUEBAS DEL HITO 4 PASARON'; end $$;
rollback;
