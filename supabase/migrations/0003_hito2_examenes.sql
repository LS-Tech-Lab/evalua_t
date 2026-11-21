-- =====================================================================
-- Hito 2: banco de preguntas, exámenes, intentos, autocorrección y calificación.
--
-- Diferencias deliberadas con el modelo conceptual:
--   * Las opciones de respuesta viven como jsonb dentro de la pregunta (un solo registro
--     atómico y validado por trigger) en vez de una tabla aparte.
--   * Al agregar una pregunta a un examen se COPIA (evaluacion_pregunta): editar el banco
--     después no altera exámenes ya armados ni ya rendidos.
-- Reglas que se mantienen: universidad_id en todo, claves compuestas, el estudiante nunca
-- toca tablas, y las respuestas correctas jamás salen hacia el estudiante.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------

-- Normaliza texto para comparar respuestas cortas: sin tildes (la ñ se conserva),
-- minúsculas, sin espacios sobrantes. El translate va primero para no depender del locale.
create function public.norm_texto(t text) returns text
language sql immutable parallel safe as $$
  select regexp_replace(
    lower(translate(btrim(coalesce(t, '')), 'ÁÉÍÓÚÜÑáéíóúü', 'AEIOUUñaeiouu')),
    '\s+', ' ', 'g');
$$;

-- Valida la forma de una pregunta según su tipo. Se usa en banco y en exámenes.
create function public.validar_contenido_pregunta(p_tipo text, p_opciones jsonb, p_aceptadas text[])
returns void language plpgsql immutable as $$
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

create function public.tocar_actualizado() returns trigger
language plpgsql as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Banco de preguntas (por universidad y curso)
-- ---------------------------------------------------------------------

create table public.pregunta (
  id                  uuid primary key default gen_random_uuid(),
  universidad_id      uuid not null,
  curso_id            uuid not null,
  tipo                text not null check (tipo in ('opcion_multiple', 'verdadero_falso', 'respuesta_corta', 'ensayo')),
  enunciado           text not null check (length(btrim(enunciado)) between 1 and 5000),
  puntaje             numeric(6,2) not null default 1 check (puntaje > 0 and puntaje <= 1000),
  tema                text check (tema is null or length(btrim(tema)) between 1 and 80),
  dificultad          text check (dificultad in ('facil', 'media', 'dificil')),
  opciones            jsonb not null default '[]'::jsonb,
  respuestas_aceptadas text[] not null default '{}',
  creado_en           timestamptz not null default now(),
  actualizado_en      timestamptz not null default now(),
  unique (id, universidad_id),
  foreign key (curso_id, universidad_id) references public.curso (id, universidad_id)
);
create index on public.pregunta (universidad_id, curso_id);

create function public.validar_pregunta() returns trigger
language plpgsql as $$
begin
  perform public.validar_contenido_pregunta(new.tipo, new.opciones, new.respuestas_aceptadas);
  return new;
end;
$$;
create trigger pregunta_validar before insert or update on public.pregunta
  for each row execute function public.validar_pregunta();
create trigger pregunta_actualizado before update on public.pregunta
  for each row execute function public.tocar_actualizado();
create trigger auditar_pregunta after insert or update or delete on public.pregunta
  for each row execute function public.auditar_cambio();

-- ---------------------------------------------------------------------
-- Evaluaciones (exámenes; los talleres se suman en el hito 3)
-- ---------------------------------------------------------------------

create table public.evaluacion (
  id                   uuid primary key default gen_random_uuid(),
  universidad_id       uuid not null,
  curso_id             uuid not null,
  tipo                 text not null default 'examen' check (tipo in ('examen', 'taller')),
  titulo               text not null check (length(btrim(titulo)) between 1 and 160),
  instrucciones        text not null default '' check (length(instrucciones) <= 5000),
  estado               text not null default 'borrador' check (estado in ('borrador', 'publicada', 'cerrada')),
  abre_en              timestamptz,
  cierra_en            timestamptz,
  nota_maxima          numeric(6,2) not null default 20 check (nota_maxima > 0 and nota_maxima <= 1000),
  notas_publicadas     boolean not null default false,        -- se usa en el hito 3
  tiempo_limite_min    int check (tiempo_limite_min is null or tiempo_limite_min between 1 and 600),
  intentos             int not null default 1 check (intentos between 1 and 10),
  aleatorio_preguntas  boolean not null default false,
  aleatorio_opciones   boolean not null default false,
  creado_en            timestamptz not null default now(),
  actualizado_en       timestamptz not null default now(),
  unique (id, universidad_id),
  check (abre_en is null or cierra_en is null or cierra_en > abre_en),
  foreign key (curso_id, universidad_id) references public.curso (id, universidad_id)
);
create index on public.evaluacion (universidad_id, curso_id);

