-- Hito 4: plantillas de evaluación con datos propios por estudiante ("exámenes calculados").
--
-- Una plantilla es un examen normal más tres cosas, todas guardadas como datos (nada de código):
--   * evaluacion.plantilla      variables que se sortean por intento, grupos de los que se toman N
--                               preguntas y un texto "caso" que usa las variables como {nombre}.
--   * evaluacion_pregunta.*     clave (nombre corto), grupo, calculo (fórmula de la respuesta correcta).
--   * intento_examen.variables  lo que le tocó a ese estudiante (valores y preguntas elegidas).
-- Las fórmulas son árboles JSON, p. ej. ["+", ["*", 2, "n_srv"], "n_sw", 3]. No se ejecuta SQL
-- escrito por el usuario: solo un evaluador propio con operaciones fijas.
-- Las respuestas correctas siguen sin salir nunca hacia el estudiante.

-- ----------------------------------------------------------------- columnas
alter table public.evaluacion         add column plantilla jsonb;
alter table public.evaluacion_pregunta
  add column clave   text check (clave is null or clave ~ '^[a-z][a-z0-9_]{0,30}$'),
  add column grupo   text check (grupo is null or grupo ~ '^[a-z][a-z0-9_]{0,30}$'),
  add column calculo jsonb;
create unique index evaluacion_pregunta_clave_unica on public.evaluacion_pregunta (evaluacion_id, clave) where clave is not null;
alter table public.intento_examen     add column variables jsonb;

do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.evaluacion_pregunta'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%opcion_multiple%';
  execute format('alter table public.evaluacion_pregunta drop constraint %I', c);
end $$;
alter table public.evaluacion_pregunta add check (tipo in
  ('opcion_multiple', 'verdadero_falso', 'respuesta_corta', 'ensayo', 'numerica', 'calculada_opcion'));

-- ----------------------------------------------------------------- evaluador de fórmulas
-- Operaciones: + * min max (varios términos), - / (dos), ["umbral", x, [[tope, salida], ...]]
-- (salida del primer tope >= x), ["indice", n, [lista]] (elemento n, desde 1), ["resp", "clave"]
-- (valor elegido por el estudiante en otra pregunta). Un dato que falta da NULL = incorrecto.
create function public.eval_expr(e jsonb, vars jsonb, resp jsonb) returns numeric
language plpgsql immutable set search_path = public as $$
declare
  op text; a numeric; b numeric; r numeric; par jsonb; n int; i int;
