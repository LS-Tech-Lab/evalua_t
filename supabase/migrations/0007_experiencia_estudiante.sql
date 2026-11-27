-- Hito 5: experiencia del estudiante (secciones, calculadora, resultado por partes, errores con la
-- respuesta correcta y código de verificación del envío).
--
-- Reglas que se mantienen:
--   * La respuesta correcta SOLO sale del servidor cuando el docente lo permite (mostrar_correctas)
--     y siempre después de que el intento fue enviado.
--   * Todo se filtra por la membresía y la universidad de la sesión.

-- ----------------------------------------------------------------- columnas
alter table public.evaluacion
  add column nota_al_entregar boolean not null default false,       -- ver la nota apenas se entrega
  add column mostrar_correctas text not null default 'nunca'
    check (mostrar_correctas in ('nunca', 'al_entregar', 'al_cerrar'));

alter table public.evaluacion_pregunta
  add column seccion text check (seccion is null or seccion ~ '^[a-z][a-z0-9_]{0,30}$'),
  add column dificultad text check (dificultad is null or dificultad in ('facil', 'media', 'dificil')),
  add column pide_justificacion boolean not null default false;

alter table public.intento_examen add column codigo_verificacion text;
create index intento_codigo_verificacion on public.intento_examen (codigo_verificacion) where codigo_verificacion is not null;

-- ----------------------------------------------------------------- secciones y calculadora (dentro de la plantilla)
-- plantilla.secciones = [{ "id": "vf", "titulo": "...", "instrucciones": "...", "ejemplo": "..." }, ...]
-- plantilla.calculadora = true  -> el estudiante ve la calculadora integrada.
create function public.validar_secciones() returns trigger
language plpgsql set search_path = public as $$
declare s jsonb; ids text[] := '{}';
begin
  if new.plantilla is null then return new; end if;
  if new.plantilla ? 'calculadora' and jsonb_typeof(new.plantilla -> 'calculadora') <> 'boolean' then
    raise exception 'calculadora debe ser verdadero o falso';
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
create trigger evaluacion_validar_secciones before insert or update on public.evaluacion
  for each row execute function public.validar_secciones();

-- ----------------------------------------------------------------- valor esperado (sin pasarlo nunca al estudiante)
create function public.esperado_calculada(p_intento uuid, p_pregunta uuid) returns numeric
language plpgsql stable security definer set search_path = public as $$
declare
  i public.intento_examen;
  ep public.evaluacion_pregunta;
  resp jsonb := '{}'::jsonb;
  r record;
begin
  select * into i from public.intento_examen where id = p_intento;
  select * into ep from public.evaluacion_pregunta where id = p_pregunta and evaluacion_id = i.evaluacion_id;
  if not found or ep.calculo is null then return null; end if;
  for r in
    select q.clave, (o.value ->> 'valor')::numeric as valor
      from public.evaluacion_pregunta q
      join public.respuesta rr on rr.evaluacion_pregunta_id = q.id and rr.intento_id = p_intento
      cross join lateral jsonb_array_elements(q.opciones) o
     where q.evaluacion_id = i.evaluacion_id and q.clave is not null and q.tipo = 'calculada_opcion'
       and o.value ->> 'id' = rr.valor ->> 'opcion'
  loop
    resp := resp || jsonb_build_object(r.clave, r.valor);
  end loop;
  return public.eval_expr(ep.calculo -> 'expr', coalesce(i.variables -> 'vars', '{}'::jsonb), resp);
end;
$$;

-- Misma lógica de antes, ahora apoyada en esperado_calculada.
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
    return abs(dado - esperado) <= tol;
  end if;

  select (o ->> 'valor')::numeric into dado from jsonb_array_elements(ep.opciones) o where o ->> 'id' = p_valor ->> 'opcion';
  return dado is not null and abs(dado - esperado) < 0.000001;
end;
$$;

-- Texto de la respuesta correcta de una pregunta de un intento (null si no hay una única: ensayo).
create function public.respuesta_correcta_texto(p_intento uuid, p_pregunta uuid) returns text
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
    return replace(t, '.', ',');
  end if;
  return null;
end;
$$;

-- ¿Puede ver este estudiante las respuestas correctas de esta evaluación ahora?
create function public.correctas_visibles(p_evaluacion uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    e.mostrar_correctas = 'al_entregar'
    or (e.mostrar_correctas = 'al_cerrar' and e.cierra_en is not null and now() > e.cierra_en), false)
  from public.evaluacion e where e.id = p_evaluacion;
$$;

-- ----------------------------------------------------------------- código de verificación al enviar
create or replace function public.cerrar_intento(p_intento uuid) returns void
language plpgsql security definer set search_path = public as $$
declare h text;
begin
  update public.intento_examen
     set estado = 'enviado', enviado_en = least(now(), vence_en)
   where id = p_intento and estado = 'en_curso';
  if found then
    perform public.corregir_intento(p_intento);
    select upper(substr(encode(sha256(convert_to(id::text || '|' || enviado_en::text || '|' || semilla::text, 'UTF8')), 'hex'), 1, 10))
      into h from public.intento_examen where id = p_intento;
    update public.intento_examen set codigo_verificacion = substr(h, 1, 5) || '-' || substr(h, 6, 5) where id = p_intento;
  end if;
end;
$$;

-- Intentos ya enviados antes de este hito.
update public.intento_examen
   set codigo_verificacion = substr(upper(substr(encode(sha256(convert_to(id::text || '|' || enviado_en::text || '|' || semilla::text, 'UTF8')), 'hex'), 1, 10)), 1, 5)
                             || '-' ||
                             substr(upper(substr(encode(sha256(convert_to(id::text || '|' || enviado_en::text || '|' || semilla::text, 'UTF8')), 'hex'), 1, 10)), 6, 5)
 where estado = 'enviado' and codigo_verificacion is null and enviado_en is not null;

-- ----------------------------------------------------------------- datos del intento (con secciones y calculadora)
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
                 'seccion', ep.seccion, 'dificultad', ep.dificultad, 'pide_justificacion', ep.pide_justificacion,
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

-- ----------------------------------------------------------------- resultado del intento (por partes, con errores)
create function public.resultado_intento(p_membresia uuid, p_universidad uuid, p_intento uuid) returns jsonb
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

-- El detalle de «Ver mis respuestas» también muestra la correcta cuando el docente lo permite.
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
                       then jsonb_build_object('correcta', public.respuesta_correcta_texto(i.id, ep.id))
                       else '{}'::jsonb end
               order by ep.orden, ep.id)
        from public.evaluacion_pregunta ep
        left join public.respuesta r on r.evaluacion_pregunta_id = ep.id and r.universidad_id = ep.universidad_id and r.intento_id = i.id
       where ep.id in (select public.preguntas_intento(i.id))), '[]'::jsonb));
end;
$$;

-- ----------------------------------------------------------------- permisos
revoke execute on function public.esperado_calculada(uuid, uuid), public.respuesta_correcta_texto(uuid, uuid),
  public.correctas_visibles(uuid), public.resultado_intento(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.esperado_calculada(uuid, uuid), public.respuesta_correcta_texto(uuid, uuid),
  public.correctas_visibles(uuid), public.resultado_intento(uuid, uuid, uuid) to service_role;
-- El trigger de secciones corre con el docente que guarda.
revoke execute on function public.validar_secciones() from public, anon;
grant execute on function public.validar_secciones() to authenticated, service_role;
