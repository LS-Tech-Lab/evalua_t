-- 0023 · Modo Práctica
--
-- El estudiante puede practicar con preguntas del banco: sin límite de tiempo, sin afectar ninguna nota y con
-- retroalimentación inmediata (la respuesta correcta y las explicaciones por opción de la migración 0022).
--
-- Reglas de seguridad:
--   * Solo se practica con las preguntas que el docente marcó (`pregunta.para_practica`, por defecto falso),
--     para no regalar respuestas de preguntas que quizá use en un examen.
--   * El docente puede cerrar la práctica de un curso entero (`curso.practica_abierta`).
--   * La práctica vive en tablas propias (`practica_sesion`, `practica_respuesta`): no tiene ninguna relación con
--     `intento_examen`, `respuesta` ni las notas. Nada se borra.
--   * El estudiante nunca toca estas tablas: solo habla con `estudiante-examen`, que usa las funciones de abajo
--     (solo service_role). La respuesta correcta se entrega únicamente DESPUÉS de responder cada pregunta.
--   * `practica_respuesta.pregunta_id` no tiene clave foránea: el docente puede seguir borrando preguntas del banco
--     y el historial de práctica queda (por eso se guarda también el tema).
--   * El docente (aal2) puede leer la práctica de sus universidades (para los reportes de la Fase 2).
--
-- Requiere la migración 0022 (explicaciones por opción).

-- ---------------------------------------------------------------------
-- Marcas del docente
-- ---------------------------------------------------------------------
alter table public.pregunta add column para_practica boolean not null default false;
alter table public.curso    add column practica_abierta boolean not null default true;

-- ---------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------
create table public.practica_sesion (
  id              uuid primary key default gen_random_uuid(),
  universidad_id  uuid not null,
  curso_id        uuid not null,
  membresia_id    uuid not null,
  tema            text check (tema is null or length(btrim(tema)) between 1 and 80),
  dificultad      text check (dificultad in ('facil', 'media', 'dificil')),
  preguntas       uuid[] not null check (cardinality(preguntas) between 1 and 30),   -- las sorteadas, en orden
  creada_en       timestamptz not null default now(),
  terminada_en    timestamptz,
  foreign key (curso_id, universidad_id)     references public.curso (id, universidad_id),
  foreign key (membresia_id, universidad_id) references public.membresia (id, universidad_id),
  unique (id, universidad_id)
);
create index on public.practica_sesion (universidad_id, membresia_id, creada_en desc);

create table public.practica_respuesta (
  universidad_id  uuid not null,
  sesion_id       uuid not null,
  pregunta_id     uuid not null,             -- sin clave foránea a propósito (ver arriba)
  tema            text,                      -- copia del tema al responder
  valor           jsonb not null,            -- {"opcion": "..."} o {"texto": "..."}
  es_correcta     boolean not null,
  respondida_en   timestamptz not null default now(),
  primary key (sesion_id, pregunta_id),
  foreign key (sesion_id, universidad_id) references public.practica_sesion (id, universidad_id)
);
create index on public.practica_respuesta (universidad_id, pregunta_id);

-- ---------------------------------------------------------------------
-- RLS: solo el docente (con 2FA) y solo de sus universidades, y solo lectura.
-- ---------------------------------------------------------------------
alter table public.practica_sesion    enable row level security;
alter table public.practica_respuesta enable row level security;

grant select on public.practica_sesion, public.practica_respuesta to authenticated;
grant all on public.practica_sesion, public.practica_respuesta to service_role;

create policy practica_sesion_docente on public.practica_sesion for select to authenticated
  using (universidad_id in (select public.mis_universidades()));
create policy practica_respuesta_docente on public.practica_respuesta for select to authenticated
  using (universidad_id in (select public.mis_universidades()));

-- ---------------------------------------------------------------------
-- Funciones del servidor (solo service_role). La identidad llega de la cookie, nunca del navegador.
-- ---------------------------------------------------------------------

