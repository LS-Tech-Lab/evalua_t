-- Hito 5 (parte 2): justificación en vivo. plantilla.justificacion = { titulo, texto, requiere: [claves] }
-- El texto usa {variables} (las pone el servidor) y {clave} de preguntas (las pone el navegador con lo
-- que el estudiante va eligiendo). Solo muestra texto: no cambia ninguna nota.

create or replace function public.validar_secciones() returns trigger
language plpgsql set search_path = public as $$
declare s jsonb; ids text[] := '{}';
begin
  if new.plantilla is null then return new; end if;
  if new.plantilla ? 'calculadora' and jsonb_typeof(new.plantilla -> 'calculadora') <> 'boolean' then
    raise exception 'calculadora debe ser verdadero o falso';
  end if;
  if new.plantilla ? 'justificacion' then
    if jsonb_typeof(new.plantilla -> 'justificacion') <> 'object'
       or length(btrim(coalesce(new.plantilla -> 'justificacion' ->> 'texto', ''))) not between 1 and 1000 then
      raise exception 'La justificación necesita un texto de hasta 1000 caracteres';
    end if;
    if jsonb_typeof(coalesce(new.plantilla -> 'justificacion' -> 'requiere', '[]'::jsonb)) <> 'array'
       or jsonb_array_length(coalesce(new.plantilla -> 'justificacion' -> 'requiere', '[]'::jsonb)) > 10 then
      raise exception 'La justificación pide como máximo 10 respuestas';
    end if;
  end if;
  if not (new.plantilla ? 'secciones') then return new; end if;
  if jsonb_typeof(new.plantilla -> 'secciones') <> 'array' or jsonb_array_length(new.plantilla -> 'secciones') > 20 then
    raise exception 'Las secciones deben ser una lista de hasta 20';
  end if;
  for s in select value from jsonb_array_elements(new.plantilla -> 'secciones') loop
    if jsonb_typeof(s) <> 'object' or coalesce(s ->> 'id', '') !~ '^[a-z][a-z0-9_]{0,30}$' then
      raise exception 'Cada sección necesita un «id» en minúsculas';
    end if;
    if s ->> 'id' = any (ids) then raise exception 'Sección repetida: «%»', s ->> 'id'; end if;
    ids := ids || (s ->> 'id');
    if length(btrim(coalesce(s ->> 'titulo', ''))) not between 1 and 120 then
      raise exception 'La sección «%» necesita un título de hasta 120 caracteres', s ->> 'id';
    end if;
    if length(coalesce(s ->> 'instrucciones', '')) > 3000 or length(coalesce(s ->> 'ejemplo', '')) > 3000 then
      raise exception 'Instrucciones y ejemplo de la sección «%»: máximo 3000 caracteres', s ->> 'id';
    end if;
  end loop;
  return new;
end;
$$;

create or replace function public.datos_intento(p_membresia uuid, p_universidad uuid, p_intento uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i public.intento_examen;
  e public.evaluacion;
  vars jsonb;
begin
  select * into i from public.intento_examen where id = p_intento and membresia_id = p_membresia and universidad_id = p_universidad;
  if not found then raise exception 'intento_invalido'; end if;
  if i.estado = 'en_curso' and i.vence_en + interval '15 seconds' < now() then
    perform public.cerrar_intento(i.id);
    select * into i from public.intento_examen where id = i.id;
  end if;
  select * into e from public.evaluacion where id = i.evaluacion_id and universidad_id = p_universidad;
  vars := i.variables -> 'vars';

  return jsonb_build_object(
    'intento_id', i.id,
    'estado', i.estado,
    'titulo', e.titulo,
    'instrucciones', e.instrucciones,
    'caso', case when e.plantilla ? 'caso' then public.render_texto(e.plantilla ->> 'caso', vars) end,
    'calculadora', coalesce((e.plantilla ->> 'calculadora')::boolean, false),
    'justificacion', case when i.estado = 'en_curso' and e.plantilla -> 'justificacion' ->> 'texto' is not null
        then jsonb_build_object(
               'titulo', coalesce(e.plantilla -> 'justificacion' ->> 'titulo', 'Tu justificación'),
               'texto', public.render_texto(e.plantilla -> 'justificacion' ->> 'texto', vars),
               'requiere', coalesce(e.plantilla -> 'justificacion' -> 'requiere', '[]'::jsonb))
        end,
    'secciones', case when i.estado = 'en_curso' then coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', s ->> 'id', 'titulo', s ->> 'titulo',
                 'instrucciones', public.render_texto(coalesce(s ->> 'instrucciones', ''), vars),
                 'ejemplo', public.render_texto(coalesce(s ->> 'ejemplo', ''), vars)) order by n)
          from jsonb_array_elements(coalesce(e.plantilla -> 'secciones', '[]'::jsonb)) with ordinality as t(s, n)), '[]'::jsonb)
      else '[]'::jsonb end,
    'vence_en', i.vence_en,
    'ahora', now(),
    'semilla', i.semilla,
    'aleatorio_preguntas', e.aleatorio_preguntas,
    'aleatorio_opciones', e.aleatorio_opciones,
    'preguntas', case when i.estado = 'en_curso' then coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', ep.id, 'tipo', ep.tipo, 'enunciado', public.render_texto(ep.enunciado, vars), 'puntaje', ep.puntaje,
                 'clave', ep.clave, 'seccion', ep.seccion, 'dificultad', ep.dificultad, 'pide_justificacion', ep.pide_justificacion,
                 'opciones', coalesce((
                    select jsonb_agg(jsonb_build_object('id', o.v ->> 'id', 'texto', o.v ->> 'texto') order by o.n)
                      from jsonb_array_elements(ep.opciones) with ordinality as o(v, n)), '[]'::jsonb)
               ) order by ep.orden, ep.id)
          from public.evaluacion_pregunta ep where ep.id in (select public.preguntas_intento(i.id))), '[]'::jsonb)
      else '[]'::jsonb end,
    'respuestas', case when i.estado = 'en_curso' then coalesce((
        select jsonb_object_agg(r.evaluacion_pregunta_id, r.valor)
          from public.respuesta r where r.intento_id = i.id), '{}'::jsonb)
      else '{}'::jsonb end
  );
end;
$$;
