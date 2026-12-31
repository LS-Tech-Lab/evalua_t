-- 0044 · Sorteo sin repetir: un grupo de la plantilla con "unico": true reparte primero las preguntas menos usadas.
--  · Ejemplo: "grupos": { "caso": { "toma": 1, "unico": true } }. Con tantos casos como estudiantes, nadie repite.
--    Si hay más estudiantes que casos, se repiten de forma pareja.
--  · Cuentan los intentos no anulados de ese examen. Al anular un intento, su caso vuelve a estar libre.
--  · Un candado por examen evita que dos estudiantes que empiezan a la vez reciban el mismo caso.
--  · Los grupos sin "unico" se sortean igual que antes. CREATE OR REPLACE conserva los permisos (solo service_role).
create or replace function public.generar_variantes(p_evaluacion uuid, p_semilla int) returns jsonb
language plpgsql volatile set search_path = public as $$
declare
  pl jsonb;
  vars jsonb := '{}'::jsonb;
  k text; v jsonb; h bigint; a int; b int; elegidas jsonb;
begin
  select plantilla into pl from public.evaluacion where id = p_evaluacion;
  for k, v in select * from jsonb_each(coalesce(pl -> 'variables', '{}'::jsonb)) order by 1 loop
    h := abs(hashtextextended(p_semilla::text || ':' || k, 0) % 1000000007);
    if v ? 'entre' then
      a := (v -> 'entre' ->> 0)::int; b := (v -> 'entre' ->> 1)::int;
      vars := vars || jsonb_build_object(k, a + (h % (b - a + 1)));
    else
      vars := vars || jsonb_build_object(k, (v -> 'de') -> ((h % jsonb_array_length(v -> 'de'))::int));
    end if;
  end loop;

  if exists (select 1 from jsonb_each(coalesce(pl -> 'grupos', '{}'::jsonb)) g where g.value ->> 'unico' = 'true') then
    perform pg_advisory_xact_lock(hashtextextended('sorteo:' || p_evaluacion::text, 0));
  end if;

  select coalesce(jsonb_agg(t.id order by t.orden, t.id), '[]'::jsonb) into elegidas
    from (
      select ep.id, ep.orden,
             row_number() over (partition by ep.grupo order by
               case when pl -> 'grupos' -> ep.grupo ->> 'unico' = 'true' then
                 (select count(*) from public.intento_examen i
                   where i.evaluacion_id = p_evaluacion and i.estado <> 'anulado'
                     and (i.variables -> 'preguntas') ? ep.id::text)
               else 0 end,
               hashtextextended(p_semilla::text || ':' || ep.id::text, 1), ep.id) as rn,
             ep.grupo
        from public.evaluacion_pregunta ep where ep.evaluacion_id = p_evaluacion
    ) t
   where t.grupo is null or t.rn <= coalesce((pl -> 'grupos' -> t.grupo ->> 'toma')::int, 1000000);

  return jsonb_build_object('vars', vars, 'preguntas', elegidas);
end;
$$;
