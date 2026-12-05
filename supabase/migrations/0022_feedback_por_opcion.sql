-- 0022 · Explicación («feedback») por opción de respuesta
--
-- Cada opción de una pregunta de opción múltiple o verdadero/falso puede llevar un texto
-- opcional «feedback» que explica por qué esa opción es correcta o incorrecta.
--
--   * No hay tablas ni columnas nuevas: el texto vive dentro de `opciones` (jsonb), igual que
--     `texto` y `correcta`. Al agregar una pregunta del banco a un examen se copia sola.
--   * Las preguntas que ya existen no cambian (sin feedback siguen siendo válidas).
--   * Mientras el estudiante rinde NO lo recibe: `datos_intento` solo entrega `id` y `texto`.
--   * Solo sale por `resultado_intento` y `detalle_resultado`, y únicamente cuando el docente
--     permite ver las correctas (`mostrar_correctas` + `correctas_visibles`).
--   * Los permisos no cambian (service_role). `create or replace` los conserva.
--
-- Se redefinen tres funciones copiadas tal cual de las migraciones 0003 y 0007, con un cambio cada una.

-- ----------------------------------------------------------------- validación de la pregunta
create or replace function public.validar_contenido_pregunta(p_tipo text, p_opciones jsonb, p_aceptadas text[])
returns void language plpgsql immutable set search_path = public as $$
declare
  n int;
  correctas int;
  ids text[] := '{}';
  o jsonb;
  a text;
begin
  if p_tipo in ('opcion_multiple', 'verdadero_falso') then
    if p_opciones is null or jsonb_typeof(p_opciones) <> 'array' then
      raise exception 'Las opciones de la pregunta no son válidas';
    end if;
    n := jsonb_array_length(p_opciones);
    if p_tipo = 'verdadero_falso' and n <> 2 then
      raise exception 'Verdadero/falso necesita exactamente 2 opciones';
    end if;
    if p_tipo = 'opcion_multiple' and (n < 2 or n > 8) then
      raise exception 'La opción múltiple necesita entre 2 y 8 opciones';
    end if;
    correctas := 0;
    for o in select * from jsonb_array_elements(p_opciones) loop
      if jsonb_typeof(o) <> 'object'
         or jsonb_typeof(o -> 'id') <> 'string' or length(o ->> 'id') not between 1 and 40
         or jsonb_typeof(o -> 'texto') <> 'string' or length(btrim(o ->> 'texto')) not between 1 and 500
         or jsonb_typeof(o -> 'correcta') <> 'boolean' then
        raise exception 'Cada opción necesita texto (1 a 500 caracteres) y debe indicar si es correcta';
      end if;
      -- Nuevo (0022): explicación opcional de la opción; si viene, debe ser texto de 1 a 500 caracteres.
      if o ? 'feedback' and (jsonb_typeof(o -> 'feedback') <> 'string' or length(btrim(o ->> 'feedback')) not between 1 and 500) then
        raise exception 'La explicación de una opción debe tener entre 1 y 500 caracteres';
      end if;
      if (o ->> 'id') = any (ids) then raise exception 'Hay opciones repetidas'; end if;
      ids := ids || (o ->> 'id');
      if (o ->> 'correcta')::boolean then correctas := correctas + 1; end if;
    end loop;
    if correctas <> 1 then
      raise exception 'Marca exactamente una opción como correcta';
    end if;
    if coalesce(array_length(p_aceptadas, 1), 0) > 0 then
      raise exception 'Este tipo de pregunta no usa respuestas aceptadas';
    end if;

  elsif p_tipo = 'respuesta_corta' then
    if p_opciones is not null and p_opciones <> '[]'::jsonb then
      raise exception 'La respuesta corta no usa opciones';
    end if;
    n := coalesce(array_length(p_aceptadas, 1), 0);
    if n < 1 or n > 10 then raise exception 'Indica entre 1 y 10 respuestas aceptadas'; end if;
    foreach a in array p_aceptadas loop
      if length(public.norm_texto(a)) not between 1 and 200 then
        raise exception 'Cada respuesta aceptada debe tener entre 1 y 200 caracteres';
      end if;
    end loop;

  elsif p_tipo = 'ensayo' then
    if (p_opciones is not null and p_opciones <> '[]'::jsonb) or coalesce(array_length(p_aceptadas, 1), 0) > 0 then
      raise exception 'El ensayo no usa opciones ni respuestas aceptadas';
    end if;
  else
    raise exception 'Tipo de pregunta desconocido';
  end if;