create table public.evaluacion_pregunta (
  id                   uuid primary key default gen_random_uuid(),
  universidad_id       uuid not null,
  evaluacion_id        uuid not null,
  orden                int not null default 0,
  pregunta_origen_id   uuid,                         -- informativo: de qué pregunta del banco se copió
  tipo                 text not null check (tipo in ('opcion_multiple', 'verdadero_falso', 'respuesta_corta', 'ensayo')),
  enunciado            text not null check (length(btrim(enunciado)) between 1 and 5000),
  puntaje              numeric(6,2) not null default 1 check (puntaje > 0 and puntaje <= 1000),
  opciones             jsonb not null default '[]'::jsonb,
  respuestas_aceptadas text[] not null default '{}',
  unique (id, universidad_id),
  foreign key (evaluacion_id, universidad_id) references public.evaluacion (id, universidad_id) on delete cascade
);
create index on public.evaluacion_pregunta (evaluacion_id, orden);

create trigger evaluacion_pregunta_validar before insert or update on public.evaluacion_pregunta
  for each row execute function public.validar_pregunta();

-- Las preguntas de un examen solo se tocan mientras es borrador.
create function public.evaluacion_pregunta_solo_borrador() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  est text;
  evid uuid := case when tg_op = 'DELETE' then old.evaluacion_id else new.evaluacion_id end;
begin
  select estado into est from public.evaluacion where id = evid;
  -- Si la evaluación ya no existe (borrado en cascada) se deja pasar.
  if est is not null and est <> 'borrador' then
    raise exception 'El examen ya está publicado: vuelve a borrador para cambiar sus preguntas';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger evaluacion_pregunta_borrador before insert or update or delete on public.evaluacion_pregunta
  for each row execute function public.evaluacion_pregunta_solo_borrador();
create trigger auditar_evaluacion_pregunta after insert or update or delete on public.evaluacion_pregunta
  for each row execute function public.auditar_cambio();

-- ---------------------------------------------------------------------
-- Intentos y respuestas
-- ---------------------------------------------------------------------

create table public.intento_examen (
  id                uuid primary key default gen_random_uuid(),
  universidad_id    uuid not null,
  evaluacion_id     uuid not null,
  membresia_id      uuid not null,
  numero            int not null check (numero >= 1),
  iniciado_en       timestamptz not null default now(),
  vence_en          timestamptz not null,            -- lo fija el servidor al iniciar
  enviado_en        timestamptz,
  estado            text not null default 'en_curso' check (estado in ('en_curso', 'enviado')),
  semilla           int not null default (floor(random() * 2147483646) + 1)::int,
  puntos_obtenidos  numeric(8,2) not null default 0,
  puntos_posibles   numeric(8,2) not null default 0,
  pendientes        int not null default 0,          -- respuestas aún sin puntaje (ensayos por calificar)
  nota              numeric(6,2),                    -- nulo mientras haya pendientes
  unique (id, universidad_id),
  unique (evaluacion_id, membresia_id, numero),
  foreign key (evaluacion_id, universidad_id) references public.evaluacion (id, universidad_id),
  foreign key (membresia_id, universidad_id)  references public.membresia (id, universidad_id)
);
-- Un solo intento en curso por estudiante y examen.
create unique index intento_en_curso_unico on public.intento_examen (evaluacion_id, membresia_id) where estado = 'en_curso';
create index on public.intento_examen (universidad_id, evaluacion_id);
create index on public.intento_examen (membresia_id);

create table public.respuesta (
  id                      uuid primary key default gen_random_uuid(),
  universidad_id          uuid not null,
  intento_id              uuid not null,
  evaluacion_pregunta_id  uuid not null,
  valor                   jsonb not null default '{}'::jsonb,   -- {"opcion": "<id>"} o {"texto": "..."}
  es_correcta             boolean,
  puntaje                 numeric(6,2) check (puntaje is null or puntaje >= 0),
  comentario              text check (comentario is null or length(comentario) <= 2000),
  calificado_por          uuid references public.docente (id),
  calificado_en           timestamptz,
  actualizado_en          timestamptz not null default now(),
  unique (intento_id, evaluacion_pregunta_id),
  foreign key (intento_id, universidad_id) references public.intento_examen (id, universidad_id) on delete cascade,
  foreign key (evaluacion_pregunta_id, universidad_id) references public.evaluacion_pregunta (id, universidad_id)
);
create index on public.respuesta (universidad_id, intento_id);