-- ¿Puede esta persona practicar en este curso? Matrícula y membresía activas, curso activo y práctica abierta.
-- No se distingue el motivo ('practica_cerrada').
create function public.acceso_practica(p_membresia uuid, p_universidad uuid, p_curso uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  perform 1
    from public.curso c
    join public.matricula m on m.curso_id = c.id and m.universidad_id = c.universidad_id
    join public.membresia me on me.id = m.membresia_id and me.universidad_id = m.universidad_id
   where c.id = p_curso and c.universidad_id = p_universidad and c.estado = 'activo' and c.practica_abierta
     and m.membresia_id = p_membresia and m.estado = 'activa'
     and me.estado = 'activa';
  if not found then raise exception 'practica_cerrada'; end if;
end;
$$;

-- Corrige UNA respuesta y devuelve lo que se le muestra al estudiante DESPUÉS de responder.
-- Opción múltiple y verdadero/falso: por id de opción. Respuesta corta: texto normalizado contra las aceptadas.
create function public.practica_corregir(p_universidad uuid, p_pregunta uuid, p_valor jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p public.pregunta;
  mia jsonb;
  buena jsonb;
  ok boolean;
begin
  select * into p from public.pregunta where id = p_pregunta and universidad_id = p_universidad;
  if not found then raise exception 'practica_cerrada'; end if;

  if p.tipo in ('opcion_multiple', 'verdadero_falso') then
    select o into mia   from jsonb_array_elements(p.opciones) o where o ->> 'id' = p_valor ->> 'opcion' limit 1;
    select o into buena from jsonb_array_elements(p.opciones) o where coalesce((o ->> 'correcta')::boolean, false) limit 1;
    ok := coalesce((mia ->> 'correcta')::boolean, false);
    return jsonb_build_object(
      'correcta', ok,
      'respuesta_correcta', buena ->> 'texto',
      'feedback_tu_respuesta', nullif(btrim(mia ->> 'feedback'), ''),
      'feedback_correcta', nullif(btrim(buena ->> 'feedback'), ''));
  elsif p.tipo = 'respuesta_corta' then
    ok := nullif(btrim(coalesce(p_valor ->> 'texto', '')), '') is not null
          and public.norm_texto(p_valor ->> 'texto') = any (select public.norm_texto(x) from unnest(p.respuestas_aceptadas) x);
    return jsonb_build_object(
      'correcta', coalesce(ok, false),
      'respuesta_correcta', array_to_string(p.respuestas_aceptadas[1:3], ' / '),
      'feedback_tu_respuesta', null,
      'feedback_correcta', null);
  end if;
  raise exception 'practica_cerrada';
end;
$$;

-- Qué se puede practicar en el curso: cuántas preguntas hay, por tema y por dificultad.
create function public.practica_opciones(p_membresia uuid, p_universidad uuid, p_curso uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.acceso_practica(p_membresia, p_universidad, p_curso);
  return jsonb_build_object(
    'total', (select count(*) from public.pregunta
               where universidad_id = p_universidad and curso_id = p_curso and para_practica
                 and tipo in ('opcion_multiple', 'verdadero_falso', 'respuesta_corta')),
    'temas', coalesce((select jsonb_agg(jsonb_build_object('tema', t.tema, 'total', t.n) order by t.tema)
                         from (select tema, count(*) as n from public.pregunta
                                where universidad_id = p_universidad and curso_id = p_curso and para_practica
                                  and tipo in ('opcion_multiple', 'verdadero_falso', 'respuesta_corta') and tema is not null
                                group by tema) t), '[]'::jsonb),
    'dificultades', coalesce((select jsonb_object_agg(d.dificultad, d.n)
                                from (select dificultad, count(*) as n from public.pregunta
                                       where universidad_id = p_universidad and curso_id = p_curso and para_practica
                                         and tipo in ('opcion_multiple', 'verdadero_falso', 'respuesta_corta') and dificultad is not null
                                       group by dificultad) d), '{}'::jsonb));
end;
$$;

-- Empieza una sesión de práctica y devuelve su id. Sortea preguntas marcadas para practicar (con los filtros
-- opcionales de tema y dificultad) o, con p_repasar_de, solo las que falló en esa sesión anterior.
create function public.practica_iniciar(p_membresia uuid, p_universidad uuid, p_curso uuid,
                                        p_tema text, p_dificultad text, p_cantidad integer, p_repasar_de uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  ids uuid[];
  nueva uuid;
begin
  perform public.acceso_practica(p_membresia, p_universidad, p_curso);
  p_tema := nullif(btrim(p_tema), '');
  if p_cantidad is null or p_cantidad not between 1 and 30 then raise exception 'datos_invalidos'; end if;
  if p_dificultad is not null and p_dificultad not in ('facil', 'media', 'dificil') then raise exception 'datos_invalidos'; end if;
  if p_tema is not null and length(p_tema) > 80 then raise exception 'datos_invalidos'; end if;

  if p_repasar_de is not null then
    select array_agg(q.id) into ids from (
      select p.id
        from public.practica_respuesta r
        join public.practica_sesion s on s.id = r.sesion_id and s.universidad_id = r.universidad_id
        join public.pregunta p on p.id = r.pregunta_id and p.universidad_id = r.universidad_id
       where r.sesion_id = p_repasar_de and r.universidad_id = p_universidad
         and s.membresia_id = p_membresia and s.curso_id = p_curso
         and not r.es_correcta
         and p.para_practica and p.curso_id = p_curso
         and p.tipo in ('opcion_multiple', 'verdadero_falso', 'respuesta_corta')
       order by random() limit p_cantidad) q;
    p_tema := null; p_dificultad := null;
  else
    select array_agg(q.id) into ids from (
      select p.id
        from public.pregunta p
       where p.universidad_id = p_universidad and p.curso_id = p_curso and p.para_practica
         and p.tipo in ('opcion_multiple', 'verdadero_falso', 'respuesta_corta')
         and (p_tema is null or p.tema = p_tema)
         and (p_dificultad is null or p.dificultad = p_dificultad)
       order by random() limit p_cantidad) q;
  end if;
  if ids is null then raise exception 'practica_sin_preguntas'; end if;

  insert into public.practica_sesion (universidad_id, curso_id, membresia_id, tema, dificultad, preguntas)
  values (p_universidad, p_curso, p_membresia, p_tema, p_dificultad, ids)
  returning id into nueva;
  return nueva;
end;
$$;

-- La sesión tal como la ve el estudiante: preguntas SIN marcas de correcta ni explicaciones, y lo ya respondido
-- (con su corrección, para poder retomar si recarga la página). Las opciones de opción múltiple salen en un
-- orden distinto por sesión, que se mantiene estable al recargar.
create function public.practica_ver(p_membresia uuid, p_universidad uuid, p_sesion uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  s public.practica_sesion;
begin
  select * into s from public.practica_sesion
   where id = p_sesion and universidad_id = p_universidad and membresia_id = p_membresia;
  if not found then raise exception 'practica_sesion_invalida'; end if;
  perform public.acceso_practica(p_membresia, p_universidad, s.curso_id);

  return jsonb_build_object(
    'sesion_id', s.id, 'curso_id', s.curso_id, 'total', cardinality(s.preguntas),
    'preguntas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'tipo', p.tipo, 'enunciado', p.enunciado,
               'opciones', case
                 when p.tipo = 'opcion_multiple' then coalesce((
                     select jsonb_agg(jsonb_build_object('id', o ->> 'id', 'texto', o ->> 'texto') order by md5((o ->> 'id') || s.id::text))
                       from jsonb_array_elements(p.opciones) o), '[]'::jsonb)
                 when p.tipo = 'verdadero_falso' then coalesce((
                     select jsonb_agg(jsonb_build_object('id', o ->> 'id', 'texto', o ->> 'texto'))
                       from jsonb_array_elements(p.opciones) o), '[]'::jsonb)
                 else '[]'::jsonb end)
               order by array_position(s.preguntas, p.id))
        from public.pregunta p
       where p.id = any (s.preguntas) and p.universidad_id = p_universidad and p.para_practica), '[]'::jsonb),
    'respondidas', coalesce((
      select jsonb_agg(public.practica_corregir(p_universidad, r.pregunta_id, r.valor)
                       || jsonb_build_object('pregunta', r.pregunta_id, 'valor', r.valor, 'correcta', r.es_correcta)
                       order by r.respondida_en)
        from public.practica_respuesta r
        join public.pregunta p on p.id = r.pregunta_id and p.universidad_id = r.universidad_id
       where r.sesion_id = s.id and r.universidad_id = p_universidad), '[]'::jsonb));
end;
$$;

-- Responde UNA pregunta de la sesión (una sola vez) y devuelve la corrección inmediata.
create function public.practica_responder(p_membresia uuid, p_universidad uuid, p_sesion uuid, p_pregunta uuid, p_valor jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.practica_sesion;
  p public.pregunta;
  v jsonb;
  res jsonb;
  n integer;
begin
  select * into s from public.practica_sesion
   where id = p_sesion and universidad_id = p_universidad and membresia_id = p_membresia
   for update;
  if not found then raise exception 'practica_sesion_invalida'; end if;
  perform public.acceso_practica(p_membresia, p_universidad, s.curso_id);
  if p_pregunta is null or not (p_pregunta = any (s.preguntas)) then raise exception 'practica_sesion_invalida'; end if;

  select * into p from public.pregunta where id = p_pregunta and universidad_id = p_universidad and para_practica;
  if not found or p.tipo not in ('opcion_multiple', 'verdadero_falso', 'respuesta_corta') then
    raise exception 'practica_cerrada';
  end if;

  if p_valor is null or jsonb_typeof(p_valor) <> 'object' then raise exception 'datos_invalidos'; end if;
  if p.tipo = 'respuesta_corta' then
    if length(btrim(coalesce(p_valor ->> 'texto', ''))) not between 1 and 500 then raise exception 'datos_invalidos'; end if;
    v := jsonb_build_object('texto', btrim(p_valor ->> 'texto'));
  else
    if not exists (select 1 from jsonb_array_elements(p.opciones) o where o ->> 'id' = p_valor ->> 'opcion') then
      raise exception 'datos_invalidos';
    end if;
    v := jsonb_build_object('opcion', p_valor ->> 'opcion');
  end if;

  if exists (select 1 from public.practica_respuesta where sesion_id = s.id and pregunta_id = p.id) then
    raise exception 'practica_ya_respondida';
  end if;

  res := public.practica_corregir(p_universidad, p.id, v);
  insert into public.practica_respuesta (universidad_id, sesion_id, pregunta_id, tema, valor, es_correcta)
  values (p_universidad, s.id, p.id, p.tema, v, (res ->> 'correcta')::boolean);

  select count(*) into n from public.practica_respuesta where sesion_id = s.id;
  if n >= cardinality(s.preguntas) then
    update public.practica_sesion set terminada_en = coalesce(terminada_en, now()) where id = s.id;
  end if;
  return res || jsonb_build_object('respondidas', n, 'total', cardinality(s.preguntas), 'terminada', n >= cardinality(s.preguntas));
end;
$$;

-- Resumen de una sesión: aciertos y fallos, por tema.
create function public.practica_resumen(p_membresia uuid, p_universidad uuid, p_sesion uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  s public.practica_sesion;
begin
  select * into s from public.practica_sesion
   where id = p_sesion and universidad_id = p_universidad and membresia_id = p_membresia;
  if not found then raise exception 'practica_sesion_invalida'; end if;
  perform public.acceso_practica(p_membresia, p_universidad, s.curso_id);

  return jsonb_build_object(
    'total', cardinality(s.preguntas),
    'respondidas', (select count(*) from public.practica_respuesta where sesion_id = s.id),
    'aciertos', (select count(*) from public.practica_respuesta where sesion_id = s.id and es_correcta),
    'fallos', (select count(*) from public.practica_respuesta where sesion_id = s.id and not es_correcta),
    'por_tema', coalesce((
      select jsonb_agg(jsonb_build_object('tema', t.tema, 'respondidas', t.n, 'aciertos', t.buenas) order by t.tema nulls last)
        from (select tema, count(*) as n, count(*) filter (where es_correcta) as buenas
                from public.practica_respuesta where sesion_id = s.id group by tema) t), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------
-- Permisos: solo service_role (CREATE FUNCTION nuevo no los hereda de nadie)
-- ---------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'acceso_practica(uuid, uuid, uuid)',
    'practica_corregir(uuid, uuid, jsonb)',
    'practica_opciones(uuid, uuid, uuid)',
    'practica_iniciar(uuid, uuid, uuid, text, text, integer, uuid)',
    'practica_ver(uuid, uuid, uuid)',
    'practica_responder(uuid, uuid, uuid, uuid, jsonb)',
    'practica_resumen(uuid, uuid, uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
