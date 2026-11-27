-- 0009 · Preguntas numéricas con modo «min» (vale la respuesta igual o mayor al valor esperado).
-- Origen: en la Evaluación 3 real, «¿cuántos paneles de parcheo, como mínimo…?» aceptaba 1 o más.
-- Uso en la plantilla: "calculo": {"expr": 1, "modo": "min"}. Sin «modo», la pregunta sigue siendo exacta.
-- (Reescribe sobre 0007 las funciones que cambian; no reemplaza el 0007 del paquete de eval3.)
begin;

create or replace function public.validar_pregunta() returns trigger
language plpgsql set search_path = public as $$
declare
  c jsonb := to_jsonb(new) -> 'calculo';
  vars jsonb;
  o jsonb;
  ids text[] := '{}';
begin
  if new.tipo not in ('numerica', 'calculada_opcion') then
    perform public.validar_contenido_pregunta(new.tipo, new.opciones, new.respuestas_aceptadas);
    return new;
  end if;

  select coalesce(e.plantilla -> 'variables', '{}'::jsonb) into vars
    from public.evaluacion e where e.id = (to_jsonb(new) ->> 'evaluacion_id')::uuid;
  if not found then raise exception 'La pregunta no pertenece a un examen'; end if;
  if c is null or jsonb_typeof(c) <> 'object' or not coalesce(c ? 'expr', false) then
    raise exception 'Las preguntas calculadas necesitan una fórmula («calculo»)';
  end if;
  perform public.validar_expr(c -> 'expr', vars);
  if coalesce(array_length(new.respuestas_aceptadas, 1), 0) > 0 then
    raise exception 'Este tipo de pregunta no usa respuestas aceptadas';
  end if;

  if new.tipo = 'numerica' then
    if new.opciones is not null and new.opciones <> '[]'::jsonb then raise exception 'La pregunta numérica no usa opciones'; end if;
    if c ? 'tolerancia' and (jsonb_typeof(c -> 'tolerancia') <> 'number' or (c ->> 'tolerancia')::numeric < 0) then
      raise exception 'La tolerancia debe ser un número mayor o igual a cero';
    end if;
    if c ? 'modo' and (c ->> 'modo') not in ('exacto', 'min') then
      raise exception 'El modo debe ser «exacto» o «min»';
    end if;
  else
    if coalesce(jsonb_typeof(new.opciones), '') <> 'array' or jsonb_array_length(new.opciones) not between 2 and 8 then
      raise exception 'Necesita entre 2 y 8 opciones';
    end if;
    for o in select value from jsonb_array_elements(new.opciones) loop
      if not coalesce(jsonb_typeof(o) = 'object' and jsonb_typeof(o -> 'id') = 'string' and length(o ->> 'id') between 1 and 40
                      and jsonb_typeof(o -> 'texto') = 'string' and length(btrim(o ->> 'texto')) between 1 and 500
                      and jsonb_typeof(o -> 'valor') = 'number', false) then
        raise exception 'Cada opción necesita id, texto y valor numérico';
      end if;
      if (o ->> 'id') = any (ids) then raise exception 'Hay opciones repetidas'; end if;
      ids := ids || (o ->> 'id');
    end loop;
  end if;
  return new;
end;
$$;

create or replace function public.es_correcta_calculada(p_intento uuid, p_pregunta uuid, p_valor jsonb) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  ep public.evaluacion_pregunta;
  esperado numeric; dado numeric; txt text; tol numeric;
begin
  select ep2.* into ep from public.evaluacion_pregunta ep2
    join public.intento_examen i on i.evaluacion_id = ep2.evaluacion_id
   where ep2.id = p_pregunta and i.id = p_intento;
  if not found then return false; end if;
  esperado := public.esperado_calculada(p_intento, p_pregunta);
  if esperado is null then return false; end if;

  if ep.tipo = 'numerica' then
    txt := replace(btrim(coalesce(p_valor ->> 'texto', '')), ',', '.');
    if txt !~ '^-?[0-9]{1,12}(\.[0-9]{1,6})?$' then return false; end if;
    dado := txt::numeric;
    tol := coalesce((ep.calculo ->> 'tolerancia')::numeric, 0.01);
    -- modo «min»: vale cualquier respuesta igual o mayor al valor esperado (p. ej. «como mínimo»)
    if coalesce(ep.calculo ->> 'modo', 'exacto') = 'min' then return dado >= esperado - tol; end if;
    return abs(dado - esperado) <= tol;
  end if;

  select (o ->> 'valor')::numeric into dado from jsonb_array_elements(ep.opciones) o where o ->> 'id' = p_valor ->> 'opcion';
  return dado is not null and abs(dado - esperado) < 0.000001;
end;
$$;

create or replace function public.respuesta_correcta_texto(p_intento uuid, p_pregunta uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  ep public.evaluacion_pregunta;
  esperado numeric; t text;
begin
  select ep2.* into ep from public.evaluacion_pregunta ep2
    join public.intento_examen i on i.evaluacion_id = ep2.evaluacion_id
   where ep2.id = p_pregunta and i.id = p_intento;
  if not found then return null; end if;

  if ep.tipo in ('opcion_multiple', 'verdadero_falso') then
    return (select string_agg(o ->> 'texto', ' / ') from jsonb_array_elements(ep.opciones) o where (o ->> 'correcta')::boolean);
  elsif ep.tipo = 'respuesta_corta' then
    return ep.respuestas_aceptadas[1];
  elsif ep.tipo in ('numerica', 'calculada_opcion') then
    esperado := public.esperado_calculada(p_intento, p_pregunta);
    if esperado is null then return null; end if;
    if ep.tipo = 'calculada_opcion' then
      return (select o ->> 'texto' from jsonb_array_elements(ep.opciones) o
               where abs((o ->> 'valor')::numeric - esperado) < 0.000001 limit 1);
    end if;
    t := round(esperado, 4)::text;
    if position('.' in t) > 0 then t := rtrim(rtrim(t, '0'), '.'); end if;
    t := replace(t, '.', ',');
    if coalesce(ep.calculo ->> 'modo', 'exacto') = 'min' then t := t || ' o más'; end if;
    return t;
  end if;
  return null;
end;
$$;

commit;