end;
$$;

-- ----------------------------------------------------------------- resultado del intento
create or replace function public.resultado_intento(p_membresia uuid, p_universidad uuid, p_intento uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i public.intento_examen;
  e public.evaluacion;
  ver_nota boolean;
  ver_correctas boolean;
begin
  select * into i from public.intento_examen
   where id = p_intento and membresia_id = p_membresia and universidad_id = p_universidad;
  if not found then raise exception 'intento_invalido'; end if;
  if i.estado = 'en_curso' and i.vence_en + interval '15 seconds' < now() then
    perform public.cerrar_intento(i.id);
    select * into i from public.intento_examen where id = i.id;
  end if;
  if i.estado <> 'enviado' then raise exception 'intento_en_curso'; end if;

  select * into e from public.evaluacion where id = i.evaluacion_id and universidad_id = p_universidad;
  ver_nota := e.nota_al_entregar or e.notas_publicadas;
  ver_correctas := public.correctas_visibles(e.id);

  return jsonb_build_object(
    'titulo', e.titulo,
    'enviado_en', i.enviado_en,
    'codigo_verificacion', i.codigo_verificacion,
    'nota_visible', ver_nota,
    'correctas_visibles', ver_correctas,
    'correctas_desde', case when e.mostrar_correctas = 'al_cerrar' and not ver_correctas then e.cierra_en end,
    'pendientes', i.pendientes,
    'nota', case when ver_nota then i.nota end,
    'nota_maxima', e.nota_maxima,
    'puntos_obtenidos', case when ver_nota then i.puntos_obtenidos end,
    'puntos_posibles', i.puntos_posibles,
    'partes', case when ver_nota then coalesce((
        select jsonb_agg(jsonb_build_object(
                 'seccion', g.seccion, 'titulo', g.titulo, 'obtenidos', g.obtenidos, 'posibles', g.posibles) order by g.n)
          from (
            select coalesce(ep.seccion, '') as seccion,
                   coalesce(max(s.s ->> 'titulo'), 'General') as titulo,
                   coalesce(min(s.n), 0) as n,
                   coalesce(sum(r.puntaje), 0) as obtenidos,
                   sum(ep.puntaje) as posibles
              from public.evaluacion_pregunta ep
              left join public.respuesta r on r.evaluacion_pregunta_id = ep.id and r.intento_id = i.id and r.universidad_id = ep.universidad_id
              left join lateral (
                select t.s, t.n from jsonb_array_elements(coalesce(e.plantilla -> 'secciones', '[]'::jsonb)) with ordinality as t(s, n)
                 where t.s ->> 'id' = ep.seccion) s on true
             where ep.id in (select public.preguntas_intento(i.id))
             group by coalesce(ep.seccion, '')) g), '[]'::jsonb)
      else '[]'::jsonb end,
    'errores', case when ver_correctas then coalesce((
        select jsonb_agg(jsonb_build_object(
                 'enunciado', public.render_texto(ep.enunciado, i.variables -> 'vars'),
                 'tipo', ep.tipo,
                 'tu_respuesta', case when ep.tipo in ('opcion_multiple', 'verdadero_falso', 'calculada_opcion')
                                      then (select o ->> 'texto' from jsonb_array_elements(ep.opciones) o where o ->> 'id' = r.valor ->> 'opcion')
                                      else r.valor ->> 'texto' end,
                 'correcta', public.respuesta_correcta_texto(i.id, ep.id),
                 'feedback_tu_respuesta', case when ep.tipo in ('opcion_multiple', 'verdadero_falso')
                                      then (select nullif(btrim(o ->> 'feedback'), '') from jsonb_array_elements(ep.opciones) o where o ->> 'id' = r.valor ->> 'opcion') end,
                 'feedback_correcta', case when ep.tipo in ('opcion_multiple', 'verdadero_falso')
                                      then (select nullif(btrim(o ->> 'feedback'), '') from jsonb_array_elements(ep.opciones) o where (o ->> 'correcta')::boolean limit 1) end,
                 'puntaje_max', ep.puntaje) order by ep.orden, ep.id)
          from public.evaluacion_pregunta ep
          left join public.respuesta r on r.evaluacion_pregunta_id = ep.id and r.intento_id = i.id and r.universidad_id = ep.universidad_id
         where ep.id in (select public.preguntas_intento(i.id))
           and ep.tipo <> 'ensayo'
           and coalesce(r.es_correcta, false) = false), '[]'::jsonb)
      else '[]'::jsonb end
  );
end;
$$;

-- ----------------------------------------------------------------- detalle de «Ver mis respuestas»
create or replace function public.detalle_resultado(p_membresia uuid, p_universidad uuid, p_evaluacion uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e public.evaluacion;
  i public.intento_examen;
  ver boolean;
begin
  select e2.* into e from public.evaluacion e2
    join public.matricula m on m.curso_id = e2.curso_id and m.universidad_id = e2.universidad_id
   where e2.id = p_evaluacion and e2.universidad_id = p_universidad and e2.tipo = 'examen'
     and e2.notas_publicadas and e2.mostrar_detalle and m.membresia_id = p_membresia and m.estado = 'activa';
  if not found then raise exception 'no_disponible'; end if;

  select * into i from public.intento_examen
   where evaluacion_id = e.id and membresia_id = p_membresia and universidad_id = p_universidad and estado = 'enviado'
   order by nota desc nulls last, numero limit 1;
  if not found then raise exception 'no_disponible'; end if;
  ver := public.correctas_visibles(e.id);

  return jsonb_build_object(
    'titulo', e.titulo, 'nota', i.nota, 'nota_maxima', e.nota_maxima,
    'preguntas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'enunciado', public.render_texto(ep.enunciado, i.variables -> 'vars'), 'tipo', ep.tipo,
               'puntaje_max', ep.puntaje, 'puntaje', r.puntaje,
               'respuesta', case when ep.tipo in ('opcion_multiple', 'verdadero_falso', 'calculada_opcion')
                                 then (select o ->> 'texto' from jsonb_array_elements(ep.opciones) o where o ->> 'id' = r.valor ->> 'opcion')
                                 else r.valor ->> 'texto' end,
               'comentario', r.comentario)
               || case when ver and ep.tipo <> 'ensayo'
                       then jsonb_build_object('correcta', public.respuesta_correcta_texto(i.id, ep.id),
                                               'feedback_tu_respuesta', case when ep.tipo in ('opcion_multiple', 'verdadero_falso')
                                                  then (select nullif(btrim(o ->> 'feedback'), '') from jsonb_array_elements(ep.opciones) o where o ->> 'id' = r.valor ->> 'opcion') end,
                                               'feedback_correcta', case when ep.tipo in ('opcion_multiple', 'verdadero_falso')
                                                  then (select nullif(btrim(o ->> 'feedback'), '') from jsonb_array_elements(ep.opciones) o where (o ->> 'correcta')::boolean limit 1) end)
                       else '{}'::jsonb end
               order by ep.orden, ep.id)
        from public.evaluacion_pregunta ep
        left join public.respuesta r on r.evaluacion_pregunta_id = ep.id and r.universidad_id = ep.universidad_id and r.intento_id = i.id
       where ep.id in (select public.preguntas_intento(i.id))), '[]'::jsonb));
end;
$$;

-- ----------------------------------------------------------------- permisos (sin cambios; se repiten por seguridad)
revoke execute on function public.resultado_intento(uuid, uuid, uuid), public.detalle_resultado(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.resultado_intento(uuid, uuid, uuid), public.detalle_resultado(uuid, uuid, uuid)
  to service_role;