-- ---------------------------------------------------------------------
-- Reglas de la evaluación (publicar, despublicar, campos bloqueados)
-- ---------------------------------------------------------------------

create function public.evaluacion_reglas() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n int;
  total numeric;
  publicando boolean;
begin
  if tg_op = 'DELETE' then
    if old.estado <> 'borrador' then
      raise exception 'Solo se puede borrar un examen en borrador';
    end if;
    return old;
  end if;

  new.actualizado_en := now();

  if tg_op = 'UPDATE' then
    -- Una vez publicado, lo que define cómo se rinde no cambia (título, instrucciones y fechas sí).
    if old.estado <> 'borrador' and new.estado <> 'borrador'
       and (new.curso_id, new.tipo, new.tiempo_limite_min, new.intentos, new.aleatorio_preguntas, new.aleatorio_opciones, new.nota_maxima)
           is distinct from
           (old.curso_id, old.tipo, old.tiempo_limite_min, old.intentos, old.aleatorio_preguntas, old.aleatorio_opciones, old.nota_maxima) then
      raise exception 'El examen ya está publicado: vuelve a borrador para cambiar su configuración';
    end if;
    if (new.id, new.universidad_id) is distinct from (old.id, old.universidad_id) then
      raise exception 'No se puede cambiar la identidad ni la universidad de una evaluación';
    end if;
    -- Volver a borrador solo si nadie lo ha empezado.
    if old.estado <> 'borrador' and new.estado = 'borrador'
       and exists (select 1 from public.intento_examen where evaluacion_id = old.id) then
      raise exception 'No se puede volver a borrador: ya hay estudiantes que lo empezaron';
    end if;
  end if;

  publicando := new.estado = 'publicada';
  if publicando and tg_op = 'UPDATE' then
    publicando := old.estado = 'borrador';
  end if;

  if publicando then
    if new.tipo <> 'examen' then raise exception 'Por ahora solo se pueden publicar exámenes'; end if;
    select count(*), coalesce(sum(puntaje), 0) into n, total from public.evaluacion_pregunta where evaluacion_id = new.id;
    if n = 0 then raise exception 'Agrega al menos una pregunta antes de publicar'; end if;
    if total <= 0 then raise exception 'El puntaje total del examen debe ser mayor que cero'; end if;
    if new.abre_en is null or new.cierra_en is null then raise exception 'Indica la fecha de apertura y la de cierre'; end if;
    if new.cierra_en <= new.abre_en then raise exception 'El cierre debe ser posterior a la apertura'; end if;
    if new.cierra_en <= now() then raise exception 'La fecha de cierre ya pasó'; end if;
  end if;
  return new;
end;
$$;
create trigger evaluacion_reglas_trg before insert or update or delete on public.evaluacion
  for each row execute function public.evaluacion_reglas();

-- Auditoría de la evaluación, con acción propia al publicar o despublicar.
create function public.auditar_evaluacion() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  fila record := case when tg_op = 'DELETE' then old else new end;
  accion text := lower(tg_op) || '_evaluacion';
begin
  if tg_op = 'UPDATE' and old.estado is distinct from new.estado then
    accion := case when new.estado = 'publicada' then 'publicar_evaluacion'
                   when new.estado = 'borrador' then 'despublicar_evaluacion'
                   else 'cerrar_evaluacion' end;
  end if;
  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (fila.universidad_id, 'docente', auth.uid(), accion, 'evaluacion', fila.id,
          jsonb_build_object('titulo', fila.titulo, 'estado', fila.estado));
  return fila;
end;
$$;
create trigger auditar_evaluacion_trg after insert or update or delete on public.evaluacion
  for each row execute function public.auditar_evaluacion();

-- ---------------------------------------------------------------------
-- Corrección
-- ---------------------------------------------------------------------

-- Suma los puntos del intento y calcula la nota cuando ya no queda nada por calificar.
create function public.recalcular_intento(p_intento uuid) returns void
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
  select coalesce(sum(puntaje), 0) into posibles from public.evaluacion_pregunta where evaluacion_id = i.evaluacion_id;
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