begin
  case jsonb_typeof(e)
    when 'number' then return (e #>> '{}')::numeric;
    when 'string' then
      if vars ? (e #>> '{}') then return (vars ->> (e #>> '{}'))::numeric; end if;
      raise exception 'Fórmula inválida: la variable «%» no existe', e #>> '{}';
    when 'array' then
      op := e ->> 0;
      if op in ('+', '*', 'min', 'max') then
        r := null;
        for i in 1 .. jsonb_array_length(e) - 1 loop
          b := public.eval_expr(e -> i, vars, resp);
          if b is null then return null; end if;
          r := case when r is null then b
                    when op = '+' then r + b when op = '*' then r * b
                    when op = 'min' then least(r, b) else greatest(r, b) end;
        end loop;
        return r;
      elsif op in ('-', '/') then
        a := public.eval_expr(e -> 1, vars, resp); b := public.eval_expr(e -> 2, vars, resp);
        if a is null or b is null then return null; end if;
        if op = '-' then return a - b; end if;
        if b = 0 then return null; end if;
        return a / b;
      elsif op = 'umbral' then
        a := public.eval_expr(e -> 1, vars, resp);
        if a is null then return null; end if;
        for par in select value from jsonb_array_elements(e -> 2) loop
          if (par ->> 0)::numeric >= a then return (par ->> 1)::numeric; end if;
        end loop;
        return null;
      elsif op = 'indice' then
        a := public.eval_expr(e -> 1, vars, resp);
        n := jsonb_array_length(e -> 2);
        if a is null or a <> trunc(a) or a < 1 or a > n then return null; end if;
        return ((e -> 2) ->> (a::int - 1))::numeric;
      elsif op = 'resp' then
        return (resp ->> (e ->> 1))::numeric;
      end if;
      raise exception 'Fórmula inválida: operación «%» desconocida', op;
    else raise exception 'Fórmula inválida';
  end case;
end;
$$;

-- Revisa solo la forma (no calcula): operaciones conocidas, cantidad de términos y variables válidas.
create function public.validar_expr(e jsonb, vars jsonb) returns void
language plpgsql immutable set search_path = public as $$
declare op text; i int; n int; par jsonb;
begin
  case jsonb_typeof(e)
    when 'number' then return;
    when 'string' then
      if not (vars ? (e #>> '{}')) then raise exception 'Fórmula inválida: la variable «%» no está definida en la plantilla', e #>> '{}'; end if;
    when 'array' then
      n := jsonb_array_length(e);
      if n > 40 then raise exception 'Fórmula demasiado larga'; end if;
      op := e ->> 0;
      if op in ('+', '*', 'min', 'max') and n >= 3 then
        for i in 1 .. n - 1 loop perform public.validar_expr(e -> i, vars); end loop;
      elsif op in ('-', '/') and n = 3 then
        perform public.validar_expr(e -> 1, vars); perform public.validar_expr(e -> 2, vars);
      elsif op = 'umbral' and n = 3 and jsonb_typeof(e -> 2) = 'array' then
        perform public.validar_expr(e -> 1, vars);
        for par in select value from jsonb_array_elements(e -> 2) loop
          if jsonb_typeof(par) <> 'array' or jsonb_array_length(par) <> 2
             or jsonb_typeof(par -> 0) <> 'number' or jsonb_typeof(par -> 1) <> 'number' then
            raise exception 'Fórmula inválida: cada tramo de «umbral» es [tope, salida]';
          end if;
        end loop;
      elsif op = 'indice' and n = 3 and jsonb_typeof(e -> 2) = 'array' then
        perform public.validar_expr(e -> 1, vars);
        for par in select value from jsonb_array_elements(e -> 2) loop
          if jsonb_typeof(par) <> 'number' then raise exception 'Fórmula inválida: la lista de «indice» son números'; end if;
        end loop;
      elsif op = 'resp' and n = 2 and jsonb_typeof(e -> 1) = 'string' then
        return;
      else
        raise exception 'Fórmula inválida cerca de «%»', left(e::text, 60);
      end if;
    else raise exception 'Fórmula inválida';
  end case;
end;
$$;

-- ----------------------------------------------------------------- validación de plantilla y preguntas
create function public.validar_plantilla() returns trigger
language plpgsql set search_path = public as $$
declare k text; v jsonb; a numeric; b numeric; x jsonb;
begin
  if new.plantilla is null then return new; end if;
  if new.tipo <> 'examen' then raise exception 'Solo los exámenes pueden tener plantilla'; end if;
  if tg_op = 'UPDATE' and old.estado <> 'borrador' and new.plantilla is distinct from old.plantilla then
    raise exception 'La plantilla solo se cambia mientras el examen es borrador';
  end if;
  if jsonb_typeof(new.plantilla) <> 'object' or octet_length(new.plantilla::text) > 20000 then
    raise exception 'La plantilla no es válida';
  end if;
  if new.plantilla ? 'caso' and (coalesce(jsonb_typeof(new.plantilla -> 'caso'), '') <> 'string' or length(new.plantilla ->> 'caso') > 5000) then
    raise exception 'El caso debe ser un texto de hasta 5000 caracteres';
  end if;
  if jsonb_typeof(coalesce(new.plantilla -> 'variables', '{}'::jsonb)) <> 'object' then
    raise exception 'Las variables de la plantilla no son válidas';
  end if;
  for k, v in select * from jsonb_each(coalesce(new.plantilla -> 'variables', '{}'::jsonb)) loop
    if k !~ '^[a-z][a-z0-9_]{0,30}$' then raise exception 'Nombre de variable inválido: «%»', k; end if;
    if jsonb_typeof(v) = 'object' and v ? 'entre' and jsonb_typeof(v -> 'entre') = 'array' and jsonb_array_length(v -> 'entre') = 2
       and jsonb_typeof(v -> 'entre' -> 0) = 'number' and jsonb_typeof(v -> 'entre' -> 1) = 'number' then
      a := (v -> 'entre' ->> 0)::numeric; b := (v -> 'entre' ->> 1)::numeric;
      if a <> trunc(a) or b <> trunc(b) or a > b or b - a > 100000 then
        raise exception 'La variable «%» necesita dos enteros, de menor a mayor', k;
      end if;
    elsif jsonb_typeof(v) = 'object' and v ? 'de' and jsonb_typeof(v -> 'de') = 'array'
          and jsonb_array_length(v -> 'de') between 1 and 50 then
      for x in select value from jsonb_array_elements(v -> 'de') loop
        if jsonb_typeof(x) <> 'number' then raise exception 'La variable «%» solo admite números', k; end if;
      end loop;
    else
      raise exception 'La variable «%» debe ser {"entre":[a,b]} o {"de":[...]}', k;
    end if;
  end loop;
  if jsonb_typeof(coalesce(new.plantilla -> 'grupos', '{}'::jsonb)) <> 'object' then
    raise exception 'Los grupos de la plantilla no son válidos';
  end if;
  for k, v in select * from jsonb_each(coalesce(new.plantilla -> 'grupos', '{}'::jsonb)) loop
    if jsonb_typeof(v) <> 'object' or coalesce(jsonb_typeof(v -> 'toma'), '') <> 'number' then
      raise exception 'El grupo «%» necesita {"toma": cantidad entre 1 y 200}', k;
    end if;
    if (v ->> 'toma')::numeric <> trunc((v ->> 'toma')::numeric) or (v ->> 'toma')::numeric not between 1 and 200 then
      raise exception 'El grupo «%» necesita {"toma": cantidad entre 1 y 200}', k;
    end if;
  end loop;
  return new;
end;
$$;
create trigger evaluacion_validar_plantilla before insert or update on public.evaluacion
  for each row execute function public.validar_plantilla();

-- Preguntas nuevas (numérica y de opciones calculadas) y la ya existente: se valida en un solo lugar.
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

-- ----------------------------------------------------------------- variantes por estudiante
create function public.generar_variantes(p_evaluacion uuid, p_semilla int) returns jsonb
language plpgsql stable set search_path = public as $$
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

  select coalesce(jsonb_agg(t.id order by t.orden, t.id), '[]'::jsonb) into elegidas
    from (
      select ep.id, ep.orden,
             row_number() over (partition by ep.grupo order by hashtextextended(p_semilla::text || ':' || ep.id::text, 1), ep.id) as rn,
             ep.grupo
        from public.evaluacion_pregunta ep where ep.evaluacion_id = p_evaluacion
    ) t
   where t.grupo is null or t.rn <= coalesce((pl -> 'grupos' -> t.grupo ->> 'toma')::int, 1000000);

  return jsonb_build_object('vars', vars, 'preguntas', elegidas);
end;
$$;

-- Preguntas que le tocaron a un intento (todas, si el examen no es plantilla).
create function public.preguntas_intento(p_intento uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select ep.id
    from public.intento_examen i
    join public.evaluacion_pregunta ep on ep.evaluacion_id = i.evaluacion_id and ep.universidad_id = i.universidad_id
   where i.id = p_intento
     and (i.variables is null or ep.id in (select (x #>> '{}')::uuid from jsonb_array_elements(i.variables -> 'preguntas') x));
$$;

-- Reemplaza {nombre} por el valor de la variable (con coma decimal).
create function public.render_texto(t text, vars jsonb) returns text
language plpgsql immutable set search_path = public as $$
declare k text; v text;
begin
  if vars is null then return t; end if;
  for k, v in select key, value #>> '{}' from jsonb_each(vars) loop
    t := replace(t, '{' || k || '}', replace(v, '.', ','));
  end loop;
  return t;
end;
$$;

-- ¿Es correcta la respuesta a una pregunta calculada? Todo se resuelve aquí, en el servidor.
create function public.es_correcta_calculada(p_intento uuid, p_pregunta uuid, p_valor jsonb) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  i public.intento_examen;
  ep public.evaluacion_pregunta;
  resp jsonb := '{}'::jsonb;
  esperado numeric; dado numeric; txt text; tol numeric;
  r record;
begin
  select * into i from public.intento_examen where id = p_intento;
  select * into ep from public.evaluacion_pregunta where id = p_pregunta and evaluacion_id = i.evaluacion_id;
  if not found or ep.calculo is null then return false; end if;

  -- lo que el estudiante eligió en las otras preguntas de opciones calculadas (por su «valor»)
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

  esperado := public.eval_expr(ep.calculo -> 'expr', coalesce(i.variables -> 'vars', '{}'::jsonb), resp);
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

-- ----------------------------------------------------------------- funciones existentes, ahora con plantillas
create or replace function public.recalcular_intento(p_intento uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  i public.intento_examen;
  posibles numeric;
  obtenidos numeric;
  pend int;
  notamax numeric;
begin
  select * into i from public.intento_examen where id = p_intento;
  if not found then return; end if;
  select coalesce(sum(puntaje), 0) into posibles from public.evaluacion_pregunta
   where id in (select public.preguntas_intento(p_intento));
  select coalesce(sum(r.puntaje), 0), count(*) filter (where r.puntaje is null)
    into obtenidos, pend
    from public.respuesta r where r.intento_id = p_intento;
  select nota_maxima into notamax from public.evaluacion where id = i.evaluacion_id;
  update public.intento_examen set
    puntos_posibles  = posibles,
    puntos_obtenidos = obtenidos,
    pendientes       = case when i.estado = 'enviado' then pend else 0 end,
    nota = case when i.estado = 'enviado' and pend = 0 and posibles > 0
                then round(obtenidos / posibles * notamax, 2) end
  where id = p_intento;
end;
$$;

create or replace function public.corregir_intento(p_intento uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  i public.intento_examen;
begin
  select * into i from public.intento_examen where id = p_intento;
  if not found then raise exception 'intento_invalido'; end if;

  insert into public.respuesta (universidad_id, intento_id, evaluacion_pregunta_id)
  select i.universidad_id, i.id, ep.id
    from public.evaluacion_pregunta ep
   where ep.id in (select public.preguntas_intento(p_intento))
  on conflict (intento_id, evaluacion_pregunta_id) do nothing;

  with calc as (
    select r.id as rid, ep.puntaje as maximo,
           case ep.tipo
             when 'respuesta_corta' then
               public.norm_texto(r.valor ->> 'texto') <> ''
               and public.norm_texto(r.valor ->> 'texto') = any (select public.norm_texto(x) from unnest(ep.respuestas_aceptadas) x)
             when 'numerica' then public.es_correcta_calculada(p_intento, ep.id, r.valor)
             when 'calculada_opcion' then public.es_correcta_calculada(p_intento, ep.id, r.valor)
             else exists (
               select 1 from jsonb_array_elements(ep.opciones) o
                where o ->> 'id' = r.valor ->> 'opcion' and (o ->> 'correcta')::boolean)
           end as ok
      from public.respuesta r
      join public.evaluacion_pregunta ep on ep.id = r.evaluacion_pregunta_id and ep.universidad_id = r.universidad_id
     where r.intento_id = p_intento
       and ep.tipo <> 'ensayo'
       and r.calificado_por is null
  )
  update public.respuesta r set
    es_correcta = calc.ok,
    puntaje     = case when calc.ok then calc.maximo else 0 end
  from calc where r.id = calc.rid;

  update public.respuesta r set es_correcta = false, puntaje = 0
  from public.evaluacion_pregunta ep
  where r.intento_id = p_intento
    and ep.id = r.evaluacion_pregunta_id and ep.universidad_id = r.universidad_id
    and ep.tipo = 'ensayo'
    and r.calificado_por is null
    and btrim(coalesce(r.valor ->> 'texto', '')) = '';

  perform public.recalcular_intento(p_intento);
end;
$$;

create or replace function public.iniciar_intento(p_membresia uuid, p_universidad uuid, p_evaluacion uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  e public.evaluacion;
  actual public.intento_examen;
  usados int;
  nuevo uuid;
  sem int;
begin
  perform pg_advisory_xact_lock(hashtext(p_membresia::text || p_evaluacion::text));

  select * into e from public.evaluacion
   where id = p_evaluacion and universidad_id = p_universidad and estado = 'publicada' and tipo = 'examen';
  if not found or not exists (
       select 1 from public.matricula
        where membresia_id = p_membresia and curso_id = e.curso_id and universidad_id = p_universidad and estado = 'activa') then
    raise exception 'no_disponible';
  end if;

  select * into actual from public.intento_examen
   where evaluacion_id = e.id and membresia_id = p_membresia and estado = 'en_curso';
  if found then
    if actual.vence_en + interval '15 seconds' >= now() then
      return actual.id;
    end if;
    perform public.cerrar_intento(actual.id);
  end if;

  if now() < e.abre_en or now() > e.cierra_en then raise exception 'fuera_de_ventana'; end if;

  select count(*) into usados from public.intento_examen where evaluacion_id = e.id and membresia_id = p_membresia;
  if usados >= e.intentos then raise exception 'sin_intentos'; end if;

  insert into public.intento_examen (universidad_id, evaluacion_id, membresia_id, numero, vence_en)
  values (p_universidad, e.id, p_membresia, usados + 1,
          least(e.cierra_en, case when e.tiempo_limite_min is null then e.cierra_en
                                  else now() + make_interval(mins => e.tiempo_limite_min) end))
  returning id, semilla into nuevo, sem;

  if e.plantilla is not null then
    update public.intento_examen set variables = public.generar_variantes(e.id, sem) where id = nuevo;
  end if;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'estudiante', p_membresia, 'iniciar_intento', 'intento_examen', nuevo,
          jsonb_build_object('evaluacion_id', e.id, 'numero', usados + 1));
  return nuevo;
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
    'vence_en', i.vence_en,
    'ahora', now(),
    'semilla', i.semilla,
    'aleatorio_preguntas', e.aleatorio_preguntas,
    'aleatorio_opciones', e.aleatorio_opciones,
    'preguntas', case when i.estado = 'en_curso' then coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', ep.id, 'tipo', ep.tipo, 'enunciado', public.render_texto(ep.enunciado, vars), 'puntaje', ep.puntaje,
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

create or replace function public.guardar_respuestas(p_membresia uuid, p_universidad uuid, p_intento uuid, p_respuestas jsonb)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  i public.intento_examen;
  x jsonb;
  pid uuid;
  v jsonb;
begin
  select * into i from public.intento_examen
   where id = p_intento and membresia_id = p_membresia and universidad_id = p_universidad for update;
  if not found then raise exception 'intento_invalido'; end if;
  if i.estado <> 'en_curso' then raise exception 'intento_cerrado'; end if;
  if now() > i.vence_en + interval '15 seconds' then
    perform public.cerrar_intento(i.id);
    return null;
  end if;

  if p_respuestas is null or jsonb_typeof(p_respuestas) <> 'array' or jsonb_array_length(p_respuestas) > 200 then
    raise exception 'datos_invalidos';
  end if;

  for x in select * from jsonb_array_elements(p_respuestas) loop
    begin
      pid := (x ->> 'pregunta')::uuid;
    exception when others then
      raise exception 'datos_invalidos';
    end;
    v := x -> 'valor';
    if v is null or jsonb_typeof(v) <> 'object' or octet_length(v::text) > 40000 then
      raise exception 'datos_invalidos';
    end if;
    -- Solo preguntas que le tocaron a ESTE intento.
    if not exists (select 1 from public.preguntas_intento(i.id) q(id) where q.id = pid) then
      raise exception 'datos_invalidos';
    end if;
    insert into public.respuesta (universidad_id, intento_id, evaluacion_pregunta_id, valor)
    values (p_universidad, i.id, pid, v)
    on conflict (intento_id, evaluacion_pregunta_id)
      do update set valor = excluded.valor, actualizado_en = now();
  end loop;
  return i.vence_en;
end;
$$;

create or replace function public.detalle_resultado(p_membresia uuid, p_universidad uuid, p_evaluacion uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e public.evaluacion;
  i public.intento_examen;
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

  return jsonb_build_object(
    'titulo', e.titulo, 'nota', i.nota, 'nota_maxima', e.nota_maxima,
    'preguntas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'enunciado', public.render_texto(ep.enunciado, i.variables -> 'vars'), 'tipo', ep.tipo,
               'puntaje_max', ep.puntaje, 'puntaje', r.puntaje,
               'respuesta', case when ep.tipo in ('opcion_multiple', 'verdadero_falso', 'calculada_opcion')
                                 then (select o ->> 'texto' from jsonb_array_elements(ep.opciones) o where o ->> 'id' = r.valor ->> 'opcion')
                                 else r.valor ->> 'texto' end,
               'comentario', r.comentario) order by ep.orden, ep.id)
        from public.evaluacion_pregunta ep
        left join public.respuesta r on r.evaluacion_pregunta_id = ep.id and r.universidad_id = ep.universidad_id and r.intento_id = i.id
       where ep.id in (select public.preguntas_intento(i.id))), '[]'::jsonb));
end;
$$;

-- ----------------------------------------------------------------- permisos
-- Estudiantes y servicio: solo por funciones de servidor. Estas son auxiliares internas.
revoke execute on function public.eval_expr(jsonb, jsonb, jsonb), public.generar_variantes(uuid, int),
  public.preguntas_intento(uuid), public.render_texto(text, jsonb), public.es_correcta_calculada(uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.eval_expr(jsonb, jsonb, jsonb), public.generar_variantes(uuid, int),
  public.preguntas_intento(uuid), public.render_texto(text, jsonb), public.es_correcta_calculada(uuid, uuid, jsonb)
  to service_role;
-- Las validaciones corren con el docente que inserta, así que necesitan permiso de ejecución.
revoke execute on function public.validar_expr(jsonb, jsonb), public.validar_plantilla() from public, anon;
grant execute on function public.validar_expr(jsonb, jsonb), public.validar_plantilla() to authenticated, service_role;