-- Corrige un intento ya cerrado: crea las respuestas que faltan (en blanco) y puntúa
-- lo objetivo. Los ensayos con texto quedan pendientes; en blanco valen cero.
create function public.corregir_intento(p_intento uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  i public.intento_examen;
begin
  select * into i from public.intento_examen where id = p_intento;
  if not found then raise exception 'intento_invalido'; end if;

  insert into public.respuesta (universidad_id, intento_id, evaluacion_pregunta_id)
  select i.universidad_id, i.id, ep.id
    from public.evaluacion_pregunta ep
   where ep.evaluacion_id = i.evaluacion_id
  on conflict (intento_id, evaluacion_pregunta_id) do nothing;

  with calc as (
    select r.id as rid, ep.puntaje as maximo,
           case ep.tipo
             when 'respuesta_corta' then
               public.norm_texto(r.valor ->> 'texto') <> ''
               and public.norm_texto(r.valor ->> 'texto') = any (select public.norm_texto(x) from unnest(ep.respuestas_aceptadas) x)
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

  -- Ensayos en blanco: cero sin intervención del docente. Con texto: pendientes.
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

-- Cierra un intento (idempotente). Si se cerró por vencimiento, queda con la hora de vencimiento.
create function public.cerrar_intento(p_intento uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.intento_examen
     set estado = 'enviado', enviado_en = least(now(), vence_en)
   where id = p_intento and estado = 'en_curso';
  if found then
    perform public.corregir_intento(p_intento);
  end if;
end;
$$;

-- Para pg_cron: cierra los intentos que se pasaron del tiempo (con 15 s de margen).
create function public.cerrar_intentos_vencidos() returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  for r in select id from public.intento_examen where estado = 'en_curso' and vence_en + interval '15 seconds' < now() loop
    perform public.cerrar_intento(r.id);
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- ---------------------------------------------------------------------
-- Funciones del estudiante (solo service_role; la identidad viene de la sesión del servidor)
-- ---------------------------------------------------------------------

create function public.listar_evaluaciones_estudiante(p_membresia uuid, p_universidad uuid)
returns table (
  evaluacion_id uuid, curso_codigo text, curso_nombre text, titulo text,
  abre_en timestamptz, cierra_en timestamptz, tiempo_limite_min int, intentos int,
  intentos_usados int, intento_en_curso uuid, intento_vence timestamptz, ventana text, ahora timestamptz
)
language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  -- Cierra lo que se haya vencido de este estudiante.
  for r in select id from public.intento_examen
            where membresia_id = p_membresia and universidad_id = p_universidad
              and estado = 'en_curso' and vence_en + interval '15 seconds' < now() loop
    perform public.cerrar_intento(r.id);
  end loop;

  return query
  select e.id, c.codigo, c.nombre, e.titulo, e.abre_en, e.cierra_en, e.tiempo_limite_min, e.intentos,
         (select count(*)::int from public.intento_examen i where i.evaluacion_id = e.id and i.membresia_id = p_membresia),
         (select i.id from public.intento_examen i where i.evaluacion_id = e.id and i.membresia_id = p_membresia and i.estado = 'en_curso'),
         (select i.vence_en from public.intento_examen i where i.evaluacion_id = e.id and i.membresia_id = p_membresia and i.estado = 'en_curso'),
         case when now() < e.abre_en then 'proxima' when now() > e.cierra_en then 'cerrada' else 'abierta' end,
         now()
    from public.matricula m
    join public.evaluacion e on e.curso_id = m.curso_id and e.universidad_id = m.universidad_id
    join public.curso c on c.id = e.curso_id and c.universidad_id = e.universidad_id
   where m.membresia_id = p_membresia and m.universidad_id = p_universidad and m.estado = 'activa'
     and e.tipo = 'examen' and e.estado = 'publicada'
   order by e.cierra_en, e.titulo;
end;
$$;

-- Inicia un intento o retoma el que está en curso.
create function public.iniciar_intento(p_membresia uuid, p_universidad uuid, p_evaluacion uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  e public.evaluacion;
  actual public.intento_examen;
  usados int;
  nuevo uuid;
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
      return actual.id;                       -- retoma
    end if;
    perform public.cerrar_intento(actual.id);  -- estaba vencido
  end if;

  if now() < e.abre_en or now() > e.cierra_en then raise exception 'fuera_de_ventana'; end if;

  select count(*) into usados from public.intento_examen where evaluacion_id = e.id and membresia_id = p_membresia;
  if usados >= e.intentos then raise exception 'sin_intentos'; end if;

  insert into public.intento_examen (universidad_id, evaluacion_id, membresia_id, numero, vence_en)
  values (p_universidad, e.id, p_membresia, usados + 1,
          least(e.cierra_en, case when e.tiempo_limite_min is null then e.cierra_en
                                  else now() + make_interval(mins => e.tiempo_limite_min) end))
  returning id into nuevo;

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (p_universidad, 'estudiante', p_membresia, 'iniciar_intento', 'intento_examen', nuevo,
          jsonb_build_object('evaluacion_id', e.id, 'numero', usados + 1));
  return nuevo;
end;
$$;

-- Datos para rendir: preguntas SIN marcas de correcta, y lo ya respondido.
create function public.datos_intento(p_membresia uuid, p_universidad uuid, p_intento uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i public.intento_examen;
  e public.evaluacion;
begin
  select * into i from public.intento_examen where id = p_intento and membresia_id = p_membresia and universidad_id = p_universidad;
  if not found then raise exception 'intento_invalido'; end if;
  if i.estado = 'en_curso' and i.vence_en + interval '15 seconds' < now() then
    perform public.cerrar_intento(i.id);
    select * into i from public.intento_examen where id = i.id;
  end if;
  select * into e from public.evaluacion where id = i.evaluacion_id and universidad_id = p_universidad;

  return jsonb_build_object(
    'intento_id', i.id,
    'estado', i.estado,
    'titulo', e.titulo,
    'instrucciones', e.instrucciones,
    'vence_en', i.vence_en,
    'ahora', now(),
    'semilla', i.semilla,
    'aleatorio_preguntas', e.aleatorio_preguntas,
    'aleatorio_opciones', e.aleatorio_opciones,
    'preguntas', case when i.estado = 'en_curso' then coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', ep.id, 'tipo', ep.tipo, 'enunciado', ep.enunciado, 'puntaje', ep.puntaje,
                 'opciones', coalesce((
                    select jsonb_agg(jsonb_build_object('id', o.v ->> 'id', 'texto', o.v ->> 'texto') order by o.n)
                      from jsonb_array_elements(ep.opciones) with ordinality as o(v, n)), '[]'::jsonb)
               ) order by ep.orden, ep.id)
          from public.evaluacion_pregunta ep where ep.evaluacion_id = e.id), '[]'::jsonb)
      else '[]'::jsonb end,
    'respuestas', case when i.estado = 'en_curso' then coalesce((
        select jsonb_object_agg(r.evaluacion_pregunta_id, r.valor)
          from public.respuesta r where r.intento_id = i.id), '{}'::jsonb)
      else '{}'::jsonb end
  );
end;
$$;

-- Guarda borradores. Acepta hasta 15 s después del vencimiento; pasado eso cierra el intento
-- y devuelve null (el servidor responde "tiempo agotado").
create function public.guardar_respuestas(p_membresia uuid, p_universidad uuid, p_intento uuid, p_respuestas jsonb)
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
    -- Se devuelve null (no se lanza error) para que el cierre y la corrección no se deshagan.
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
    -- Solo preguntas de ESTE examen y de esta universidad.
    if not exists (select 1 from public.evaluacion_pregunta
                    where id = pid and evaluacion_id = i.evaluacion_id and universidad_id = p_universidad) then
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

-- Envío final (idempotente): guarda las últimas respuestas, cierra y corrige.
create function public.enviar_intento(p_membresia uuid, p_universidad uuid, p_intento uuid, p_respuestas jsonb default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  i public.intento_examen;
begin
  select * into i from public.intento_examen
   where id = p_intento and membresia_id = p_membresia and universidad_id = p_universidad for update;
  if not found then raise exception 'intento_invalido'; end if;
  if i.estado = 'enviado' then return; end if;

  if p_respuestas is not null and jsonb_array_length(p_respuestas) > 0 and now() <= i.vence_en + interval '15 seconds' then
    perform public.guardar_respuestas(p_membresia, p_universidad, p_intento, p_respuestas);
  end if;
  perform public.cerrar_intento(i.id);

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id)
  values (p_universidad, 'estudiante', p_membresia, 'enviar_intento', 'intento_examen', i.id);
end;
$$;

-- ---------------------------------------------------------------------
-- Calificación manual (docente con 2FA)
-- ---------------------------------------------------------------------

create function public.calificar_respuesta(p_respuesta uuid, p_puntaje numeric, p_comentario text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  r public.respuesta;
  maximo numeric;
  est text;
begin
  select * into r from public.respuesta where id = p_respuesta;
  if not found or r.universidad_id not in (select public.mis_universidades()) then
    raise exception 'No autorizado';
  end if;
  select ep.puntaje into maximo from public.evaluacion_pregunta ep
   where ep.id = r.evaluacion_pregunta_id and ep.universidad_id = r.universidad_id;
  select estado into est from public.intento_examen where id = r.intento_id and universidad_id = r.universidad_id;
  if est <> 'enviado' then raise exception 'El intento todavía está en curso'; end if;
  if p_puntaje is null or p_puntaje < 0 or p_puntaje > maximo then
    raise exception 'El puntaje debe estar entre 0 y %', maximo;
  end if;

  update public.respuesta set
    puntaje = p_puntaje,
    comentario = nullif(btrim(p_comentario), ''),
    calificado_por = auth.uid(),
    calificado_en = now()
  where id = p_respuesta;
  perform public.recalcular_intento(r.intento_id);

  insert into public.registro_auditoria (universidad_id, actor_tipo, actor_id, accion, entidad, entidad_id, detalle)
  values (r.universidad_id, 'docente', auth.uid(), 'calificar_respuesta', 'respuesta', r.id,
          jsonb_build_object('intento_id', r.intento_id, 'puntaje', p_puntaje));
end;
$$;

-- ---------------------------------------------------------------------
-- Permisos y RLS
-- ---------------------------------------------------------------------

alter table public.pregunta             enable row level security;
alter table public.evaluacion           enable row level security;
alter table public.evaluacion_pregunta  enable row level security;
alter table public.intento_examen       enable row level security;
alter table public.respuesta            enable row level security;

grant select, insert, update, delete on public.pregunta, public.evaluacion, public.evaluacion_pregunta to authenticated;
grant select on public.intento_examen, public.respuesta to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['pregunta', 'evaluacion', 'evaluacion_pregunta'] loop
    execute format('create policy %I on public.%I for select to authenticated using (universidad_id in (select public.mis_universidades()))', t || '_docente_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (universidad_id in (select public.mis_universidades()))', t || '_docente_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (universidad_id in (select public.mis_universidades())) with check (universidad_id in (select public.mis_universidades()))', t || '_docente_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (universidad_id in (select public.mis_universidades()))', t || '_docente_delete', t);
  end loop;
end $$;

create policy intento_docente  on public.intento_examen for select to authenticated using (universidad_id in (select public.mis_universidades()));
create policy respuesta_docente on public.respuesta     for select to authenticated using (universidad_id in (select public.mis_universidades()));

-- Funciones: por defecto nadie; el docente solo calificar_respuesta; el resto, service_role.
do $$
declare
  f text;
begin
  foreach f in array array[
    'norm_texto(text)', 'validar_contenido_pregunta(text, jsonb, text[])', 'tocar_actualizado()',
    'validar_pregunta()', 'evaluacion_pregunta_solo_borrador()', 'evaluacion_reglas()', 'auditar_evaluacion()',
    'recalcular_intento(uuid)', 'corregir_intento(uuid)', 'cerrar_intento(uuid)', 'cerrar_intentos_vencidos()',
    'listar_evaluaciones_estudiante(uuid, uuid)', 'iniciar_intento(uuid, uuid, uuid)', 'datos_intento(uuid, uuid, uuid)',
    'guardar_respuestas(uuid, uuid, uuid, jsonb)', 'enviar_intento(uuid, uuid, uuid, jsonb)',
    'calificar_respuesta(uuid, numeric, text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
grant execute on function public.calificar_respuesta(uuid, numeric, text) to authenticated;
-- Los triggers y funciones puras se ejecutan con los permisos de quien dispara la operación.
grant execute on function public.norm_texto(text), public.validar_contenido_pregunta(text, jsonb, text[]),
  public.tocar_actualizado(), public.validar_pregunta() to authenticated;

grant all on public.pregunta, public.evaluacion, public.evaluacion_pregunta, public.intento_examen, public.respuesta to service_role;

-- Cierre automático de intentos vencidos cada minuto, si pg_cron está disponible
-- (Supabase: Database > Extensions > pg_cron). Si no, se cierran al consultar y al enviar.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      perform cron.schedule('cerrar-intentos-vencidos', '* * * * *', 'select public.cerrar_intentos_vencidos()');
    exception when others then
      raise notice 'No se pudo programar pg_cron (%); actívalo a mano desde el panel', sqlerrm;
    end;
  end if;
end $$;
